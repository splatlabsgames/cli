package studio

import (
	"encoding/json"
	"errors"
	"strings"
	"sync"
	"time"

	"github.com/splatlabsgames/splatscript/internal/files"
)

// How the small window beside the editor is used.
const (
	// PlayText is a whole text game: what it says, and the player's answers.
	PlayText = "text"
	// PlayAnswer is only a question of a game that has a window of its own.
	PlayAnswer = "answer"
)

// Screens are the windows, as far as a game needs them. None of these waits
// for anything: they are called while the stage is locked.
type Screens interface {
	// Dropped gives the files that were just dropped on the main window, where
	// its page isn't given them. It may wait a little.
	Dropped() []string
	// Title is what the top of the main window says.
	Title(string)
	// Send gives the main window's page some events, and SendPlay the play
	// window's.
	Send(Batch)
	SendPlay(Batch)
	// OpenPlay opens the play window, or brings it to the front when the one
	// with this number is open already.
	OpenPlay(number int, mode, title string)
	ClosePlay(number int)
}

// lingers is how long the window for an answer stays, for the game to say
// that the answer won't do.
const lingers = 150 * time.Millisecond

// What is going on.
const (
	idle   = ""
	going  = "going"
	asking = "asking"
	over   = "over"
)

// stage plays, tests and formats the game that is open: one thing at a time.
type stage struct {
	screens    Screens
	main, play feed

	lock sync.Mutex
	// now is the child that is going on, or nil.
	now *child
	// what is "run", "test" or "format", and state how it is with it.
	what, state string
	// title is the game's.
	title string
	// windowed: the game has a window of its own.
	windowed bool
	// ended: the child told how it ended.
	ended bool
	// The play window: its number, what it is for, and whether it is open.
	number   int
	mode     string
	showing  bool
	lastTime *time.Timer
}

func newStage(screens Screens) *stage {
	s := &stage{screens: screens}
	s.main.send, s.play.send = screens.Send, screens.SendPlay
	return s
}

// errBusy is for what has to wait until a game or a test is over.
var errBusy = files.Mistake("Something is going on already. Press Stop first.")

// run plays the game in a folder.
func (s *stage) run(title, folder string) error {
	s.lock.Lock()
	defer s.lock.Unlock()
	if s.now != nil && s.what == "run" && s.state == asking && s.windowed {
		// It waits for an answer, and its window for that may be closed.
		s.show(PlayAnswer)
		return nil
	}
	return s.begin("run", title, folder, "", []string{"run", "--json", "--debug", "."})
}

// test tests the game in a folder, or one script of it.
func (s *stage) test(title, folder, script string) error {
	s.lock.Lock()
	defer s.lock.Unlock()
	path := "."
	if script != "" {
		path = script
	}
	return s.begin("test", title, folder, script, []string{"test", "--json", "--debug", "--", path})
}

// format formats every script of the game in a folder.
func (s *stage) format(title, folder string) error {
	s.lock.Lock()
	defer s.lock.Unlock()
	return s.begin("format", title, folder, "", []string{"format", "."})
}

func (s *stage) begin(what, title, folder, script string, args []string) error {
	if s.now != nil {
		return errBusy
	}
	s.main.forget()
	s.what, s.title, s.windowed, s.ended = what, title, false, false
	started := map[string]any{"title": title}
	if script != "" {
		started["path"] = script
	}
	var err error
	// (It can't tell anything before this is done: that needs the lock.)
	s.now, err = begin(folder, args, s.told, s.gone)
	if err != nil {
		s.now = nil
		return errors.New("The game can't be started: " + err.Error() + ".")
	}
	s.is(going, started)
	return nil
}

// is tells the main window's page how it is with what is going on.
func (s *stage) is(state string, more map[string]any) {
	s.state = state
	event := map[string]any{"is": "run", "what": s.what, "state": state, "windowed": s.windowed}
	for name, value := range more {
		event[name] = value
	}
	s.main.add(encode(event), false)
}

// told hands on what a child tells to the window it is for.
func (s *stage) told(object json.RawMessage) {
	var about struct {
		Is, Kind string
		Window   bool
		Wrong    string
	}
	if json.Unmarshal(object, &about) != nil {
		return
	}
	s.lock.Lock()
	defer s.lock.Unlock()
	line := about.Is == "line" || about.Is == "clear"
	if s.what != "run" {
		s.main.add(object, line)
		return
	}
	switch about.Is {
	case "start":
		s.windowed = about.Window
		s.is(going, nil)
		if s.windowed {
			s.close()
			return
		}
		s.play.forget()
		s.play.add(object, false)
		s.show(PlayText)
	case "line", "clear":
		// What a text game says is in its own window. The rest is for whoever
		// makes the game.
		if !s.windowed && (about.Is == "clear" || about.Kind == "out") {
			s.play.add(object, true)
		} else if about.Is == "line" {
			s.main.add(object, true)
		}
	case "ask":
		if s.windowed {
			s.play.forget()
		}
		s.play.add(object, false)
		s.is(asking, nil)
		if s.windowed && !(s.showing && s.mode == PlayAnswer) {
			s.show(PlayAnswer)
		}
	case "end":
		s.ended = true
		s.main.add(object, false)
		if !s.windowed {
			s.play.add(object, false)
		}
	default:
		s.main.add(object, false)
	}
}

