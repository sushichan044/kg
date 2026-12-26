//go:build !windows

package cmd

// diskPath returns path as it is spelled on disk. Only Windows needs that.
func diskPath(path string) string {
	return path
}
