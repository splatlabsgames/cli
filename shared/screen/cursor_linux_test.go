package screen

import (
	"bytes"
	"fmt"
	"os"
	"os/exec"
	"strings"
	"syscall"
	"testing"
	"time"

	"golang.org/x/sys/unix"
)

// asksInTerminal is set for the copy of this test program that has a
// terminal of its own, and asks it where the cursor is.
const asksInTerminal = "SPLAT_ASKS_IN_TERMINAL"

func TestMain(m *testing.M) {
	if os.Getenv(asksInTerminal) != "" {
		cursor, typed, ok := whereCursor(nil)
		fmt.Fprintf(os.NewFile(3, "answer"), "%d %d %d %d %q %v", cursor.Column, cursor.Row, cursor.Columns, cursor.Rows, typed, ok)
		os.Exit(0)
	}
	os.Exit(m.Run())
}

// terminal makes a terminal with nothing behind it but this test, which
// reads what is written to it and types the answers. It gives both ends.
func terminal(t *testing.T) (ours, theirs *os.File) {
	t.Helper()
	ours, err := os.OpenFile("/dev/ptmx", os.O_RDWR|unix.O_NOCTTY, 0)
	if err != nil {
		t.Skipf("there are no terminals to make here: %v", err)
	}
	t.Cleanup(func() { ours.Close() })
	fd := int(ours.Fd())
	if err := unix.IoctlSetPointerInt(fd, unix.TIOCSPTLCK, 0); err != nil {
		t.Skip(err)
	}
	number, err := unix.IoctlGetInt(fd, unix.TIOCGPTN)
	if err != nil {
		t.Skip(err)
	}
	if err := unix.IoctlSetWinsize(fd, unix.TIOCSWINSZ, &unix.Winsize{Row: 24, Col: 80}); err != nil {
		t.Skip(err)
	}
	theirs, err = os.OpenFile(fmt.Sprintf("/dev/pts/%d", number), os.O_RDWR|unix.O_NOCTTY, 0)
	if err != nil {
		t.Skip(err)
	}
	t.Cleanup(func() { theirs.Close() })
	return ours, theirs
}

// asked runs whereCursor in a terminal that answers with `answer` once it
// is asked, and gives what it found.
func asked(t *testing.T, answer string) string {
	t.Helper()
	ours, theirs := terminal(t)
	reads, writes, err := os.Pipe()
	if err != nil {
		t.Fatal(err)
	}
	defer reads.Close()
	command := exec.Command(os.Args[0])
	command.Env = append(os.Environ(), asksInTerminal+"=1")
	command.Stdin, command.Stdout, command.Stderr = theirs, theirs, theirs
	command.ExtraFiles = []*os.File{writes}
	command.SysProcAttr = &syscall.SysProcAttr{Setsid: true, Setctty: true}
	if err := command.Start(); err != nil {
		t.Fatal(err)
	}
	writes.Close()
	go func() {
		var came []byte
		part := make([]byte, 64)
		for !bytes.Contains(came, []byte("\x1b[6n")) {
			count, err := ours.Read(part)
			if err != nil {
				return
			}
			came = append(came, part[:count]...)
		}
		ours.WriteString(answer)
	}()
	done := make(chan error, 1)
	go func() { done <- command.Wait() }()
	select {
	case err := <-done:
		if err != nil {
			t.Fatal(err)
		}
	case <-time.After(10 * time.Second):
		command.Process.Kill()
		t.Fatal("it never came back")
	}
	found := make([]byte, 200)
	count, _ := reads.Read(found)
	return string(found[:count])
}

func TestWhereCursor(t *testing.T) {
	if got, want := asked(t, "\x1b[7;12R"), `12 7 80 24 "" true`; got != want {
		t.Errorf("got %s, not %s", got, want)
	}
	// The player was typing as it was asked.
	if got, want := asked(t, "go\x1b[24;80Rnorth"), `80 24 80 24 "gonorth" true`; got != want {
		t.Errorf("got %s, not %s", got, want)
	}
}

func TestWhereCursorUnanswered(t *testing.T) {
	// A terminal that says something else: it gives up, and keeps it.
	started := time.Now()
	got := asked(t, "what")
	if !strings.HasSuffix(got, `"what" false`) {
		t.Errorf("got %s", got)
	}
	if took := time.Since(started); took > 5*time.Second {
		t.Errorf("it took %v to give up", took)
	}
}