// gone is for a child that is over.
func (s *stage) gone(code int, broke string) {
	s.lock.Lock()
	defer s.lock.Unlock()
	stopped := s.now.wasStopped()
	if !s.ended && s.what == "run" {
		if !stopped {
			why := "The game stopped, and shouldn't have."
			if broke != "" {
				why += "\n" + broke
			}
			s.main.add(encode(map[string]any{"is": "error", "message": why}), false)
		}
		end := encode(map[string]any{"is": "end", "code": code, "stopped": true})
		s.main.add(end, false)
		if !s.windowed {
			s.play.add(end, false)
		}
	}
	if s.what == "format" && broke != "" {
		// Each script that couldn't be read or written has a line.
		for why := range strings.Lines(broke) {
			why = strings.TrimPrefix(strings.TrimSpace(why), "splat: ")
			s.main.add(encode(map[string]any{"is": "error", "message": why}), false)
		}
	}
	s.now = nil
	if s.windowed {
		s.close()
	}
	s.is(over, map[string]any{"code": code, "stopped": stopped})
}

// show opens the play window, or brings it to the front.
func (s *stage) show(mode string) {
	if s.lastTime != nil {
		s.lastTime.Stop()
		s.lastTime = nil
	}
	if s.showing && s.mode != mode {
		s.close()
	}
	if !s.showing {
		s.number++
		s.showing, s.mode = true, mode
	}
	s.screens.OpenPlay(s.number, mode, s.title)
}

func (s *stage) close() {
	if s.showing {
		s.showing = false
		s.play.shut()
		s.screens.ClosePlay(s.number)
	}
}

// showAnswer brings back the window for an answer.
func (s *stage) showAnswer() error {
	s.lock.Lock()
	defer s.lock.Unlock()
	if s.now == nil || s.state != asking || !s.windowed {
		return files.Mistake("The game isn't asking anything.")
	}
	s.show(PlayAnswer)
	return nil
}

// closed is for a play window that the player closed. To close a text game is
// to stop it.
func (s *stage) closed(number int) {
	s.lock.Lock()
	defer s.lock.Unlock()
	if !s.showing || number != s.number {
		return
	}
	s.showing = false
	s.play.shut()
	if s.mode == PlayText && s.now != nil && s.what == "run" {
		s.now.stop()
	}
}

// answer gives the game what the player typed.
func (s *stage) answer(text string) error {
	s.lock.Lock()
	defer s.lock.Unlock()
	if s.now == nil || s.what != "run" || s.state != asking {
		return files.Mistake("The game isn't asking anything.")
	}
	if err := s.now.write(text); err != nil {
		return errors.New("The game didn't get your answer.")
	}
	s.play.add(encode(map[string]any{"is": "answer", "text": text}), false)
	s.is(going, nil)
	if s.windowed {
		if s.lastTime != nil {
			s.lastTime.Stop()
		}
		number := s.number
		s.lastTime = time.AfterFunc(lingers, func() {
			s.lock.Lock()
			defer s.lock.Unlock()
			if s.state != asking && s.number == number && s.mode == PlayAnswer {
				s.close()
			}
		})
	}
	return nil
}

// stop stops what is going on, and doesn't wait for it.
func (s *stage) stop() {
	s.lock.Lock()
	defer s.lock.Unlock()
	if s.now != nil {
		s.now.stop()
	}
}

// finish stops what is going on, waits until it is, and closes the play
// window: another game is to be opened, or this is the end of it all.
func (s *stage) finish() {
	s.lock.Lock()
	now := s.now
	if now != nil {
		now.stop()
	}
	s.lock.Unlock()
	if now != nil {
		<-now.done
	}
	s.lock.Lock()
	defer s.lock.Unlock()
	s.close()
	s.main.forget()
}

// playing gives the play window's page all it needs.
func (s *stage) playing() any {
	s.lock.Lock()
	defer s.lock.Unlock()
	return struct {
		Mode  string `json:"mode"`
		Title string `json:"title"`
		Batch
	}{s.mode, s.title, s.play.boot()}
}
