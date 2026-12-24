package server

import (
	"errors"
	"fmt"
	"io/fs"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"unicode"
)

// newFileMode is the mode of a file made in the browser, before umask.
const newFileMode = 0o644

// errInvalidName reports a name that is not a plain file name.
var errInvalidName = errors.New("invalid file name")

// handleCreateFile makes an empty manuscript in the folder of the file named by
// beside, or in the first root when beside is empty, and responds with its
// catalog entry. An existing file is never replaced.
func (s *Server) handleCreateFile(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Name   string `json:"name"`
		Beside string `json:"beside"`
	}
	if !readJSON(w, r, &body) {
		return
	}

	dir, ok := s.folderFor(body.Beside)
	if !ok {
		http.Error(w, "folder not found", http.StatusNotFound)

		return
	}

	path, err := createEmpty(dir, body.Name)
	if err != nil {
		s.respondNameError(w, r, err)

		return
	}

	s.respondIncluded(w, r, path)
}

// handleRenameFile renames a manuscript within its folder and responds with its
// new catalog entry. The ID changes with the path.
func (s *Server) handleRenameFile(w http.ResponseWriter, r *http.Request) {
	f, ok := s.fileByID(r.PathValue("id"))
	if !ok {
		http.Error(w, "file not found", http.StatusNotFound)

		return
	}

	var body struct {
		Name string `json:"name"`
	}
	if !readJSON(w, r, &body) {
		return
	}

	s.saveMu.Lock()
	path, err := renameWithin(f.AbsPath, body.Name)
	s.saveMu.Unlock()
	if err != nil {
		s.respondNameError(w, r, err)

		return
	}

	s.roots.RenameRoot(f.AbsPath, path)
	s.respondIncluded(w, r, path)
}

// respondIncluded brings the file at path into the catalog and responds with its
// entry.
func (s *Server) respondIncluded(w http.ResponseWriter, r *http.Request, path string) {
	s.roots.Include(path)
	f, ok := s.fileByID(FileID(path))
	if !ok {
		s.logger.WarnContext(r.Context(), "changed file is not in the catalog", "path", path)
		http.Error(w, "change failed", http.StatusInternalServerError)

		return
	}
	writeJSON(w, f)
}

func (s *Server) respondNameError(w http.ResponseWriter, r *http.Request, err error) {
	switch {
	case errors.Is(err, errInvalidName):
		http.Error(w, err.Error(), http.StatusBadRequest)
	case errors.Is(err, fs.ErrExist):
		http.Error(w, "file already exists", http.StatusConflict)
	case errors.Is(err, fs.ErrNotExist):
		http.Error(w, "file not found", http.StatusNotFound)
	default:
		s.logger.WarnContext(r.Context(), "change catalog", "error", err)
		http.Error(w, "change failed", http.StatusInternalServerError)
	}
}

func (s *Server) folderFor(beside string) (string, bool) {
	if beside != "" {
		f, ok := s.fileByID(beside)

		return filepath.Dir(f.AbsPath), ok
	}

	roots := s.roots.Roots()
	if len(roots) == 0 {
		return "", false
	}
	if isTxt(roots[0]) {
		return filepath.Dir(roots[0]), true
	}

	return roots[0], true
}

func createEmpty(dir, name string) (string, error) {
	name, err := manuscriptName(name)
	if err != nil {
		return "", err
	}

	path := filepath.Join(dir, name)
	file, err := os.OpenFile(path, os.O_CREATE|os.O_EXCL|os.O_WRONLY, newFileMode)
	if err != nil {
		return "", fmt.Errorf("create file: %w", err)
	}
	if err = file.Close(); err != nil {
		return "", fmt.Errorf("close new file: %w", err)
	}

	return path, nil
}

func renameWithin(path, name string) (string, error) {
	name, err := manuscriptName(name)
	if err != nil {
		return "", err
	}

	current, err := os.Lstat(path)
	if err != nil {
		return "", fmt.Errorf("stat file: %w", err)
	}

	target := filepath.Join(filepath.Dir(path), name)
	// On a case-insensitive filesystem, a change of case finds the file itself.
	existing, err := os.Lstat(target)
	if err == nil && !os.SameFile(current, existing) {
		return "", fs.ErrExist
	}
	if err != nil && !errors.Is(err, fs.ErrNotExist) {
		return "", fmt.Errorf("stat target: %w", err)
	}

	if err = os.Rename(path, target); err != nil {
		return "", fmt.Errorf("rename file: %w", err)
	}

	return target, nil
}

// forbiddenNameChars are the characters Windows does not allow in a file name.
// They are refused everywhere, so a manuscript can move between machines. With a
// colon, Windows would even report success and hide the text in an alternate data
// stream of another file.
const forbiddenNameChars = `/\:*?"<>|`

// manuscriptName checks a name typed by the writer and adds .txt when it is
// missing. Names starting with a dot are refused, since they would be hidden.
func manuscriptName(name string) (string, error) {
	name = strings.TrimSpace(name)
	if isTxt(name) {
		name = strings.TrimSpace(name[:len(name)-len(txtExt)])
	}
	if name == "" || strings.HasPrefix(name, ".") ||
		strings.ContainsAny(name, forbiddenNameChars) || strings.ContainsFunc(name, unicode.IsControl) {
		return "", errInvalidName
	}

	return name + txtExt, nil
}
