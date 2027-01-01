package cli

import (
	"bufio"
	"bytes"
	"encoding/json"
	"io"
	"os"
	"strings"
	"testing"
	"time"
)

type told struct {
	Is, Kind, Text, Wrong, Words, File, Message string
	// Code is a number at the end, and a word for a problem.
	Code                         any
	Game, Window, Ended, Stopped bool
	Lines                        []struct{ Text string }
}

// playing is a run --json that is going on, as an editor has it.
type playing struct {
	t     *testing.T
	stdin *io.PipeWriter
	lines chan told
	code  chan int
	err   *bytes.Buffer
}

func playJSON(t *testing.T, args ...string) *playing {
	in, stdin := io.Pipe()
	stdout, out := io.Pipe()
	p := &playing{t: t, stdin: stdin, lines: make(chan told, 1000), code: make(chan int, 1), err: &bytes.Buffer{}}
	go func() {
		code := Main(append([]string{"run", "--json"}, args...), in, out, p.err)
		out.Close()
		p.code <- code
	}()
	go func() {
		defer close(p.lines)
		for from := bufio.NewScanner(stdout); from.Scan(); {
			var line told
			if err := json.Unmarshal(from.Bytes(), &line); err != nil {
				t.Errorf("not an object: %q", from.Text())
			}
			p.lines <- line
		}
	}()
	t.Cleanup(func() { stdin.Close() })
	return p
}

// until gives what is told up to the first of a kind, with it at the end.
func (p *playing) until(is string) []told {
	p.t.Helper()
	var all []told
	for late := time.After(20 * time.Second); ; {
		select {
		case line, ok := <-p.lines:
			if !ok {
				p.t.Fatalf("no %q came: %+v", is, all)
			}
			all = append(all, line)
			if line.Is == is {
				return all
			}
		case <-late:
			p.t.Fatalf("no %q in time: %+v", is, all)
		}
	}
}

// end checks that the end is the last there is, and gives it.
func (p *playing) end() told {
	p.t.Helper()
	all := p.until("end")
	if line, more := <-p.lines; more {
		p.t.Errorf("%+v came after the end", line)
	}
	end := all[len(all)-1]
	if code := <-p.code; float64(code) != end.Code || p.err.Len() > 0 {
		p.t.Errorf("code %d and stderr %q with %+v", code, p.err, end)
	}
	return end
}

func (p *playing) write(line string) { io.WriteString(p.stdin, line+"\n") }

func asked(all []told) string {
	var words []string
	for _, line := range all[len(all)-1].Lines {
		words = append(words, line.Text)
	}
	return strings.Join(words, "/")
}

var hall = map[string]string{
	"game.splatscript":              "when the game starts\n  play the {hall}\nend\n",
	"levels/hall/level.splatscript": "when any {Heroes} enters\n  say \"<b>Hi</b>\"\nend\n",
	"levels/hall/cat.splatscript":   "when the {Hero} talks to me\n  @a = the answer to \"Win?\" with yes, no\n  {Game} is won with \"Purr.\"\nend\n",
	"levels/hall/dog.splatscript":   "when the {Hero} talks to me\n  repeat forever\n    wait 1 second\n  end\nend\n",
}

func TestRunJSON(t *testing.T) {
	games(t, hall)
	p := playJSON(t, ".")
	all := p.until("ask")
	if all[0].Is != "start" || !all[0].Game || all[0].Window {
		t.Errorf("it starts with %+v", all[0])
	}
	if all[1].Kind != "out" || all[1].Text != "<b>Hi</b>" {
		t.Errorf("it says %+v", all[1])
	}
	menu := "1. Talk to the cat/2. Talk to the dog/q. Stop playing"
	if got := asked(all); got != menu {
		t.Errorf("it asks %q", got)
	}
	p.write("9")
	all = p.until("ask")
	if last := all[len(all)-1]; asked(all) != menu || last.Wrong == "" || last.Wrong != all[0].Text {
		t.Errorf("a wrong answer gave %+v", all)
	}
	p.write("1")
	all = p.until("ask")
	if last := all[len(all)-1]; !strings.HasPrefix(asked(all), "Win?/") || last.Wrong != "" {
		t.Errorf("it asks %+v", last)
	}
	p.write("yes")
	if end := p.end(); !end.Ended || end.Stopped || end.Words != "Purr." || end.Code != 0.0 {
		t.Errorf("it ended with %+v", end)
	}
	if _, err := os.Stat(".save"); err == nil {
		t.Error("it kept something")
	}
}

