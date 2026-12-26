//go:build windows

package cmd

import (
	"path/filepath"
	"strings"
	"syscall"
)

// diskPath returns an absolute path as it is spelled on disk. Windows finds a
// folder whatever case is typed, and under its short name too, but kg tells
// files apart by their path. Symbolic links stay as they are. A part that cannot
// be looked up is kept as typed, and so is a relative path.
func diskPath(path string) string {
	if !filepath.IsAbs(path) {
		return path
	}
	parent := filepath.Dir(path)
	if parent == path {
		return strings.ToUpper(path)
	}

	name := filepath.Base(path)
	if pattern, err := syscall.UTF16PtrFromString(path); err == nil {
		var found syscall.Win32finddata
		if handle, findErr := syscall.FindFirstFile(pattern, &found); findErr == nil {
			_ = syscall.FindClose(handle)
			name = syscall.UTF16ToString(found.FileName[:])
		}
	}

	return filepath.Join(diskPath(parent), name)
}
