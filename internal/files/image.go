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
	if bytes.HasPrefix(data, zipStart) || strings.HasSuffix(strings.ToLower(name), AddonEnding) {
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
	return &Image{name: imageName(name) + endings[kind], data: data}, nil
}

// imageName makes a picture's name out of any other, without its ending.
func imageName(name string) string {
	name = strings.Trim(notInFolder.ReplaceAllString(strings.ToLower(name), "-"), "-")
	if len(name) > 40 {
		name = strings.TrimRight(name[:40], "-")
	}
	switch {
	case name == "":
		return "picture"
	case windowsOwn.MatchString(name):
		return "x-" + name
	}
	return name
}

// PutImage writes a picture into the game's images, and gives its path from
// the game's own folder. One that is replaced goes in the trash.
func (g *Game) PutImage(i *Image, choice AddonChoice, now time.Time) (string, error) {
	failed := func(err error) (string, error) {
		var wrong Mistake
		if errors.As(err, &wrong) {
			return "", wrong
		}
		return "", fmt.Errorf("The picture can't be put in the game: %w.", reason(err))
	}
	isThere, _, err := find(g.root, images)
	if err != nil {
		return failed(err)
	}
	if !isThere {
		if err := g.root.Mkdir(images, 0o755); err != nil {
			return failed(err)
		}
		// (It only goes when there is nothing in it.)
		defer g.root.Remove(images)
	} else if info, err := g.root.Lstat(images); err != nil {
		return failed(err)
	} else if !info.IsDir() {
		return failed(fmt.Errorf("%s isn't a folder", images))
	}
	name := i.name
	old, err := there(g.root, images, name)
	if err != nil {
		return failed(err)
	}
	if old != "" {
		ending := path.Ext(i.name)
		stem, free := strings.TrimSuffix(i.name, ending), ""
		for count, is := 2, old; is != ""; count++ {
			free = fmt.Sprintf("%s-%d%s", stem, count, ending)
			if is, err = there(g.root, images, free); err != nil {
				return failed(err)
			}
		}
		switch choice {
		case Refuse:
			return "", Taken{Name: old, Free: free}
		case Replace:
			name = old
		case Both:
			name, old = free, ""
		}
	}
	// Nobody sees half of one: it is written under a hidden name first.
	half := filepath.Join(images, fmt.Sprintf(".importing-%d", os.Getpid()))
	defer g.root.Remove(half)
	if err := writeWhole(g.root, half, string(i.data), 0o644); err != nil {
		return failed(err)
	}
	at := path.Join(images, name)
	if old != "" {
		if err := g.Delete(at, now); err != nil {
			return failed(err)
		}
	}
	if err := g.root.Rename(half, filepath.FromSlash(at)); err != nil {
		return failed(err)
	}
	return at, nil
}
