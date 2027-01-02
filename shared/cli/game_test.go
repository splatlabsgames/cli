package cli

import (
	"bufio"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"strings"
	"testing"
	"time"
)

// pond is a game with one level, that counts how often the frog was talked to
// and writes it.
func pond(t *testing.T) {
	t.Helper()
	games(t, map[string]string{
		"pond/game.splatscript":              "when the game starts\n  log \"Ready\"\n  play the {bank}\nend\n",
		"pond/levels/bank/level.splatscript": "when the level starts\n  say \"The bank.\"\nend\n",
		"pond/levels/bank/frog.splatscript": `when the {Hero} talks to me
  @count = the json of "count.json"
  @count = @count + 1
  write the json of @count to "count.json"
  say "Croak @count"
  if @count == 3
    {Game} is won with "Three croaks!"
  end
end
`,
		"pond/levels/log/level.splatscript": "when the level starts\n  say \"The log.\"\nend\n",
		"alone.splatscript":                 start(`@name = the typed answer to "Name?"`, `say "Hi @name"`),
	})
}

// A game with a window plays in the terminal when it is told to open none.
// (Without --no-window, the test would open one on the computer it runs on.)
func TestNoWindow(t *testing.T) {
	games(t, map[string]string{
		"pond/window.splatscript":            "my columns = 8\nmy background = \"blue\"\nmy title = \"Pond\"\nmy width = 400\nmy x = 10\n\nwhen I start\n  show\n  say \"{Window} columns\"\nend\n",
		"pond/levels/bank/level.splatscript": "when the level starts\n  say \"The bank.\"\nend\n",
		"alone.splatscript":                  start(`say "Hi"`),
	})
	code, out, err := splat("run", "pond", "--no-window")
	if code != 0 || out != "{Window} columns\nThe bank.\n" || err != "" {
		t.Errorf("code %d, %q and %q", code, out, err)
	}
	if code, _, err := splat("check", "pond", "--no-window"); code != 2 || !strings.Contains(err, "--no-window is only for run.") {
		t.Errorf("code %d, %q", code, err)
	}
	// A script by itself has no window to leave out, and runs as ever.
	if code, out, _ := splat("run", "alone.splatscript", "--no-window"); code != 0 || out != "Hi\n" {
		t.Errorf("code %d, %q", code, out)
	}
}

const (
	menu   = "\n1. Talk to the frog\nq. Stop playing\n> "
	kept   = "Your place in the game is kept. To go on, write: splat run pond\n"
	goOn   = "You stopped in the middle of this game. Go on from there?\n(y/n) "
	begins = "The bank.\n"
)

type step struct {
	args, typed string
	code        int
	out, has    string // all of stdout, and a part of stderr
}

func play(t *testing.T, steps []step) {
	t.Helper()
	for _, step := range steps {
		code, out, err := typing(step.typed, strings.Fields(step.args)...)
		if code != step.code {
			t.Errorf("%s: code %d, not %d", step.args, code, step.code)
		}
		if out != step.out {
			t.Errorf("%s\n got %q\nwant %q", step.args, out, step.out)
		}
		if step.has == "" && err != "" || !strings.Contains(err, step.has) {
			t.Errorf("%s: stderr %q", step.args, err)
		}
	}
}

func there(t *testing.T, name string, want bool) {
	t.Helper()
	if _, err := os.Stat(filepath.FromSlash(name)); (err == nil) != want {
		t.Errorf("%s: there is %v, and it should be %v", name, err == nil, want)
	}
}

