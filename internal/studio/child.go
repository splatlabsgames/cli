package studio

import (
	"bytes"
	"encoding/json"
	"io"
	"os"
	"os/exec"
	"strings"
	"sync"
	"time"

	"github.com/splatlabsgames/splatscript/internal/cli"
)

// ChildArg is this program's first argument when it is to be the splat
// command for another one of itself. It isn't for people.
const ChildArg = "--splat-child"

// Child is the splat command, for the Studio that started it. The end of
// stdin ends it, whatever it does, so no game goes on without its Studio.
func Child(args []string) int {
	var stdin io.Reader = os.Stdin
	// (run --json sees to it by itself, and closes the game's window first.)
	if len(args) == 0 || args[0] != "run" {
		stdin = strings.NewReader("")
		go func() {
			io.Copy(io.Discard, os.Stdin)
			os.Exit(interrupted)
		}()
	}
	return cli.Main(args, stdin, os.Stdout, os.Stderr)
}

// interrupted is the splat command's code for being stopped.
const interrupted = 130

const (
	// mostTold is the longest line that is read from a child.
	mostTold = 1 << 20
	// grace is how long a child has to end by itself once it is stopped. The
	// rule of a game's window for being closed can take three seconds.
	grace = 5 * time.Second
	// after is how long is waited for the last words of one that is gone,
	// which another process of its own may hold up.
	after = 2 * time.Second
)

// child is a splat command that is going on.
type child struct {
	command *exec.Cmd
	stdin   io.WriteCloser
	lock    sync.Mutex
	stopped bool
	// done is closed when it is over, with all it told handed on.
	done chan struct{}
}

// begin starts a splat command in a folder. each gets every object it tells,
// one after another, or its plain lines as objects. ended gets how it ended:
// its code, and what went wrong when it didn't end as it should.
func begin(folder string, args []string, each func(json.RawMessage), ended func(code int, broke string)) (*child, error) {
	program, err := os.Executable()
	if err != nil {
		return nil, err
	}
	// A list of arguments: no shell ever reads one.
	command := exec.Command(program, append([]string{ChildArg}, args...)...)
	command.Dir = folder
	command.WaitDelay = after
	// (format has no --json: it says all it has to in a line for each script.)
	command.Stdout = &lines{each: each, plain: args[0] == "format"}
	broke := &some{}
	command.Stderr = broke
	stdin, err := command.StdinPipe()
	if err != nil {
		return nil, err
	}
	if err := command.Start(); err != nil {
		return nil, err
	}
	c := &child{command: command, stdin: stdin, done: make(chan struct{})}
	go func() {
		command.Wait()
		ended(command.ProcessState.ExitCode(), broke.String())
		close(c.done)
	}()
	return c, nil
}

// write gives it a line, as if it was typed.
func (c *child) write(line string) error {
	line = strings.NewReplacer("\r\n", " ", "\n", " ", "\r", " ").Replace(line)
	_, err := io.WriteString(c.stdin, line+"\n")
	return err
}

// stop has it end by itself, and ends it when it doesn't.
func (c *child) stop() {
	c.lock.Lock()
	defer c.lock.Unlock()
	if c.stopped {
		return
	}
	c.stopped = true
	c.stdin.Close()
	go func() {
		select {
		case <-c.done:
		case <-time.After(grace):
			c.command.Process.Kill()
		}
	}()
}

func (c *child) wasStopped() bool {
	c.lock.Lock()
	defer c.lock.Unlock()
	return c.stopped
}

// lines hands on each whole line that is an object. One that is too long is
// left out, and so is anything else: a child writes nothing but objects. With
// plain it writes only words, and each line is made an object.
type lines struct {
	each  func(json.RawMessage)
	plain bool
	part  []byte
	skip  bool
}

func (l *lines) Write(data []byte) (int, error) {
	count := len(data)
	for {
		at := bytes.IndexByte(data, '\n')
		piece := data
		if at >= 0 {
			piece = data[:at]
		}
		if len(l.part)+len(piece) > mostTold {
			l.skip, l.part = true, nil
		}
		if !l.skip {
			l.part = append(l.part, piece...)
		}
		if at < 0 {
			return count, nil
		}
		switch {
		case l.skip:
		case l.plain:
			l.each(encode(map[string]any{"is": "line", "kind": "out", "text": string(l.part)}))
		case json.Valid(l.part):
			l.each(json.RawMessage(l.part))
		}
		l.part, l.skip = nil, false
		data = data[at+1:]
	}
}

// some keeps the beginning of what is written to it.
type some struct {
	lock sync.Mutex
	kept []byte
}

const mostSome = 4 << 10

func (s *some) Write(data []byte) (int, error) {
	s.lock.Lock()
	defer s.lock.Unlock()
	s.kept = append(s.kept, data[:min(len(data), mostSome-len(s.kept))]...)
	return len(data), nil
}

func (s *some) String() string {
	s.lock.Lock()
	defer s.lock.Unlock()
	return strings.ToValidUTF8(strings.TrimSpace(string(s.kept)), "")
}
