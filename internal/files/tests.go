package files

import (
	"fmt"
	"io/fs"
	"os"
	"path/filepath"
	"strings"
)

// Tested is something "splat test" tests: a script by itself, or a game
// with the scripts in it.
type Tested struct {
	// Path is the script, or the game's folder.
	Path string
	// Game says that it is a game's folder.
	Game bool
	// Only is the one script of the game to test, by the name an import would
	// have, and Under a folder of the game whose scripts to test. With
	// neither, it is every script of the game.
	Only, Under string
}

// Tests finds what "splat test" was given: a script, or a folder with every
// script in it and in the folders in it. one says that it was one script.
//
// A script that a game reads is tested with that game around it: one in a
// game's folder, or in any folder in it. The game is the nearest folder
// above the script that has one. Any other script is tested by itself.
//
// What starts with a dot is the tools', and is left out. So is a link.
func Tests(path string) (tested []Tested, one bool, err error) {
	info, err := os.Stat(path)
	if err != nil || !info.IsDir() {
		// Opening it says what is wrong with it, if it isn't a script.
		if err == nil && strings.HasSuffix(path, Ending) {
			if game, name, found := gameAround(path); found {
				return []Tested{{Path: game, Game: true, Only: strings.TrimSuffix(name, Ending)}}, true, nil
			}
		}
		return []Tested{{Path: path}}, true, nil
	}
	path = filepath.Clean(path)
	if IsGame(path) {
		return []Tested{{Path: path, Game: true}}, false, nil
	}
	if game, name, found := gameAround(path); found {
		return []Tested{{Path: game, Game: true, Under: name}}, false, nil
	}
	entries := 0
	err = filepath.WalkDir(path, func(at string, entry fs.DirEntry, err error) error {
		if err != nil {
			return fmt.Errorf("%s can't be read: %w", at, reason(err))
		}
		if at == path {
			return nil
		}
		if strings.HasPrefix(entry.Name(), ".") {
			if entry.IsDir() {
				return fs.SkipDir
			}
			return nil
		}
		if entries++; entries > mostEntries {
			return fmt.Errorf("there are more than %d files in %s. Is it the folder you meant?", mostEntries, path)
		}
		switch {
		case entry.IsDir() && IsGame(at):
			tested = append(tested, Tested{Path: at, Game: true})
			return fs.SkipDir
		case entry.Type().IsRegular() && strings.HasSuffix(at, Ending):
			tested = append(tested, Tested{Path: at})
		}
		return nil
	})
	if err == nil && len(tested) == 0 {
		err = Mistake(fmt.Sprintf("There are no scripts in %s.", ShownFolder(path)))
	}
	return tested, false, err
}

// gameAround finds the game that reads what is at a path: the nearest
// folder above it with a game in it. name is the path from there, with "/"
// between folders. A game reads nothing that starts with a dot.
func gameAround(path string) (game, name string, found bool) {
	full, err := filepath.Abs(path)
	if err != nil {
		return "", "", false
	}
	name = filepath.Base(full)
	for folder := filepath.Dir(full); ; {
		if IsGame(folder) {
			for _, part := range strings.Split(name, "/") {
				if strings.HasPrefix(part, ".") {
					return "", "", false
				}
			}
			return Short(folder), name, true
		}
		above := filepath.Dir(folder)
		if above == folder {
			return "", "", false
		}
		name = filepath.Base(folder) + "/" + name
		folder = above
	}
}

// Short is a path as it is written from the folder the person is in, which
// is how they would write it themselves.
func Short(path string) string {
	here, err := os.Getwd()
	if err != nil {
		return path
	}
	full, err := filepath.Abs(path)
	if err != nil {
		return path
	}
	short, err := filepath.Rel(here, full)
	if err != nil {
		return path
	}
	return short
}

// ShownFolder is a folder for people to read: its own name, for the one the
// person is in.
func ShownFolder(path string) string {
	if path == "." {
		if full, err := filepath.Abs("."); err == nil {
			return filepath.Base(full)
		}
	}
	return path
}
