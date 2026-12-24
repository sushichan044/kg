package cmd

import (
	"context"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"strconv"
)

// spawnDaemon starts a detached background server watching the roots recorded in
// restorePath, labelling files relative to baseDir, and sending its output to
// logFile. The child runs in foreground
// mode (it is the actual server) but is detached from this process's terminal.
func spawnDaemon(exe string, port int, restorePath, baseDir string, logFile *os.File) error {
	// context.Background: the daemon must outlive this launcher process, so its
	// lifetime is not tied to any context here.
	proc := exec.CommandContext(
		context.Background(),
		exe,
		"--foreground",
		"--no-open",
		"--restore", restorePath,
		"--base-dir", baseDir,
		"-p", strconv.Itoa(port),
	)
	// Windows refuses to rename or delete the working directory of a process, so
	// the server must not stay in the writer's folder.
	proc.Dir = filepath.Dir(restorePath)
	proc.Stdout = logFile
	proc.Stderr = logFile
	configureDaemonProc(proc)

	if err := proc.Start(); err != nil {
		return fmt.Errorf("start daemon: %w", err)
	}

	return proc.Process.Release()
}
