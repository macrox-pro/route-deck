package proxybridge_test

import (
	"bytes"
	"context"
	"encoding/json"
	"log/slog"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/macrox-pro/route-deck/internal/adapter/outbound/proxybridge"
	"github.com/macrox-pro/route-deck/internal/domain"
)

func countLogMsgLevel(buf *bytes.Buffer, msg, level string) int {
	n := 0
	for _, line := range strings.Split(buf.String(), "\n") {
		line = strings.TrimSpace(line)
		if line == "" {
			continue
		}
		var row map[string]any
		if err := json.Unmarshal([]byte(line), &row); err != nil {
			continue
		}
		if row["msg"] == msg && row["level"] == level {
			n++
		}
	}
	return n
}

func testLocatorLogger(buf *bytes.Buffer) *slog.Logger {
	return slog.New(slog.NewJSONHandler(buf, &slog.HandlerOptions{Level: slog.LevelDebug}))
}

func TestLocateCustomPathPreferred(t *testing.T) {
	dir := t.TempDir()
	custom := filepath.Join(dir, "proxybridge")
	if err := os.WriteFile(custom, []byte("#!/bin/sh\n"), 0o755); err != nil {
		t.Fatal(err)
	}
	locator := &proxybridge.Locator{
		Runner: func(_ context.Context, name string, _ ...string) ([]byte, error) {
			if name != custom {
				t.Fatalf("runner name = %q, want custom", name)
			}
			return []byte("ProxyBridge CLI 4.1.3\n"), nil
		},
	}
	got, err := locator.Locate(context.Background(), custom)
	if err != nil {
		t.Fatalf("Locate: %v", err)
	}
	if got.State != domain.BridgeStateDetected || got.Path != custom || !got.VersionKnown || got.Version != "4.1.3" {
		t.Fatalf("discovery = %+v", got)
	}
}

func TestPlatformPathsDefault(t *testing.T) {
	locator := &proxybridge.Locator{}
	paths := locator.PlatformPaths()
	if len(paths) == 0 {
		// Non-darwin adapters intentionally return no documented paths yet.
		return
	}
	for _, path := range paths {
		if path == "" {
			t.Fatal("empty platform path")
		}
	}
}

func TestLocateUsesInjectablePaths(t *testing.T) {
	dir := t.TempDir()
	bin := filepath.Join(dir, "pb")
	if err := os.WriteFile(bin, []byte("#!/bin/sh\n"), 0o755); err != nil {
		t.Fatal(err)
	}
	locator := &proxybridge.Locator{
		Paths: []string{bin},
		Runner: func(_ context.Context, name string, _ ...string) ([]byte, error) {
			if name != bin {
				t.Fatalf("runner name = %q", name)
			}
			return []byte("ProxyBridge CLI 4.1.3\n"), nil
		},
	}
	got, err := locator.Locate(context.Background(), "")
	if err != nil {
		t.Fatalf("Locate: %v", err)
	}
	if got.Path != bin || got.State != domain.BridgeStateDetected {
		t.Fatalf("discovery = %+v", got)
	}
}

func TestLocateNotInstalled(t *testing.T) {
	locator := &proxybridge.Locator{
		Paths: []string{"/no/such/proxybridge"},
		Stat: func(string) (os.FileInfo, error) {
			return nil, os.ErrNotExist
		},
		Runner: func(context.Context, string, ...string) ([]byte, error) {
			t.Fatal("runner must not run")
			return nil, nil
		},
	}
	ctx, cancel := context.WithTimeout(context.Background(), time.Second)
	defer cancel()
	got, err := locator.Locate(ctx, "")
	if err != nil {
		t.Fatalf("Locate: %v", err)
	}
	if got.State != domain.BridgeStateNotInstalled {
		t.Fatalf("state = %q", got.State)
	}
}

func TestLocateIdenticalDiscoveryLogsInfoOnce(t *testing.T) {
	dir := t.TempDir()
	bin := filepath.Join(dir, "pb")
	if err := os.WriteFile(bin, []byte("#!/bin/sh\n"), 0o755); err != nil {
		t.Fatal(err)
	}
	var buf bytes.Buffer
	locator := &proxybridge.Locator{
		Paths:  []string{bin},
		Logger: testLocatorLogger(&buf),
		Runner: func(_ context.Context, name string, _ ...string) ([]byte, error) {
			if name != bin {
				t.Fatalf("runner name = %q", name)
			}
			return []byte("ProxyBridge CLI 4.1.3\n"), nil
		},
	}
	for i := 0; i < 2; i++ {
		if _, err := locator.Locate(context.Background(), ""); err != nil {
			t.Fatalf("Locate #%d: %v", i+1, err)
		}
	}
	if got := countLogMsgLevel(&buf, "bridge discovered", "INFO"); got != 1 {
		t.Fatalf("INFO bridge discovered = %d, want 1; log=%s", got, buf.String())
	}
	if got := countLogMsgLevel(&buf, "bridge discovered", "DEBUG"); got < 1 {
		t.Fatalf("DEBUG bridge discovered = %d, want >= 1; log=%s", got, buf.String())
	}
}

