package files

import (
	"archive/zip"
	"bytes"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"io/fs"
	"os"
	"path"
	"path/filepath"
	"regexp"
	"strings"
	"time"
	"unicode/utf8"
)

// This is how an addon that Splat Labs exported gets into a game. It comes as
// one file, a zip of the addon's folder, and goes in a folder of its own in
// the game's addons. The zip may come from anyone, so nothing in it is
// believed: not its names, and not the sizes that it lists. What an addon.json
// means isn't known here, but in the game host (host/src/addon.ts).

// AddonEnding is what an exported addon's file ends with.
const AddonEnding = ".addon"

const (
	// addons is the folder that a game's addons are in.
	addons = "addons"
	// manifest is the file that says what an addon is.
	manifest = "addon.json"
	// The most an addon may be. They are the format's own limits, but for the
	// zip itself, which is as much as Splat Labs takes.
	mostZip        = 33_500_000
	mostManifest   = 1_000_000
	mostAddonFile  = 4_000_000
	mostAddonBytes = 32_000_000
	mostAddonFiles = 200
	// heads is how much of a file tells what it is, and how big a picture is.
	heads = 16 << 10
	// mostScriptBytes is more than the longest script: 20,000 letters of at
	// most 4 bytes.
	mostScriptBytes = 100_000
)

// addonFile is the name of a file beside an addon.json, as the format has it.
var addonFile = regexp.MustCompile(`^[a-z0-9][a-z0-9._-]{0,63}$`)

// Addon is an addon that was unpacked, and isn't in a game yet.
type Addon struct {
	// folder is what its folder will be called.
	folder string
	// json is its addon.json, as it came.
	json  []byte
	files map[string][]byte
}

// OpenAddon reads the addon in a file that the person named.
func OpenAddon(file string) (*Addon, error) {
	info, err := os.Stat(file)
	switch {
	case errors.Is(err, fs.ErrNotExist):
		return nil, Mistake(fmt.Sprintf("There is no file called %s.", file))
	case err != nil:
		return nil, fmt.Errorf("%s can't be read: %w.", file, reason(err))
	}
	if err := addonSize(filepath.Base(file), info.Size()); err != nil {
		return nil, err
	}
	data, err := whole(info, mostZip, func() (*os.File, error) { return os.Open(file) })
	if err != nil {
		return nil, fmt.Errorf("%s can't be read: %w.", file, reason(err))
	}
	return ReadAddon(filepath.Base(file), data)
}

// addonSize says what is wrong with a file before it is read.
func addonSize(name string, size int64) error {
	if !strings.HasSuffix(strings.ToLower(name), AddonEnding) {
		return Mistake(fmt.Sprintf("%s isn't an addon file: its name has to end with %s.", name, AddonEnding))
	}
	if size > mostZip {
		return errTooBig
	}
	return nil
}

var (
	errTooBig  = errors.New("That addon is too big.")
	errNotOpen = errors.New("That addon file can't be opened. It may be broken: export it again.")
)

// ReadAddon unpacks an addon. name is its file's own, with no folder.
func ReadAddon(name string, data []byte) (*Addon, error) {
	if err := addonSize(name, int64(len(data))); err != nil {
		return nil, err
	}
	packed, err := zip.NewReader(bytes.NewReader(data), int64(len(data)))
	if err != nil {
		return nil, errNotOpen
	}
	// Its folders, the copies a Mac adds, and hidden files are no part of it.
	var found []*zip.File
	top, atTop := "", false
	for _, each := range packed.File {
		if strings.HasSuffix(each.Name, "/") || strings.HasPrefix(each.Name, "__MACOSX/") ||
			strings.HasPrefix(each.Name, ".") && !strings.HasPrefix(each.Name, "..") || strings.Contains(each.Name, "/.") && !strings.Contains(each.Name, "/..") {
			continue
		}
		if len(found) > mostAddonFiles {
			return nil, errTooBig
		}
		found = append(found, each)
		atTop = atTop || each.Name == manifest
	}
	if !atTop && len(found) > 0 {
		folder, _, _ := strings.Cut(found[0].Name, "/")
		top = folder + "/"
	}
	a := &Addon{folder: addonFolder(strings.TrimSuffix(top, "/")), files: map[string][]byte{}}
	if top == "" {
		a.folder = addonFolder(name[:len(name)-len(AddonEnding)])
	}
	var size int64
	for _, each := range found {
		own, inTop := strings.CutPrefix(each.Name, top)
		if !inTop {
			return nil, errNoManifest
		}
		if strings.Contains(own, "/") {
			return nil, errors.New("An addon's files sit beside its addon.json, not in folders.")
		}
		if own != manifest && !(addonFile.MatchString(own) && allowed(own)) {
			return nil, fmt.Errorf("The addon has a file called %q, which isn't a name that an addon's file can have.", own)
		}
		if _, twice := a.files[own]; twice || own == manifest && a.json != nil {
			return nil, fmt.Errorf("The addon has two files called %s.", own)
		}
		most := int64(mostAddonFile)
		if own == manifest {
			most = mostManifest
		}
		if each.UncompressedSize64 > uint64(most) {
			return nil, errTooBig
		}
		bytes, err := unpack(each, most)
		if err != nil {
			return nil, err
		}
		if own == manifest {
			a.json = bytes
			continue
		}
		if size += int64(len(bytes)); size > mostAddonBytes {
			return nil, errTooBig
		}
		a.files[own] = bytes
	}
	if a.json == nil {
		return nil, errNoManifest
	}
	if !utf8.Valid(a.json) {
		return nil, fmt.Errorf("The addon's %s isn't plain text.", manifest)
	}
	return a, nil
}

