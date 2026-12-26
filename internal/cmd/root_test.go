package cmd //nolint:testpackage // parseArgs is unexported; the CLI surface is exercised directly.

import (
	"io/fs"
	"path/filepath"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestParseArgs_RejectsNonexistentPath(t *testing.T) {
	t.Parallel()

	missing := filepath.Join(t.TempDir(), "typo.txt")

	_, err := parseArgs([]string{missing})

	require.Error(t, err)
	require.ErrorIs(t, err, fs.ErrNotExist)
	assert.Contains(t, err.Error(), missing)
}

func TestParseArgs_AcceptsExistingPath(t *testing.T) {
	t.Parallel()

	dir := t.TempDir()

	opts, err := parseArgs([]string{dir})

	require.NoError(t, err)
	assert.Equal(t, []string{diskPath(dir)}, opts.roots)
}

func TestParseArgs_ResolvesPathsAgainstBaseDir(t *testing.T) {
	t.Parallel()

	dir := t.TempDir()

	opts, err := parseArgs([]string{"--base-dir", dir})

	require.NoError(t, err)
	assert.Equal(t, dir, opts.baseDir)
	assert.Equal(t, []string{diskPath(dir)}, opts.roots)
}

func TestParseArgs_RestoresWithoutTheBaseDir(t *testing.T) {
	t.Parallel()

	renamed := filepath.Join(t.TempDir(), "renamed-away")

	opts, err := parseArgs([]string{"--restore", "roots.json", "--base-dir", renamed})

	require.NoError(t, err)
	assert.Equal(t, renamed, opts.baseDir)
	assert.Empty(t, opts.roots)
}

func TestParseArgs_VersionSkipsPathValidation(t *testing.T) {
	t.Parallel()

	missing := filepath.Join(t.TempDir(), "missing.txt")

	opts, err := parseArgs([]string{"--version", missing})

	require.NoError(t, err)
	assert.True(t, opts.version)
}
