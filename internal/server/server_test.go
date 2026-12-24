package server_test

import (
	"context"
	"encoding/json"
	"io"
	"log/slog"
	"net"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"runtime"
	"strconv"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"github.com/sushichan044/kg/internal/server"
)

// testPort is the port handlers under test believe they listen on. Requests
// built by newLocalRequest name it in Host, as a browser on kg's page would.
const testPort = 7777

func newLocalRequest(method, target string, body io.Reader) *http.Request {
	req := httptest.NewRequest(method, target, body)
	req.Host = net.JoinHostPort("127.0.0.1", strconv.Itoa(testPort))

	return req
}

func discardLogger() *slog.Logger {
	return slog.New(slog.DiscardHandler)
}

func dummySPA() http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		_, _ = w.Write([]byte("spa"))
	})
}

func TestFileID_IsStableAndShort(t *testing.T) {
	t.Parallel()

	id := server.FileID("/tmp/a.txt")
	assert.Len(t, id, 8)
	assert.Equal(t, id, server.FileID("/tmp/a.txt"))
	assert.NotEqual(t, id, server.FileID("/tmp/b.txt"))
}

func TestHandler_ListFilesReturnsCatalogInOrder(t *testing.T) {
	t.Parallel()

	dir := t.TempDir()
	writeFile(t, filepath.Join(dir, "b.txt"), "b")
	writeFile(t, filepath.Join(dir, "a.txt"), "a")

	srv := newRunningServer(t, dir, dir)

	resp := getJSON(t, srv, "/_/api/files")
	var files []struct {
		ID   string `json:"id"`
		Path string `json:"path"`
	}
	require.NoError(t, json.Unmarshal(resp, &files))
	require.Len(t, files, 2)
	assert.Equal(t, "a.txt", files[0].Path)
	assert.Equal(t, "b.txt", files[1].Path)
}

func TestWatcher_OrdersEpisodesByNumber(t *testing.T) {
	t.Parallel()

	testCases := []struct {
		name string
		want []string
	}{
		{"half-width digits", []string{"第1話.txt", "第2話.txt", "第10話.txt"}},
		{"full-width digits", []string{"第１話.txt", "第２話.txt", "第１０話.txt"}},
		{"mixed widths", []string{"第1話.txt", "第２話.txt", "第10話.txt"}},
		{"leading zeros", []string{"01.txt", "2.txt", "010.txt"}},
		{"same number written differently", []string{"01.txt", "1.txt"}},
		{"several numbers", []string{"1章2話.txt", "1章10話.txt", "2章1話.txt"}},
		{"numbers before other characters", []string{"１.txt", "2.txt", "第.txt"}},
		{"zero before other characters", []string{"第０話.txt", "第1話.txt", "第話.txt"}},
		{"longer than an integer", []string{"99999999999999999999.txt", "100000000000000000000.txt"}},
	}

	for _, tc := range testCases {
		t.Run(tc.name, func(t *testing.T) {
			t.Parallel()

			dir := t.TempDir()
			for _, name := range tc.want {
				writeFile(t, filepath.Join(dir, name), "x")
			}

			srv := newRunningServer(t, dir, dir)

			assert.Equal(t, tc.want, relPaths(srv.Files()))
		})
	}
}

func TestHandler_FileContentReturnsRawText(t *testing.T) {
	t.Parallel()

	dir := t.TempDir()
	writeFile(t, filepath.Join(dir, "a.txt"), "こんにちは\n世界")

	srv := newRunningServer(t, dir, dir)
	id := server.FileID(filepath.Join(dir, "a.txt"))

	req := newLocalRequest(http.MethodGet, "/_/api/files/"+id+"/content", nil)
	rec := httptest.NewRecorder()
	srv.Handler(dummySPA(), testPort).ServeHTTP(rec, req)

	assert.Equal(t, http.StatusOK, rec.Code)
	assert.Equal(t, "こんにちは\n世界", rec.Body.String())
	assert.Contains(t, rec.Header().Get("Content-Type"), "text/plain")
}

func TestHandler_FileContentUnknownIDReturns404(t *testing.T) {
	t.Parallel()

	srv := server.New(discardLogger())

	req := newLocalRequest(http.MethodGet, "/_/api/files/deadbeef/content", nil)
	rec := httptest.NewRecorder()
	srv.Handler(dummySPA(), testPort).ServeHTTP(rec, req)

	assert.Equal(t, http.StatusNotFound, rec.Code)
}

func TestHandler_UnknownRouteFallsBackToSPA(t *testing.T) {
	t.Parallel()

	srv := server.New(discardLogger())

	req := newLocalRequest(http.MethodGet, "/some/client/route", nil)
	rec := httptest.NewRecorder()
	srv.Handler(dummySPA(), testPort).ServeHTTP(rec, req)

	assert.Equal(t, http.StatusOK, rec.Code)
	assert.Equal(t, "spa", rec.Body.String())
}

func TestWatcher_DirectoryRootScannedRecursively(t *testing.T) {
	t.Parallel()

	dir := t.TempDir()
	writeFile(t, filepath.Join(dir, "top.txt"), "x")
	sub := filepath.Join(dir, "chapters")
	require.NoError(t, os.MkdirAll(sub, 0o755))
	writeFile(t, filepath.Join(sub, "one.txt"), "x")
	writeFile(t, filepath.Join(sub, "skip.md"), "not txt")

	srv := newRunningServer(t, dir, dir)

	paths := relPaths(srv.Files())
	assert.Equal(t, []string{"chapters/one.txt", "top.txt"}, paths)
}

