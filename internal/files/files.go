// Package files decides which files a script may name, and reads and writes
// them. Nothing else in this program opens a file for a script. What a
// script writes goes in Saved. Only "splat format" and Splat Studio change a
// script itself.
package files

import (
	"bytes"
	"errors"
	"fmt"
	"io"
	"io/fs"
	"os"
	"path"
	"path/filepath"
	"regexp"
	"strings"
	"unicode"
	"unicode/utf8"
)

// Ending is what a script's file ends with.
const Ending = ".splatscript"

// mostBytes is far more than a script can be. It keeps a wrong file, like a
// video, from being read whole.
const mostBytes = 1 << 20

// Mistake is a path that names no script, so it was written wrong.
type Mistake string

func (m Mistake) Error() string { return string(m) }

// Folder is a script's folder, or a game's: all that it can reach.
type Folder struct {
	root *os.Root
	// path is the folder as the person wrote it, to show.
	path string
}

// OpenScript reads the script at a path, and opens its folder. name is what
// an import would call it.
func OpenScript(file string) (folder *Folder, name, source string, err error) {
	info, err := os.Stat(file)
	switch {
	case errors.Is(err, fs.ErrNotExist):
		return nil, "", "", Mistake(fmt.Sprintf("There is no file called %s.", file))
	case err != nil:
		return nil, "", "", fmt.Errorf("%s can't be read: %w", file, reason(err))
	case !strings.HasSuffix(file, Ending):
		return nil, "", "", Mistake(fmt.Sprintf("%s isn't a script: its name has to end with %s.", file, Ending))
	}
	root, err := os.OpenRoot(filepath.Dir(file))
	if err != nil {
		return nil, "", "", fmt.Errorf("%s can't be read: %w", file, reason(err))
	}
	folder = &Folder{root: root, path: filepath.Dir(file)}
	// This one the person named, so it may be a link to somewhere else.
	source, err = read(info, mostBytes, func() (*os.File, error) { return os.Open(file) })
	if err != nil {
		root.Close()
		return nil, "", "", fmt.Errorf("%s can't be read: %w", file, reason(err))
	}
	return folder, strings.TrimSuffix(filepath.Base(file), Ending), source, nil
}

// Close lets go of the folder.
func (f *Folder) Close() { f.root.Close() }

// Shown is the file of the script with this name, for people to read.
func (f *Folder) Shown(name string) string {
	return filepath.Join(f.path, filepath.FromSlash(name)+Ending)
}

// Library reads the script an import names, in the folder or one inside it.
// It gives nil when there is none, or when a script may not have it.
func (f *Folder) Library(name string) (*string, error) {
	if !allowed(name) || !f.has(name+Ending) {
		return nil, nil
	}
	source, err := readAt(f.root, filepath.FromSlash(name+Ending), mostBytes)
	if errors.Is(err, fs.ErrNotExist) {
		return nil, nil
	}
	if err != nil {
		return nil, fmt.Errorf("%s can't be read: %w", f.Shown(name), reason(err))
	}
	return &source, nil
}

// has says whether a file is there by just this name. Windows and Macs would
// find "Treasure" for "treasure", and the game would then break on Linux.
func (f *Folder) has(name string) bool {
	folder := "."
	for _, part := range strings.Split(name, "/") {
		entries, err := fs.ReadDir(f.root.FS(), folder)
		if err != nil {
			return false
		}
		found := false
		for _, entry := range entries {
			found = found || entry.Name() == part
		}
		if !found {
			return false
		}
		folder = path.Join(folder, part)
	}
	return true
}

func readAt(root *os.Root, name string, most int64) (string, error) {
	info, err := root.Stat(name)
	if err != nil {
		return "", err
	}
	return read(info, most, func() (*os.File, error) { return root.Open(name) })
}

// read looks at what is there before it opens it: opening a pipe would wait
// for ever.
func read(info fs.FileInfo, most int64, open func() (*os.File, error)) (string, error) {
	data, err := whole(info, most, open)
	if err != nil {
		return "", err
	}
	return text(data)
}

// whole is all that is in a file, as it is on the disk.
func whole(info fs.FileInfo, most int64, open func() (*os.File, error)) ([]byte, error) {
	if !info.Mode().IsRegular() {
		return nil, errors.New("it isn't a file")
	}
	file, err := open()
	if err != nil {
		return nil, err
	}
	defer file.Close()
	data, err := io.ReadAll(io.LimitReader(file, most+1))
	if err != nil {
		return nil, err
	}
	if int64(len(data)) > most {
		return nil, errors.New("it is too big for a script")
	}
	return data, nil
}

// text is a file's words: without the mark some Windows programs start a
// file with, and with every line ending the same.
func text(data []byte) (string, error) {
	data = bytes.TrimPrefix(data, []byte("\uFEFF"))
	if !utf8.Valid(data) || bytes.IndexByte(data, 0) >= 0 {
		return "", errors.New("it isn't plain text. Save it as UTF-8")
	}
	return strings.NewReplacer("\r\n", "\n", "\r", "\n").Replace(string(data)), nil
}

// reason is an error without the path in it, which is said already.
func reason(err error) error {
	var at *fs.PathError
	if errors.As(err, &at) {
		return at.Err
	}
	return err
}

// windowsOwn are names Windows keeps for itself, whatever comes after a dot.
var windowsOwn = regexp.MustCompile(`(?i)^(con|prn|aux|nul|com[0-9¹²³]|lpt[0-9¹²³])(\..*)?$`)

// allowed says whether a script may use this name for a file, with "/"
// between folders. A name has to work on every system, so that a game made
// on one can be played on another. What starts with a dot is the tools'.
func allowed(name string) bool {
	if name == "" || len(name) > 200 || !utf8.ValidString(name) {
		return false
	}
	for _, part := range strings.Split(name, "/") {
		if part == "" || strings.HasPrefix(part, ".") ||
			strings.HasSuffix(part, ".") || strings.TrimSpace(part) != part ||
			strings.ContainsAny(part, `\:*?"<>|`) ||
			strings.ContainsFunc(part, unicode.IsControl) ||
			windowsOwn.MatchString(part) {
			return false
		}
	}
	return true
}
