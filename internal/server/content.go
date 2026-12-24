package server

import (
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"fmt"
	"io"
	"io/fs"
	"net/http"
	"os"
	"path/filepath"
	"time"
	"unicode/utf8"
)

// maxContentBytes caps a saved manuscript. A novel of a million characters is
// about 3 MB in UTF-8.
const maxContentBytes = 32 << 20

// A file that another program has open is tried again for a while, since virus
// scanners and sync clients usually let go of it within moments.
const (
	saveRetryInterval = 100 * time.Millisecond
	saveRetryLimit    = time.Second
)

const utf8BOM = "\ufeff"

// errContentChanged reports that a file no longer has the revision a save was
// based on.
var errContentChanged = errors.New("file changed since it was read")

// errNotUTF8 reports a file that cannot be saved without corrupting it: the
// browser only ever sees its content decoded as UTF-8.
var errNotUTF8 = errors.New("file is not UTF-8")

// errFileInUse reports a file that cannot be replaced while another program has
// it open. Only Windows refuses that.
var errFileInUse = errors.New("file is in use by another program")

// handleFileContent serves a file as it is on disk. The ETag names the revision
// a later save must be based on. A file that is not UTF-8 has no ETag and cannot
// be saved.
func (s *Server) handleFileContent(w http.ResponseWriter, r *http.Request) {
	f, ok := s.fileByID(r.PathValue("id"))
	if !ok {
		http.Error(w, "file not found", http.StatusNotFound)

		return
	}

	content, err := os.ReadFile(f.AbsPath)
	if err != nil {
		s.logger.WarnContext(r.Context(), "read file", "path", f.AbsPath, "error", err)
		http.Error(w, "read failed", http.StatusInternalServerError)

		return
	}

	w.Header().Set("Content-Type", "text/plain; charset=utf-8")
	w.Header().Set("Cache-Control", "no-store")
	if utf8.Valid(content) {
		w.Header().Set("ETag", contentRevision(content))
	}
	if _, writeErr := w.Write(content); writeErr != nil {
		s.logger.WarnContext(r.Context(), "write response", "path", f.AbsPath, "error", writeErr)
	}
}

// handleSaveFileContent replaces a file's text. If-Match must carry the ETag of
// the content the edit started from; when the file has changed since, nothing is
// written and the response is 412. It is 423 when another program keeps the file
// open.
func (s *Server) handleSaveFileContent(w http.ResponseWriter, r *http.Request) {
	f, ok := s.fileByID(r.PathValue("id"))
	if !ok {
		http.Error(w, "file not found", http.StatusNotFound)

		return
	}

	base := r.Header.Get("If-Match")
	if base == "" {
		http.Error(w, "If-Match is required", http.StatusPreconditionRequired)

		return
	}

	text, err := io.ReadAll(http.MaxBytesReader(w, r.Body, maxContentBytes))
	if err != nil {
		if _, tooLarge := errors.AsType[*http.MaxBytesError](err); tooLarge {
			http.Error(w, "content too large", http.StatusRequestEntityTooLarge)

			return
		}
		http.Error(w, "read body failed", http.StatusBadRequest)

		return
	}
	if !utf8.Valid(text) {
		http.Error(w, "content must be UTF-8", http.StatusBadRequest)

		return
	}

	revision, err := s.saveWhenFree(r.Context(), f.AbsPath, base, text)

	switch {
	case err == nil:
		w.Header().Set("ETag", revision)
		w.WriteHeader(http.StatusNoContent)
	case errors.Is(err, errContentChanged):
		http.Error(w, err.Error(), http.StatusPreconditionFailed)
	case errors.Is(err, errNotUTF8):
		http.Error(w, err.Error(), http.StatusUnprocessableEntity)
	case errors.Is(err, errFileInUse):
		http.Error(w, errFileInUse.Error(), http.StatusLocked)
	case errors.Is(err, fs.ErrNotExist):
		http.Error(w, "file not found", http.StatusNotFound)
	default:
		s.logger.WarnContext(r.Context(), "save file", "path", f.AbsPath, "error", err)
		http.Error(w, "save failed", http.StatusInternalServerError)
	}
}

