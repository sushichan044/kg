//go:build !windows

package server

import "github.com/fsnotify/fsnotify"

// dirWatcher reports changes to the entries of each added directory.
type dirWatcher = fsnotify.Watcher

func newDirWatcher() (*dirWatcher, error) {
	return fsnotify.NewWatcher()
}
