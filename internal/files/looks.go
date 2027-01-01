package files

import (
	"bytes"
	"errors"
	"fmt"
	"io/fs"
	"os"
	"path"
	"path/filepath"
	"strings"
)

// This is what a game's window draws from: each level's level.json, each
// addon's addon.json, the pictures in the addons, and the game's own pictures.
// Addons and pictures can be in any of its folders. What the two kinds of JSON
// mean isn't known here, but in the game host (packages/game-core/src/level.ts and
// packages/game-core/src/drawn.ts).

const (
	// levelMap is the file that says what a level looks like.
	levelMap = "level.json"
	// mostAddons is how many addons a game can have.
	mostAddons = 500
	// mostLooks is the most that all of a game's level.json and addon.json
	// files can be together.
	mostLooks = 16 << 20
	// mostDrawn is the most that all the pictures a game shows can be.
	mostDrawn = 16 << 20
)

// Looks is what a game's folder has to draw from.
type Looks struct {
	// Maps are what is in each level's level.json, by the level's folder
	// ("levels/cellar").
	Maps map[string]string
	// Addons are what is in each addon's addon.json, by the addon's file
	// ("addons/hammer.addon"). They can be anywhere in the game.
	Addons map[string]string
	// Broken are the addons that can't be read, and why, in a sentence.
	Broken map[string]string
	// Images are the game's own pictures, by their files ("images/tree.png").
	// They can be anywhere in the game too.
	Images []string
}

// Looks reads that. An addon that can't be read is only told of: the game may
// not use it.
func (f *Folder) Looks() (Looks, error) {
	size := 0
	tooMany := func(words string) error {
		if size += len(words); size > mostLooks {
			return fmt.Errorf("the %s and %s files in %s are too big: a game can have %d MB of them", levelMap, manifest, f.shownFolder(), mostLooks>>20)
		}
		return nil
	}
	maps, err := f.maps(tooMany)
	if err != nil {
		return Looks{}, err
	}
	looks := Looks{Maps: maps, Addons: map[string]string{}, Broken: map[string]string{}}
	entries := 0
	err = walk(f.root, func(name string, entry fs.DirEntry) error {
		if entries++; entries > mostEntries {
			return fmt.Errorf("there are more than %d files in %s. Is it the folder of one game?", mostEntries, f.shownFolder())
		}
		// (One that is a link isn't followed, as it could lead out of the game.
		// Whoever names it is told that there is none.)
		if entry.Type().IsRegular() && isPictureName(name) && allowed(name) {
			looks.Images = append(looks.Images, name)
			return nil
		}
		// (A folder can end as an addon does, and isn't one.)
		if entry.IsDir() || !isAddon(name) {
			return nil
		}
		if len(looks.Addons)+len(looks.Broken) == mostAddons {
			return fmt.Errorf("the addons in %s are too many: a game can have %d", f.shownFolder(), mostAddons)
		}
		words, err := f.manifest(name, entry)
		if err != nil {
			looks.Broken[name] = err.Error()
			return nil
		}
		looks.Addons[name] = words
		return tooMany(words)
	})
	if err != nil {
		return Looks{}, reason(err)
	}
	return looks, nil
}

// manifest gives the addon.json in an addon that was found in the game.
func (f *Folder) manifest(name string, entry fs.DirEntry) (string, error) {
	// Not followed: it could lead out of the game.
	if entry.Type()&fs.ModeSymlink != 0 {
		return "", errors.New("It is a link.")
	}
	if !allowed(name) {
		return "", errors.New("Some systems can't have a file with that name.")
	}
	addon, err := openZipped(f.root, name)
	if err != nil {
		return "", err
	}
	defer addon.Close()
	return addon.text()
}

// maps reads the level.json of every level that has one.
func (f *Folder) maps(tooMany func(words string) error) (map[string]string, error) {
	entries, err := fs.ReadDir(f.root.FS(), levels)
	if errors.Is(err, fs.ErrNotExist) {
		return nil, nil
	}
	if err != nil {
		return nil, fmt.Errorf("%s can't be read: %w", f.ShownPath(levels), reason(err))
	}
	found := map[string]string{}
	for _, entry := range entries {
		if strings.HasPrefix(entry.Name(), ".") || !entry.IsDir() {
			continue
		}
		folder := levels + "/" + entry.Name()
		file := folder + "/" + levelMap
		wrong := func(why string) error {
			return fmt.Errorf("%s can't be used: %s", f.ShownPath(file), why)
		}
		// Not followed: it could lead out of the game.
		info, err := f.root.Lstat(filepath.FromSlash(file))
		if errors.Is(err, fs.ErrNotExist) {
			continue
		}
		if err != nil {
			return nil, wrong(reason(err).Error())
		}
		if info.Mode()&fs.ModeSymlink != 0 {
			return nil, wrong("it is a link")
		}
		if info.Size() > mostBytes {
			return nil, wrong("it is too big: it can be 1 MB")
		}
		words, err := read(info, mostBytes, func() (*os.File, error) { return f.root.Open(filepath.FromSlash(file)) })
		if err != nil {
			return nil, wrong(reason(err).Error())
		}
		if err := tooMany(words); err != nil {
			return nil, err
		}
		found[folder] = words
	}
	return found, nil
}

