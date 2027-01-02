//go:build !windows

package backend

import (
	"os"
	"path/filepath"
	"runtime"
)

func documents() (string, error) {
	home, err := os.UserHomeDir()
	if err != nil {
		return "", err
	}
	if runtime.GOOS == "linux" {
		if config, err := os.UserConfigDir(); err == nil {
			if found := xdgDocuments(filepath.Join(config, "user-dirs.dirs"), home); found != "" {
				return found, nil
			}
		}
	}
	return filepath.Join(home, "Documents"), nil
}
