package backend

import (
	"os"
	"path/filepath"

	"golang.org/x/sys/windows"
)

func documents() (string, error) {
	if found, err := windows.KnownFolderPath(windows.FOLDERID_Documents, 0); err == nil && found != "" {
		return found, nil
	}
	home, err := os.UserHomeDir()
	if err != nil {
		return "", err
	}
	return filepath.Join(home, "Documents"), nil
}
