package server_test

import (
	"bufio"
	"context"
	"net"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"github.com/sushichan044/kg/internal/server"
)

func TestWatcher_EmitsEventsOnFilesystemChanges(t *testing.T) {
	t.Parallel()

	dir := t.TempDir()
	target := filepath.Join(dir, "a.txt")
	writeFile(t, target, "hi")

	srv := newRunningServer(t, dir, dir)
	ts := httptest.NewUnstartedServer(nil)
	port := ts.Listener.Addr().(*net.TCPAddr).Port
	ts.Config.Handler = srv.Handler(dummySPA(), port)
	ts.Start()
	t.Cleanup(ts.Close)

	events := subscribeSSE(t, ts.URL+"/_/events")
	require.Equal(t, "started", waitFor(t, events, "started").name)

	// Writing to a known file notifies just that file.
	writeFile(t, target, "hi there")
	changed := waitFor(t, events, "file-changed")
	assert.Contains(t, changed.data, server.FileID(target))

	// Creating a new file changes the catalog.
	writeFile(t, filepath.Join(dir, "b.txt"), "b")
	waitFor(t, events, "update")
}

func TestWatcher_ReportsReplacedFileAsContentChange(t *testing.T) {
	t.Parallel()

	tests := []struct {
		name string
		save func(t *testing.T, target string)
	}{
		{
			name: "temporary file renamed over the original",
			save: func(t *testing.T, target string) {
				t.Helper()
				tmp := target + ".tmp"
				writeFile(t, tmp, "new")
				require.NoError(t, os.Rename(tmp, target))
			},
		},
		{
			name: "original renamed to a backup and written anew",
			save: func(t *testing.T, target string) {
				t.Helper()
				require.NoError(t, os.Rename(target, target+"~"))
				// Leave the path missing long enough for the watcher to see it.
				time.Sleep(50 * time.Millisecond)
				writeFile(t, target, "new")
			},
		},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			t.Parallel()

			dir := t.TempDir()
			target := filepath.Join(dir, "a.txt")
			writeFile(t, target, "old")
			srv := newRunningServer(t, dir, dir)
			ts := httptest.NewUnstartedServer(nil)
			port := ts.Listener.Addr().(*net.TCPAddr).Port
			ts.Config.Handler = srv.Handler(dummySPA(), port)
			ts.Start()
			t.Cleanup(ts.Close)
			events := subscribeSSE(t, ts.URL+"/_/events")
			waitFor(t, events, "started")

			tt.save(t, target)

			// The catalog never changes, so no "update" may come first: it would
			// make the browser leave the file being written.
			select {
			case e := <-events:
				assert.Equal(t, "file-changed", e.name)
				assert.Contains(t, e.data, server.FileID(target))
			case <-time.After(3 * time.Second):
				t.Fatal("timed out waiting for an event")
			}
		})
	}
}

func TestWatcher_KeepsRescanningAfterRootIsRemoved(t *testing.T) {
	t.Parallel()

	base := t.TempDir()
	removed := filepath.Join(base, "removed")
	kept := filepath.Join(base, "kept")
	require.NoError(t, os.MkdirAll(removed, 0o755))
	require.NoError(t, os.MkdirAll(kept, 0o755))
	writeFile(t, filepath.Join(removed, "a.txt"), "x")
	writeFile(t, filepath.Join(kept, "b.txt"), "x")
	srv := newRunningServer(t, base, removed, kept)
	require.Equal(t, []string{"kept/b.txt", "removed/a.txt"}, relPaths(srv.Files()))

	require.NoError(t, os.RemoveAll(removed))
	writeFile(t, filepath.Join(kept, "c.txt"), "x")

	assert.EventuallyWithT(t, func(c *assert.CollectT) {
		assert.Equal(c, []string{"kept/b.txt", "kept/c.txt"}, relPaths(srv.Files()))
	}, 3*time.Second, 20*time.Millisecond)
}

func TestWatcher_FollowsFolderRenamedAfterItsParentWasOpened(t *testing.T) {
	t.Parallel()

	base := t.TempDir()
	nested := filepath.Join(base, "part", "chapter")
	require.NoError(t, os.MkdirAll(nested, 0o755))
	writeFile(t, filepath.Join(nested, "a.txt"), "x")
	srv := newRunningServer(t, base, nested)
	rec := postJSON(t, srv, "/_/api/roots", map[string][]string{"paths": {base}})
	require.Equal(t, http.StatusAccepted, rec.Code)

	// On Windows, the watch of the nested folder ends just after the response.
	require.EventuallyWithT(t, func(c *assert.CollectT) {
		assert.NoError(c, os.Rename(filepath.Join(base, "part"), filepath.Join(base, "renamed")))
	}, 3*time.Second, 20*time.Millisecond)

	require.EventuallyWithT(t, func(c *assert.CollectT) {
		assert.Equal(c, []string{"renamed/chapter/a.txt"}, relPaths(srv.Files()))
	}, 3*time.Second, 20*time.Millisecond)

	writeFile(t, filepath.Join(base, "renamed", "chapter", "b.txt"), "x")

	assert.EventuallyWithT(t, func(c *assert.CollectT) {
		assert.Equal(c, []string{"renamed/chapter/a.txt", "renamed/chapter/b.txt"}, relPaths(srv.Files()))
	}, 3*time.Second, 20*time.Millisecond)
}

