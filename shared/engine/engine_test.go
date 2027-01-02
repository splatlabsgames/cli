package engine

import (
	"errors"
	"os"
	"path/filepath"
	"testing"
	"time"
)

// These run JavaScript of their own in place of the game host, as a script
// that had found a way out of the language would.

func hostile(t *testing.T, code string, limit time.Duration) *Engine {
	t.Helper()
	host, err := newEngine(code, limit)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(host.Close)
	return host
}

// What it asks for comes back as "why", so that a test can see it.
func says(t *testing.T, code string) string {
	t.Helper()
	host := hostile(t, `globalThis.splatscript = () => {
		let why;
		try { why = String((() => {`+code+`})()); } catch (error) { why = "threw " + error; }
		return JSON.stringify({ is: "going", why });
	}`, time.Second)
	answer, err := host.GoOn(Turn{Ticks: 1, Now: time.Now()})
	if err != nil {
		t.Fatal(err)
	}
	return answer.Why
}

func TestNoFiles(t *testing.T) {
	folder := t.TempDir()
	t.Chdir(folder)
	if err := os.WriteFile("secret.txt", []byte("the password"), 0o600); err != nil {
		t.Fatal(err)
	}
	// Whatever ways to files the engine has, tried on a name and a path.
	got := says(t, `
		const found = [];
		for (const std of [globalThis.std, globalThis.os, globalThis.bjson])
			for (const name of ["loadFile", "open", "readdir", "stat"])
				for (const file of ["secret.txt", "/secret.txt", "./", "/"])
					try {
						const got = std?.[name]?.(file, "r");
						const text = JSON.stringify(got);
						if (text?.includes("secret") || text?.includes("password") || got?.readAsString)
							found.push(name + " " + file);
					} catch {}
		try { std.writeFile?.("made.txt", "x"); } catch {}
		try { const file = std.open("made.txt", "w"); file.puts("x"); file.close(); } catch {}
		try { os.remove("secret.txt"); } catch {}
		return found.join() || "nothing";`)
	if got != "nothing" {
		t.Errorf("the engine could reach files: %s", got)
	}
	left, err := filepath.Glob("*")
	if err != nil || len(left) != 1 || left[0] != "secret.txt" {
		t.Errorf("the engine changed the folder: %q", left)
	}
}

func TestNoModules(t *testing.T) {
	t.Chdir(t.TempDir())
	if err := os.WriteFile("other.js", []byte("globalThis.splatscript = () => '{}'"), 0o600); err != nil {
		t.Fatal(err)
	}
	host, err := newEngine(`import "./other.js"`, time.Second)
	if err == nil {
		host.Close()
		t.Error("the engine loaded a file as a module")
	}
}

func TestNoEnvironment(t *testing.T) {
	t.Setenv("SPLATSCRIPT_TEST_SECRET", "the password")
	got := says(t, `
		const all = [];
		try { all.push(std.getenv("SPLATSCRIPT_TEST_SECRET")); } catch {}
		try { all.push(JSON.stringify(std.getenviron())); } catch {}
		return all.join().includes("password") ? "found" : "nothing";`)
	if got != "nothing" {
		t.Error("the engine could read the environment")
	}
}

func TestTooLong(t *testing.T) {
	host := hostile(t, `globalThis.splatscript = () => { for (;;); }`, 200*time.Millisecond)
	started := time.Now()
	if _, err := host.GoOn(Turn{Ticks: 1, Now: time.Now()}); !errors.Is(err, ErrTooLong) {
		t.Errorf("got %v, want %v", err, ErrTooLong)
	}
	if took := time.Since(started); took > 5*time.Second {
		t.Errorf("it took %v to stop", took)
	}
}

func TestLimitIsForOneMessage(t *testing.T) {
	// A game goes on for hours.
	host := hostile(t, `globalThis.splatscript = () => {
		const until = Date.now() + 50;
		while (Date.now() < until);
		return '{ "is": "going" }';
	}`, 200*time.Millisecond)
	for started := time.Now(); time.Since(started) < 600*time.Millisecond; {
		if _, err := host.GoOn(Turn{Ticks: 1, Now: time.Now()}); err != nil {
			t.Fatal(err)
		}
	}
}

func TestTooBig(t *testing.T) {
	host := hostile(t, `globalThis.splatscript = () => {
		const all = [];
		for (;;) all.push(new Array(10000).fill(all.length));
	}`, 30*time.Second)
	if _, err := host.GoOn(Turn{Ticks: 1, Now: time.Now()}); !errors.Is(err, ErrTooBig) {
		t.Errorf("got %v, want %v", err, ErrTooBig)
	}
}

func TestTooDeep(t *testing.T) {
	host := hostile(t, `globalThis.splatscript = () => { const down = () => 1 + down(); return down(); }`, 5*time.Second)
	if _, err := host.GoOn(Turn{Ticks: 1, Now: time.Now()}); err == nil {
		t.Error("going down for ever gave no error")
	}
}
