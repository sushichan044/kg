//go:build windows

package server

import (
	"errors"
	"fmt"
	"maps"
	"os"
	"path/filepath"
	"runtime"
	"slices"
	"sync"
	"unsafe"

	"github.com/fsnotify/fsnotify"
	"golang.org/x/sys/windows"
)

// watchBufferSize is the most that Windows reports at once for a network folder.
const watchBufferSize = 64 << 10

var errWatcherClosed = errors.New("watcher is closed")

// dirWatcher reports changes to the entries of each added directory, like
// [fsnotify.Watcher].
//
// Windows refuses to rename a folder while anything inside it is open, and a
// watch keeps its folder open. fsnotify opens every added directory, so the
// writer could not rename folders while kg runs. dirWatcher opens only the
// topmost added directories and has Windows report what happens below them.
type dirWatcher struct {
	Events chan fsnotify.Event
	Errors chan error

	done    chan struct{}
	running sync.WaitGroup

	mu     sync.Mutex
	closed bool
	// added holds the directories whose entries are reported.
	added map[string]struct{}
	// trees holds the open directories by path.
	trees map[string]*watchedTree
}

func newDirWatcher() (*dirWatcher, error) {
	return &dirWatcher{
		Events: make(chan fsnotify.Event),
		Errors: make(chan error),
		done:   make(chan struct{}),
		added:  map[string]struct{}{},
		trees:  map[string]*watchedTree{},
	}, nil
}

// Add starts reporting changes to the entries of dir.
func (w *dirWatcher) Add(dir string) error {
	dir = filepath.Clean(dir)
	w.mu.Lock()
	defer w.mu.Unlock()

	if w.closed {
		return errWatcherClosed
	}
	w.added[dir] = struct{}{}

	top := w.topmost(dir)
	recursive := top != dir
	// Adding dir may have connected trees below it, which top now covers.
	var covered []string
	for path := range w.trees {
		if path != top && w.topmost(path) == top {
			covered = append(covered, path)
			recursive = true
		}
	}

	current := w.trees[top]
	if current == nil || (recursive && !current.recursive) {
		tree, err := w.watch(top, recursive)
		if err != nil {
			delete(w.added, dir)

			return err
		}
		if current != nil {
			current.requestStop()
		}
		w.trees[top] = tree
	}
	for _, path := range covered {
		w.drop(path)
	}

	return nil
}

// Remove stops reporting changes to the entries of dir. A directory that was
// never added is ignored.
func (w *dirWatcher) Remove(dir string) error {
	dir = filepath.Clean(dir)
	w.mu.Lock()
	defer w.mu.Unlock()

	delete(w.added, dir)
	for path := range w.trees {
		if !w.needs(path) {
			w.drop(path)
		}
	}

	return nil
}

// Close stops all watches and waits until their directories are closed.
func (w *dirWatcher) Close() error {
	w.mu.Lock()
	if w.closed {
		w.mu.Unlock()

		return nil
	}
	w.closed = true
	close(w.done)
	for path := range w.trees {
		w.drop(path)
	}
	w.mu.Unlock()

	w.running.Wait()

	return nil
}

// topmost climbs from dir as long as the parent is added too.
func (w *dirWatcher) topmost(dir string) string {
	for {
		parent := filepath.Dir(dir)
		if _, ok := w.added[parent]; !ok || parent == dir {
			return dir
		}
		dir = parent
	}
}

// needs reports whether an added directory is at or below path.
func (w *dirWatcher) needs(path string) bool {
	for dir := range maps.Keys(w.added) {
		if _, ok := relativeInside(path, dir); ok {
			return true
		}
	}

	return false
}

func (w *dirWatcher) drop(path string) {
	w.trees[path].requestStop()
	delete(w.trees, path)
}

func (w *dirWatcher) isAdded(dir string) bool {
	w.mu.Lock()
	defer w.mu.Unlock()

	_, ok := w.added[dir]

	return ok
}

