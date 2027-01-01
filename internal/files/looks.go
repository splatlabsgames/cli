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
// addon's addon.json, the addons' pictures, and the game's own pictures in
// its images. What the two kinds of JSON
// mean isn't known here, but in the game host (host/src/level.ts and
// host/src/drawn.ts).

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
	// mostImages is how many pictures of a game's own are told of.
	mostImages = 2000
)

// Looks reads the level.json of every level that has one, by the level's
// folder ("levels/cellar"), and the addon.json of every addon, by its folder
// in addons ("hammer"). pictures are the names of the game's own pictures, in
// its images ("tree.png").
func (f *Folder) Looks() (maps, manifests map[string]string, pictures []string, err error) {
	size := 0
	// in reads the file called name in each folder of a folder.
	in := func(folder, name string, most int64, keyed func(each string) string) (map[string]string, error) {
		entries, err := fs.ReadDir(f.root.FS(), folder)
		if errors.Is(err, fs.ErrNotExist) {
			return nil, nil
		}
		if err != nil {
			return nil, fmt.Errorf("%s can't be read: %w", f.ShownPath(folder), reason(err))
		}
		var found map[string]string
		for _, entry := range entries {
			if strings.HasPrefix(entry.Name(), ".") || !entry.IsDir() {
				continue
			}
			file := path.Join(folder, entry.Name(), name)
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
			if info.Size() > most {
				return nil, wrong("it is too big: it can be 1 MB")
			}
			words, err := read(info, most, func() (*os.File, error) { return f.root.Open(filepath.FromSlash(file)) })
			if err != nil {
				return nil, wrong(reason(err).Error())
			}
			if size += len(words); size > mostLooks || len(found) == mostAddons {
				return nil, fmt.Errorf("the levels and addons in %s are too many: a game can have %d addons, and %d MB of %s and %s files", f.shownFolder(), mostAddons, mostLooks>>20, levelMap, manifest)
			}
			if found == nil {
				found = map[string]string{}
			}
			found[keyed(entry.Name())] = words
		}
		return found, nil
	}
	maps, err = in(levels, levelMap, mostBytes, func(each string) string { return levels + "/" + each })
	if err != nil {
		return nil, nil, nil, err
	}
	manifests, err = in(addons, manifest, mostManifest, func(each string) string { return each })
	if err != nil {
		return nil, nil, nil, err
	}
	return maps, manifests, f.ownPictures(), nil
}

// isPictureName says whether a file's name ends as a picture's does.
func isPictureName(name string) bool {
	switch strings.ToLower(path.Ext(name)) {
	case ".png", ".jpg", ".jpeg", ".webp":
		return true
	}
	return false
}

// ownPictures are the names of the pictures in the game's images. A folder
// that can't be read has none: a level that shows one is told so.
func (f *Folder) ownPictures() []string {
	// Not followed: it could lead out of the game.
	if info, err := f.root.Lstat(images); err != nil || !info.IsDir() {
		return nil
	}
	entries, err := fs.ReadDir(f.root.FS(), images)
	if err != nil {
		return nil
	}
	var found []string
	for _, entry := range entries {
		if len(found) == mostImages {
			break
		}
		if entry.Type().IsRegular() && !strings.HasPrefix(entry.Name(), ".") && isPictureName(entry.Name()) {
			found = append(found, entry.Name())
		}
	}
	return found
}

// Drawing is a picture for a game's window to show. Kind is what a page is
// told it is: "image/png", "image/jpeg" or "image/webp".
type Drawing struct {
	Data []byte
	Kind string
}

// Drawn gives the pictures a game's window shows, which the game host names
// by their file in the game's folder: "addons/hammer/swing.png" or
// "images/tree.png". Only an addon's own files and the files in the game's
// images can be one, and only a PNG, a JPEG or a WebP, by how the file begins
// and not by its name. wrong says why each of the others can't be
// shown, in words for the player.
func (f *Folder) Drawn(names []string) (pictures map[string]Drawing, wrong []string) {
	pictures = map[string]Drawing{}
	size := 0
	for _, name := range names {
		data, kind, err := f.drawing(name)
		if err == nil && size+len(data) > mostDrawn {
			err = fmt.Errorf("the game's pictures are too big together. It can show %d MB of them", mostDrawn>>20)
		}
		if err != nil {
			wrong = append(wrong, fmt.Sprintf("The picture %s can't be shown: %v.", f.ShownPath(name), err))
			continue
		}
		size += len(data)
		pictures[name] = Drawing{Data: data, Kind: kind}
	}
	return pictures, wrong
}

func (f *Folder) drawing(name string) (data []byte, kind string, err error) {
	parts := strings.Split(name, "/")
	isAddons := len(parts) == 3 && parts[0] == addons
	isImage := len(parts) == 2 && parts[0] == images
	if (!isAddons && !isImage) || !allowed(name) {
		return nil, "", errors.New("it isn't a file of an addon, or in the game's images")
	}
	if !f.has(name) {
		return nil, "", errors.New("there is no such file")
	}
	// Not followed, and neither are its folders: a link could lead out of
	// the game.
	folders := []string{parts[0]}
	if isAddons {
		folders = append(folders, path.Join(addons, parts[1]))
	}
	for _, folder := range folders {
		info, err := f.root.Lstat(filepath.FromSlash(folder))
		if err != nil {
			return nil, "", reason(err)
		}
		if !info.IsDir() {
			return nil, "", errors.New("its folder is a link")
		}
	}
	file := filepath.FromSlash(name)
	info, err := f.root.Lstat(file)
	if err != nil {
		return nil, "", reason(err)
	}
	if info.Mode()&fs.ModeSymlink != 0 {
		return nil, "", errors.New("it is a link")
	}
	if info.Size() > mostAddonFile {
		return nil, "", errors.New("it is too big. A picture can be 4 MB")
	}
	data, err = whole(info, mostAddonFile, func() (*os.File, error) { return f.root.Open(file) })
	if err != nil {
		return nil, "", reason(err)
	}
	if kind = pictureKind(data); kind == "" {
		return nil, "", errors.New("it isn't a PNG, a JPEG or a WebP picture")
	}
	return data, kind, nil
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