func TestGoingOn(t *testing.T) {
	pond(t)
	play(t, []step{
		{args: "run pond", typed: "1\nq\n", out: begins + menu + "1\n\nCroak 1\n" + menu + "q\n" + kept},
		// The end of what is typed keeps it too.
		{args: "run pond", typed: "yes\ntalk\n", out: goOn + "yes\n" + menu + "talk\n\nCroak 2\n" + menu + "\n" + kept},
	})
	there(t, "pond/.save/.game", true)
	play(t, []step{
		{args: "run pond", typed: "y\n1\n", out: goOn + "y\n" + menu + "1\n\nCroak 3\nThree croaks!\n"},
	})
	// It was won, so there is nothing to go on with. What it wrote stays.
	there(t, "pond/.save/.game", false)
	there(t, "pond/.save/count.json", true)
	play(t, []step{
		{args: "run pond", typed: "q\n", out: begins + menu + "q\n" + kept},
		{args: "run pond", typed: "n\nq\n", out: goOn + "n\n" + begins + menu + "q\n" + kept},
		{args: "run pond", code: 1, out: goOn + "\n"},
	})
}

func TestBeginAgain(t *testing.T) {
	pond(t)
	removes := "This removes " + filepath.Join("pond", ".save") + ", with "
	play(t, []step{
		{args: "run pond --new", typed: "q\n", out: begins + menu + "q\n" + kept},
		{args: "run pond --new", typed: "n\n", out: removes + "the game you stopped. Begin again?\n(y/n) n\n"},
		{args: "run pond", typed: "y\n1\nq\n", out: goOn + "y\n" + menu + "1\n\nCroak 1\n" + menu + "q\n" + kept},
		{args: "run pond --new", code: 1, out: removes + "what the game wrote: count.json. Begin again?\n(y/n) \n"},
	})
	there(t, "pond/.save/count.json", true)
	play(t, []step{
		{args: "run --new pond", typed: "y\n1\nq\n", out: removes + "what the game wrote: count.json. Begin again?\n(y/n) y\n" + begins + menu + "1\n\nCroak 1\n" + menu + "q\n" + kept},
	})
	there(t, "pond/game.splatscript", true)
}

func TestChangedGame(t *testing.T) {
	pond(t)
	changed := "You stopped in the middle of this game, but it has been changed since and can't go on from there. Begin again?\n(y/n) "
	play(t, []step{{args: "run pond", typed: "1\nq\n", out: begins + menu + "1\n\nCroak 1\n" + menu + "q\n" + kept}})
	if err := os.WriteFile("pond/levels/log/bug.splatscript", []byte(start(`say "Bzz"`)), 0o644); err != nil {
		t.Fatal(err)
	}
	play(t, []step{
		{args: "run pond", typed: "n\n", out: changed + "n\n"},
		// What the game wrote is still there.
		{args: "run pond", typed: "y\n1\nq\n", out: changed + "y\n" + begins + menu + "1\n\nCroak 2\n" + menu + "q\n" + kept},
	})
	// A kept game that means nothing is no different.
	if err := os.WriteFile("pond/.save/.game", []byte(`{"kept":1,"stage":[]}`), 0o644); err != nil {
		t.Fatal(err)
	}
	play(t, []step{{args: "run pond", typed: "n\n", out: changed + "n\n"}})
}

func TestGameOptions(t *testing.T) {
	pond(t)
	play(t, []step{
		{args: "check pond", out: "No problems found.\n"},
		{args: "run pond", typed: "q\n", out: begins + menu + "q\n" + kept},
		// To try a level leaves the kept game alone.
		{args: "run pond --level log", out: "The log.\n"},
		{args: "run pond --level bank", typed: "q\n", out: begins + menu + "q\n"},
		{args: "run pond --level sea", code: 1, has: "pond: error: There is no level called \"sea\". The levels are: bank, log.\n"},
		{args: "run pond --debug", typed: "n\nq\n", out: goOn + "n\n" + begins + menu + "q\n" + kept, has: "{Game}: Ready\n"},
		{args: "pond", code: 2, has: "splat run pond"},
		{args: "run pond/game.splatscript", code: 1, has: "To play the game, write: splat run pond\n"},
		{args: "run alone.splatscript", typed: "Ann\n", out: "Name?\n> Ann\nHi Ann\n"},
		{args: "run alone.splatscript", code: 1, out: "Name?\n> \n", has: "nothing more to read"},
	})
	t.Chdir("pond")
	play(t, []step{
		{args: "check", out: "No problems found.\n"},
		{args: "run", typed: "y\nq\n", out: goOn + "y\n" + menu + "q\nYour place in the game is kept. To go on, write: splat run\n"},
	})
}

