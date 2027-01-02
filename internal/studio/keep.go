package studio

import (
	"encoding/json"
	"errors"
	"io/fs"
	"os"
	"path/filepath"

	"github.com/splatlabsgames/splatscript/internal/files"
)

// What is kept between two starts: the settings, and for each game the work
// that isn't saved yet. A file that can't be read is as good as none.

// Settings are what it remembers of how it is used.
type Settings struct {
	Version  int    `json:"version"`
	LastGame string `json:"lastGame,omitempty"`
	// View is "game" or "file".
	View string `json:"view"`
	// FilesShut: the list of files is put away.
	FilesShut bool `json:"filesShut"`
	// TerminalShare is the Terminal's part of the room, of 1.
	TerminalShare float64 `json:"terminalShare"`
	// BuildShare is the Build panel's part of the room it has with the
	// Terminal, of 1.
	BuildShare float64 `json:"buildShare"`
	// SideWidth is how wide the boxes beside a map or a window's picture are,
	// in dots of the page.
	SideWidth int `json:"sideWidth"`
	// FilesWidth is how wide the list of files is, in dots of the page.
	FilesWidth int `json:"filesWidth"`
}

const (
	leastShare = 0.1
	mostShare  = 0.85
	usualShare = 0.3

	leastBuild = 0.15
	mostBuild  = 0.85
	usualBuild = 0.4

	leastSide = 200
	mostSide  = 600
	usualSide = 300

	leastFiles = 200
	mostFiles  = 500
	usualFiles = 300
)

// right puts what can't be in place of what it should be.
func (s *Settings) right() {
	s.Version = 1
	if s.View != "file" {
		s.View = "game"
	}
	if s.TerminalShare < leastShare || s.TerminalShare > mostShare {
		s.TerminalShare = usualShare
	}
	if s.BuildShare < leastBuild || s.BuildShare > mostBuild {
		s.BuildShare = usualBuild
	}
	if s.SideWidth < leastSide || s.SideWidth > mostSide {
		s.SideWidth = usualSide
	}
	if s.FilesWidth < leastFiles || s.FilesWidth > mostFiles {
		s.FilesWidth = usualFiles
	}
}

// Recovery is what was open in a game, and what was typed and not saved.
type Recovery struct {
	Version int `json:"version"`
	// Tabs are the files that were open, and Open the one in front.
	Tabs []string `json:"tabs"`
	Open string   `json:"open"`
	// Unsaved are the words of each file that has changes, and Versions what
	// those files were on the disk.
	Unsaved  map[string]string `json:"unsaved"`
	Versions map[string]string `json:"versions"`
}

// mostRecovered is the most that is kept of one game.
const mostRecovered = 5 << 20

// keeper has the folder for all this.
type keeper struct{ folder string }

func (k keeper) settings() Settings {
	var settings Settings
	k.read("settings.json", &settings)
	settings.right()
	return settings
}

func (k keeper) keepSettings(settings Settings) error {
	return k.write("settings.json", settings)
}

func recoveryFile(game string) string { return filepath.Join("recovery", game+".json") }

func (k keeper) recovery(game string) *Recovery {
	recovery := &Recovery{}
	if !k.read(recoveryFile(game), recovery) {
		return nil
	}
	if len(recovery.Tabs) == 0 && len(recovery.Unsaved) == 0 {
		return nil
	}
	return recovery
}

func (k keeper) keepRecovery(game string, recovery Recovery) error {
	size := 0
	for _, words := range recovery.Unsaved {
		size += len(words)
	}
	if size > mostRecovered || len(recovery.Tabs) > 1000 {
		return files.Mistake("There is too much that isn't saved to keep it. Save your files.")
	}
	recovery.Version = 1
	return k.write(recoveryFile(game), recovery)
}

func (k keeper) dropRecovery(game string) {
	os.Remove(filepath.Join(k.folder, recoveryFile(game)))
}

func (k keeper) read(name string, into any) bool {
	at := filepath.Join(k.folder, name)
	info, err := os.Stat(at)
	if err != nil || !info.Mode().IsRegular() || info.Size() > 4*mostRecovered {
		return false
	}
	data, err := os.ReadFile(at)
	return err == nil && json.Unmarshal(data, into) == nil
}

// write puts a file in place whole.
func (k keeper) write(name string, what any) error {
	data, err := json.Marshal(what)
	if err != nil {
		return err
	}
	at := filepath.Join(k.folder, name)
	if err := os.MkdirAll(filepath.Dir(at), 0o700); err != nil {
		return err
	}
	half, err := os.CreateTemp(filepath.Dir(at), ".writing-*")
	if err != nil {
		return err
	}
	_, err = half.Write(data)
	err = errors.Join(err, half.Close())
	if err == nil {
		err = os.Rename(half.Name(), at)
	}
	if err != nil {
		os.Remove(half.Name())
	}
	return err
}

// starterFiles are those of a small game that runs, for a new one to begin as.
func starterFiles() map[string]string {
	all := map[string]string{}
	fs.WalkDir(starter, "starter", func(name string, entry fs.DirEntry, err error) error {
		if err != nil || entry.IsDir() {
			return err
		}
		data, err := starter.ReadFile(name)
		all[name[len("starter/"):]] = string(data)
		return err
	})
	return all
}