func TestWatcher_WatchesRecreatedDirectory(t *testing.T) {
	t.Parallel()

	tests := []struct {
		name   string
		remove func(t *testing.T, dir string)
	}{
		{
			name: "removed",
			remove: func(t *testing.T, dir string) {
				t.Helper()
				require.NoError(t, os.RemoveAll(dir))
			},
		},
		{
			name: "renamed",
			remove: func(t *testing.T, dir string) {
				t.Helper()
				require.NoError(t, os.Rename(dir, filepath.Join(t.TempDir(), "moved")))
			},
		},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			t.Parallel()

			base := t.TempDir()
			parent := filepath.Join(base, "part")
			nested := filepath.Join(parent, "chapter")
			require.NoError(t, os.MkdirAll(nested, 0o755))
			writeFile(t, filepath.Join(nested, "a.txt"), "x")
			srv := newRunningServer(t, base, base)

			tt.remove(t, parent)
			// Recreate the directories before the delayed rescan runs.
			time.Sleep(50 * time.Millisecond)
			require.NoError(t, os.MkdirAll(nested, 0o755))
			writeFile(t, filepath.Join(nested, "b.txt"), "x")
			require.EventuallyWithT(t, func(c *assert.CollectT) {
				assert.Equal(c, []string{"part/chapter/b.txt"}, relPaths(srv.Files()))
			}, 3*time.Second, 20*time.Millisecond)

			writeFile(t, filepath.Join(nested, "c.txt"), "x")

			assert.EventuallyWithT(t, func(c *assert.CollectT) {
				assert.Equal(c, []string{"part/chapter/b.txt", "part/chapter/c.txt"}, relPaths(srv.Files()))
			}, 3*time.Second, 20*time.Millisecond)
		})
	}
}

func TestWatcher_RescansDuringContinuousEvents(t *testing.T) {
	t.Parallel()

	dir := t.TempDir()
	srv := newRunningServer(t, dir, dir)
	writeFile(t, filepath.Join(dir, "a.txt"), "x")
	tmp := filepath.Join(dir, "busy.tmp")

	assert.EventuallyWithT(t, func(c *assert.CollectT) {
		// Each check makes new events well within the quiet period.
		assert.NoError(c, os.WriteFile(tmp, nil, 0o600))
		assert.NoError(c, os.Remove(tmp))
		assert.Equal(c, []string{"a.txt"}, relPaths(srv.Files()))
	}, 3*time.Second, 20*time.Millisecond)
}

type sseEvent struct {
	name string
	data string
}

// subscribeSSE connects to an SSE endpoint and streams parsed events on the
// returned channel until the test ends.
func subscribeSSE(t *testing.T, url string) <-chan sseEvent {
	t.Helper()

	ctx, cancel := context.WithCancel(context.Background())
	t.Cleanup(cancel)

	req, err := http.NewRequestWithContext(ctx, http.MethodGet, url, nil)
	require.NoError(t, err)
	resp, err := http.DefaultClient.Do(req)
	require.NoError(t, err)
	t.Cleanup(func() { _ = resp.Body.Close() })

	out := make(chan sseEvent, 32)
	go func() {
		scanner := bufio.NewScanner(resp.Body)
		var cur sseEvent
		for scanner.Scan() {
			line := scanner.Text()
			switch {
			case strings.HasPrefix(line, "event: "):
				cur.name = strings.TrimPrefix(line, "event: ")
			case strings.HasPrefix(line, "data: "):
				cur.data = strings.TrimPrefix(line, "data: ")
			case line == "":
				if cur.name != "" {
					out <- cur
				}
				cur = sseEvent{}
			}
		}
		// The scan loop ends when the response body closes at test teardown;
		// any resulting error is expected and not actionable here.
		_ = scanner.Err()
	}()

	return out
}

// waitFor returns the next event with the given name, failing the test if it
// does not arrive in time.
func waitFor(t *testing.T, events <-chan sseEvent, name string) sseEvent {
	t.Helper()

	deadline := time.After(3 * time.Second)
	for {
		select {
		case e := <-events:
			if e.name == name {
				return e
			}
		case <-deadline:
			t.Fatalf("timed out waiting for %q event", name)

			return sseEvent{}
		}
	}
}