func TestLocateDiscoveryTransitionLogs(t *testing.T) {
	dir := t.TempDir()
	binA := filepath.Join(dir, "pb-a")
	binB := filepath.Join(dir, "pb-b")
	for _, bin := range []string{binA, binB} {
		if err := os.WriteFile(bin, []byte("#!/bin/sh\n"), 0o755); err != nil {
			t.Fatal(err)
		}
	}

	t.Run("path_change", func(t *testing.T) {
		var buf bytes.Buffer
		locator := &proxybridge.Locator{
			Logger: testLocatorLogger(&buf),
			Runner: func(_ context.Context, _ string, _ ...string) ([]byte, error) {
				return []byte("ProxyBridge CLI 4.1.3\n"), nil
			},
		}
		if _, err := locator.Locate(context.Background(), binA); err != nil {
			t.Fatalf("Locate A: %v", err)
		}
		if _, err := locator.Locate(context.Background(), binB); err != nil {
			t.Fatalf("Locate B: %v", err)
		}
		if got := countLogMsgLevel(&buf, "bridge discovered", "INFO"); got != 2 {
			t.Fatalf("INFO bridge discovered = %d, want 2; log=%s", got, buf.String())
		}
	})

	t.Run("version_change", func(t *testing.T) {
		var buf bytes.Buffer
		call := 0
		locator := &proxybridge.Locator{
			Paths:  []string{binA},
			Logger: testLocatorLogger(&buf),
			Runner: func(_ context.Context, _ string, _ ...string) ([]byte, error) {
				call++
				if call == 1 {
					return []byte("ProxyBridge CLI 4.1.3\n"), nil
				}
				return []byte("ProxyBridge CLI 4.2.0\n"), nil
			},
		}
		if _, err := locator.Locate(context.Background(), ""); err != nil {
			t.Fatalf("Locate v1: %v", err)
		}
		if _, err := locator.Locate(context.Background(), ""); err != nil {
			t.Fatalf("Locate v2: %v", err)
		}
		if got := countLogMsgLevel(&buf, "bridge discovered", "INFO"); got != 2 {
			t.Fatalf("INFO bridge discovered = %d, want 2; log=%s", got, buf.String())
		}
	})

	t.Run("detected_then_not_installed", func(t *testing.T) {
		var buf bytes.Buffer
		locator := &proxybridge.Locator{
			Logger: testLocatorLogger(&buf),
			Runner: func(_ context.Context, _ string, _ ...string) ([]byte, error) {
				return []byte("ProxyBridge CLI 4.1.3\n"), nil
			},
		}
		if _, err := locator.Locate(context.Background(), binA); err != nil {
			t.Fatalf("Locate detected: %v", err)
		}
		locator.Paths = []string{"/no/such/proxybridge"}
		locator.Stat = func(string) (os.FileInfo, error) { return nil, os.ErrNotExist }
		if _, err := locator.Locate(context.Background(), ""); err != nil {
			t.Fatalf("Locate missing: %v", err)
		}
		if got := countLogMsgLevel(&buf, "bridge discovered", "INFO"); got != 1 {
			t.Fatalf("INFO bridge discovered = %d, want 1; log=%s", got, buf.String())
		}
		if got := countLogMsgLevel(&buf, "bridge not installed", "INFO"); got != 1 {
			t.Fatalf("INFO bridge not installed = %d, want 1; log=%s", got, buf.String())
		}
	})

	t.Run("not_installed_repeat", func(t *testing.T) {
		var buf bytes.Buffer
		locator := &proxybridge.Locator{
			Paths:  []string{"/no/such/proxybridge"},
			Logger: testLocatorLogger(&buf),
			Stat:   func(string) (os.FileInfo, error) { return nil, os.ErrNotExist },
			Runner: func(context.Context, string, ...string) ([]byte, error) {
				t.Fatal("runner must not run")
				return nil, nil
			},
		}
		for i := 0; i < 2; i++ {
			if _, err := locator.Locate(context.Background(), ""); err != nil {
				t.Fatalf("Locate #%d: %v", i+1, err)
			}
		}
		if got := countLogMsgLevel(&buf, "bridge not installed", "INFO"); got != 1 {
			t.Fatalf("INFO bridge not installed = %d, want 1; log=%s", got, buf.String())
		}
		if got := countLogMsgLevel(&buf, "bridge not installed", "DEBUG"); got < 1 {
			t.Fatalf("DEBUG bridge not installed = %d, want >= 1; log=%s", got, buf.String())
		}
	})
}
