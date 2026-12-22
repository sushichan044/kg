package server

import (
	"bufio"
	"os"
	"path/filepath"
	"slices"
	"strings"

	"github.com/go-git/go-git/v5/plumbing/format/gitignore"
)

const (
	gitDirName        = ".git"
	gitignoreFileName = ".gitignore"
)

// ignoreMatcher reports whether paths are excluded by the enclosing git
// repository's ignore rules, so kg does not surface files the writer keeps out
// of version control (build output, dependencies, drafts, etc.). It is nil when
// the root is not inside a git repository, in which case only the .git directory
// itself is skipped.
type ignoreMatcher struct {
	repoRoot string
	// patterns is in ascending order of priority, as git defines it:
	// .git/info/exclude first, then each .gitignore from the repository root down.
	patterns []gitignore.Pattern
}

// newIgnoreMatcher builds a matcher from .git/info/exclude and the .gitignore
// files above root. Those in root and below are added by enterDir as the walk
// reaches them. It returns nil when root is not in a repo.
func newIgnoreMatcher(root string) *ignoreMatcher {
	repoRoot, ok := findGitRoot(root)
	if !ok {
		return nil
	}

	m := &ignoreMatcher{repoRoot: repoRoot}
	m.addFile(filepath.Join(repoRoot, gitDirName, "info", "exclude"), nil)

	var parents []string
	for dir := root; dir != repoRoot; {
		dir = filepath.Dir(dir)
		parents = append(parents, dir)
	}
	for _, dir := range slices.Backward(parents) {
		m.enterDir(dir)
	}

	return m
}

// enterDir adds the rules of dir's own .gitignore, which apply only inside dir.
// Call it for a directory before asking about its entries.
func (m *ignoreMatcher) enterDir(dir string) {
	if m == nil {
		return
	}
	m.addFile(filepath.Join(dir, gitignoreFileName), m.segments(dir))
}

// ignored reports whether path is excluded. The .git directory is always
// treated as ignored. A nil matcher ignores nothing but .git.
func (m *ignoreMatcher) ignored(path string, isDir bool) bool {
	if isDir && filepath.Base(path) == gitDirName {
		return true
	}
	if m == nil {
		return false
	}

	return gitignore.NewMatcher(m.patterns).Match(m.segments(path), isDir)
}

// segments splits path into its components below the repository root. The
// repository root itself has none.
func (m *ignoreMatcher) segments(path string) []string {
	rel, err := filepath.Rel(m.repoRoot, path)
	if err != nil || rel == "." {
		return nil
	}

	return strings.Split(filepath.ToSlash(rel), "/")
}

func (m *ignoreMatcher) addFile(path string, domain []string) {
	for _, line := range readIgnoreLines(path) {
		if strings.HasPrefix(line, "#") || strings.TrimSpace(line) == "" {
			continue
		}
		m.patterns = append(m.patterns, gitignore.ParsePattern(line, domain))
	}
}

// findGitRoot walks up from start looking for a .git entry and returns the
// directory containing it.
func findGitRoot(start string) (string, bool) {
	dir := start
	for {
		if _, err := os.Stat(filepath.Join(dir, gitDirName)); err == nil {
			return dir, true
		}
		parent := filepath.Dir(dir)
		if parent == dir {
			return "", false
		}
		dir = parent
	}
}

func readIgnoreLines(path string) []string {
	f, err := os.Open(path)
	if err != nil {
		return nil
	}
	defer func() { _ = f.Close() }()

	var lines []string
	scanner := bufio.NewScanner(f)
	for scanner.Scan() {
		lines = append(lines, scanner.Text())
	}
	// A read error just yields the lines gathered so far; ignore rules are
	// best-effort and a partial .gitignore should not break discovery.
	_ = scanner.Err()

	return lines
}
