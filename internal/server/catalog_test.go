package server_test

import (
	"bytes"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"github.com/sushichan044/kg/internal/server"
)

func TestHandler_CreateFileBesideAnother(t *testing.T) {
	t.Parallel()

	dir := t.TempDir()
	first := filepath.Join(dir, "本編", "第1話.txt")
	require.NoError(t, os.Mkdir(filepath.Dir(first), 0o755))
	writeFile(t, first, "x")
	srv := newRunningServer(t, dir, dir)

	rec := postJSON(t, srv, "/_/api/files", map[string]string{
		"name": "第2話", "beside": server.FileID(first),
	})

	require.Equal(t, http.StatusOK, rec.Code)
	created := filepath.Join(dir, "本編", "第2話.txt")
	assert.JSONEq(t, `{"id":"`+server.FileID(created)+`","path":"本編/第2話.txt"}`, rec.Body.String())
	assert.Empty(t, readFile(t, created))
	assert.Equal(t, []string{"本編/第1話.txt", "本編/第2話.txt"}, relPaths(srv.Files()))
}

func TestHandler_CreateFileInEmptyFolder(t *testing.T) {
	t.Parallel()

	dir := t.TempDir()
	srv := newRunningServer(t, dir, dir)

	rec := postJSON(t, srv, "/_/api/files", map[string]string{"name": "第1話.txt"})

	require.Equal(t, http.StatusOK, rec.Code)
	assert.Equal(t, []string{"第1話.txt"}, relPaths(srv.Files()))
}

func TestHandler_CreateFileBesideSingleFileRoot(t *testing.T) {
	t.Parallel()

	dir := t.TempDir()
	opened := filepath.Join(dir, "a.txt")
	writeFile(t, opened, "x")
	writeFile(t, filepath.Join(dir, "other.txt"), "x")
	srv := newRunningServer(t, dir, opened)

	rec := postJSON(t, srv, "/_/api/files", map[string]string{
		"name": "b", "beside": server.FileID(opened),
	})

	require.Equal(t, http.StatusOK, rec.Code)
	assert.Equal(t, []string{"a.txt", "b.txt"}, relPaths(srv.Files()))
}

func TestHandler_CreateFileShowsNameHiddenByGitignore(t *testing.T) {
	t.Parallel()

	dir := t.TempDir()
	writeFile(t, filepath.Join(dir, ".gitignore"), "draft*.txt\n")
	srv := newRunningServer(t, dir, dir)

	rec := postJSON(t, srv, "/_/api/files", map[string]string{"name": "draft1"})

	require.Equal(t, http.StatusOK, rec.Code)
	assert.Equal(t, []string{"draft1.txt"}, relPaths(srv.Files()))
}

func TestHandler_CatalogChangeRefusesWithoutTouchingFiles(t *testing.T) {
	t.Parallel()

	tests := []struct {
		name     string
		file     string
		expected int
	}{
		{name: "existing name", file: "b", expected: http.StatusConflict},
		{name: "empty name", file: "  ", expected: http.StatusBadRequest},
		{name: "extension only", file: ".txt", expected: http.StatusBadRequest},
		{name: "hidden name", file: ".b", expected: http.StatusBadRequest},
		{name: "another folder", file: "../b", expected: http.StatusBadRequest},
		{name: "another folder on Windows", file: `..\b`, expected: http.StatusBadRequest},
		{name: "colon", file: "第2話:出会い", expected: http.StatusBadRequest},
		{name: "question mark", file: "なに?", expected: http.StatusBadRequest},
		{name: "other characters Windows forbids", file: `*"<>|`, expected: http.StatusBadRequest},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			t.Parallel()

			dir := t.TempDir()
			path := filepath.Join(dir, "a.txt")
			writeFile(t, path, "a")
			writeFile(t, filepath.Join(dir, "b.txt"), "b")
			srv := newRunningServer(t, dir, dir)
			id := server.FileID(path)

			created := postJSON(t, srv, "/_/api/files", map[string]string{"name": tt.file, "beside": id})
			renamed := postJSON(t, srv, "/_/api/files/"+id+"/rename", map[string]string{"name": tt.file})

			assert.Equal(t, tt.expected, created.Code)
			assert.Equal(t, tt.expected, renamed.Code)
			assert.Equal(t, []string{"a.txt", "b.txt"}, dirNames(t, dir))
			assert.Equal(t, "a", readFile(t, path))
			assert.Equal(t, "b", readFile(t, filepath.Join(dir, "b.txt")))
			assert.Equal(t, []string{"a.txt", "b.txt"}, relPaths(srv.Files()))
		})
	}
}

