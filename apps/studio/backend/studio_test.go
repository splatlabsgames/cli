package backend

import (
	"archive/zip"
	"bytes"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"slices"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/splatlabsgames/splatscript/shared/cli"
)

// The tests start this program again as the splat command, as the real one
// does.
func TestMain(m *testing.M) {
	if len(os.Args) > 1 && os.Args[1] == ChildArg {
		os.Exit(Child(os.Args[2:]))
	}
	os.Exit(m.Run())
}

// screens is a mock of the windows. Each play window's page boots when it is
// opened, and says at once that it has what it was sent.
type screens struct {
	studio *Studio
	lock   sync.Mutex
	// main and play are the events of each, and windows what was done with
	// the play window.
	main, play []told
	windows    []string
	epoch      int
	title      string
	// dropped are files of which the page only knows that there are some.
	dropped []string
}

type told struct {
	Is, Kind, Text, What, State, Path, Message, Words, File string
	Code                                                    any
	Windowed, Stopped, Ended                                bool
	Count                                                   int
	Wrong                                                   string
	Lines                                                   []struct{ Text string }
	Tests                                                   []struct{ Passed bool }
	Passed                                                  any
}

func read(t []json.RawMessage) []told {
	var all []told
	for _, each := range t {
		var one told
		if err := json.Unmarshal(each, &one); err != nil {
			panic(fmt.Sprintf("%s: %v", each, err))
		}
		all = append(all, one)
	}
	return all
}

func (s *screens) Send(batch Batch) {
	s.lock.Lock()
	defer s.lock.Unlock()
	s.main = append(s.main, read(batch.Events)...)
	go s.studio.Call("events.got", nil)
}

func (s *screens) Dropped() []string { return s.dropped }

func (s *screens) Title(title string) {
	s.lock.Lock()
	defer s.lock.Unlock()
	s.title = title
}

func (s *screens) SendPlay(batch Batch) {
	s.lock.Lock()
	defer s.lock.Unlock()
	if batch.Epoch != s.epoch {
		return
	}
	s.play = append(s.play, read(batch.Events)...)
	go s.studio.PlayCall("events.got", nil)
}

func (s *screens) OpenPlay(number int, mode, title string) {
	s.lock.Lock()
	defer s.lock.Unlock()
	did := fmt.Sprintf("open %d %s %s", number, mode, title)
	if slices.Contains(s.windows, did) {
		did = "raise"
	} else {
		go func() {
			reply := s.studio.PlayCall("play.boot", nil)
			data, _ := json.Marshal(reply.Value)
			var batch Batch
			json.Unmarshal(data, &batch)
			s.lock.Lock()
			defer s.lock.Unlock()
			s.epoch, s.play = batch.Epoch, append(read(batch.Events), s.play...)
		}()
	}
	s.windows = append(s.windows, did)
}

func (s *screens) ClosePlay(number int) {
	s.lock.Lock()
	defer s.lock.Unlock()
	s.windows = append(s.windows, fmt.Sprintf("close %d", number))
	s.play = nil
}

// until waits for something to be true of the events so far.
func (s *screens) until(t *testing.T, what string, is func() bool) {
	t.Helper()
	for late := time.Now().Add(20 * time.Second); time.Now().Before(late); time.Sleep(5 * time.Millisecond) {
		s.lock.Lock()
		yes := is()
		s.lock.Unlock()
		if yes {
			return
		}
	}
	s.lock.Lock()
	defer s.lock.Unlock()
	t.Fatalf("not in time: %s\nmain %+v\nplay %+v\nwindows %v", what, s.main, s.play, s.windows)
}

func (s *screens) state(t *testing.T, state string) told {
	t.Helper()
	var last told
	s.until(t, "it is "+state, func() bool {
		for _, each := range slices.Backward(s.main) {
			if each.Is == "run" {
				last = each
				return each.State == state
			}
		}
		return false
	})
	return last
}

func (s *screens) clear() {
	s.lock.Lock()
	defer s.lock.Unlock()
	s.main, s.play = nil, nil
}

type desk struct {
	*Studio
	*screens
	t      *testing.T
	places Places
	// picked is what the person picks, of both kinds.
	picked string
	// saved is where they say that a file is to go, and offered the name that
	// the dialog had for it.
	saved, offered string
}

