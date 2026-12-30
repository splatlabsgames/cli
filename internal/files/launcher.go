package files

import (
	"errors"
	"fmt"
	"hash/fnv"
	"io/fs"
	"os"
	"path/filepath"
	"runtime"
	"strings"
	"unicode"
	"unicode/utf8"
)

// On Linux a desktop shows a window's icon in its dock when a launcher file
// says which picture goes with the window: a .desktop file among the
// person's own, outside the game's folder. Some desktops show nothing
// without one, and under Wayland there is no other way. So a game with a
// window and an icon gets a launcher file, which stays for the next time the
// game is played: a desktop takes some seconds to see a new one.

// Class is what the desktop knows a game's window by: a name for this
// folder and no other, which the game's launcher file has too.
func (f *Folder) Class() string {
	whole, ok := f.whole()
	if !ok {
		return "splat"
	}
	hash := fnv.New64a()
	hash.Write([]byte(whole))
	return fmt.Sprintf("splat-%016x", hash.Sum64())
}

// whole is the folder from the top of the disk, by its real name.
func (f *Folder) whole() (string, bool) {
	whole, err := filepath.Abs(f.path)
	if err != nil {
		return "", false
	}
	if really, err := filepath.EvalSymlinks(whole); err == nil {
		whole = really
	}
	return whole, true
}

// launchers is the folder a desktop reads a person's launcher files from,
// or "" on a system that has none.
func launchers() string {
	if runtime.GOOS != "linux" {
		return ""
	}
	data := os.Getenv("XDG_DATA_HOME")
	if !filepath.IsAbs(data) {
		home, err := os.UserHomeDir()
		if err != nil {
			return ""
		}
		data = filepath.Join(home, ".local", "share")
	}
	return filepath.Join(data, "applications")
}

// Launcher writes the game's launcher file, so that the desktop shows the
// game's window with its icon: a PNG picture of the game's, as a script
// names it. With "" for the icon it removes the file. title is what the
// desktop calls the game. Where a system has no launcher files, nothing
// happens.
func (f *Folder) Launcher(title, icon string) error {
	at := launchers()
	whole, ok := f.whole()
	if at == "" || !ok {
		return nil
	}
	file := f.Class() + ".desktop"
	if icon == "" {
		if err := os.Remove(filepath.Join(at, file)); err != nil && !errors.Is(err, fs.ErrNotExist) {
			return reason(err)
		}
		return nil
	}
	if !allowed(icon) || !strings.HasSuffix(icon, ".png") || !f.has(icon) {
		return errors.New("there is no such picture")
	}
	program, err := os.Executable()
	if err != nil {
		return reason(err)
	}
	text, err := launcher(f.Class(), title, filepath.Join(whole, filepath.FromSlash(icon)), program, whole)
	if err != nil {
		return err
	}
	if err := os.MkdirAll(at, 0o755); err != nil {
		return reason(err)
	}
	root, err := os.OpenRoot(at)
	if err != nil {
		return reason(err)
	}
	defer root.Close()
	// A desktop reads every launcher again when one changes, so one that
	// already says all this is left alone.
	if was, err := readAt(root, file, mostBytes); err == nil && was == text {
		return nil
	}
	return replace(root, file, text)
}

// launcher is what a game's launcher file says. program is this program and
// folder the game's, both from the top of the disk, and so is icon.
func launcher(class, title, icon, program, folder string) (string, error) {
	for _, text := range []string{title, icon, program, folder} {
		// A launcher file is lines of UTF-8, so these it can't say.
		if !utf8.ValidString(text) || strings.ContainsFunc(text, unicode.IsControl) {
			return "", errors.New("a launcher file can't say the name of the game's folder")
		}
	}
	return strings.Join([]string{
		"# splat wrote this, so that the desktop shows this game's window with its icon.",
		"# It can be deleted: playing the game writes it again.",
		"[Desktop Entry]",
		"Type=Application",
		"Name=" + said(title),
		"Icon=" + said(icon),
		"Exec=" + said(quoted(program)+" run "+quoted(folder)),
		"Terminal=true",
		"StartupWMClass=" + class,
		// It is not one of the person's programs, to list with them.
		"NoDisplay=true",
		"X-Splat-Game=" + said(folder),
		"",
	}, "\n"), nil
}

// said is a value as a launcher file writes it.
func said(value string) string {
	value = strings.ReplaceAll(value, `\`, `\\`)
	// A space at the start would be left out.
	if strings.HasPrefix(value, " ") {
		value = `\s` + value[1:]
	}
	return value
}

// quoted is one word of a launcher file's command, however it is spelled.
func quoted(word string) string {
	var out strings.Builder
	out.WriteByte('"')
	for _, letter := range word {
		switch letter {
		case '"', '`', '$', '\\':
			out.WriteByte('\\')
		case '%':
			// One "%" starts a code for the desktop to fill in.
			out.WriteByte('%')
		}
		out.WriteRune(letter)
	}
	out.WriteByte('"')
	return out.String()
}