func TestHandler_RenameFileKeepsContent(t *testing.T) {
	t.Parallel()

	tests := []struct {
		name string
		root func(path string) string
	}{
		{name: "in a folder", root: filepath.Dir},
		{name: "opened by itself", root: func(path string) string { return path }},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			t.Parallel()

			dir := t.TempDir()
			path := filepath.Join(dir, "a.txt")
			writeFile(t, path, "本文")
			srv := newRunningServer(t, dir, tt.root(path))

			rec := postJSON(t, srv, "/_/api/files/"+server.FileID(path)+"/rename",
				map[string]string{"name": "第1話：出会い？"})

			require.Equal(t, http.StatusOK, rec.Code)
			assert.Equal(t, []string{"第1話：出会い？.txt"}, relPaths(srv.Files()))
			assert.Equal(t, "本文", readFile(t, filepath.Join(dir, "第1話：出会い？.txt")))
			assert.Equal(t, []string{"第1話：出会い？.txt"}, dirNames(t, dir))
		})
	}
}

func TestWatcher_LabelsFilesOutsideBaseDirByTheirFolder(t *testing.T) {
	t.Parallel()

	parent := t.TempDir()
	base := filepath.Join(parent, "elsewhere")
	novel := filepath.Join(parent, "novel")
	require.NoError(t, os.MkdirAll(filepath.Join(novel, "本編"), 0o755))
	writeFile(t, filepath.Join(novel, "本編", "第1話.txt"), "x")
	writeFile(t, filepath.Join(novel, "メモ.txt"), "x")

	folder := newRunningServer(t, base, novel)
	single := newRunningServer(t, base, filepath.Join(novel, "メモ.txt"))

	assert.Equal(t, []string{"novel/メモ.txt", "novel/本編/第1話.txt"}, relPaths(folder.Files()))
	assert.Equal(t, []string{"novel/メモ.txt"}, relPaths(single.Files()))
}

func TestWatcher_GivesFilesInFoldersOfTheSameNameDistinctLabels(t *testing.T) {
	t.Parallel()

	parent := t.TempDir()
	left := filepath.Join(parent, "a", "novel")
	right := filepath.Join(parent, "b", "novel")
	require.NoError(t, os.MkdirAll(left, 0o755))
	require.NoError(t, os.MkdirAll(right, 0o755))
	writeFile(t, filepath.Join(left, "1.txt"), "x")
	writeFile(t, filepath.Join(right, "1.txt"), "x")

	srv := newRunningServer(t, filepath.Join(parent, "elsewhere"), left, right)

	assert.Equal(t, []string{
		filepath.ToSlash(filepath.Join(left, "1.txt")),
		filepath.ToSlash(filepath.Join(right, "1.txt")),
	}, relPaths(srv.Files()))
}

func postJSON(t *testing.T, srv *server.Server, path string, body any) *httptest.ResponseRecorder {
	t.Helper()

	data, err := json.Marshal(body)
	require.NoError(t, err)
	req := newLocalRequest(http.MethodPost, path, bytes.NewReader(data))
	req.Header.Set("Content-Type", "application/json")
	rec := httptest.NewRecorder()
	srv.Handler(dummySPA(), testPort).ServeHTTP(rec, req)

	return rec
}
