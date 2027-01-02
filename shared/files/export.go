package files

import (
	"archive/zip"
	"bytes"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io/fs"
	"maps"
	"os"
	"path"
	"path/filepath"
	"slices"
	"strings"
	"time"
	"unicode/utf8"
)

// This is how an addon or a picture gets out of a game, for Splat Studio. A
// file goes as it is. An addon that is still a folder is made into the one
// file that Splat Labs would have exported.

// Export is something of a game's that can go elsewhere. One of the two is set.
type Export struct {
	// Data is all that is in an addon's file or a picture.
	Data []byte
	// Addon is what is in an addon's folder. It isn't checked, and Pack makes
	// it a file.
	Addon *Addon
}

// addonEndings are what the files of an addon end with.
var addonEndings = []string{".png", ".webp", ".wav", ".ogg", Ending}

// Export reads an addon or a picture of the game, by the name that a page has
// for it.
func (g *Game) Export(name string) (*Export, error) {
	kind, err := g.kindAt(name)
	if err != nil {
		return nil, err
	}
	switch kind {
	case KindFolder:
		addon, err := g.addonFolder(name)
		if err != nil {
			return nil, err
		}
		return &Export{Addon: addon}, nil
	case KindAddon, KindPicture:
		data, err := g.exported(name, mostCopiedSize)
		if err != nil {
			return nil, err
		}
		return &Export{Data: data}, nil
	}
	return nil, Mistake("Only addons and pictures can be exported.")
}

// exported is all that is in a file, if it isn't bigger than this.
func (g *Game) exported(name string, most int64) ([]byte, error) {
	file := filepath.FromSlash(name)
	info, err := g.root.Lstat(file)
	if err == nil && info.Size() > most {
		return nil, Mistake(fmt.Sprintf("%s is too big to export.", path.Base(name)))
	}
	var data []byte
	if err == nil {
		data, err = whole(info, most, func() (*os.File, error) { return g.root.Open(file) })
	}
	if err != nil {
		return nil, fmt.Errorf("%s can't be read: %w.", path.Base(name), reason(err))
	}
	return data, nil
}

// addonFolder reads the addon in a folder of the game: its addon.json, and the
// files beside it that an addon can have. Anything else there is no part of it.
func (g *Game) addonFolder(name string) (*Addon, error) {
	entries, err := fs.ReadDir(g.root.FS(), name)
	if err != nil {
		return nil, fmt.Errorf("The addon can't be read: %w.", reason(err))
	}
	a := &Addon{name: safeName(path.Base(name), "addon") + AddonEnding, files: map[string][]byte{}}
	size := 0
	for _, entry := range entries {
		own := entry.Name()
		if !entry.Type().IsRegular() {
			continue
		}
		if own == manifest {
			if a.json, err = g.exported(path.Join(name, own), mostManifest); err != nil {
				return nil, err
			}
			continue
		}
		if !addonFile.MatchString(own) || !allowed(own) || !slices.Contains(addonEndings, path.Ext(own)) {
			continue
		}
		data, err := g.exported(path.Join(name, own), mostAddonFile)
		if err != nil {
			return nil, err
		}
		a.files[own] = data
		if size += len(data); len(a.files) > mostAddonFiles || size > mostAddonBytes {
			return nil, errTooBig
		}
	}
	if a.json == nil {
		return nil, Mistake("That folder has no addon.json in it, so it isn't an addon.")
	}
	if !utf8.Valid(a.json) {
		return nil, errNotText
	}
	a.relist()
	return a, nil
}

// listed is what an addon.json says of one of its files.
type listed struct {
	Bytes  int    `json:"bytes"`
	SHA256 string `json:"sha256"`
}

// relist puts the size and the hash that each file has now in the list that
// the addon.json has of them. A file in a folder may have been changed since
// it was written, and the addon would be refused wherever it is imported. The
// rest of the addon.json stays as it is, and so does one that has no such list
// or is wrong: whoever checks the addon tells of that.
func (a *Addon) relist() {
	text := a.Text()
	start, end, ok := valueOf(text, "files")
	var files map[string]json.RawMessage
	if !ok || json.Unmarshal([]byte(text[start:end]), &files) != nil {
		return
	}
	changed := false
	for name := range files {
		data, ok := a.files[name]
		if !ok {
			continue
		}
		sum := sha256.Sum256(data)
		now := listed{len(data), hex.EncodeToString(sum[:])}
		var was listed
		if json.Unmarshal(files[name], &was) == nil && was == now {
			continue
		}
		entry, err := json.Marshal(now)
		if err != nil {
			return
		}
		files[name], changed = entry, true
	}
	if !changed {
		return
	}
	written, err := json.MarshalIndent(files, "  ", "  ")
	if err != nil {
		return
	}
	a.json = []byte(text[:start] + string(written) + text[end:])
}

// valueOf finds where a field's value is in the text of a JSON object.
func valueOf(text, field string) (start, end int, ok bool) {
	from := json.NewDecoder(strings.NewReader(text))
	if first, err := from.Token(); err != nil || first != json.Delim('{') {
		return 0, 0, false
	}
	for from.More() {
		name, err := from.Token()
		var value json.RawMessage
		if err != nil || from.Decode(&value) != nil {
			return 0, 0, false
		}
		if name == field {
			// (Of two by one name, the last one counts.)
			end = int(from.InputOffset())
			start, ok = end-len(value), true
		}
	}
	return start, end, ok && text[start] == '{'
}

// FileName is what the addon's own file is called.
func (a *Addon) FileName() string { return a.name }

// Pack makes one file of the addon, as Splat Labs does: a zip of its folder,
// the addon.json first. Nothing in it is squeezed, as pictures and sounds are
// already.
func (a *Addon) Pack() ([]byte, error) {
	var out bytes.Buffer
	to := zip.NewWriter(&out)
	folder, now := strings.TrimSuffix(a.name, AddonEnding), time.Now()
	add := func(name string, data []byte) error {
		file, err := to.CreateHeader(&zip.FileHeader{Name: folder + "/" + name, Method: zip.Store, Modified: now})
		if err == nil {
			_, err = file.Write(data)
		}
		return err
	}
	err := add(manifest, a.json)
	for _, name := range slices.Sorted(maps.Keys(a.files)) {
		err = errors.Join(err, add(name, a.files[name]))
	}
	if err = errors.Join(err, to.Close()); err != nil {
		return nil, fmt.Errorf("The addon can't be packed: %w.", err)
	}
	return out.Bytes(), nil
}

// WriteOut writes a file where the person said, anywhere on their computer. It
// takes the place of one that is there, and nobody sees half of it.
func WriteOut(file string, data []byte) error {
	failed := func(err error) error {
		return fmt.Errorf("%s can't be written: %w.", filepath.Base(file), reason(err))
	}
	if info, err := os.Stat(file); err == nil && !info.Mode().IsRegular() {
		return failed(errors.New("something that isn't a file is there"))
	}
	root, err := os.OpenRoot(filepath.Dir(file))
	if err != nil {
		return failed(err)
	}
	defer root.Close()
	if err := writeNew(root, filepath.Base(file), string(data)); err != nil {
		return failed(err)
	}
	return nil
}
