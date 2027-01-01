package studio

import (
	"errors"
	"fmt"
	"io/fs"
	"os"
	"path"
	"path/filepath"
	"strings"

	"github.com/splatlabsgames/cli/internal/addon"
	"github.com/splatlabsgames/cli/internal/files"
)

// This is how an addon or a picture gets out of the open game: to where the
// person says, in the system's own dialog. The page only says which one.

// exported is what the page gets.
type exported struct {
	// Cancelled: no place was picked.
	Cancelled bool `json:"cancelled,omitempty"`
	// Name is what the file is called there, and Folder the name of the folder
	// that it is in.
	Name   string `json:"name,omitempty"`
	Folder string `json:"folder,omitempty"`
}

func (s *Studio) export(given onePath) (any, error) {
	name, data, err := s.toExport(given.Path)
	if err != nil {
		return nil, err
	}
	title, kind, ending := "Export the picture", "Pictures", path.Ext(name)
	if strings.EqualFold(ending, files.AddonEnding) {
		title, kind = "Export the addon", "Addons"
	}
	// Nothing is locked while the person looks for a place. All of it is read
	// by now, so another game may be opened meanwhile.
	file, ok := s.chooser.SaveFile(title, name, kind, ending)
	if !ok {
		return exported{Cancelled: true}, nil
	}
	if !strings.EqualFold(filepath.Ext(file), ending) {
		file += ending
		// The dialog asks before a file is replaced, but it didn't know of
		// this one.
		if _, err := os.Lstat(file); !errors.Is(err, fs.ErrNotExist) {
			return nil, files.Mistake(fmt.Sprintf("There is a %s there already. Export it again, and pick another name.", filepath.Base(file)))
		}
	}
	if err := files.WriteOut(file, data); err != nil {
		return nil, err
	}
	return exported{Name: filepath.Base(file), Folder: filepath.Base(filepath.Dir(file))}, nil
}

// toExport gives the file to write, and the name to offer for it. An addon
// that is a folder is checked as one that is imported, and packed.
func (s *Studio) toExport(name string) (file string, data []byte, err error) {
	given, err := s.readExport(name)
	if err != nil {
		return "", nil, err
	}
	if given.Addon == nil {
		return path.Base(name), given.Data, nil
	}
	checked, err := addon.Check(given.Addon)
	if err != nil {
		return "", nil, err
	}
	data, err = checked.Pack()
	return checked.FileName(), data, err
}

func (s *Studio) readExport(name string) (*files.Export, error) {
	s.lock.Lock()
	defer s.lock.Unlock()
	if s.game == nil {
		return nil, errNoGame
	}
	return s.game.Export(name)
}