// LevelOf gives the level's folder that a file is the level.json of.
func LevelOf(name string) (folder string, ok bool) {
	folder, ok = strings.CutSuffix(name, "/"+levelMap)
	return folder, ok && path.Dir(folder) == levels
}

// isPictureName says whether a file's name ends as a picture's does.
func isPictureName(name string) bool {
	switch strings.ToLower(path.Ext(name)) {
	case ".png", ".jpg", ".jpeg", ".webp":
		return true
	}
	return false
}

// Drawing is a picture for a game's window to show. Kind is what a page is
// told it is: "image/png", "image/jpeg" or "image/webp".
type Drawing struct {
	Data []byte
	Kind string
}

// Drawn gives the pictures a game's window shows, which the game host names
// by their path in the game's folder: "addons/hammer.addon/swing.png" or
// "images/tree.png". Only a file in an addon and one whose name ends as a
// picture's does can be one, and only a PNG, a JPEG or a WebP, by how the file
// begins and not by its name. wrong says why each of the others can't be
// shown, in words for the player.
func (f *Folder) Drawn(names []string) (pictures map[string]Drawing, wrong []string) {
	pictures = map[string]Drawing{}
	// An addon is opened once for all that is shown of it.
	open := map[string]*zipped{}
	defer func() {
		for _, addon := range open {
			addon.Close()
		}
	}()
	size := 0
	for _, name := range names {
		data, kind, err := f.drawing(name, open)
		if err == nil && size+len(data) > mostDrawn {
			err = fmt.Errorf("the game's pictures are too big together. It can show %d MB of them", mostDrawn>>20)
		}
		if err != nil {
			// (What is wrong with an addon is a sentence of its own.)
			wrong = append(wrong, fmt.Sprintf("The picture %s can't be shown: %s.", f.ShownPath(name), strings.TrimSuffix(err.Error(), ".")))
			continue
		}
		size += len(data)
		pictures[name] = Drawing{Data: data, Kind: kind}
	}
	return pictures, wrong
}

func (f *Folder) drawing(name string, open map[string]*zipped) (data []byte, kind string, err error) {
	if addon, own, ok := inAddon(name); ok && allowed(addon) {
		data, err = f.packedPicture(addon, own, open)
	} else if isPictureName(name) && allowed(name) {
		data, err = f.ownPicture(name)
	} else {
		err = errors.New("it isn't a picture of the game's")
	}
	if err != nil {
		return nil, "", err
	}
	if kind = pictureKind(data); kind == "" {
		return nil, "", errors.New("it isn't a PNG, a JPEG or a WebP picture")
	}
	return data, kind, nil
}

var (
	errNoFile     = errors.New("there is no such file")
	errBigPicture = errors.New("it is too big. A picture can be 4 MB")
)

// packedPicture reads a picture in an addon, which stays in open.
func (f *Folder) packedPicture(name, own string, open map[string]*zipped) ([]byte, error) {
	addon := open[name]
	if addon == nil {
		var err error
		if addon, err = findZipped(f.root, name); err != nil {
			return nil, err
		}
		if addon == nil {
			return nil, errNoFile
		}
		open[name] = addon
	}
	data, err := addon.read(own)
	if errors.Is(err, errTooBig) {
		return nil, errBigPicture
	}
	if err == nil && data == nil {
		err = errNoFile
	}
	return data, err
}

// ownPicture reads a picture of the game's own.
func (f *Folder) ownPicture(name string) ([]byte, error) {
	// No link is followed on the way to it: one could lead out of the game.
	there, _, err := find(f.root, name)
	if err != nil {
		return nil, err
	}
	if !there {
		return nil, errNoFile
	}
	file := filepath.FromSlash(name)
	info, err := f.root.Lstat(file)
	if err != nil {
		return nil, reason(err)
	}
	if info.Size() > mostAddonFile {
		return nil, errBigPicture
	}
	data, err := whole(info, mostAddonFile, func() (*os.File, error) { return f.root.Open(file) })
	if err != nil {
		return nil, reason(err)
	}
	return data, nil
}

// pictureKind is what a page is told a picture is, by how its file begins.
// "" is for what isn't a PNG, a JPEG or a WebP.
func pictureKind(data []byte) string {
	switch {
	case bytes.HasPrefix(data, png):
		return "image/png"
	case bytes.HasPrefix(data, []byte("\xff\xd8\xff")):
		return "image/jpeg"
	case len(data) > 12 && string(data[:4]) == "RIFF" && string(data[8:12]) == "WEBP":
		return "image/webp"
	}
	return ""
}