// A desk is also a mock of the system's own file dialogs.
func (d *desk) ChooseFolder(string) (string, bool) { return d.picked, d.picked != "" }

func (d *desk) ChooseFile(_, _ string, _ ...string) (string, bool) { return d.picked, d.picked != "" }

func (d *desk) SaveFile(_, name, _, _ string) (string, bool) {
	d.offered = name
	return d.saved, d.saved != ""
}

// starts is a Studio with folders of its own, never the person's.
func starts(t *testing.T) *desk {
	t.Setenv(gamesEnv, filepath.Join(t.TempDir(), "Games"))
	t.Setenv(configEnv, filepath.Join(t.TempDir(), "Config"))
	places, err := FindPlaces()
	if err != nil {
		t.Fatal(err)
	}
	return again(t, places)
}

func again(t *testing.T, places Places) *desk {
	d := &desk{screens: &screens{}, t: t, places: places}
	d.Studio = New(places, d.screens, d)
	d.screens.studio = d.Studio
	t.Cleanup(d.Studio.Close)
	d.do("boot", nil, nil)
	return d
}

// ask makes a call, with what a page would send.
func (d *desk) ask(name string, payload any) Reply {
	data, err := json.Marshal(payload)
	if err != nil {
		d.t.Fatal(err)
	}
	return d.Call(name, data)
}

// do is ask, for a call that has to work.
func (d *desk) do(name string, payload, into any) {
	d.t.Helper()
	reply := d.ask(name, payload)
	if !reply.OK {
		d.t.Fatalf("%s %v: %s", name, payload, reply.Why)
	}
	if into != nil {
		data, _ := json.Marshal(reply.Value)
		if err := json.Unmarshal(data, into); err != nil {
			d.t.Fatal(err)
		}
	}
}

func (d *desk) refuses(name string, payload any, has string) {
	d.t.Helper()
	if reply := d.ask(name, payload); reply.OK || !strings.Contains(reply.Why, has) {
		d.t.Errorf("%s %v gave %+v, and not %q", name, payload, reply, has)
	}
}

// game puts a game in the folder for them, and opens it.
func (d *desk) game(name string, scripts map[string]string) {
	d.t.Helper()
	for file, source := range scripts {
		at := filepath.Join(d.places.Games, name, filepath.FromSlash(file)+".splatscript")
		os.MkdirAll(filepath.Dir(at), 0o755)
		if err := os.WriteFile(at, []byte(source), 0o644); err != nil {
			d.t.Fatal(err)
		}
	}
	d.do("games.open", object{"name": name}, nil)
}

type object = map[string]any

var hall = map[string]string{
	"game":              "when the game starts\n  log \"starting\"\n  play the {hall}\nend\n",
	"levels/hall/level": "when any {Heroes} enters\n  say \"<b>Hi</b>\"\nend\n",
	"levels/hall/cat":   "when the {Hero} talks to me\n  {Game} is won with \"Purr.\"\nend\n\nwhen testing\n  test if 1 == 1\nend\n",
	"levels/hall/dog":   "when the {Hero} talks to me\n  repeat forever\n    wait 1 second\n  end\nend\n\nwhen testing\n  test if 1 == 2\nend\n",
}

func (d *desk) says(text string) bool {
	return slices.ContainsFunc(d.play, func(each told) bool { return each.Is == "line" && each.Text == text })
}

