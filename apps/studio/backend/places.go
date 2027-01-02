package backend

import (
	"bufio"
	"os"
	"path/filepath"
	"strings"
)

// These put the games and the settings somewhere else, for tests.
const (
	gamesEnv  = "SPLAT_STUDIO_GAMES"
	configEnv = "SPLAT_STUDIO_CONFIG"
)

// Places are the folders it keeps things in.
type Places struct {
	// Games is the folder that all the games are in.
	Games string
	// Config has its settings, and the work that isn't saved yet.
	Config string
}

// FindPlaces gives the places on this computer.
func FindPlaces() (Places, error) {
	places := Places{Games: os.Getenv(gamesEnv), Config: os.Getenv(configEnv)}
	if places.Games == "" {
		documents, err := documents()
		if err != nil {
			return places, err
		}
		places.Games = filepath.Join(documents, Name)
	}
	if places.Config == "" {
		config, err := os.UserConfigDir()
		if err != nil {
			return places, err
		}
		places.Config = filepath.Join(config, Name)
	}
	return places, nil
}

// xdgDocuments reads where a Linux desktop has the person's documents. The
// file is lines for a shell, like XDG_DOCUMENTS_DIR="$HOME/Documents".
func xdgDocuments(file, home string) string {
	from, err := os.Open(file)
	if err != nil {
		return ""
	}
	defer from.Close()
	found := ""
	for lines := bufio.NewScanner(from); lines.Scan(); {
		value, ok := strings.CutPrefix(strings.TrimSpace(lines.Text()), "XDG_DOCUMENTS_DIR=")
		if !ok {
			continue
		}
		value = strings.Trim(value, `"`)
		if rest, ok := strings.CutPrefix(value, "$HOME"); ok {
			value = home + rest
		}
		if filepath.IsAbs(value) {
			found = filepath.Clean(value)
		}
	}
	return found
}