var errNoManifest = errors.New("That file has no addon.json in it, so it isn't an addon.")

// unpack reads one file of a zip, and no more of it than there may be.
func unpack(packed *zip.File, most int64) ([]byte, error) {
	if !packed.Mode().IsRegular() {
		return nil, fmt.Errorf("The addon has something in it that isn't a file: %q.", packed.Name)
	}
	file, err := packed.Open()
	if err != nil {
		return nil, errNotOpen
	}
	defer file.Close()
	data, err := io.ReadAll(io.LimitReader(file, most+1))
	if err != nil {
		return nil, errNotOpen
	}
	if int64(len(data)) > most {
		return nil, errTooBig
	}
	return data, nil
}

var notInFolder = regexp.MustCompile(`[^a-z0-9]+`)

// addonFolder makes a folder's name out of any other.
func addonFolder(name string) string {
	name = strings.Trim(notInFolder.ReplaceAllString(strings.ToLower(name), "-"), "-")
	if len(name) > 40 {
		name = strings.TrimRight(name[:40], "-")
	}
	switch {
	case name == "":
		return "addon"
	case windowsOwn.MatchString(name):
		return "x-" + name
	case name == levels:
		// The folder of all the addons would look like a game.
		return name + "-addon"
	}
	return name
}

// Text is what is in its addon.json.
func (a *Addon) Text() string {
	return string(bytes.TrimPrefix(a.json, []byte("\uFEFF")))
}

// Heads are its files by name: the start of each, and all of a script.
func (a *Addon) Heads() map[string][]byte {
	starts := map[string][]byte{}
	for name, data := range a.files {
		most := heads
		if strings.HasSuffix(name, Ending) {
			most = mostScriptBytes
			// Not in the middle of a letter, or it wouldn't be text.
			for most < len(data) && !utf8.RuneStart(data[most]) {
				most++
			}
		}
		starts[name] = data[:min(len(data), most)]
	}
	return starts
}

// Keep drops all files but those that the addon.json names, and checks these
// against the sizes and hashes that it lists, when it does.
func (a *Addon) Keep(named []string) error {
	var listed struct{ Files map[string]json.RawMessage }
	var fields map[string]json.RawMessage
	if json.Unmarshal([]byte(a.Text()), &fields) == nil && fields["files"] != nil {
		if err := json.Unmarshal(fields["files"], &listed.Files); err != nil {
			return errNotOpen
		}
	}
	kept := map[string][]byte{}
	for _, name := range named {
		data, ok := a.files[name]
		if !ok {
			return fmt.Errorf("%s isn't in the addon.", name)
		}
		if listed.Files != nil {
			var entry struct {
				Bytes  float64
				SHA256 string
			}
			sum := sha256.Sum256(data)
			if json.Unmarshal(listed.Files[name], &entry) != nil || entry.Bytes != float64(len(data)) || entry.SHA256 != hex.EncodeToString(sum[:]) {
				return fmt.Errorf("%s isn't the file that the addon lists: its size or its hash is different. Export the addon again.", name)
			}
		}
		kept[name] = data
	}
	a.files = kept
	return nil
}