func TestTextGame(t *testing.T) {
	d := starts(t)
	d.game("Hall", hall)
	d.do("run.start", nil, nil)
	d.state(t, asking)
	d.until(t, "it is asked in the play window", func() bool { return len(d.play) > 0 && d.play[len(d.play)-1].Is == "ask" && d.says("<b>Hi</b>") })
	d.until(t, "the log is in the main one, and only that", func() bool {
		notes := 0
		for _, each := range d.main {
			if each.Is == "line" {
				if each.Kind != "note" {
					t.Errorf("the main window got %+v", each)
				}
				notes++
			}
		}
		return notes == 1
	})
	d.refuses("run.start", nil, "already")
	d.refuses("test.start", object{"path": ""}, "already")
	d.refuses("run.showAnswer", nil, "isn't asking")

	// Neither is an answer that will do. Two lines are one answer.
	for wrong, answer := range []string{`{"text":"9"}`, `{"text":"1\nq"}`} {
		if reply := d.PlayCall("play.answer", json.RawMessage(answer)); !reply.OK {
			t.Errorf("answering gave %+v", reply)
		}
		d.until(t, "the answer is wrong", func() bool {
			asks := 0
			for _, each := range d.play {
				if each.Is == "ask" && each.Wrong != "" {
					asks++
				}
			}
			return asks == wrong+1
		})
	}
	d.PlayCall("play.answer", json.RawMessage(`{"text":"1"}`))
	if last := d.state(t, over); last.Stopped || last.Windowed {
		t.Errorf("it is over as %+v", last)
	}
	d.until(t, "both know how it ended", func() bool {
		is := func(each told) bool { return each.Is == "end" && each.Ended && each.Words == "Purr." }
		return slices.ContainsFunc(d.main, is) && slices.ContainsFunc(d.play, is)
	})
	if reply := d.PlayCall("play.answer", json.RawMessage(`{"text":"1"}`)); reply.OK {
		t.Error("an answer was taken after the end")
	}
	if fmt.Sprint(d.windows) != "[open 1 text Hall]" {
		t.Errorf("the windows were %v", d.windows)
	}

	d.clear()
	if reply := d.PlayCall("play.again", nil); !reply.OK {
		t.Errorf("playing again gave %+v", reply)
	}
	d.state(t, asking)
	d.until(t, "it is the same window", func() bool { return d.windows[len(d.windows)-1] == "raise" })
	// To close it is to stop.
	d.PlayClosed(1)
	if last := d.state(t, over); !last.Stopped {
		t.Errorf("it is over as %+v", last)
	}
	if _, err := os.Stat(filepath.Join(d.places.Games, "Hall", ".save")); err == nil {
		t.Error("something was kept")
	}
}

func TestStop(t *testing.T) {
	d := starts(t)
	d.game("Hall", hall)
	for _, busy := range []bool{false, true} {
		d.clear()
		d.do("run.start", nil, nil)
		d.state(t, asking)
		if busy {
			d.PlayCall("play.answer", json.RawMessage(`{"text":"2"}`))
			d.state(t, going)
			time.Sleep(100 * time.Millisecond)
		}
		started := time.Now()
		d.do("run.stop", nil, nil)
		if last := d.state(t, over); !last.Stopped || time.Since(started) > 3*time.Second {
			t.Errorf("busy %v: it is over as %+v after %v", busy, last, time.Since(started))
		}
	}
	d.do("run.stop", nil, nil)

	// Another game stops the one that is played, and closes its window.
	d.clear()
	d.do("run.start", nil, nil)
	d.state(t, asking)
	d.do("games.new", object{"name": "Next"}, nil)
	if d.stage.now != nil || d.windows[len(d.windows)-1] != "close 1" {
		t.Errorf("the windows were %v", d.windows)
	}
}

// A child ends when its stdin does: it is all it knows of its Studio.
func TestChildEndsWithItsStudio(t *testing.T) {
	d := starts(t)
	forever := "when testing\n  repeat forever\n    @a = 1\n  end\nend\n"
	d.game("Hall", map[string]string{"game": hall["game"], "levels/hall/level": hall["levels/hall/level"], "levels/hall/dog": hall["levels/hall/dog"], "hero": strings.Repeat(forever, 1)})
	for _, args := range [][]string{{"run", "--json", "."}, {"test", "--json", "."}} {
		ended := make(chan int, 1)
		c, err := begin(filepath.Join(d.places.Games, "Hall"), args, func(json.RawMessage) {}, func(code int, _ string) { ended <- code })
		if err != nil {
			t.Fatal(err)
		}
		time.Sleep(300 * time.Millisecond)
		c.stdin.Close()
		select {
		case <-ended:
		case <-time.After(4 * time.Second):
			t.Errorf("%v goes on", args)
			c.command.Process.Kill()
		}
	}
}

