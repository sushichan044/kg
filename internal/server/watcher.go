package server

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"sync"
	"time"

	"github.com/fsnotify/fsnotify"
)

// fileChangeDebounce coalesces rapid writes (e.g. an editor saving) into a
// single file-changed notification per file.
const fileChangeDebounce = 200 * time.Millisecond

// rescanDebounce delays a rescan until creates, removes, and renames settle.
// Some editors save by moving the original away and writing a new file. Without
// the delay the catalog would briefly lose that file, and the browser would
// switch to another one.
const rescanDebounce = 200 * time.Millisecond

// maxRescanDelay bounds how long a steady stream of events can postpone a rescan.
const maxRescanDelay = time.Second

// Watcher is the single filesystem watcher. It keeps the Server catalog in sync
// with the roots and emits SSE notifications on change. Directories are watched
// (not individual files), so atomic saves that replace a file are handled by the
// persistent directory watch.
type Watcher struct {
	fsw     *fsnotify.Watcher
	srv     *Server
	roots   []string
	baseDir string
	logger  *slog.Logger

	mu      sync.Mutex
	timers  map[string]*time.Timer
	watched map[string]struct{}
}

// NewWatcher creates a Watcher, performs the initial scan, and begins watching
// the discovered directories. Call Run to process events.
func NewWatcher(srv *Server, roots []string, baseDir string, logger *slog.Logger) (*Watcher, error) {
	fsw, err := fsnotify.NewWatcher()
	if err != nil {
		return nil, fmt.Errorf("create watcher: %w", err)
	}

	w := &Watcher{
		fsw:     fsw,
		srv:     srv,
		roots:   roots,
		baseDir: baseDir,
		logger:  logger,
		timers:  map[string]*time.Timer{},
		watched: map[string]struct{}{},
	}

	w.rescan(context.Background())

	return w, nil
}

// Run processes filesystem events until ctx is cancelled, then stops watching.
func (w *Watcher) Run(ctx context.Context) {
	defer func() {
		if err := w.fsw.Close(); err != nil {
			w.logger.WarnContext(ctx, "close watcher", "error", err)
		}
	}()

	rescanTimer := time.NewTimer(rescanDebounce)
	rescanTimer.Stop()
	defer rescanTimer.Stop()
	// rescanDeadline is zero while no rescan is pending.
	var rescanDeadline time.Time

	for {
		select {
		case <-ctx.Done():
			return
		case <-rescanTimer.C:
			rescanDeadline = time.Time{}
			w.rescan(ctx)
		case err, ok := <-w.fsw.Errors:
			if !ok {
				return
			}
			w.logger.WarnContext(ctx, "watch error", "error", err)
		case ev, ok := <-w.fsw.Events:
			if !ok {
				return
			}
			if w.handleEvent(ev) {
				if rescanDeadline.IsZero() {
					rescanDeadline = time.Now().Add(maxRescanDelay)
				}
				rescanTimer.Reset(min(rescanDebounce, time.Until(rescanDeadline)))
			}
		}
	}
}

// handleEvent schedules content notifications and reports whether the event may
// have changed the catalog or the directory set.
func (w *Watcher) handleEvent(ev fsnotify.Event) bool {
	// Replacing a file with a new one arrives as a create, not as a write.
	if (ev.Op.Has(fsnotify.Write) || ev.Op.Has(fsnotify.Create)) && isTxt(ev.Name) {
		w.scheduleFileChanged(ev.Name)
	}
	if ev.Op.Has(fsnotify.Remove) || ev.Op.Has(fsnotify.Rename) {
		w.forgetWatches(ev.Name)
	}

	return ev.Op.Has(fsnotify.Create) || ev.Op.Has(fsnotify.Remove) || ev.Op.Has(fsnotify.Rename)
}

