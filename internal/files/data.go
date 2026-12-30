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

// Saved is the folder in a game's own that the game writes to. It is the only
// one, so playing never changes the game. What starts with a dot in it is
// this program's.
const Saved = ".save"

const (
	// mostData is more than any file a script can use.
	mostData = 4 << 20
	// mostSaved is what all that a game keeps can come to.
	mostSaved = 10 << 20
	// block is the least a file or folder counts as, as on most disks.
	// Without it a game could make files with nothing in them for ever.
	block = 4 << 10
)

// ReadOwn gives what is in a JSON or text file that a game came with, and
// never what the game wrote itself. It is for a test, which has to find the
// same file whoever has played the game. It gives nil when there is none.
func (f *Folder) ReadOwn(name string) (*string, error) {
	if !readable(name) {
		return nil, errors.New("a script can't have it")
	}
	return readIn(f.root, name)
}

// readable says whether a script may read a file by this name.
func readable(name string) bool {
	return allowed(name) && (strings.HasSuffix(name, ".json") || strings.HasSuffix(name, ".txt"))
}

// Writable says whether a script may write a file by this name.
func Writable(name string) bool {
	return allowed(name) && strings.HasSuffix(name, ".json")
}

// Read gives what is in a game's JSON or text file: what the game wrote
// itself, or else the one it came with. It gives nil when there is none.
func (f *Folder) Read(name string) (*string, error) {
	json := strings.HasSuffix(name, ".json")
	if !readable(name) {
		return nil, errors.New("a script can't have it")
	}
	if json {
		saved, err := f.saved()
		if err != nil {
			return nil, err
		}
		if saved != nil {
			defer saved.Close()
			if text, err := readIn(saved, name); text != nil || err != nil {
				return text, err
			}
		}
	}
	return readIn(f.root, name)
}

func readIn(root *os.Root, name string) (*string, error) {
	there, _, err := find(root, name)
	if err != nil || !there {
		return nil, err
	}
	text, err := readAt(root, filepath.FromSlash(name), mostData)
	if err != nil {
		return nil, reason(err)
	}
	return &text, nil
}

// saved opens the folder the game writes to. It gives nil when there is none.
func (f *Folder) saved() (*os.Root, error) {
	info, err := f.root.Lstat(Saved)
	if errors.Is(err, fs.ErrNotExist) {
		return nil, nil
	}
	if err != nil {
		return nil, reason(err)
	}
	// A game someone downloaded may have made it a link, to a tool's folder.
	if !info.IsDir() {
		return nil, fmt.Errorf("%s isn't a folder", Saved)
	}
	root, err := f.root.OpenRoot(Saved)
	if err != nil {
		return nil, reason(err)
	}
	return root, nil
}

// find says whether a file is there by just this name, and how many of the
// folders it is in are missing. A link is an error: it could lead to what the
// name itself may not. So is a name that differs only in its capitals from
// one that is there, as Windows and Macs would take the two for one file.
func find(root *os.Root, name string) (there bool, missing int, err error) {
	parts := strings.Split(name, "/")
	folder := "."
	for at, part := range parts {
		entries, err := fs.ReadDir(root.FS(), folder)
		if err != nil {
			return false, 0, reason(err)
		}
		found := false
		for _, entry := range entries {
			switch {
			case entry.Name() == part:
				found = true
				if entry.Type()&fs.ModeSymlink != 0 {
					return false, 0, fmt.Errorf("%q is a link", path.Join(folder, part))
				}
				if at < len(parts)-1 && !entry.IsDir() {
					return false, 0, fmt.Errorf("%q isn't a folder", path.Join(folder, part))
				}
			case strings.EqualFold(entry.Name(), part):
				err = fmt.Errorf("%q is there, with other capitals", path.Join(folder, entry.Name()))
			}
		}
		if !found {
			return false, len(parts) - 1 - at, err
		}
		folder = path.Join(folder, part)
	}
	return true, 0, nil
}

// Write keeps a game's JSON file. The old one stays until the new one is
// whole, so a game that is stopped halfway doesn't lose it.
func (f *Folder) Write(name, text string) error {
	if !Writable(name) {
		return errors.New("a script can't write it")
	}
	saved, err := f.makeSaved()
	if err != nil {
		return err
	}
	defer saved.Close()
	_, missing, err := find(saved, name)
	if err != nil {
		return err
	}
	used, err := size(saved, name)
	if err != nil {
		return reason(err)
	}
	if used+blocks(int64(len(text)))+int64(missing)*block > mostSaved {
		return fmt.Errorf("what a game keeps can be %d MB in all, and this is past it", mostSaved>>20)
	}
	file := filepath.FromSlash(name)
	if err := saved.MkdirAll(filepath.Dir(file), 0o755); err != nil {
		return reason(err)
	}
	return replace(saved, file, text)
}

// makeSaved opens the folder the game writes to, and makes it first when
// there is none.
func (f *Folder) makeSaved() (*os.Root, error) {
	saved, err := f.saved()
	if saved != nil || err != nil {
		return saved, err
	}
	if err := f.root.Mkdir(Saved, 0o755); err != nil {
		return nil, reason(err)
	}
	return f.saved()
}

// replace writes a file beside the old one, and then puts it in its place.
func replace(root *os.Root, file, text string) error {
	half := fmt.Sprintf(".writing-%d", os.Getpid())
	if err := writeWhole(root, half, text, 0o644); err != nil {
		root.Remove(half)
		return reason(err)
	}
	if err := root.Rename(half, file); err != nil {
		root.Remove(half)
		return reason(err)
	}
	return nil
}

// writeWhole makes a file that isn't there yet. mode is who may read and
// change it.
func writeWhole(root *os.Root, name, text string, mode fs.FileMode) error {
	// One left by a program with the same number, that was stopped.
	if err := root.Remove(name); err != nil && !errors.Is(err, fs.ErrNotExist) {
		return err
	}
	file, err := root.OpenFile(name, os.O_CREATE|os.O_EXCL|os.O_WRONLY, mode)
	if err != nil {
		return err
	}
	_, err = file.WriteString(text)
	return errors.Join(err, file.Sync(), file.Close())
}

// size is what a game wrote comes to, but for one file.
func size(root *os.Root, but string) (int64, error) {
	var all int64
	err := fs.WalkDir(root.FS(), ".", func(name string, entry fs.DirEntry, err error) error {
		if err != nil || name == "." || name == but || name == keptGame {
			return err
		}
		if !entry.Type().IsRegular() {
			all += block
			return nil
		}
		info, err := entry.Info()
		if errors.Is(err, fs.ErrNotExist) {
			return nil
		}
		if err == nil {
			all += blocks(info.Size())
		}
		return err
	})
	return all, err
}

func blocks(size int64) int64 { return max(1, (size+block-1)/block) * block }
