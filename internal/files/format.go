package files

import (
	"bytes"
	"errors"
	"fmt"
	"io/fs"
	"os"
	"path/filepath"
	"strings"
)

// OpenScripts opens what "splat format" was given: a script, or a folder
// with every script in it and in the folders in it. It needs no game. The
// names are as an import would have them, from the folder that is opened.
//
// What starts with a dot is the tools', and is left out. So is a link: it
// could lead out of the folder, and the script it leads to isn't here.
func OpenScripts(path string) (folder *Folder, names []string, err error) {
	info, err := os.Lstat(path)
	if err == nil && info.IsDir() {
		return openAll(filepath.Clean(path))
	}
	switch {
	case errors.Is(err, fs.ErrNotExist):
		return nil, nil, Mistake(fmt.Sprintf("There is no file or folder called %s.", path))
	case err != nil:
		return nil, nil, fmt.Errorf("%s can't be read: %w", path, reason(err))
	case !strings.HasSuffix(path, Ending):
		return nil, nil, Mistake(fmt.Sprintf("%s isn't a script: its name has to end with %s.", path, Ending))
	case info.Mode()&fs.ModeSymlink != 0:
		return nil, nil, fmt.Errorf("%s can't be formatted: it is a link. Name the file it leads to.", path)
	}
	root, err := os.OpenRoot(filepath.Dir(path))
	if err != nil {
		return nil, nil, fmt.Errorf("%s can't be read: %w", path, reason(err))
	}
	folder = &Folder{root: root, path: filepath.Dir(path)}
	return folder, []string{strings.TrimSuffix(filepath.Base(path), Ending)}, nil
}

func openAll(path string) (*Folder, []string, error) {
	root, err := os.OpenRoot(path)
	if err != nil {
		return nil, nil, fmt.Errorf("%s can't be read: %w", path, reason(err))
	}
	folder := &Folder{root: root, path: path}
	var names []string
	entries := 0
	err = fs.WalkDir(root.FS(), ".", func(name string, entry fs.DirEntry, err error) error {
		if err != nil {
			return fmt.Errorf("%s can't be read: %w", folder.ShownPath(name), reason(err))
		}
		if name == "." {
			return nil
		}
		if strings.HasPrefix(entry.Name(), ".") {
			if entry.IsDir() {
				return fs.SkipDir
			}
			return nil
		}
		if entries++; entries > mostEntries {
			return fmt.Errorf("there are more than %d files in %s. Is it the folder you meant?", mostEntries, folder.shownFolder())
		}
		// An addon's scripts stay as they were made.
		if name == addons && entry.IsDir() && IsGame(path) {
			return fs.SkipDir
		}
		if entry.Type().IsRegular() && strings.HasSuffix(name, Ending) {
			names = append(names, strings.TrimSuffix(name, Ending))
		}
		return nil
	})
	if err == nil && len(names) == 0 {
		err = Mistake(fmt.Sprintf("There are no scripts in %s.", folder.shownFolder()))
	}
	if err != nil {
		root.Close()
		return nil, nil, err
	}
	return folder, names, nil
}

// Source reads a script as "splat format" has it: with every line ending
// the same, and whether they were the two letters Windows ends a line with.
func (f *Folder) Source(name string) (source string, windows bool, err error) {
	file := filepath.FromSlash(name + Ending)
	info, err := f.root.Lstat(file)
	if err != nil {
		return "", false, reason(err)
	}
	data, err := whole(info, mostBytes, func() (*os.File, error) { return f.root.Open(file) })
	if err != nil {
		return "", false, reason(err)
	}
	source, err = text(data)
	return source, bytes.Contains(data, []byte("\r\n")), err
}

// Rewrite puts a script's new text where the old one was, for whoever could
// read and change that one. The old one stays until the new one is whole.
// With what Splat Studio saves (studio.go), this is the only way a script's
// own file is changed.
func (f *Folder) Rewrite(name, source string, windows bool) error {
	return rewrite(f.root, filepath.FromSlash(name+Ending), source, windows)
}

func rewrite(root *os.Root, file, source string, windows bool) error {
	info, err := root.Lstat(file)
	if err != nil {
		return reason(err)
	}
	if !info.Mode().IsRegular() {
		return errors.New("it isn't a file")
	}
	if windows {
		source = strings.ReplaceAll(source, "\n", "\r\n")
	}
	// Beside it, so that it is on the same disk.
	half := filepath.Join(filepath.Dir(file), fmt.Sprintf(".writing-%d", os.Getpid()))
	err = writeWhole(root, half, source, info.Mode().Perm())
	if err == nil {
		// What was asked for when it was made may have been cut down.
		err = root.Chmod(half, info.Mode().Perm())
	}
	if err == nil {
		err = root.Rename(half, file)
	}
	if err != nil {
		root.Remove(half)
		return reason(err)
	}
	return nil
}
