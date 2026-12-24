//go:build windows

package server

import (
	"errors"
	"os"
	"syscall"
)

// errSharingViolation is ERROR_SHARING_VIOLATION, which package syscall lacks.
const errSharingViolation syscall.Errno = 32

// ownerWrite is the permission bit that is missing on a read-only file.
const ownerWrite = 0o200

// inUse reports whether err means that another program has the file at path open.
// Windows also answers "access denied" when an open file would be replaced, the
// same as for a read-only file, which waiting does not help.
func inUse(path string, err error) bool {
	if errors.Is(err, errSharingViolation) {
		return true
	}
	if !errors.Is(err, syscall.ERROR_ACCESS_DENIED) {
		return false
	}
	info, statErr := os.Stat(path)

	return statErr == nil && info.Mode().Perm()&ownerWrite != 0
}
