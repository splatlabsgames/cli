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

// An addon that Splat Labs exported is one file, a zip of the addon's folder,
// and it stays that one file in a game. This is how it gets there, and how
// what is in it is read. The zip may come from anyone, so nothing in it is
// believed: not its names, and not the sizes that it lists. What an addon.json
// means isn't known here, but in the game host (packages/game-core/src/addon.ts).
//
// A file in an addon has a path, as if the addon were a folder:
// "addons/hammer.addon/swing.png". Nothing is unpacked to the disk.

// AddonEnding is what an exported addon's file ends with.
const AddonEnding = ".addon"

const (
	// addons is the folder that an addon is imported into.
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

// Addon is an addon that was read whole.
type Addon struct {
	// name is what its file will be called in a game.
	name string
	// data is the file, as it came.
	data []byte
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
	if !isAddon(name) {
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

// ReadAddon reads all that is in an addon. name is its file's own, with no
// folder.
func ReadAddon(name string, data []byte) (*Addon, error) {
	if err := addonSize(name, int64(len(data))); err != nil {
		return nil, err
	}
	packed, err := contents(bytes.NewReader(data), int64(len(data)))
	if err != nil {
		return nil, err
	}
	name = name[:len(name)-len(AddonEnding)]
	a := &Addon{name: safeName(name, "addon") + AddonEnding, data: data, files: map[string][]byte{}}
	var size int64
	for own, each := range packed {
		bytes, err := unpack(own, each)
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
	if !utf8.Valid(a.json) {
		return nil, errNotText
	}
	return a, nil
}

// contents gives the files in an addon by their names, with an addon.json
// among them. None of them is read yet.
func contents(from io.ReaderAt, size int64) (map[string]*zip.File, error) {
	packed, err := zip.NewReader(from, size)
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
	files := map[string]*zip.File{}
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
		if files[own] != nil {
			return nil, fmt.Errorf("The addon has two files called %s.", own)
		}
		files[own] = each
	}
	if files[manifest] == nil {
		return nil, errNoManifest
	}
	return files, nil
}

var errNoManifest = errors.New("That file has no addon.json in it, so it isn't an addon.")

var errNotText = fmt.Errorf("The addon's %s isn't plain text.", manifest)

// unpack reads one file of an addon, and no more of it than there may be.
func unpack(own string, packed *zip.File) ([]byte, error) {
	most := int64(mostAddonFile)
	if own == manifest {
		most = mostManifest
	}
	if packed.UncompressedSize64 > uint64(most) {
		return nil, errTooBig
	}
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

// isAddon says whether a file is an addon, by its name.
func isAddon(name string) bool {
	return strings.HasSuffix(strings.ToLower(name), AddonEnding)
}

// inAddon takes the path of a file in an addon apart: the addon, and the
// file's own name in it.
func inAddon(name string) (addon, own string, ok bool) {
	addon, own = path.Split(name)
	addon = strings.TrimSuffix(addon, "/")
	return addon, own, isAddon(addon) && addonFile.MatchString(own)
}

// zipped is an addon in a game that is open. What is in it is read when it is
// asked for.
type zipped struct {
	file  *os.File
	files map[string]*zip.File
}

func (z *zipped) Close() { z.file.Close() }

// openZipped opens an addon in a game. No link leads to it: whoever asks has
// seen to that.
func openZipped(root *os.Root, name string) (*zipped, error) {
	name = filepath.FromSlash(name)
	info, err := root.Lstat(name)
	if err != nil {
		return nil, fmt.Errorf("The addon can't be read: %w.", reason(err))
	}
	// (Opening a pipe would wait for ever.)
	if !info.Mode().IsRegular() {
		return nil, errors.New("The addon isn't a file.")
	}
	if info.Size() > mostZip {
		return nil, errTooBig
	}
	file, err := root.Open(name)
	if err != nil {
		return nil, fmt.Errorf("The addon can't be read: %w.", reason(err))
	}
	files, err := contents(file, info.Size())
	if err != nil {
		file.Close()
		return nil, err
	}
	return &zipped{file: file, files: files}, nil
}

// findZipped opens an addon by a name that may be any. It gives nil when there
// is none.
func findZipped(root *os.Root, name string) (*zipped, error) {
	if !allowed(name) {
		return nil, nil
	}
	there, _, err := find(root, name)
	if err != nil {
		return nil, fmt.Errorf("The addon can't be used: %w.", err)
	}
	if !there {
		return nil, nil
	}
	return openZipped(root, name)
}

// read gives a file in the addon, or nil when there is none of that name.
func (z *zipped) read(own string) ([]byte, error) {
	packed := z.files[own]
	if packed == nil {
		return nil, nil
	}
	return unpack(own, packed)
}

// text is what is in its addon.json.
func (z *zipped) text() (string, error) {
	data, err := z.read(manifest)
	if err != nil {
		return "", err
	}
	if !utf8.Valid(data) {
		return "", errNotText
	}
	return withoutMark(data), nil
}

// withoutMark is a file's words without the mark some programs start one with.
func withoutMark(data []byte) string {
	return string(bytes.TrimPrefix(data, []byte("\uFEFF")))
}

// Addon reads all of an addon that is in the game.
func (f *Folder) Addon(name string) (*Addon, error) {
	info, err := f.root.Lstat(filepath.FromSlash(name))
	if err != nil {
		return nil, fmt.Errorf("The addon can't be read: %w.", reason(err))
	}
	if info.Size() > mostZip {
		return nil, errTooBig
	}
	data, err := whole(info, mostZip, func() (*os.File, error) { return f.root.Open(filepath.FromSlash(name)) })
	if err != nil {
		return nil, fmt.Errorf("The addon can't be read: %w.", reason(err))
	}
	return ReadAddon(path.Base(name), data)
}

var notInName = regexp.MustCompile(`[^a-z0-9]+`)

// safeName makes a file's name out of any other, both without an ending: one
// that works on every system. otherwise is for when nothing is left of it.
func safeName(name, otherwise string) string {
	name = strings.Trim(notInName.ReplaceAllString(strings.ToLower(name), "-"), "-")
	if len(name) > 40 {
		name = strings.TrimRight(name[:40], "-")
	}
	switch {
	case name == "":
		return otherwise
	case windowsOwn.MatchString(name):
		return "x-" + name
	}
	return name
}

// Text is what is in its addon.json.
func (a *Addon) Text() string {
	return withoutMark(a.json)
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

// Taken is why something isn't in the game yet: the folder that it goes in has
// a file of this name.
type Taken struct {
	Name string
	// Free is a name that it could have instead.
	Free string
}

func (t Taken) Error() string {
	return fmt.Sprintf("There is an addon called %s in the game already.", t.Name)
}

// AddonChoice is what to do when the folder has a file of that name.
type AddonChoice int

const (
	// Refuse gives Taken, and changes nothing.
	Refuse AddonChoice = iota
	// Replace puts the new one in the place of the old one.
	Replace
	// Both gives the new one another name.
	Both
)

// putFile writes a file into one of a game's folders, which is made when it
// isn't there, and gives its path from the game's own, which is ".". what is the word for it
// in an error. away, when there is one, takes an old file out of the way:
// without it the old one is gone.
func putFile(root *os.Root, folder, name, what string, data []byte, choice AddonChoice, away func(old string) error) (string, error) {
	failed := func(err error) (string, error) {
		var wrong Mistake
		if errors.As(err, &wrong) {
			return "", wrong
		}
		return "", fmt.Errorf("The %s can't be put in the game: %w.", what, reason(err))
	}
	isThere, err := folder == ".", error(nil)
	if !isThere {
		if isThere, _, err = find(root, folder); err != nil {
			return failed(err)
		}
	}
	if !isThere {
		if err := root.Mkdir(folder, 0o755); err != nil {
			return failed(err)
		}
		// (It only goes when there is nothing in it.)
		defer root.Remove(folder)
	} else if info, err := root.Lstat(folder); err != nil {
		return failed(err)
	} else if !info.IsDir() {
		return failed(fmt.Errorf("%s isn't a folder", folder))
	}
	old, err := there(root, folder, name)
	if err != nil {
		return failed(err)
	}
	if old != "" {
		ending := path.Ext(name)
		stem, free := strings.TrimSuffix(name, ending), ""
		for count, is := 2, old; is != ""; count++ {
			free = fmt.Sprintf("%s-%d%s", stem, count, ending)
			if is, err = there(root, folder, free); err != nil {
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
	half := filepath.Join(folder, fmt.Sprintf(".importing-%d", os.Getpid()))
	defer root.Remove(half)
	if err := writeWhole(root, half, string(data), 0o644); err != nil {
		return failed(err)
	}
	at := path.Join(folder, name)
	if old != "" && away != nil {
		if err := away(at); err != nil {
			return failed(err)
		}
	}
	if err := root.Rename(half, filepath.FromSlash(at)); err != nil {
		return failed(err)
	}
	return at, nil
}

// PutAddon writes an addon's file into the game, as it came, and gives its
// path from the game's own folder. One that is replaced is gone.
func (f *Folder) PutAddon(a *Addon, choice AddonChoice) (string, error) {
	return putFile(f.root, addons, a.name, "addon", a.data, choice, nil)
}

// PutAddon is a Folder's, but one that is replaced goes in the trash, and it
// can go in any folder of the game (see put).
func (g *Game) PutAddon(a *Addon, folder *string, choice AddonChoice, now time.Time) (string, error) {
	return g.put(folder, addons, a.name, "addon", a.data, choice, now)
}

// put writes a file into the folder that a page names, "" for the game's own.
// nil is the usual one for its kind, which is made when it isn't there. One
// that is replaced goes in the trash.
func (g *Game) put(folder *string, usual, name, what string, data []byte, choice AddonChoice, now time.Time) (string, error) {
	in := usual
	if folder != nil {
		if err := g.takes(*folder, name); err != nil {
			return "", err
		}
		in = path.Clean(*folder)
	}
	return putFile(g.root, in, name, what, data, choice, func(old string) error { return g.Delete(old, now) })
}

// takes checks a folder that a page names for a file to go in.
func (g *Game) takes(folder, name string) error {
	if folder != "" {
		if _, there, err := g.at(folder); err != nil {
			return err
		} else if !there {
			return Mistake("The folder it goes in isn't there any more.")
		} else if info, err := g.root.Lstat(filepath.FromSlash(folder)); err != nil || !info.IsDir() {
			return Mistake(fmt.Sprintf("%s isn't a folder.", path.Base(folder)))
		}
	}
	// (What is in a folder with an addon's name is taken for an addon's own.)
	at := path.Join(folder, name)
	if _, _, isPacked := inAddon(at); isPacked || !reachable(at) {
		return Mistake(fmt.Sprintf("A file can't go in %s. Pick another folder.", folder))
	}
	return nil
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