func TestNewerFile(t *testing.T) {
	pond(t)
	play(t, []step{{args: "run pond", typed: "1\nq\n", out: begins + menu + "1\n\nCroak 1\n" + menu + "q\n" + kept}})
	if err := os.WriteFile("pond/count.json", []byte("0"), 0o644); err != nil {
		t.Fatal(err)
	}
	later := time.Now().Add(time.Hour)
	if err := os.Chtimes("pond/count.json", later, later); err != nil {
		t.Fatal(err)
	}
	_, out, err := typing("y\n1\n1\n", "run", "pond")
	if !strings.Contains(out, "Croak 2") || strings.Count(err, `"count.json" was changed after`) != 1 {
		t.Errorf("got %q and %q", out, err)
	}
}

// To say no to going on removes the game that was stopped, there and then:
// a program that is then stopped with no warning leaves nothing to ask of.
func TestNotGoingOn(t *testing.T) {
	program := filepath.Join(t.TempDir(), "splat")
	if runtime.GOOS == "windows" {
		// Windows only starts a program whose name says it is one.
		program += ".exe"
	}
	if out, err := exec.Command("go", "build", "-o", program, "../../apps/cli/cmd/splat").CombinedOutput(); err != nil {
		t.Fatalf("%v: %s", err, out)
	}
	pond(t)
	play(t, []step{{args: "run pond", typed: "1\nq\n", out: begins + menu + "1\n\nCroak 1\n" + menu + "q\n" + kept}})
	there(t, "pond/.save/.game", true)
	command := exec.Command(program, "run", "pond")
	typed, err := command.StdinPipe()
	if err != nil {
		t.Fatal(err)
	}
	out, err := command.StdoutPipe()
	if err != nil {
		t.Fatal(err)
	}
	if err := command.Start(); err != nil {
		t.Fatal(err)
	}
	if _, err := typed.Write([]byte("n\n")); err != nil {
		t.Fatal(err)
	}
	shown, err := bufio.NewReader(out).ReadString('>')
	if err != nil || !strings.HasPrefix(shown, goOn) {
		t.Fatalf("got %q, %v", shown, err)
	}
	there(t, "pond/.save/.game", false)
	command.Process.Kill()
	command.Wait()
	there(t, "pond/.save/.game", false)
	play(t, []step{{args: "run pond", typed: "q\n", out: begins + menu + "q\n" + kept}})
}

// Ctrl+C, on the program itself.
func TestInterrupted(t *testing.T) {
	if runtime.GOOS == "windows" {
		t.Skip("another program can't press Ctrl+C there")
	}
	program := filepath.Join(t.TempDir(), "splat")
	if out, err := exec.Command("go", "build", "-o", program, "../../apps/cli/cmd/splat").CombinedOutput(); err != nil {
		t.Fatalf("%v: %s", err, out)
	}
	pond(t)
	for path, code := range map[string]int{"pond": 130, "alone.splatscript": 130} {
		command := exec.Command(program, "run", path)
		// Left open, as a terminal is.
		if _, err := command.StdinPipe(); err != nil {
			t.Fatal(err)
		}
		out, err := command.StdoutPipe()
		if err != nil {
			t.Fatal(err)
		}
		if err := command.Start(); err != nil {
			t.Fatal(err)
		}
		reader := bufio.NewReader(out)
		if _, err := reader.ReadString('>'); err != nil {
			t.Fatal(err)
		}
		if err := command.Process.Signal(os.Interrupt); err != nil {
			t.Fatal(err)
		}
		rest, _ := reader.ReadString(0)
		command.Wait()
		if got := command.ProcessState.ExitCode(); got != code {
			t.Errorf("%s: code %d, not %d", path, got, code)
		}
		if strings.Contains(rest, kept) != (path == "pond") {
			t.Errorf("%s: %q", path, rest)
		}
	}
	there(t, "pond/.save/.game", true)
}
