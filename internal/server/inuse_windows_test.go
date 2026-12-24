package server_test

import (
	"net/http"
	"os"
	"path/filepath"
	"testing"
	"time"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestHandler_SaveFileContentWaitsForAnotherProgram(t *testing.T) {
	t.Parallel()

	dir := t.TempDir()
	path := filepath.Join(dir, "a.txt")
	writeFile(t, path, "a")
	srv := newRunningServer(t, dir, dir)
	revision := getContent(srv, path).Header().Get("ETag")
	other, err := os.Open(path)
	require.NoError(t, err)
	time.AfterFunc(300*time.Millisecond, func() { _ = other.Close() })

	rec := putContent(srv, path, revision, "b")

	assert.Equal(t, http.StatusNoContent, rec.Code)
	assert.Equal(t, "b", readFile(t, path))
	assert.Equal(t, []string{"a.txt"}, dirNames(t, dir))
}

func TestHandler_SaveFileContentReportsFileInUse(t *testing.T) {
	t.Parallel()

	dir := t.TempDir()
	path := filepath.Join(dir, "a.txt")
	writeFile(t, path, "a")
	srv := newRunningServer(t, dir, dir)
	revision := getContent(srv, path).Header().Get("ETag")
	other, err := os.Open(path)
	require.NoError(t, err)
	t.Cleanup(func() { _ = other.Close() })

	rec := putContent(srv, path, revision, "b")

	assert.Equal(t, http.StatusLocked, rec.Code)
	assert.Equal(t, "a", readFile(t, path))
	assert.Equal(t, []string{"a.txt"}, dirNames(t, dir))
}

func TestHandler_SaveFileContentDoesNotCallReadOnlyFileInUse(t *testing.T) {
	t.Parallel()

	dir := t.TempDir()
	path := filepath.Join(dir, "a.txt")
	writeFile(t, path, "a")
	srv := newRunningServer(t, dir, dir)
	revision := getContent(srv, path).Header().Get("ETag")
	require.NoError(t, os.Chmod(path, 0o400))

	rec := putContent(srv, path, revision, "b")

	assert.Equal(t, http.StatusInternalServerError, rec.Code)
	assert.Equal(t, "a", readFile(t, path))
}