// The end of stdin stops a game, whatever it is doing.
func TestRunJSONStops(t *testing.T) {
	games(t, hall)
	for name, busy := range map[string]func(*playing){
		"asked": func(*playing) {},
		"busy": func(p *playing) {
			p.write("2")
			time.Sleep(200 * time.Millisecond)
		},
	} {
		t.Run(name, func(t *testing.T) {
			p := playJSON(t, ".")
			p.until("ask")
			busy(p)
			started := time.Now()
			p.stdin.Close()
			if end := p.end(); !end.Stopped || end.Ended || end.Code != 0.0 || time.Since(started) > 2*time.Second {
				t.Errorf("%+v after %v", end, time.Since(started))
			}
		})
	}
	p := playJSON(t, ".")
	p.until("ask")
	p.write("q")
	if end := p.end(); !end.Stopped || end.Code != 0.0 {
		t.Errorf("q gave %+v", end)
	}
	if _, err := os.Stat(".save"); err == nil {
		t.Error("it kept something")
	}
}

// A game that was kept by a plain run is neither gone on with nor removed.
func TestRunJSONLeavesTheKeptGame(t *testing.T) {
	games(t, hall)
	typing("q\n", "run", ".")
	before, err := os.ReadFile(".save/.game")
	if err != nil {
		t.Fatal(err)
	}
	p := playJSON(t, ".")
	p.until("ask")
	p.write("1")
	p.until("ask")
	p.write("no")
	p.end()
	if after, err := os.ReadFile(".save/.game"); err != nil || !bytes.Equal(before, after) {
		t.Errorf("the kept game changed: %v", err)
	}
}

func TestRunJSONWindow(t *testing.T) {
	scripts := map[string]string{"window.splatscript": "when I close\n  say \"Bye\"\nend\n"}
	for name, source := range hall {
		scripts[name] = source
	}
	games(t, scripts)
	p := playJSON(t, "--no-window", ".")
	if all := p.until("ask"); all[0].Window {
		t.Errorf("it starts with %+v", all[0])
	}
	p.write("9")
	if all := p.until("ask"); all[len(all)-1].Wrong == "" {
		t.Errorf("a wrong answer gave %+v", all)
	}
	p.stdin.Close()
	if end := p.end(); !end.Stopped {
		t.Errorf("it ended with %+v", end)
	}
}

func TestRunJSONFails(t *testing.T) {
	games(t, map[string]string{
		"wrong.splatscript": start("dance"),
		"bye.splatscript":   start(`exit "Broke", 7`),
	})
	p := playJSON(t, "wrong.splatscript")
	if all := p.until("problem"); all[0].File != "wrong.splatscript" {
		t.Errorf("it told %+v", all)
	}
	if end := p.end(); end.Code != 1.0 || end.Stopped {
		t.Errorf("it ended with %+v", end)
	}
	p = playJSON(t, "nope")
	if all := p.until("error"); all[0].Message == "" {
		t.Errorf("it told %+v", all)
	}
	if end := p.end(); end.Code != 2.0 {
		t.Errorf("it ended with %+v", end)
	}
	p = playJSON(t, "bye.splatscript")
	if end := p.end(); end.Code != 7.0 || end.Words != "Broke" || end.Stopped {
		t.Errorf("it ended with %+v", end)
	}
	if code, out, err := splat("run", "--json", "--new", "bye.splatscript"); code != 2 || out != "" || !strings.Contains(err, "--new can't be used with --json.") {
		t.Errorf("--new gave %d, %q and %q", code, out, err)
	}
}
