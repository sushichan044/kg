package server_test

import (
	"io"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"runtime"
	"strings"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"github.com/sushichan044/kg/internal/server"
)

func TestHandler_FileContentOmitsRevisionWhenNotUTF8(t *testing.T) {
	t.Parallel()

	path := filepath.Join(t.TempDir(), "a.txt")
	writeFile(t, path, "\x82\xa0") // "あ" in Shift_JIS
	srv := newRunningServer(t, filepath.Dir(path), path)

	rec := getContent(srv, path)

	assert.Equal(t, http.StatusOK, rec.Code)
	assert.Empty(t, rec.Header().Get("ETag"))
}

func TestHandler_SaveFileContentReplacesText(t *testing.T) {
	t.Parallel()

	path := filepath.Join(t.TempDir(), "a.txt")
	writeFile(t, path, "一行目\n")
	srv := newRunningServer(t, filepath.Dir(path), path)

	rec := putContent(srv, path, getContent(srv, path).Header().Get("ETag"), "書き直した\n")

	assert.Equal(t, http.StatusNoContent, rec.Code)
	assert.Equal(t, "書き直した\n", readFile(t, path))
	assert.Equal(t, getContent(srv, path).Header().Get("ETag"), rec.Header().Get("ETag"))
	assert.Equal(t, []string{"a.txt"}, dirNames(t, filepath.Dir(path)))
}

func TestHandler_SaveFileContentKeepsFormat(t *testing.T) {
	t.Parallel()

	tests := []struct {
		name     string
		current  string
		text     string
		expected string
	}{
		{name: "LF", current: "a\nb", text: "a\nc\n", expected: "a\nc\n"},
		{name: "CRLF", current: "a\r\nb", text: "a\nc\n", expected: "a\r\nc\r\n"},
		{name: "CR", current: "a\rb", text: "a\nc\n", expected: "a\rc\r"},
		{name: "mostly CRLF", current: "a\r\nb\r\nc\nd", text: "a\nb", expected: "a\r\nb"},
		{name: "no line ending yet", current: "a", text: "a\nb", expected: "a\nb"},
		{name: "text sent with CRLF", current: "a\r\nb", text: "a\r\nc", expected: "a\r\nc"},
		{name: "byte order mark", current: "\ufeffa\n", text: "b\n", expected: "\ufeffb\n"},
		{name: "emptied", current: "a\n", text: "", expected: ""},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			t.Parallel()

			path := filepath.Join(t.TempDir(), "a.txt")
			writeFile(t, path, tt.current)
			srv := newRunningServer(t, filepath.Dir(path), path)

			rec := putContent(srv, path, getContent(srv, path).Header().Get("ETag"), tt.text)

			require.Equal(t, http.StatusNoContent, rec.Code)
			assert.Equal(t, tt.expected, readFile(t, path))
		})
	}
}

func TestHandler_SaveFileContentRefusesWithoutWriting(t *testing.T) {
	t.Parallel()

	const current = "外部で書いた\n"

	tests := []struct {
		name     string
		revision string
		body     io.Reader
		expected int
	}{
		{
			name:     "changed since it was read",
			revision: `"stale"`,
			body:     strings.NewReader("画面で書いた"),
			expected: http.StatusPreconditionFailed,
		},
		{
			name:     "no revision",
			body:     strings.NewReader("画面で書いた"),
			expected: http.StatusPreconditionRequired,
		},
		{
			name:     "body is not UTF-8",
			revision: `"any"`,
			body:     strings.NewReader("\x82\xa0"),
			expected: http.StatusBadRequest,
		},
		{
			name:     "body is too large",
			revision: `"any"`,
			body:     strings.NewReader(strings.Repeat("a", 32<<20+1)),
			expected: http.StatusRequestEntityTooLarge,
		},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			t.Parallel()

			path := filepath.Join(t.TempDir(), "a.txt")
			writeFile(t, path, current)
			srv := newRunningServer(t, filepath.Dir(path), path)
			req := newLocalRequest(http.MethodPut, contentURL(path), tt.body)
			if tt.revision != "" {
				req.Header.Set("If-Match", tt.revision)
			}
			rec := httptest.NewRecorder()

			srv.Handler(dummySPA(), testPort).ServeHTTP(rec, req)

			assert.Equal(t, tt.expected, rec.Code)
			assert.Equal(t, current, readFile(t, path))
			assert.Equal(t, []string{"a.txt"}, dirNames(t, filepath.Dir(path)))
		})
	}
}