func (w *dirWatcher) sendEvent(name string, op fsnotify.Op) {
	select {
	case w.Events <- fsnotify.Event{Name: name, Op: op}:
	case <-w.done:
	}
}

func (w *dirWatcher) sendError(err error) {
	select {
	case w.Errors <- err:
	case <-w.done:
	}
}

// watch opens path and starts reporting its changes. It returns once Windows
// records them, so nothing that happens afterwards is missed.
func (w *dirWatcher) watch(path string, recursive bool) (*watchedTree, error) {
	tree, err := openTree(path, recursive)
	if err != nil {
		return nil, err
	}

	started := make(chan error, 1)
	w.running.Go(func() {
		defer tree.close()
		// Windows cancels a pending read when the thread that began it exits.
		runtime.LockOSThread()
		defer runtime.UnlockOSThread()

		startErr := tree.read()
		started <- startErr
		if startErr == nil {
			w.report(tree)
		}
	})
	if err = <-started; err != nil {
		return nil, err
	}

	return tree, nil
}

// report sends the changes of tree until it is stopped or its directory goes
// away.
func (w *dirWatcher) report(tree *watchedTree) {
	for {
		stopping := tree.wait()
		size, err := tree.result()
		if err == nil {
			w.sendChanges(tree, size)
		}
		if stopping {
			return
		}
		if err == nil {
			err = tree.read()
		}
		if err != nil {
			w.forget(tree)
			// This is how Windows reports that the directory was deleted.
			if !errors.Is(err, windows.ERROR_ACCESS_DENIED) {
				w.sendError(fmt.Errorf("watch %s: %w", tree.path, err))
			}
			w.sendEvent(tree.path, fsnotify.Remove)

			return
		}
	}
}

// forget lets a later Add open the path of a tree that failed.
func (w *dirWatcher) forget(tree *watchedTree) {
	w.mu.Lock()
	defer w.mu.Unlock()

	if w.trees[tree.path] == tree {
		delete(w.trees, tree.path)
	}
}

func (w *dirWatcher) sendChanges(tree *watchedTree, size uint32) {
	if size == 0 {
		w.sendError(fsnotify.ErrEventOverflow)
		w.sendPossibleChanges(tree)

		return
	}

	for _, change := range tree.changes() {
		if w.isAdded(filepath.Dir(change.Name)) {
			w.sendEvent(change.Name, change.Op)
		}
	}
}

// sendPossibleChanges makes up for changes that did not fit in the buffer. An
// ignored folder in the tree can cause that too, such as one full of build output.
func (w *dirWatcher) sendPossibleChanges(tree *watchedTree) {
	w.mu.Lock()
	dirs := slices.Collect(maps.Keys(w.added))
	w.mu.Unlock()

	for _, dir := range dirs {
		if _, ok := relativeInside(tree.path, dir); !ok {
			continue
		}
		// A folder that cannot be read is gone, which the next scan notices.
		entries, _ := os.ReadDir(dir)
		for _, entry := range entries {
			w.sendEvent(filepath.Join(dir, entry.Name()), fsnotify.Write)
		}
	}
	// A create has the catalog scanned again.
	w.sendEvent(tree.path, fsnotify.Create)
}

// watchedTree is an open directory with a pending read of its changes.
//
// Windows writes to overlapped and buf while a read is pending. They live in the
// struct, which is on the heap, so they never move.
type watchedTree struct {
	path      string
	recursive bool

	dir        windows.Handle
	stop       windows.Handle
	overlapped windows.Overlapped
	buf        []byte
}