func TestTests(t *testing.T) {
	d := starts(t)
	d.game("Hall", hall)
	d.do("test.start", object{"path": ""}, nil)
	last := d.state(t, over)
	if last.What != "test" || last.Code != 1.0 || last.Stopped {
		t.Errorf("it is over as %+v", last)
	}
	tested := func() (files []string) {
		d.screens.lock.Lock()
		defer d.screens.lock.Unlock()
		for _, each := range d.main {
			if each.Is == "tested" {
				files = append(files, each.File)
			}
		}
		return files
	}
	if got := fmt.Sprint(tested()); got != fmt.Sprint([]string{filepath.Join("levels", "hall", "cat.splatscript"), filepath.Join("levels", "hall", "dog.splatscript")}) {
		t.Errorf("it tested %s", got)
	}
	d.clear()
	d.do("test.start", object{"path": "levels/hall/cat.splatscript"}, nil)
	if last := d.state(t, over); last.Code != 0.0 || len(tested()) != 1 {
		t.Errorf("one script is over as %+v, with %v", last, tested())
	}
	d.refuses("test.start", object{"path": "../Hall/game.splatscript"}, "")
	d.refuses("test.start", object{"path": "levels"}, "isn't there")
	if len(d.windows) > 0 {
		t.Errorf("a test opened %v", d.windows)
	}
}

func TestFormat(t *testing.T) {
	d := starts(t)
	tidy := "when the game starts\n  dance\nend\n"
	d.game("Hall", map[string]string{"game": tidy, "hero": "when I move\r\nsay \"hi\"\r\nend", "levels/hall/cat": "when I move\nsay \"hi\"\nend"})
	said := func(is string) (lines []string) {
		d.screens.lock.Lock()
		defer d.screens.lock.Unlock()
		for _, each := range d.main {
			if each.Is == is {
				lines = append(lines, each.Text+each.Message)
			}
		}
		return lines
	}
	text := func(name string) string {
		data, err := os.ReadFile(filepath.Join(d.places.Games, "Hall", filepath.FromSlash(name)+".splatscript"))
		if err != nil {
			t.Fatal(err)
		}
		return string(data)
	}
	d.do("format.start", nil, nil)
	d.refuses("format.start", nil, "Press Stop first")
	if last := d.state(t, over); last.What != "format" || last.Code != 0.0 || last.Stopped {
		t.Errorf("it is over as %+v", last)
	}
	want := []string{"Formatted hero.splatscript", "Formatted " + filepath.Join("levels", "hall", "cat.splatscript"), "Formatted 2 of 3 scripts."}
	if got := said("line"); !slices.Equal(got, want) {
		t.Errorf("it said %q", got)
	}
	if text("game") != tidy || text("hero") != "when I move\r\n  say \"hi\"\r\nend\r\n" || text("levels/hall/cat") != "when I move\n  say \"hi\"\nend\n" {
		t.Errorf("the scripts are %q, %q and %q", text("game"), text("hero"), text("levels/hall/cat"))
	}
	d.clear()
	d.do("format.start", nil, nil)
	d.state(t, over)
	if got := said("line"); !slices.Equal(got, []string{"All 3 scripts are formatted already."}) {
		t.Errorf("the second time it said %q", got)
	}

	// One that can't be read doesn't keep the others from being formatted.
	d.game("Hall", map[string]string{"game": "\xff", "hero": "when I move\nsay \"hi\"\nend"})
	d.clear()
	d.do("format.start", nil, nil)
	if last := d.state(t, over); last.Code != 1.0 {
		t.Errorf("with one that can't be read it is over as %+v", last)
	}
	if got := said("error"); len(got) != 1 || !strings.HasPrefix(got[0], "game.splatscript can't be read") {
		t.Errorf("its errors are %q", got)
	}
	if text("hero") != "when I move\n  say \"hi\"\nend\n" {
		t.Errorf("the hero is %q", text("hero"))
	}
	if len(d.windows) > 0 {
		t.Errorf("it opened %v", d.windows)
	}
}

func TestLicenses(t *testing.T) {
	d := starts(t)
	var all struct {
		Own    string
		Others []struct{ Name, Text string }
	}
	d.do("about.licenses", nil, &all)
	if !strings.HasPrefix(all.Own, "MIT License") {
		t.Errorf("its own is %.40q", all.Own)
	}
	for _, want := range []string{"react ", "react-dom ", "@codemirror/view ", "@lezer/common ", "@fortawesome/free-solid-svg-icons ", "Nunito", "github.com/crgimenes/glaze ", "github.com/tetratelabs/wazero ", "Go ", "QuickJS-ng", "wasi-libc"} {
		if !slices.ContainsFunc(all.Others, func(each struct{ Name, Text string }) bool { return strings.HasPrefix(each.Name, want) }) {
			t.Errorf("%s isn't there", want)
		}
	}
	for _, each := range all.Others {
		if len(each.Text) < 200 {
			t.Errorf("the license of %s is %q", each.Name, each.Text)
		}
	}
}