func TestWatcher_SkipsGitignoredFilesAndGitDir(t *testing.T) {
	t.Parallel()

	dir := t.TempDir()
	require.NoError(t, os.MkdirAll(filepath.Join(dir, ".git"), 0o755))
	writeFile(t, filepath.Join(dir, ".gitignore"), "ignored/\n*.tmp.txt\n")
	writeFile(t, filepath.Join(dir, "keep.txt"), "x")
	writeFile(t, filepath.Join(dir, "draft.tmp.txt"), "x")
	require.NoError(t, os.MkdirAll(filepath.Join(dir, "ignored"), 0o755))
	writeFile(t, filepath.Join(dir, "ignored", "secret.txt"), "x")
	// A .txt inside the .git directory must never be surfaced.
	require.NoError(t, os.MkdirAll(filepath.Join(dir, ".git", "hooks"), 0o755))
	writeFile(t, filepath.Join(dir, ".git", "hooks", "note.txt"), "x")
	// Any dot-directory is excluded, even without a matching .gitignore rule.
	require.NoError(t, os.MkdirAll(filepath.Join(dir, ".vscode"), 0o755))
	writeFile(t, filepath.Join(dir, ".vscode", "scratch.txt"), "x")

	srv := newRunningServer(t, dir, dir)

	assert.Equal(t, []string{"keep.txt"}, relPaths(srv.Files()))
}

func TestWatcher_AppliesNestedGitignoreInsideItsDirectory(t *testing.T) {
	t.Parallel()

	dir := t.TempDir()
	require.NoError(t, os.MkdirAll(filepath.Join(dir, ".git"), 0o755))
	require.NoError(t, os.MkdirAll(filepath.Join(dir, "novel", "chapters"), 0o755))
	writeFile(t, filepath.Join(dir, ".gitignore"), "draft.txt\n")
	writeFile(t, filepath.Join(dir, "novel", ".gitignore"), "memo.txt\n!draft.txt\n")
	for _, parent := range []string{".", "novel", filepath.Join("novel", "chapters")} {
		writeFile(t, filepath.Join(dir, parent, "draft.txt"), "x")
		writeFile(t, filepath.Join(dir, parent, "memo.txt"), "x")
	}

	tests := []struct {
		name string
		root string
		want []string
	}{
		{
			name: "from the repository root",
			root: dir,
			want: []string{"memo.txt", "novel/chapters/draft.txt", "novel/draft.txt"},
		},
		{
			name: "from a directory below the nested gitignore",
			root: filepath.Join(dir, "novel", "chapters"),
			want: []string{"novel/chapters/draft.txt"},
		},
		{
			name: "from an ignored file",
			root: filepath.Join(dir, "novel", "memo.txt"),
			want: []string{},
		},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			t.Parallel()

			srv := newRunningServer(t, dir, tt.root)

			assert.Equal(t, tt.want, relPaths(srv.Files()))
		})
	}
}

func TestWatcher_MissingRootDoesNotHideOtherRoots(t *testing.T) {
	t.Parallel()

	dir := t.TempDir()
	writeFile(t, filepath.Join(dir, "a.txt"), "x")
	missing := filepath.Join(t.TempDir(), "gone")

	srv := newRunningServer(t, dir, missing, dir)

	assert.Equal(t, []string{"a.txt"}, relPaths(srv.Files()))
}

func TestWatcher_UnreadableSubdirectoryDoesNotHideOtherFiles(t *testing.T) {
	t.Parallel()
	if runtime.GOOS == "windows" || os.Geteuid() == 0 {
		t.Skip("directory permissions are not enforced on this platform or for root")
	}

	dir := t.TempDir()
	writeFile(t, filepath.Join(dir, "a.txt"), "x")
	locked := filepath.Join(dir, "locked")
	require.NoError(t, os.MkdirAll(locked, 0o755))
	writeFile(t, filepath.Join(locked, "hidden.txt"), "x")
	require.NoError(t, os.Chmod(locked, 0o000))
	// Restore access so TempDir cleanup can remove it.
	t.Cleanup(func() { _ = os.Chmod(locked, 0o755) })

	srv := newRunningServer(t, dir, dir)

	assert.Equal(t, []string{"a.txt"}, relPaths(srv.Files()))
}

// newRunningServer builds a Server, starts its watcher for the lifetime of the
// test, and returns it. baseDir is the directory relative paths are shown
// against.
func newRunningServer(t *testing.T, baseDir string, roots ...string) *server.Server {
	t.Helper()

	srv := server.New(discardLogger())
	w, err := server.NewWatcher(srv, roots, baseDir, discardLogger())
	require.NoError(t, err)

	ctx, cancel := context.WithCancel(context.Background())
	t.Cleanup(cancel)
	go w.Run(ctx)

	srv.AttachRoots(w)

	return srv
}

func getJSON(t *testing.T, srv *server.Server, path string) []byte {
	t.Helper()

	req := newLocalRequest(http.MethodGet, path, nil)
	rec := httptest.NewRecorder()
	srv.Handler(dummySPA(), testPort).ServeHTTP(rec, req)
	require.Equal(t, http.StatusOK, rec.Code)

	return rec.Body.Bytes()
}

func writeFile(t *testing.T, path, content string) {
	t.Helper()
	require.NoError(t, os.WriteFile(path, []byte(content), 0o600))
}

func relPaths(files []server.File) []string {
	out := make([]string, len(files))
	for i, f := range files {
		out[i] = f.RelPath
	}

	return out
}
