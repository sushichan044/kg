// Package server owns filesystem access and watching for kg. It exposes a small
// HTTP interface: listing the watched text files, reading and saving one file,
// and notifying the browser over server-sent events when the catalog or a file
// changes. It is the only filesystem watcher in the application.
package server

import (
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"os"
	"sync"

	"github.com/sushichan044/kg/internal/version"
)

// rootKeeper lets the HTTP layer change the watch roots of the running watcher,
// so a second `kg <path>` invocation can extend an already-running server, and
// a file made or renamed in the browser is in the catalog before the response.
type rootKeeper interface {
	AddRoots(paths []string)
	Include(path string)
	RenameRoot(from, to string)
	Roots() []string
}

// Server holds the watched file catalog and the SSE hub. It is safe for
// concurrent use.
type Server struct {
	mu    sync.RWMutex
	byID  map[string]File
	order []File

	// saveMu serializes changes to files, so two saves based on the same revision
	// cannot both pass the revision check, and a rename waits for a save.
	saveMu sync.Mutex

	hub    *hub
	logger *slog.Logger
	pid    int
	roots  rootKeeper

	shutdownCh   chan struct{}
	restartCh    chan struct{}
	shutdownOnce sync.Once
	restartOnce  sync.Once
}

// New creates a Server with an empty catalog.
func New(logger *slog.Logger) *Server {
	return &Server{
		byID:       map[string]File{},
		hub:        newHub(),
		logger:     logger,
		pid:        os.Getpid(),
		shutdownCh: make(chan struct{}),
		restartCh:  make(chan struct{}),
	}
}

// AttachRoots wires the watcher so the server can extend the watched roots at
// runtime.
func (s *Server) AttachRoots(r rootKeeper) {
	s.roots = r
}

// ShutdownRequested is closed when a client asks the server to stop.
func (s *Server) ShutdownRequested() <-chan struct{} {
	return s.shutdownCh
}

// RestartRequested is closed when a client asks the server to restart.
func (s *Server) RestartRequested() <-chan struct{} {
	return s.restartCh
}

// SetFiles replaces the catalog. It returns true when the set of files changed,
// so callers can decide whether to notify clients.
func (s *Server) SetFiles(files []File) bool {
	s.mu.Lock()
	defer s.mu.Unlock()

	changed := len(files) != len(s.order)
	next := make(map[string]File, len(files))
	for _, f := range files {
		if _, ok := s.byID[f.ID]; !ok {
			changed = true
		}
		next[f.ID] = f
	}

	s.byID = next
	s.order = files

	return changed
}

// Files returns a snapshot of the catalog in display order.
func (s *Server) Files() []File {
	s.mu.RLock()
	defer s.mu.RUnlock()

	out := make([]File, len(s.order))
	copy(out, s.order)

	return out
}

func (s *Server) fileByID(id string) (File, bool) {
	s.mu.RLock()
	defer s.mu.RUnlock()

	f, ok := s.byID[id]

	return f, ok
}

// CloseSubscribers disconnects all SSE clients. Register it with
// [net/http.Server.RegisterOnShutdown] so long-lived SSE handlers return during
// graceful shutdown instead of blocking it.
func (s *Server) CloseSubscribers() {
	s.hub.closeAll()
}

// notifyCatalog tells clients to refetch the file list.
func (s *Server) notifyCatalog() {
	s.hub.broadcast(event{name: eventUpdate, data: "{}"})
}

// notifyFileChanged tells clients to refetch a single file's content.
func (s *Server) notifyFileChanged(id string) {
	s.hub.broadcast(event{name: eventFileChanged, data: fmt.Sprintf(`{"id":%q}`, id)})
}

// Handler builds the HTTP handler. spa serves the embedded frontend for all
// non-API routes. port must be the port the server actually listens on: every
// request must name it in Host (see loopbackGuard).
func (s *Server) Handler(spa http.Handler, port int) http.Handler {
	mux := http.NewServeMux()
	mux.HandleFunc("GET /_/api/files", s.handleListFiles)
	mux.HandleFunc("POST /_/api/files", s.handleCreateFile)
	mux.HandleFunc("POST /_/api/files/{id}/rename", s.handleRenameFile)
	mux.HandleFunc("GET /_/api/files/{id}/content", s.handleFileContent)
	mux.HandleFunc("PUT /_/api/files/{id}/content", s.handleSaveFileContent)
	mux.HandleFunc("GET /_/api/status", s.handleStatus)
	mux.HandleFunc("POST /_/api/roots", s.handleAddRoots)
	mux.HandleFunc("POST /_/api/shutdown", s.handleShutdown)
	mux.HandleFunc("POST /_/api/restart", s.handleRestart)
	mux.HandleFunc("GET /_/events", s.handleSSE)
	mux.Handle("GET /", spa)

	return loopbackGuard(port, mux)
}

func (s *Server) handleAddRoots(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Paths []string `json:"paths"`
	}
	if !readJSON(w, r, &body) {
		return
	}

	if s.roots != nil {
		s.roots.AddRoots(body.Paths)
	}
	w.WriteHeader(http.StatusAccepted)
}

func (s *Server) handleShutdown(w http.ResponseWriter, _ *http.Request) {
	s.shutdownOnce.Do(func() { close(s.shutdownCh) })
	w.WriteHeader(http.StatusAccepted)
}

func (s *Server) handleRestart(w http.ResponseWriter, _ *http.Request) {
	s.restartOnce.Do(func() { close(s.restartCh) })
	w.WriteHeader(http.StatusAccepted)
}

func (s *Server) handleListFiles(w http.ResponseWriter, _ *http.Request) {
	writeJSON(w, s.Files())
}

func (s *Server) handleStatus(w http.ResponseWriter, _ *http.Request) {
	// Roots is always an array in the response, so a client never has to tell
	// "no roots" apart from "unknown roots".
	roots := []string{}
	if s.roots != nil {
		roots = append(roots, s.roots.Roots()...)
	}

	writeJSON(w, statusResponse{
		Version:   version.Get(),
		PID:       s.pid,
		FileCount: len(s.Files()),
		Roots:     roots,
	})
}

// statusResponse describes the daemon itself, not its catalog: the CLI polls it
// while starting or replacing a daemon, so it stays small. The catalog is served
// by /_/api/files.
type statusResponse struct {
	Version   string   `json:"version"`
	PID       int      `json:"pid"`
	FileCount int      `json:"file_count"`
	Roots     []string `json:"roots"`
}

// readJSON decodes the request body into v. It answers the request and returns
// false when the body is unusable.
func readJSON(w http.ResponseWriter, r *http.Request, v any) bool {
	r.Body = http.MaxBytesReader(w, r.Body, maxRequestBodyBytes)
	if err := json.NewDecoder(r.Body).Decode(v); err != nil {
		if _, ok := errors.AsType[*http.MaxBytesError](err); ok {
			http.Error(w, "request body too large", http.StatusRequestEntityTooLarge)

			return false
		}
		http.Error(w, "invalid request body", http.StatusBadRequest)

		return false
	}

	return true
}

func writeJSON(w http.ResponseWriter, v any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	if err := json.NewEncoder(w).Encode(v); err != nil {
		http.Error(w, "encode failed", http.StatusInternalServerError)
	}
}