// saveWhenFree saves like saveContent, and tries again while another program has
// the file open. Every attempt checks the revision anew.
func (s *Server) saveWhenFree(ctx context.Context, path, base string, text []byte) (string, error) {
	deadline := time.Now().Add(saveRetryLimit)
	for {
		s.saveMu.Lock()
		revision, err := saveContent(path, base, text)
		s.saveMu.Unlock()
		if !errors.Is(err, errFileInUse) || time.Now().After(deadline) {
			return revision, err
		}

		select {
		case <-ctx.Done():
			return "", err
		case <-time.After(saveRetryInterval):
		}
	}
}

// contentRevision identifies file content, formatted as a strong ETag.
func contentRevision(content []byte) string {
	sum := sha256.Sum256(content)

	return `"` + hex.EncodeToString(sum[:]) + `"`
}

// saveContent writes text to path if the file still has the revision base, and
// returns the new revision. The file keeps its byte order mark and line endings.
//
// The text goes to a temporary file that then replaces the original, so a crash
// or a full disk never leaves a truncated manuscript.
func saveContent(path, base string, text []byte) (string, error) {
	// Replacing a symbolic link would detach it from the file it points to.
	target, err := filepath.EvalSymlinks(path)
	if err != nil {
		return "", fmt.Errorf("resolve path: %w", err)
	}

	current, err := readRevision(target, base)
	if err != nil {
		return "", err
	}
	if !utf8.Valid(current) {
		return "", errNotUTF8
	}

	next := matchFormat(current, text)
	if bytes.Equal(next, current) {
		return base, nil
	}

	tmp, err := writeTemp(target, next)
	if err != nil {
		return "", err
	}
	// After a successful rename there is nothing left to remove.
	defer func() { _ = os.Remove(tmp) }()

	// Writing takes a while, so check again right before replacing the file.
	if _, err = readRevision(target, base); err != nil {
		return "", err
	}
	if err = os.Rename(tmp, target); err != nil {
		if inUse(target, err) {
			return "", fmt.Errorf("replace file: %w: %w", errFileInUse, err)
		}

		return "", fmt.Errorf("replace file: %w", err)
	}

	return contentRevision(next), nil
}

func readRevision(path, revision string) ([]byte, error) {
	content, err := os.ReadFile(path)
	if err != nil {
		if inUse(path, err) {
			return nil, fmt.Errorf("read file: %w: %w", errFileInUse, err)
		}

		return nil, fmt.Errorf("read file: %w", err)
	}
	if contentRevision(content) != revision {
		return nil, errContentChanged
	}

	return content, nil
}

// writeTemp writes content next to target with the same permissions and returns
// the path. The name does not end in .txt, so the file never enters the catalog.
func writeTemp(target string, content []byte) (string, error) {
	info, err := os.Stat(target)
	if err != nil {
		return "", fmt.Errorf("stat file: %w", err)
	}

	tmp, err := os.CreateTemp(filepath.Dir(target), ".kg-save-*.tmp")
	if err != nil {
		return "", fmt.Errorf("create temporary file: %w", err)
	}

	_, err = tmp.Write(content)
	if err == nil {
		err = tmp.Chmod(info.Mode().Perm())
	}
	if err == nil {
		err = tmp.Sync()
	}
	if err = errors.Join(err, tmp.Close()); err != nil {
		_ = os.Remove(tmp.Name())

		return "", fmt.Errorf("write temporary file: %w", err)
	}

	return tmp.Name(), nil
}

// matchFormat gives text the byte order mark and line endings of current. A file
// with mixed line endings gets the one it uses most.
func matchFormat(current, text []byte) []byte {
	text = bytes.TrimPrefix(text, []byte(utf8BOM))
	text = bytes.ReplaceAll(text, []byte("\r\n"), []byte("\n"))
	text = bytes.ReplaceAll(text, []byte("\r"), []byte("\n"))

	if ending := lineEnding(current); ending != "\n" {
		text = bytes.ReplaceAll(text, []byte("\n"), []byte(ending))
	}
	if bytes.HasPrefix(current, []byte(utf8BOM)) {
		text = append([]byte(utf8BOM), text...)
	}

	return text
}

func lineEnding(content []byte) string {
	crlf := bytes.Count(content, []byte("\r\n"))
	lf := bytes.Count(content, []byte("\n")) - crlf
	cr := bytes.Count(content, []byte("\r")) - crlf

	switch {
	case crlf > lf && crlf >= cr:
		return "\r\n"
	case cr > lf:
		return "\r"
	default:
		return "\n"
	}
}
