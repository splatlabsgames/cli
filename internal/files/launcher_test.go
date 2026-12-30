package files

import (
	"os"
	"path/filepath"
	"regexp"
	"runtime"
	"strings"
	"testing"
)

func TestLauncherText(t *testing.T) {
	got, err := launcher("splat-0123", `Pond \ Game`, "/home/me/my games/pond/icons/a.png", "/usr/bin/splat", "/home/me/my games/pond")
	if err != nil {
		t.Fatal(err)
	}
	for _, line := range []string{
		"[Desktop Entry]",
		"Type=Application",
		`Name=Pond \\ Game`,
		"Icon=/home/me/my games/pond/icons/a.png",
		`Exec="/usr/bin/splat" run "/home/me/my games/pond"`,
		"Terminal=true",
		"StartupWMClass=splat-0123",
		"NoDisplay=true",
		"X-Splat-Game=/home/me/my games/pond",
	} {
		if !strings.Contains("\n"+got, "\n"+line+"\n") {
			t.Errorf("no line %q in:\n%s", line, got)
		}
	}
}

// A folder's name can have anything in it, and the command still has two
// words and no code for the desktop to fill in.
func TestLauncherQuotes(t *testing.T) {
	got, err := launcher("splat-0123", " Pond", "/g/a.png", "/usr/bin/splat", "/g/a\"b`c$d\\e%f g")
	if err != nil {
		t.Fatal(err)
	}
	for _, line := range []string{
		`Name=\sPond`,
		`Exec="/usr/bin/splat" run "/g/a\\"b\\` + "`" + `c\\$d\\\\e%%f g"`,
		`X-Splat-Game=/g/a"b` + "`" + `c$d\\e%f g`,
	} {
		if !strings.Contains("\n"+got, "\n"+line+"\n") {
			t.Errorf("no line %q in:\n%s", line, got)
		}
	}
	for _, folder := range []string{"/g/a\nb", "/g/a\x00b", "/g/a\xffb", "/g/a\tb"} {
		if got, err := launcher("splat-0123", "Pond", "/g/a.png", "/usr/bin/splat", folder); err == nil {
			t.Errorf("%q gave:\n%s", folder, got)
		}
	}
}

func TestClass(t *testing.T) {
	one := folder(t, map[string]string{"a.json": "1"})
	other := folder(t, map[string]string{"a.json": "1"})
	class := regexp.MustCompile(`^splat-[0-9a-f]{16}$`)
	if !class.MatchString(one.Class()) || one.Class() == other.Class() {
		t.Errorf("got %q and %q", one.Class(), other.Class())
	}
	// The same folder by another path is the same game.
	again := &Folder{root: one.root, path: filepath.Join(one.path, "..", filepath.Base(one.path))}
	if again.Class() != one.Class() {
		t.Errorf("got %q and %q", again.Class(), one.Class())
	}
}

func TestLauncher(t *testing.T) {
	if runtime.GOOS != "linux" {
		t.Skip("only Linux has launcher files")
	}
	data := t.TempDir()
	t.Setenv("XDG_DATA_HOME", data)
	game := folder(t, map[string]string{"icons/game.png": string(png), "words.txt": "words"})
	file := filepath.Join(data, "applications", game.Class()+".desktop")

	if err := game.Launcher("Pond", ""); err != nil {
		t.Fatal("with no icon and no file:", err)
	}
	if _, err := os.Stat(filepath.Dir(file)); err == nil {
		t.Error("a game with no icon made the folder")
	}
	for _, icon := range []string{"icons/none.png", "words.txt", "../game/icons/game.png", "/etc/a.png"} {
		if err := game.Launcher("Pond", icon); err == nil {
			t.Errorf("%s made a launcher", icon)
		}
	}
	if err := game.Launcher("Pond", "icons/game.png"); err != nil {
		t.Fatal(err)
	}
	text, err := os.ReadFile(file)
	if err != nil {
		t.Fatal(err)
	}
	whole, _ := game.whole()
	for _, line := range []string{
		"Name=Pond",
		"Icon=" + filepath.Join(whole, "icons", "game.png"),
		"StartupWMClass=" + game.Class(),
		"X-Splat-Game=" + whole,
	} {
		if !strings.Contains("\n"+string(text), "\n"+line+"\n") {
			t.Errorf("no line %q in:\n%s", line, text)
		}
	}
	if left, _ := filepath.Glob(filepath.Join(data, "applications", "*")); len(left) != 1 {
		t.Errorf("the folder has %v", left)
	}

	// The same again leaves the file as it is, and another title changes it.
	before, _ := os.Stat(file)
	if err := game.Launcher("Pond", "icons/game.png"); err != nil {
		t.Fatal(err)
	}
	if after, _ := os.Stat(file); !os.SameFile(before, after) {
		t.Error("the same launcher was written again")
	}
	if err := game.Launcher("Lake", "icons/game.png"); err != nil {
		t.Fatal(err)
	}
	if text, _ := os.ReadFile(file); !strings.Contains(string(text), "\nName=Lake\n") {
		t.Errorf("the title didn't change:\n%s", text)
	}

	if err := game.Launcher("Lake", ""); err != nil {
		t.Fatal(err)
	}
	if _, err := os.Stat(file); err == nil {
		t.Error("the launcher is still there")
	}
}

// With no place of its own named, the launcher goes in the home folder's.
func TestLaunchers(t *testing.T) {
	if runtime.GOOS != "linux" {
		t.Skip("only Linux has launcher files")
	}
	t.Setenv("XDG_DATA_HOME", "")
	t.Setenv("HOME", "/home/me")
	if got := launchers(); got != "/home/me/.local/share/applications" {
		t.Errorf("got %q", got)
	}
	t.Setenv("XDG_DATA_HOME", "/data")
	if got := launchers(); got != "/data/applications" {
		t.Errorf("got %q", got)
	}
}
