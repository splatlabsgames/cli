package files

import (
	"bytes"
	"errors"
	"os"
	"path/filepath"
	"strings"
)

// mostPicture is the most a picture's file can be.
const mostPicture = 1 << 20

// png is what every PNG file starts with.
var png = []byte("\x89PNG\r\n\x1a\n")

// Picture gives what is in a PNG picture of the game's, which a script names
// with "/" between folders. The error is why a game can't have it, without
// the name.
func (f *Folder) Picture(name string) ([]byte, error) {
	if !allowed(name) || !strings.HasSuffix(name, ".png") {
		return nil, errors.New("a script can't have it")
	}
	if !f.has(name) {
		return nil, errors.New("there is no such file")
	}
	at := filepath.FromSlash(name)
	info, err := f.root.Stat(at)
	if err != nil {
		return nil, reason(err)
	}
	if info.Size() > mostPicture {
		return nil, errors.New("it is too big: a picture can be 1 MB")
	}
	data, err := whole(info, mostPicture, func() (*os.File, error) { return f.root.Open(at) })
	if err != nil {
		return nil, reason(err)
	}
	if !bytes.HasPrefix(data, png) {
		return nil, errors.New("it isn't a PNG picture")
	}
	return data, nil
}
