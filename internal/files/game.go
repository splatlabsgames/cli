package files

import (
	"errors"
	"fmt"
	"io/fs"
	"os"
	"path"
	"path/filepath"
	"strings"
)

// What a game's folder can hold. Past it, the folder is likely another one
// than the person meant, like all of their documents.
const (
	mostScripts = 2000
	mostEntries = 20000
	mostSources = 8 << 20
)

// levels is the folder a game's levels are in.
const levels = "levels"

// Script is a script in a game's folder, by the name an import would use.
type Script struct{ Name, Source string }

// IsGame says whether a folder has a game in it.
func IsGame(folder string) bool {
	entries, err := os.ReadDir(folder)
	if err != nil {
		return false
	}
	for _, entry := range entries {
		// With other capitals it is meant to be one, and the problem is told.
		if name := strings.ToLower(entry.Name()); name == "game"+Ending || name == levels {
			return true
		}
	}
	return false
}

// OpenGame opens a game's folder.
func OpenGame(folder string) (*Folder, error) {
	if !IsGame(folder) {
		if folder == "." {
			return nil, Mistake("There is no game in this folder. Name a script, like hello" + Ending + ", or a game's folder.")
		}
		return nil, Mistake(fmt.Sprintf("There is no game in %s. A game's folder has a game%s in it, or a folder called %s.", folder, Ending, levels))
	}
	root, err := os.OpenRoot(folder)
	if err != nil {
		return nil, fmt.Errorf("%s can't be read: %w", folder, reason(err))
	}
	return &Folder{root: root, path: folder}, nil
}

// Scripts reads every script in the folder, and lists the folders in it.
// What starts with a dot is the tools', and is left out.
func (f *Folder) Scripts() (scripts []Script, folders []string, err error) {
	entries, size := 0, 0
	// Names that are one file on Windows and Macs.
	taken := map[string]string{}
	err = fs.WalkDir(f.root.FS(), ".", func(name string, entry fs.DirEntry, err error) error {
		wrong := func(why string) error {
			return fmt.Errorf("%s can't be used: %s", filepath.Join(f.path, filepath.FromSlash(name)), why)
		}
		if err != nil {
			return wrong(reason(err).Error())
		}
		if name == "." {
			return nil
		}
		if strings.HasPrefix(entry.Name(), ".") {
			if entry.IsDir() {
				return fs.SkipDir
			}
			return nil
		}
		if entries++; entries > mostEntries {
			return fmt.Errorf("there are more than %d files in %s. Is it the folder of one game?", mostEntries, f.shownFolder())
		}
		script := strings.HasSuffix(name, Ending)
		inLevels := strings.HasPrefix(name, levels+"/")
		link := entry.Type()&fs.ModeSymlink != 0
		if !script && !(inLevels || name == levels) {
			if entry.IsDir() {
				folders = append(folders, name)
			}
			return nil
		}
		// Not followed: it could lead out of the game, or in a circle.
		if link {
			return wrong("it is a link")
		}
		if (script || entry.IsDir()) && !allowed(strings.TrimSuffix(name, Ending)) {
			return wrong("some systems can't have a file with that name")
		}
		if !script {
			if entry.IsDir() {
				folders = append(folders, name)
			}
			return nil
		}
		if other, there := taken[strings.ToLower(name)]; there {
			return wrong(fmt.Sprintf("only its capitals differ from %s", path.Base(other)))
		}
		taken[strings.ToLower(name)] = name
		source, err := readAt(f.root, filepath.FromSlash(name), mostBytes)
		if err != nil {
			return wrong(reason(err).Error())
		}
		size += len(source)
		if len(scripts) == mostScripts || size > mostSources {
			return fmt.Errorf("the scripts in %s are too many: a game can have %d, and %d MB of them", f.shownFolder(), mostScripts, mostSources>>20)
		}
		scripts = append(scripts, Script{Name: strings.TrimSuffix(name, Ending), Source: source})
		return nil
	})
	return scripts, folders, err
}

// ShownPath is a file or folder of the game's for people to read, or the
// game's own folder for "".
func (f *Folder) ShownPath(name string) string {
	if name == "" {
		return f.shownFolder()
	}
	return filepath.Join(f.path, filepath.FromSlash(name))
}

func (f *Folder) shownFolder() string {
	if f.path == "." {
		if full, err := filepath.Abs("."); err == nil {
			return filepath.Base(full)
		}
	}
	return f.path
}

// keptGame is the game that was stopped halfway, in Saved. A script can't
// name it, as it starts with a dot.
const keptGame = ".game"

// mostKept is far more than a game that the engine can hold.
const mostKept = 64 << 20

// Kept gives the game that was stopped halfway, or nil when there is none.
func (f *Folder) Kept() (*string, error) {
	saved, err := f.saved()
	if saved == nil {
		return nil, err
	}
	defer saved.Close()
	there, _, err := find(saved, keptGame)
	if err != nil || !there {
		return nil, err
	}
	text, err := readAt(saved, keptGame, mostKept)
	if err != nil {
		return nil, reason(err)
	}
	return &text, nil
}

// Keep keeps a game that is stopped halfway. It doesn't count as what the
// game wrote.
func (f *Folder) Keep(game string) error {
	saved, err := f.makeSaved()
	if err != nil {
		return err
	}
	defer saved.Close()
	return replace(saved, keptGame, game)
}

// Forget removes the game that was stopped halfway, once it is over.
func (f *Folder) Forget() error {
	saved, err := f.saved()
	if saved == nil {
		return err
	}
	defer saved.Close()
	if err := saved.Remove(keptGame); err != nil && !errors.Is(err, fs.ErrNotExist) {
		return reason(err)
	}
	return nil
}

// Written lists the files a game wrote, and says whether there is anything
// at all to begin again from.
func (f *Folder) Written() (names []string, any bool, err error) {
	saved, err := f.saved()
	if saved == nil {
		return nil, false, err
	}
	defer saved.Close()
	err = fs.WalkDir(saved.FS(), ".", func(name string, entry fs.DirEntry, err error) error {
		if err == nil && !entry.IsDir() && !strings.HasPrefix(name, ".") {
			names = append(names, name)
		}
		return err
	})
	if err != nil {
		return nil, true, reason(err)
	}
	return names, true, nil
}

// BeginAgain removes all that was kept and written: Saved, and nothing else.
func (f *Folder) BeginAgain() error {
	saved, err := f.saved()
	if saved == nil {
		return err
	}
	saved.Close()
	if err := f.root.RemoveAll(Saved); err != nil {
		return reason(err)
	}
	return nil
}

// Older says whether a file the game wrote is older than the one of that
// name it came with, which is then not the one it reads.
func (f *Folder) Older(name string) bool {
	own, err := f.root.Lstat(filepath.FromSlash(name))
	if err != nil {
		return false
	}
	saved, err := f.saved()
	if saved == nil || err != nil {
		return false
	}
	defer saved.Close()
	written, err := saved.Lstat(filepath.FromSlash(name))
	return err == nil && written.ModTime().Before(own.ModTime())
}