// AddRoots extends the watched roots and rescans. It lets a second kg invocation
// forward new paths to an already-running server. A path that does not exist is
// logged and ignored so it never reaches the roots exported for a restart.
func (w *Watcher) AddRoots(paths []string) {
	ctx := context.Background()

	w.mu.Lock()
	for _, p := range paths {
		if _, err := os.Stat(p); err != nil {
			w.logger.WarnContext(ctx, "ignore root", "root", p, "error", err)

			continue
		}
		if !slices.Contains(w.roots, p) {
			w.roots = append(w.roots, p)
		}
	}
	w.mu.Unlock()

	w.rescan(ctx)
}

// Include rescans at once, so the catalog has the file at path when it returns. A
// file outside every root, or hidden by a .gitignore, becomes a root of its own.
func (w *Watcher) Include(path string) {
	w.rescan(context.Background())
	if _, ok := w.srv.fileByID(FileID(path)); !ok {
		w.AddRoots([]string{path})
	}
}

// RenameRoot follows a rename of a file that is itself a root.
func (w *Watcher) RenameRoot(from, to string) {
	w.mu.Lock()
	defer w.mu.Unlock()

	if i := slices.Index(w.roots, from); i >= 0 {
		// The slice may be shared with a caller, so it is not changed in place.
		w.roots = slices.Clone(w.roots)
		w.roots[i] = to
	}
}

// Roots returns a snapshot of the watched roots, used when exporting state for a
// restart.
func (w *Watcher) Roots() []string {
	w.mu.Lock()
	defer w.mu.Unlock()

	return slices.Clone(w.roots)
}

// rescan re-discovers files, updates the catalog, reconciles directory watches,
// and notifies clients when the catalog changed. It holds the mutex for its full
// duration so concurrent rescans (event loop vs. AddRoots) do not interleave.
//
// A root that is missing stays in the root list: discover skips it, and it is
// listed again once it reappears and a later rescan or restart picks it up.
func (w *Watcher) rescan(ctx context.Context) {
	w.mu.Lock()
	defer w.mu.Unlock()

	files, dirs := discover(ctx, w.roots, w.baseDir, w.logger)

	changed := w.srv.SetFiles(files)
	w.reconcileWatches(ctx, dirs)

	if changed {
		w.srv.notifyCatalog()
	}
}

func (w *Watcher) reconcileWatches(ctx context.Context, dirs []string) {
	next := make(map[string]struct{}, len(dirs))
	for _, dir := range dirs {
		next[dir] = struct{}{}
		if _, ok := w.watched[dir]; ok {
			continue
		}
		if err := w.fsw.Add(dir); err != nil {
			w.logger.WarnContext(ctx, "add watch", "dir", dir, "error", err)

			continue
		}
		w.watched[dir] = struct{}{}
	}

	for dir := range w.watched {
		if _, ok := next[dir]; ok {
			continue
		}
		// A removed directory is dropped by fsnotify automatically; Remove may
		// return an error for an already-gone path, which is safe to ignore.
		if err := w.fsw.Remove(dir); err != nil && !errors.Is(err, fsnotify.ErrNonExistentWatch) {
			w.logger.WarnContext(ctx, "remove watch", "dir", dir, "error", err)
		}
		delete(w.watched, dir)
	}
}

// forgetWatches drops the watches at and below a path that went away. Another
// directory may take its place before the next rescan, and reconcileWatches only
// adds a watch for a directory that is not recorded as watched.
func (w *Watcher) forgetWatches(path string) {
	w.mu.Lock()
	defer w.mu.Unlock()

	for dir := range w.watched {
		if dir != path && !strings.HasPrefix(dir, path+string(filepath.Separator)) {
			continue
		}
		// fsnotify usually dropped the watch already, so an error is expected.
		_ = w.fsw.Remove(dir)
		delete(w.watched, dir)
	}
}

func (w *Watcher) scheduleFileChanged(absPath string) {
	w.mu.Lock()
	defer w.mu.Unlock()

	if t, ok := w.timers[absPath]; ok {
		t.Stop()
	}

	w.timers[absPath] = time.AfterFunc(fileChangeDebounce, func() {
		w.mu.Lock()
		delete(w.timers, absPath)
		w.mu.Unlock()

		if _, ok := w.srv.fileByID(FileID(absPath)); ok {
			w.srv.notifyFileChanged(FileID(absPath))
		}
	})
}