func TestHandler_SaveFileContentRefusesStaleRevisionAfterExternalEdit(t *testing.T) {
	t.Parallel()

	path := filepath.Join(t.TempDir(), "a.txt")
	writeFile(t, path, "もとの文")
	srv := newRunningServer(t, filepath.Dir(path), path)
	revision := getContent(srv, path).Header().Get("ETag")

	writeFile(t, path, "外部で書いた")
	rec := putContent(srv, path, revision, "画面で書いた")

	assert.Equal(t, http.StatusPreconditionFailed, rec.Code)
	assert.Equal(t, "外部で書いた", readFile(t, path))
}

func TestHandler_SaveFileContentUnavailableFile(t *testing.T) {
	t.Parallel()

	t.Run("unknown ID", func(t *testing.T) {
		t.Parallel()

		srv := server.New(discardLogger())

		rec := putContent(srv, "/unknown.txt", `"any"`, "a")

		assert.Equal(t, http.StatusNotFound, rec.Code)
	})

	t.Run("deleted before the catalog noticed", func(t *testing.T) {
		t.Parallel()

		path := filepath.Join(t.TempDir(), "a.txt")
		writeFile(t, path, "a")
		srv := server.New(discardLogger())
		srv.SetFiles([]server.File{{ID: server.FileID(path), AbsPath: path, RelPath: "a.txt"}})
		revision := getContent(srv, path).Header().Get("ETag")
		require.NoError(t, os.Remove(path))

		rec := putContent(srv, path, revision, "b")

		assert.Equal(t, http.StatusNotFound, rec.Code)
		assert.NoFileExists(t, path)
	})
}

func TestHandler_SaveFileContentKeepsFileIdentity(t *testing.T) {
	t.Parallel()
	if runtime.GOOS == "windows" {
		t.Skip("symbolic links and permission bits need a Unix filesystem")
	}

	dir := t.TempDir()
	original := filepath.Join(t.TempDir(), "original.txt")
	writeFile(t, original, "a")
	require.NoError(t, os.Chmod(original, 0o640))
	link := filepath.Join(dir, "link.txt")
	require.NoError(t, os.Symlink(original, link))
	srv := newRunningServer(t, dir, dir)

	rec := putContent(srv, link, getContent(srv, link).Header().Get("ETag"), "b")

	require.Equal(t, http.StatusNoContent, rec.Code)
	assert.Equal(t, "b", readFile(t, original))
	linkInfo, err := os.Lstat(link)
	require.NoError(t, err)
	assert.Equal(t, os.ModeSymlink, linkInfo.Mode().Type())
	originalInfo, err := os.Stat(original)
	require.NoError(t, err)
	assert.Equal(t, os.FileMode(0o640), originalInfo.Mode().Perm())
}

func contentURL(path string) string {
	return "/_/api/files/" + server.FileID(path) + "/content"
}

func getContent(srv *server.Server, path string) *httptest.ResponseRecorder {
	rec := httptest.NewRecorder()
	srv.Handler(dummySPA(), testPort).ServeHTTP(rec, newLocalRequest(http.MethodGet, contentURL(path), nil))

	return rec
}

func putContent(srv *server.Server, path, revision, text string) *httptest.ResponseRecorder {
	req := newLocalRequest(http.MethodPut, contentURL(path), strings.NewReader(text))
	req.Header.Set("If-Match", revision)
	rec := httptest.NewRecorder()
	srv.Handler(dummySPA(), testPort).ServeHTTP(rec, req)

	return rec
}

func readFile(t *testing.T, path string) string {
	t.Helper()

	content, err := os.ReadFile(path)
	require.NoError(t, err)

	return string(content)
}

func dirNames(t *testing.T, dir string) []string {
	t.Helper()

	entries, err := os.ReadDir(dir)
	require.NoError(t, err)
	names := make([]string, 0, len(entries))
	for _, entry := range entries {
		names = append(names, entry.Name())
	}

	return names
}