func openTree(path string, recursive bool) (*watchedTree, error) {
	name, err := windows.UTF16PtrFromString(path)
	if err != nil {
		return nil, fmt.Errorf("encode path: %w", err)
	}
	dir, err := windows.CreateFile(
		name,
		windows.FILE_LIST_DIRECTORY,
		windows.FILE_SHARE_READ|windows.FILE_SHARE_WRITE|windows.FILE_SHARE_DELETE,
		nil,
		windows.OPEN_EXISTING,
		windows.FILE_FLAG_BACKUP_SEMANTICS|windows.FILE_FLAG_OVERLAPPED,
		0,
	)
	if err != nil {
		return nil, fmt.Errorf("open directory: %w", err)
	}

	stop, stopErr := windows.CreateEvent(nil, 1, 0, nil)
	changed, changedErr := windows.CreateEvent(nil, 1, 0, nil)
	tree := &watchedTree{
		path:       path,
		recursive:  recursive,
		dir:        dir,
		stop:       stop,
		overlapped: windows.Overlapped{HEvent: changed},
		buf:        make([]byte, watchBufferSize),
	}
	if err = errors.Join(stopErr, changedErr); err != nil {
		tree.close()

		return nil, fmt.Errorf("create event: %w", err)
	}

	return tree, nil
}

// close releases the handles. No read may be pending.
func (t *watchedTree) close() {
	for _, handle := range []windows.Handle{t.dir, t.stop, t.overlapped.HEvent} {
		if handle != 0 {
			_ = windows.CloseHandle(handle)
		}
	}
}

func (t *watchedTree) requestStop() {
	_ = windows.SetEvent(t.stop)
}

func (t *watchedTree) read() error {
	err := windows.ReadDirectoryChanges(
		t.dir,
		&t.buf[0],
		watchBufferSize,
		t.recursive,
		windows.FILE_NOTIFY_CHANGE_FILE_NAME|windows.FILE_NOTIFY_CHANGE_DIR_NAME|
			windows.FILE_NOTIFY_CHANGE_LAST_WRITE,
		nil,
		&t.overlapped,
		0,
	)
	if err != nil {
		return fmt.Errorf("read directory changes: %w", err)
	}

	return nil
}

// wait blocks until the pending read is done or a stop was requested, and
// reports which. A stop cancels the read.
func (t *watchedTree) wait() bool {
	event, err := windows.WaitForMultipleObjects(
		[]windows.Handle{t.stop, t.overlapped.HEvent}, false, windows.INFINITE,
	)
	if err == nil && event != windows.WAIT_OBJECT_0 {
		return false
	}
	_ = windows.CancelIoEx(t.dir, &t.overlapped)

	return true
}

// result ends the pending read and returns the number of bytes in buf.
func (t *watchedTree) result() (uint32, error) {
	var size uint32
	if err := windows.GetOverlappedResult(t.dir, &t.overlapped, &size, true); err != nil {
		return 0, fmt.Errorf("get directory changes: %w", err)
	}

	return size, nil
}

// changes decodes the FILE_NOTIFY_INFORMATION records in buf.
func (t *watchedTree) changes() []fsnotify.Event {
	var events []fsnotify.Event
	for offset := uint32(0); ; {
		record := (*windows.FileNotifyInformation)(unsafe.Pointer(&t.buf[offset]))
		name := windows.UTF16ToString(
			unsafe.Slice(&record.FileName, record.FileNameLength/uint32(unsafe.Sizeof(record.FileName))),
		)
		if op := changeOp(record.Action); op != 0 {
			events = append(events, fsnotify.Event{Name: filepath.Join(t.path, name), Op: op})
		}
		if record.NextEntryOffset == 0 {
			return events
		}
		offset += record.NextEntryOffset
	}
}

func changeOp(action uint32) fsnotify.Op {
	switch action {
	case windows.FILE_ACTION_ADDED, windows.FILE_ACTION_RENAMED_NEW_NAME:
		return fsnotify.Create
	case windows.FILE_ACTION_REMOVED:
		return fsnotify.Remove
	case windows.FILE_ACTION_MODIFIED:
		return fsnotify.Write
	case windows.FILE_ACTION_RENAMED_OLD_NAME:
		return fsnotify.Rename
	default:
		return 0
	}
}
