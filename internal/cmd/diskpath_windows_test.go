package cmd //nolint:testpackage // diskPath is unexported.

import (
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestDiskPath_UsesTheSpellingOnDisk(t *testing.T) {
	t.Parallel()

	dir := filepath.Join(t.TempDir(), "Novel", "本編")
	require.NoError(t, os.MkdirAll(dir, 0o755))

	upper := diskPath(strings.ToUpper(dir))
	lower := diskPath(strings.ToLower(dir))

	assert.Equal(t, upper, lower)
	assert.True(t, strings.HasSuffix(upper, `\Novel\本編`), upper)
}