func TestBrokenGame(t *testing.T) {
	d := starts(t)
	d.game("Hall", map[string]string{"game": "when the game starts\n  dance\nend\n"})
	d.do("run.start", nil, nil)
	if last := d.state(t, over); last.Code != 1.0 {
		t.Errorf("it is over as %+v", last)
	}
	d.until(t, "the problem is told", func() bool {
		return slices.ContainsFunc(d.main, func(each told) bool { return each.Is == "problem" && each.File == "game.splatscript" })
	})
	if len(d.windows) > 0 {
		t.Errorf("it opened %v", d.windows)
	}
}

// What is told of a game with a window of its own. (The child would open one,
// so its lines are made here.)
func TestWindowedGame(t *testing.T) {
	d := starts(t)
	// It goes on for ever, and tells nothing by itself.
	d.game("Hall", map[string]string{"game": "when the game starts\n  log \"on\"\n  repeat forever\n    wait 1 second\n  end\nend\n"})
	s := d.stage
	d.do("run.start", nil, nil)
	d.until(t, "it is on", func() bool {
		return slices.ContainsFunc(d.main, func(each told) bool { return each.Kind == "note" })
	})
	// As if this were a game with a window.
	s.told(json.RawMessage(`{"is":"start","game":true,"window":true}`))
	s.told(json.RawMessage(`{"is":"line","kind":"out","text":"Hm"}`))
	d.until(t, "what it says is in the main window", func() bool {
		return slices.ContainsFunc(d.main, func(each told) bool { return each.Text == "Hm" })
	})
	s.told(json.RawMessage(`{"is":"ask","prompt":"> ","lines":[{"text":"Name?"}]}`))
	if last := d.state(t, asking); !last.Windowed {
		t.Errorf("it is %+v", last)
	}
	d.until(t, "only the question is asked", func() bool {
		return len(d.play) == 1 && d.play[0].Is == "ask" && d.play[0].Lines[0].Text == "Name?"
	})
	// The window is closed, and comes back by Run and by the button.
	for _, call := range []string{"run.start", "run.showAnswer"} {
		d.PlayClosed(s.number)
		if s.now == nil || s.now.wasStopped() {
			t.Fatal("closing the question stopped the game")
		}
		d.do(call, nil, nil)
		if last := d.windows[len(d.windows)-1]; last != fmt.Sprintf("open %d answer Hall", s.number) {
			t.Errorf("%s gave %s", call, last)
		}
	}
	// A wrong answer leaves it open, and a right one closes it.
	s.answer("x")
	s.told(json.RawMessage(`{"is":"ask","prompt":"> ","lines":[{"text":"Name?"}],"wrong":"No."}`))
	time.Sleep(2 * lingers)
	if last := d.windows[len(d.windows)-1]; strings.HasPrefix(last, "close") {
		t.Error("a wrong answer closed the window")
	}
	s.answer("y")
	d.until(t, "the window is closed", func() bool { return d.windows[len(d.windows)-1] == fmt.Sprintf("close %d", s.number) })

	// The game never reads those answers, so it doesn't end by itself when it
	// is stopped. It is killed.
	started := time.Now()
	d.do("run.stop", nil, nil)
	if last := d.state(t, over); !last.Stopped || time.Since(started) < grace {
		t.Errorf("it is over as %+v after %v", last, time.Since(started))
	}
}

