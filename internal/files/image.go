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
	"time"
)

// This is how a picture of the person's own gets into a game. It goes in the
// game's images, and stays a picture: no addon is made of it. The file may
// come from anywhere, so what it is comes from how it begins and not from its
// name.

const (
	// images is the folder that a game's own pictures are in.
	images = "images"
	// mostImage is the most a picture can be: what a game's window takes.
	mostImage = mostAddonFile
)

// endings are what a picture's file ends with, by what a page is told it is.
var endings = map[string]string{"image/png": ".png", "image/jpeg": ".jpg", "image/webp": ".webp"}

// Image is a picture that was read, and isn't in a game yet.
type Image struct {
	// name is what its file will be called, with its ending.
	name string
	data []byte
}

// Name is what its file will be called in the game's images.
func (i *Image) Name() string { return i.name }

// Import is what a file for a game turned out to be: an addon or a picture.
type Import struct {
	Addon *Addon
	Image *Image
}

// OpenImport reads a file that the person named, for a game.
func OpenImport(file string) (*Import, error) {
	info, err := os.Stat(file)
	switch {
	case errors.Is(err, fs.ErrNotExist):
		return nil, Mistake(fmt.Sprintf("There is no file called %s.", file))
	case err != nil:
		return nil, fmt.Errorf("%s can't be read: %w.", file, reason(err))
	}
	if info.Size() > mostZip {
		return nil, errBig
	}
	data, err := whole(info, mostZip, func() (*os.File, error) { return os.Open(file) })
	if err != nil {
		return nil, fmt.Errorf("%s can't be read: %w.", file, reason(err))
	}
	return ReadImport(filepath.Base(file), data)
}

var errBig = errors.New("That file is too big.")

// zip is what every zip file starts with, and an addon's file is one.
var zipStart = []byte("PK\x03\x04")

// ReadImport says what a file for a game is, by what is in it. name is the
// file's own, with no folder.
func ReadImport(name string, data []byte) (*Import, error) {
	if len(data) > mostZip {
		return nil, errBig
	}
	if kind := pictureKind(data); kind != "" {
		image, err := readImage(name, data, kind)
		return &Import{Image: image}, err
	}
	if bytes.HasPrefix(data, zipStart) || isAddon(name) {
		addon, err := ReadAddon(name, data)
		return &Import{Addon: addon}, err
	}
	return nil, Mistake(fmt.Sprintf("%s isn't an addon or a picture. An addon's file ends with %s, and a picture is a PNG, a JPEG or a WebP.", name, AddonEnding))
}

func readImage(name string, data []byte, kind string) (*Image, error) {
	if len(data) > mostImage {
		return nil, Mistake("That picture is too big. A picture can be 4 MB.")
	}
	// Its ending is what it is, whatever its file was called.
	name = strings.TrimSuffix(name, path.Ext(name))
	return &Image{name: safeName(name, "picture") + endings[kind], data: data}, nil
}

// PutImage writes a picture into a folder of the game, and gives its path from
// the game's own. Without a folder it goes in the game's images. One that is
// replaced goes in the trash.
func (g *Game) PutImage(i *Image, folder *string, choice AddonChoice, now time.Time) (string, error) {
	return g.put(folder, images, i.name, "picture", i.data, choice, now)
}
