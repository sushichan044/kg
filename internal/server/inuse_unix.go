//go:build !windows

package server

// inUse reports whether err means that another program has the file at path open.
// Unix replaces an open file without complaint.
func inUse(string, error) bool {
	return false
}