// A page that takes long gets the newest, and Studio doesn't grow.
func TestFlood(t *testing.T) {
	var got []Batch
	f := &feed{send: func(batch Batch) { got = append(got, batch) }}
	f.boot()
	f.add(encode(object{"is": "run"}), false)
	time.Sleep(3 * often)
	for count := range 50_000 {
		f.add(encode(object{"is": "line", "text": fmt.Sprint(count)}), true)
	}
	f.add(encode(object{"is": "end"}), false)
	time.Sleep(3 * often)
	f.lock.Lock()
	if len(got) != 1 {
		t.Errorf("%d batches came before the first was taken", len(got))
	}
	if most := mostEvents + mostEvents/5; len(f.waiting.events) > most || len(f.log.events) > most {
		t.Errorf("%d and %d are kept", len(f.waiting.events), len(f.log.events))
	}
	f.lock.Unlock()
	// It gets them a few at a time, with none lost on the way.
	var left []json.RawMessage
	for taken := 1; taken < 100; taken++ {
		f.got()
		time.Sleep(2 * often)
		f.lock.Lock()
		over := len(got) == taken
		if !over {
			if len(got[taken].Events) > mostAtOnce+1 {
				t.Errorf("%d came at once", len(got[taken].Events))
			}
			left = append(left, got[taken].Events...)
		}
		f.lock.Unlock()
		if over {
			break
		}
	}
	f.lock.Lock()
	defer f.lock.Unlock()
	if f.waiting.size != 0 || len(f.waiting.events) != 0 {
		t.Errorf("%d bytes and %d events are left", f.waiting.size, len(f.waiting.events))
	}
	all := read(left)
	if all[0].Is != "left-out" || all[0].Count+len(all)-2 != 50_000 || all[len(all)-1].Is != "end" || all[len(all)-2].Text != "49999" {
		t.Errorf("it begins %+v and ends %+v", all[0], all[len(all)-2:])
	}
	if log := read(f.log.all()); log[1].Is != "run" {
		t.Errorf("what isn't a line was left out: %+v", log[:2])
	}
}

func TestLines(t *testing.T) {
	var got []string
	l := &lines{each: func(each json.RawMessage) { got = append(got, string(each)) }}
	long := `{"a":"` + strings.Repeat("x", mostTold) + `"}`
	for _, data := range []string{`{"a":`, "1}\n{\"b\":2}\nnot this\n", long[:9], long[9:], "\n{\"c\":3}\n{\"d\""} {
		l.Write([]byte(data))
	}
	if strings.Join(got, "") != `{"a":1}{"b":2}{"c":3}` {
		t.Errorf("it read %.200q", got)
	}
}

func TestGamesAndSettings(t *testing.T) {
	d := starts(t)
	d.refuses("files.list", nil, "No game is open.")
	d.refuses("run.start", nil, "No game is open.")
	d.refuses("dance", nil, "isn't there")
	if reply := d.Call("games.open", json.RawMessage(`{"name":7}`)); reply.OK {
		t.Error("a payload that is wrong was taken")
	}
	d.refuses("games.open", object{"name": "../Config"}, "isn't in your games")
	d.refuses("games.new", object{"name": "a/b"}, "letters, numbers")

	var game opened
	d.do("games.new", object{"name": "Cheese Cellar"}, &game)
	if game.Name != "Cheese Cellar" || len(game.Entries) != 6 || game.Recovery != nil {
		t.Errorf("the new game is %+v", game)
	}
	if d.title != "Cheese Cellar - Splat Studio" {
		t.Errorf("the window is called %q", d.title)
	}
	d.refuses("games.new", object{"name": "cheese cellar"}, "already")
	d.do("run.start", nil, nil)
	d.state(t, asking)
	d.do("run.stop", nil, nil)
	d.state(t, over)

	var file struct{ Text, Version string }
	d.do("files.read", object{"path": "hero.splatscript"}, &file)
	d.do("files.write", object{"path": "hero.splatscript", "text": "my health = 6\n", "version": file.Version}, nil)
	if reply := d.ask("files.write", object{"path": "hero.splatscript", "text": "my health = 7\n", "version": file.Version}); reply.OK || !reply.Conflict {
		t.Errorf("an old version gave %+v", reply)
	}
	keep := object{"game": "Cheese Cellar", "tabs": []string{"hero.splatscript"}, "open": "hero.splatscript", "unsaved": object{"hero.splatscript": "<mine>"}, "versions": object{"hero.splatscript": "v"}}
	d.do("session.keep", keep, nil)
	keep["game"], keep["unsaved"] = "Another", object{}
	d.do("session.keep", keep, nil)
	d.do("settings.set", object{"view": "file", "terminalShare": 7, "buildShare": 0.5, "sideWidth": 260, "filesWidth": 9}, nil)

	d.picked = filepath.Join(t.TempDir(), "Mine")
	os.MkdirAll(filepath.Join(d.picked, "levels"), 0o755)
	d.do("games.add", nil, &game)
	if game.Name != "Mine" {
		t.Errorf("the game that was added is %+v", game)
	}
	d.picked = ""
	var cancelled struct{ Cancelled bool }
	if d.do("games.add", nil, &cancelled); !cancelled.Cancelled {
		t.Error("nothing was picked, and it isn't cancelled")
	}
	var list []struct{ Name string }
	if d.do("games.list", nil, &list); len(list) != 2 {
		t.Errorf("the games are %v", list)
	}
	d.do("games.open", object{"name": "Cheese Cellar"}, nil)

	// The next time it is as it was left.
	d.Close()
	next := again(t, d.places)
	var start booted
	next.do("boot", nil, &start)
	if start.Settings.View != "file" || start.Settings.TerminalShare != usualShare || start.Settings.BuildShare != 0.5 || start.Settings.SideWidth != 260 || start.Settings.FilesWidth != usualFiles || start.Game == nil || start.Game.Name != "Cheese Cellar" ||
		start.Game.Recovery == nil || start.Game.Recovery.Unsaved["hero.splatscript"] != "<mine>" || start.Name != Name {
		t.Errorf("it starts as %+v", start)
	}
	if start.Game.Recovery != nil && start.Game.Recovery.Versions["hero.splatscript"] != "v" {
		t.Error("the version is forgotten")
	}
	next.Close()

	// What can't be read is as good as none, and so is a game that is gone.
	os.WriteFile(filepath.Join(d.places.Config, "settings.json"), []byte("{"), 0o644)
	next = again(t, d.places)
	start = booted{}
	if next.do("boot", nil, &start); start.Settings.View != "game" || start.Settings.BuildShare != usualBuild || start.Game != nil || start.Problem != "" {
		t.Errorf("it starts as %+v", start)
	}
	os.WriteFile(filepath.Join(d.places.Config, "recovery", "Cheese Cellar.json"), []byte("]"), 0o644)
	game = opened{}
	if next.do("games.open", object{"name": "Cheese Cellar"}, &game); game.Recovery != nil {
		t.Errorf("it opens as %+v", game)
	}
	big := object{"game": "Cheese Cellar", "unsaved": object{"a.txt": strings.Repeat("a", mostRecovered+1)}}
	next.refuses("session.keep", big, "too much")
}

