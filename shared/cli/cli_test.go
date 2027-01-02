package cli

import (
	"bytes"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

// games writes scripts in a folder, and goes there.
func games(t *testing.T, scripts map[string]string) {
	t.Helper()
	t.Chdir(t.TempDir())
	for name, source := range scripts {
		if err := os.MkdirAll(filepath.Dir(name), 0o755); err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(name, []byte(source), 0o644); err != nil {
			t.Fatal(err)
		}
	}
}

func splat(args ...string) (code int, stdout, stderr string) {
	return typing("", args...)
}

// typing runs the command with these lines typed into it.
func typing(lines string, args ...string) (code int, stdout, stderr string) {
	var out, err bytes.Buffer
	code = Main(args, strings.NewReader(lines), &out, &err)
	return code, out.String(), err.String()
}

func start(steps ...string) string {
	return "when I start\n  " + strings.Join(steps, "\n  ") + "\nend\n"
}

func TestCommands(t *testing.T) {
	games(t, map[string]string{
		"hello.splatscript":       start(`say "Hello!"`),
		"bye.splatscript":         start(`exit "Goodbye!"`),
		"broke.splatscript":       start(`say "Hi"`, `exit "It broke", 7`),
		"minus.splatscript":       start("exit -1"),
		"wrong.splatscript":       start(`say "Hi"`, `dance`),
		"divides.splatscript":     start("@n = 0", "@n = 1 / @n", "log @n"),
		"tip.splatscript":         start("@n = 1 / 0", "log @n"),
		"colors.splatscript":      start("say \"\x1b[31mred\""),
		"imports.splatscript":     "import \"lib/fish\"\n" + start("swim"),
		"lib/fish.splatscript":    "learn to swim\n  say \"Splash\"\nend\n",
		"imports-bad.splatscript": "import \"lib/bad\"\n" + start(`say "Hi"`),
		"lib/bad.splatscript":     "learn to sink\n  say \"Glug\nend\n",
		"saves.splatscript":       start(`@n = the json of "count.json"`, "@n = @n + 1", `write the json of @n to "count.json"`, `say "@n"`),
		"ends.splatscript":        start(`write the json of 5 to "last.json"`, "exit"),
		"typo.splatscript":        start(`@a = the text of "storry.txt"`, `@b = the text of "Notes.txt"`, `@c = the text of "notes.txt"`),
		"-odd.splatscript":        start(`say "Odd"`),
		"notes.txt":               "Hello",
	})
	bad := filepath.Join("lib", "bad.splatscript")
	for _, test := range []struct {
		args        string
		code        int
		out, err    string // all of it
		outHas, has string // a part of it
	}{
		{args: "", outHas: "splat run hello.splatscript"},
		{args: "help", outHas: "splat run hello.splatscript"},
		{args: "run --help", outHas: "splat run hello.splatscript"},
		{args: "version", out: "splat dev\n"},
		{args: "--version", out: "splat dev\n"},

		{args: "run hello.splatscript", out: "Hello!\n"},
		{args: "run ./hello.splatscript", out: "Hello!\n"},
		{args: "run -- -odd.splatscript", out: "Odd\n"},
		{args: "run bye.splatscript", out: "Goodbye!\n"},
		{args: "run broke.splatscript", code: 7, out: "Hi\n", err: "It broke\n"},
		{args: "run minus.splatscript", code: 255},
		{args: "run divides.splatscript", out: "@n is 0\n", has: "Dividing by 0"},
		{args: "run colors.splatscript", out: "[31mred\n"},
		{args: "run imports.splatscript", out: "Splash\n"},
		{args: "run wrong.splatscript", code: 1, has: "wrong.splatscript:3:3: error: "},
		{args: "run imports-bad.splatscript", code: 1, has: bad + ":2:"},

		{args: "check hello.splatscript", out: "No problems found.\n"},
		{args: "check wrong.splatscript", code: 1, has: "wrong.splatscript:3:3: error: "},
		{args: "check tip.splatscript", has: "tip.splatscript:2:"},

		{args: "run --disable import hello.splatscript", out: "Hello!\n"},
		{args: "run imports.splatscript --disable import", code: 1, has: "imports.splatscript:1:"},
		{args: "run --disable=exit,import bye.splatscript", code: 1, has: "bye.splatscript:2:"},
		{args: "check bye.splatscript --disable exit", code: 1, has: "bye.splatscript:2:"},

		{args: "run saves.splatscript", out: "1\n"},
		{args: "run saves.splatscript", out: "2\n"},
		{args: "run saves.splatscript --disable files", code: 1, has: "saves.splatscript:2:"},
		{args: "run ends.splatscript"},
		{args: "check typo.splatscript", has: "typo.splatscript:2:20: warning: There is no file called \"storry.txt\""},
		{args: "check typo.splatscript", has: "\"Notes.txt\" can't be read: \"notes.txt\" is there, with other capitals"},
		{args: "check saves.splatscript", out: "No problems found.\n"},

		{args: "dance", code: 2, has: `no command called "dance"`},
		{args: "hello.splatscript", code: 2, has: "splat run hello.splatscript"},
		{args: "run", code: 2, has: "There is no game in this folder"},
		{args: "check", code: 2, has: "There is no game in this folder"},
		{args: "run a b", code: 2, has: "Only one script"},
		{args: "run nothing.splatscript", code: 2, has: "no file called nothing.splatscript"},
		{args: "run lib", code: 2, has: "There is no game in lib."},
		{args: "run hello.splatscript --debug", code: 2, has: "for a game's folder"},
		{args: "check hello.splatscript --new", code: 2, has: "--new is only for run"},
		{args: "run --level", code: 2, has: "--level needs"},
		{args: "run notes.txt", code: 2, has: "has to end with .splatscript"},
		{args: "run --fast hello.splatscript", code: 2, has: "no option called --fast"},
		{args: "run hello.splatscript --disable", code: 2, has: "--disable needs"},
		{args: "run hello.splatscript --disable imports", code: 2, has: `can't turn off "imports"`},
		{args: "run hello.splatscript --seed x", code: 2, has: "--seed needs a whole number"},
		{args: "check hello.splatscript --seed 1", code: 2, has: "only for run"},
	} {
		t.Run(test.args, func(t *testing.T) {
			code, out, err := splat(strings.Fields(test.args)...)
			if code != test.code {
				t.Errorf("code %d, not %d", code, test.code)
			}
			if test.outHas == "" && out != test.out || !strings.Contains(out, test.outHas) {
				t.Errorf("stdout %q", out)
			}
			if test.has == "" && err != test.err || !strings.Contains(err, test.has) {
				t.Errorf("stderr %q", err)
			}
		})
	}
}

func TestSeed(t *testing.T) {
	games(t, map[string]string{"dice.splatscript": start("repeat 20 times", "  @n = a random one of 1, 2, 3, 4, 5, 6", "  log @n", "end")})
	_, one, _ := splat("run", "dice.splatscript", "--seed", "4")
	_, same, _ := splat("run", "dice.splatscript", "--seed", "4")
	_, other, _ := splat("run", "dice.splatscript", "--seed", "5")
	if one == "" || one != same || one == other {
		t.Errorf("got %q, %q and %q", one, same, other)
	}
}

func TestRealTime(t *testing.T) {
	games(t, map[string]string{"wait.splatscript": start("wait 1 second", `say "Now"`)})
	started := time.Now()
	code, out, _ := splat("run", "wait.splatscript")
	if took := time.Since(started); code != 0 || out != "Now\n" || took < 900*time.Millisecond {
		t.Errorf("code %d, %q after %v", code, out, took)
	}
}

// Running a game is given no way onto the network, and no way to start
// another program. Only the library that opens a game's window has code for
// either, which the window never uses: its page is in the program and asks
// nothing of a network (the window package's own tests). So the code may be
// in the program through the window package, and through nothing else.
//
// When a command that needs a network comes, look at "../run" here and not
// at the whole program.
func TestNoNetwork(t *testing.T) {
	const window = "github.com/splatlabsgames/splatscript/shared/window"
	risky := map[string]bool{"net/http": true, "crypto/tls": true, "os/exec": true}
	list, err := exec.Command("go", "list", "-deps", "-f", "{{.ImportPath}}{{range .Imports}} {{.}}{{end}}", "../../apps/cli/cmd/splat").Output()
	if err != nil {
		t.Fatal(err)
	}
	imports := map[string][]string{}
	for _, line := range strings.Split(strings.TrimSpace(string(list)), "\n") {
		names := strings.Fields(line)
		imports[names[0]] = names[1:]
	}
	if len(imports[window]) == 0 {
		t.Fatal("the window package isn't in the program")
	}
	// The window's own files use none of it.
	for _, name := range imports[window] {
		if risky[name] {
			t.Errorf("the window package uses %s itself", name)
		}
	}
	// All that the program has without going through the window package.
	// (The engine's own package has "net" in it, for programs it isn't used
	// for here: nothing is handed to the scripts.)
	seen := map[string]bool{window: true}
	var look func(name, from string)
	look = func(name, from string) {
		if seen[name] {
			return
		}
		seen[name] = true
		if risky[name] {
			t.Errorf("it uses %s, through %s", name, from)
		}
		for _, next := range imports[name] {
			look(next, name)
		}
	}
	look("github.com/splatlabsgames/splatscript/apps/cli/cmd/splat", "")
}