// Taken is why an addon isn't in the game yet: the game has one in the folder
// of this name.
type Taken struct {
	Name string
	// Free is a name that it could have instead.
	Free string
}

func (t Taken) Error() string {
	return fmt.Sprintf("There is an addon called %s in the game already.", t.Name)
}

// AddonChoice is what to do when the game has an addon of that name.
type AddonChoice int

const (
	// Refuse gives Taken, and changes nothing.
	Refuse AddonChoice = iota
	// Replace puts the new one in the place of the old one.
	Replace
	// Both gives the new one another name.
	Both
)

// putAddon writes an addon into a game's folder, and gives the path of its
// folder there. Nobody sees half of one: it is written beside the others
// under a hidden name first. away takes the old one out of the way, and gives
// what brings it back, and what is to be done once the new one is there.
func putAddon(root *os.Root, a *Addon, choice AddonChoice, away func(old string) (back, done func(), err error)) (string, error) {
	failed := func(err error) (string, error) {
		var wrong Mistake
		if errors.As(err, &wrong) {
			return "", wrong
		}
		return "", fmt.Errorf("The addon can't be put in the game: %w.", reason(err))
	}
	isThere, _, err := find(root, addons)
	if err != nil {
		return failed(err)
	}
	if !isThere {
		if err := root.Mkdir(addons, 0o755); err != nil {
			return failed(err)
		}
		// (It only goes when there is nothing in it.)
		defer root.Remove(addons)
	} else if info, err := root.Lstat(addons); err != nil {
		return failed(err)
	} else if !info.IsDir() {
		return failed(fmt.Errorf("%s isn't a folder", addons))
	}
	name := a.folder
	old, err := there(root, addons, name)
	if err != nil {
		return failed(err)
	}
	if old != "" {
		free := ""
		for count, is := 2, old; is != ""; count++ {
			free = fmt.Sprintf("%s-%d", a.folder, count)
			if is, err = there(root, addons, free); err != nil {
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
	half := filepath.Join(addons, fmt.Sprintf(".importing-%d", os.Getpid()))
	defer root.RemoveAll(half)
	root.RemoveAll(half)
	if err := root.Mkdir(half, 0o755); err != nil {
		return failed(err)
	}
	for file, data := range a.files {
		if err := writeWhole(root, filepath.Join(half, file), string(data), 0o644); err != nil {
			return failed(err)
		}
	}
	if err := writeWhole(root, filepath.Join(half, manifest), string(a.json), 0o644); err != nil {
		return failed(err)
	}
	at := path.Join(addons, name)
	back, done := func() {}, func() {}
	if old != "" {
		if back, done, err = away(at); err != nil {
			return failed(err)
		}
	}
	if err := root.Rename(half, filepath.FromSlash(at)); err != nil {
		back()
		return failed(err)
	}
	done()
	return at, nil
}

// PutAddon writes an addon into the game, and gives the path of its folder
// from the game's own. One that is replaced is gone.
func (f *Folder) PutAddon(a *Addon, choice AddonChoice) (string, error) {
	return putAddon(f.root, a, choice, func(old string) (back, done func(), err error) {
		at, aside := filepath.FromSlash(old), filepath.Join(addons, fmt.Sprintf(".replaced-%d", os.Getpid()))
		if err := f.root.RemoveAll(aside); err != nil {
			return nil, nil, err
		}
		return func() { f.root.Rename(aside, at) }, func() { f.root.RemoveAll(aside) }, f.root.Rename(at, aside)
	})
}

// PutAddon is a Folder's, but one that is replaced goes in the trash.
func (g *Game) PutAddon(a *Addon, choice AddonChoice, now time.Time) (string, error) {
	return putAddon(g.root, a, choice, func(old string) (back, done func(), err error) {
		nothing := func() {}
		return nothing, nothing, g.Delete(old, now)
	})
}

// GameHere opens the game that the person is in: in this folder, or in the
// nearest one above it that has a game.
func GameHere() (*Folder, error) {
	// (Of any name here, as it is only the folders above it that are looked in.)
	folder, _, found := gameAround(addons)
	if !found {
		return nil, Mistake("There is no game in this folder. Go to the folder of the game that the addon is for.")
	}
	return OpenGame(folder)
}