func TestNoGamesFolder(t *testing.T) {
	folder := t.TempDir()
	os.WriteFile(filepath.Join(folder, "Games"), nil, 0o644)
	d := again(t, Places{Games: filepath.Join(folder, "Games"), Config: filepath.Join(folder, "Config")})
	var start booted
	if d.do("boot", nil, &start); start.Problem == "" {
		t.Error("it says nothing")
	}
	d.refuses("games.list", nil, "can't be made")
	os.Remove(filepath.Join(folder, "Games"))
	start = booted{}
	if d.do("boot", nil, &start); start.Problem != "" {
		t.Errorf("trying again gave %q", start.Problem)
	}
}

func TestDocuments(t *testing.T) {
	file := filepath.Join(t.TempDir(), "user-dirs.dirs")
	for text, want := range map[string]string{
		"# A file\nXDG_MUSIC_DIR=\"$HOME/Music\"\nXDG_DOCUMENTS_DIR=\"$HOME/Papers\"\n": "/home/kid/Papers",
		"XDG_DOCUMENTS_DIR=\"/disk/docs/\"":                                             "/disk/docs",
		"XDG_DOCUMENTS_DIR=\"docs\"":                                                    "",
		"":                                                                              "",
	} {
		os.WriteFile(file, []byte(text), 0o644)
		if got := xdgDocuments(file, "/home/kid"); filepath.ToSlash(got) != want && filepath.IsAbs("/home") {
			t.Errorf("%q gave %q", text, got)
		}
	}
}

// Each page says for itself what it may load, and nothing else is given to
// one.
func TestPages(t *testing.T) {
	d := starts(t)
	d.game("Hall", map[string]string{"game": hall["game"]})
	png := "\x89PNG\r\n\x1a\n and the rest"
	for _, name := range []string{"Hall/icons/a b.png", "Other/a.png"} {
		at := filepath.Join(d.places.Games, filepath.FromSlash(name))
		os.MkdirAll(filepath.Dir(at), 0o755)
		os.WriteFile(at, []byte(png), 0o644)
	}
	page := pages(d.Picture)
	all, err := web.ReadDir("web")
	if err != nil {
		t.Fatal(err)
	}
	const policy = `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src app:; style-src app: 'nonce-`
	found := 0
	for _, each := range all {
		if each.Name() == "licenses.json" {
			// The page asks for it with a call.
			continue
		}
		body, kind, ok := page(site + each.Name() + "?1#2")
		if !ok || len(body) == 0 {
			t.Errorf("%s isn't given", each.Name())
		}
		if filepath.Ext(each.Name()) != ".html" {
			continue
		}
		found++
		// (Nothing before it could load anything.)
		words := strings.Join(strings.Fields(string(body)), " ")
		before, _, has := strings.Cut(words, policy)
		if !has || strings.Contains(before, "<script") || strings.Contains(before, "<link") || strings.Contains(words, "{{") || !strings.HasPrefix(kind, "text/html") {
			t.Errorf("%s is %s: %.600s", each.Name(), kind, words)
		}
	}
	if found != 2 {
		t.Errorf("there are %d pages", found)
	}
	if body, kind, ok := page(site + "game/icons/a%20b.png?3"); !ok || kind != "image/png" || string(body) != png {
		t.Errorf("the game's picture is %q, %.20q", kind, body)
	}
	// A sound is given by a call, as words, and never at an address.
	wav := "RIFF\x24\x00\x00\x00WAVEfmt "
	var boing bytes.Buffer
	to := zip.NewWriter(&boing)
	for name, words := range map[string]string{"addon.json": "{}", "boing.wav": wav} {
		one, _ := to.Create(name)
		one.Write([]byte(words))
	}
	to.Close()
	for _, name := range []string{"Hall/addons/boing.addon", "Other/addons/boing.addon"} {
		at := filepath.Join(d.places.Games, filepath.FromSlash(name))
		os.MkdirAll(filepath.Dir(at), 0o755)
		os.WriteFile(at, boing.Bytes(), 0o644)
	}
	var sound struct{ Kind, Data string }
	d.do("files.sound", object{"path": "addons/boing.addon/boing.wav"}, &sound)
	if data, _ := base64.StdEncoding.DecodeString(sound.Data); sound.Kind != "audio/wav" || string(data) != wav {
		t.Errorf("the sound is %q, %.40q", sound.Kind, sound.Data)
	}
	d.refuses("files.sound", object{"path": "addons/../boing.addon/boing.wav"}, "can't be used here")
	d.refuses("files.sound", object{"path": "../Other/addons/boing.addon/boing.wav"}, "can't be used here")
	d.refuses("files.sound", object{"path": "icons/a b.png"}, "isn't a sound")
	for _, address := range []string{site + "game/addons/boing.addon", site + "game/addons/boing.addon/boing.wav", site + "game/", site + "game/game.splatscript", site + "game/../Other/a.png", site + "game/%2e%2e/Other/a.png", site + "game/..%2fOther%2fa.png", site + "game/icons/a%zzb.png", site + "game/" + filepath.ToSlash(filepath.Join(d.places.Games, "Other", "a.png")), "", site, site + "nope.js", site + "../page.go", site + "web/main.js", site + "main.js.map", site + "licenses.json", "app://other/main.js", "https://studio/main.js"} {
		if body, _, ok := page(address); ok {
			t.Errorf("%q gave %.40q", address, body)
		}
	}
}

// The new game and the new scripts keep up with the language.
func TestStarter(t *testing.T) {
	folder := t.TempDir()
	for name, text := range starterFiles() {
		at := filepath.Join(folder, filepath.FromSlash(name))
		os.MkdirAll(filepath.Dir(at), 0o755)
		os.WriteFile(at, []byte(text), 0o644)
	}
	for args, has := range map[string]string{"check": "No problems found.", "format --check": "", "test": "1 test: 1 passed"} {
		var out, wrong bytes.Buffer
		if code := cli.Main(append(strings.Fields(args), folder), strings.NewReader(""), &out, &wrong); code != 0 || !strings.Contains(out.String(), has) {
			t.Errorf("%s gave %d, %s%s", args, code, &out, &wrong)
		}
	}
}

// The command can't start programs, and Studio does: so the command has none
// of Studio in it.
func TestNotInTheCommand(t *testing.T) {
	out, err := exec.Command("go", "list", "-deps", "../../../apps/cli/cmd/splat").Output()
	if err != nil {
		t.Fatal(err)
	}
	if strings.Contains(string(out), "apps/studio/backend") {
		t.Error("apps/cli/cmd/splat has apps/studio/backend in it")
	}
}
