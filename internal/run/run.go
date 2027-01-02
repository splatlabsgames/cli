// Package run is "splat run": it plays a script or a game in the
// terminal, and in a window too when the game has one.
package run

import (
	"context"
	"errors"
	"fmt"
	"os"
	"os/signal"
	"path/filepath"
	"sort"
	"strings"
	"sync/atomic"
	"syscall"
	"time"

	"github.com/splatlabsgames/splatscript/internal/engine"
	"github.com/splatlabsgames/splatscript/internal/files"
	"github.com/splatlabsgames/splatscript/internal/screen"
	"github.com/splatlabsgames/splatscript/internal/scripts"
	"github.com/splatlabsgames/splatscript/internal/window"
)

const (
	aTick = time.Second / scripts.TicksPerSecond
	// How often the script is given the time that has passed. How many ticks
	// that is, the host works out from the clock it is told
	// (packages/game-core/src/clock.ts): a game goes at the same pace on a
	// page, which has no Go.
	between = 2 * aTick
	// How long the program stays for a window's rule for being closed. The
	// rule has more of the game's time than this, which isn't waited out.
	mostClosing = 3 * time.Second
)

// interrupted is the exit code when Ctrl+C stops the command, as for others.
const interrupted = 130

// Options are how a script or a game is run.
type Options struct {
	Disable []string
	// Seed picks the script's chances.
	Seed int32
	// New begins the game again, without what it kept and wrote.
	New bool
	// Debug shows what a game's scripts log.
	Debug bool
	// Level is the one to begin at. "" leaves it to the game.
	Level string
	// NoWindow plays a game that has a window without opening it.
	NoWindow bool
	// JSON writes it all for another program to read (report.go). The game
	// isn't kept, and the end of stdin stops it.
	JSON bool
}

type player struct {
	out *screen.Screen
	// told writes it for another program. Nil: it is for a person.
	told    *teller
	host    *engine.Engine
	script  *scripts.Script
	path    string
	options Options
	// stop is over when Ctrl+C is pressed, or the terminal is closed.
	stop context.Context
	// done is over when the player stops: as stop is, or when they close the
	// game's window.
	done <-chan struct{}
	// mode is how the game's window is laid out. Nil: it has none.
	mode *engine.Mode
	// window is the game's, while it is open, with the title and the icon it
	// has now.
	window *window.Window
	titled string
	icon   string
	// shut: the player closed the window, which is to leave the game and not
	// to stop in the middle of it.
	shut atomic.Bool
	// opened: the window was on the screen, and its script was told so.
	opened bool
	// files are what came of the files the game last asked for, which it
	// hasn't been told yet.
	files []engine.FileAnswer
	// kept is the game as it stopped, from before its window was closed.
	kept *string
	// said: how the game ended has been written.
	said bool
	// cursor says that the scripts read or move the terminal's cursor.
	cursor bool
}

// Path runs the script at a path, or the game in the folder there, until it
// is over or the player stops. It gives the exit code.
func Path(out *screen.Screen, path string, options Options) int {
	p := &player{out: out, path: path, options: options}
	if !options.JSON {
		return p.open()
	}
	p.told = &teller{out: out, typed: out.Listen()}
	code := p.open()
	p.told.end(code)
	return code
}

// open reads the script or the game, and plays it.
func (p *player) open() int {
	options := p.options
	script, err := scripts.Open(p.path, options.Disable)
	if err != nil {
		return p.fail(err)
	}
	defer script.Close()
	if !script.IsGame() && (options.Debug || options.Level != "") {
		return p.fail(files.Mistake("--debug and --level are for a game's folder, and this is one script."))
	}
	script.Start.Seed = options.Seed
	script.Start.Debug = options.Debug
	script.Start.Level = options.Level
	// For another program, the host writes what is shown as it is told.
	script.Start.Events = options.JSON
	host, err := engine.New()
	if err != nil {
		return p.fail(err)
	}
	defer host.Close()
	stop, end := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM, syscall.SIGHUP)
	defer end()
	// The second Ctrl+C ends the program at once.
	context.AfterFunc(stop, end)
	p.host, p.script, p.stop, p.done = host, script, stop, stop.Done()
	return p.run()
}

// fail says why the command can't go on, and gives its exit code.
func (p *player) fail(err error) int {
	if p.told == nil {
		return scripts.Fail(p.out, err)
	}
	p.told.tell(jsonError{Is: "error", Message: screen.Clean(err.Error())})
	return scripts.Code(err)
}

// note writes something about the game that isn't the game's own.
func (p *player) note(line string) {
	if p.told == nil {
		p.out.Note(line)
	} else {
		p.told.note(line)
	}
}

func (p *player) run() int {
	if code, ready := p.begin(); !ready {
		return code
	}
	if p.told != nil {
		p.told.tell(jsonStart{Is: "start", Game: p.script.IsGame(), Window: p.mode != nil && !p.options.NoWindow})
	}
	over, err := p.playing()
	if err != nil {
		return p.fail(err)
	}
	if over == nil {
		return p.stopped()
	}
	if over.Ended && p.keeps() {
		p.forget()
	}
	p.ending(over)
	// A terminal has no codes under 0: -1 is 255 on Linux and a Mac, so it is
	// on Windows too.
	return over.Code & 0xff
}

// ending writes the words a game or a script ended with, once.
func (p *player) ending(over *engine.Over) {
	if p.told != nil {
		// It is in the last line of all.
		p.told.over = over
		return
	}
	if over == nil || over.Words == nil || p.said {
		return
	}
	p.said = true
	if over.Code == 0 {
		p.out.Say(*over.Words)
	} else {
		p.out.Note(*over.Words)
	}
}

// keeps says whether this game can be gone on with another day. One that
// begins at a level is only to try it, and so is one that an editor plays.
func (p *player) keeps() bool {
	return p.script.IsGame() && p.options.Level == "" && p.told == nil
}

// begin gets the script or game ready to play: from the start, or from where
// it was stopped. When it isn't ready, it gives the exit code.
func (p *player) begin() (code int, ready bool) {
	// Before anything is asked: a game with errors can't be played at all.
	if code, ready := p.start(); !ready {
		return code, false
	}
	if p.options.New {
		return p.beginAgain()
	}
	if !p.keeps() {
		return 0, true
	}
	kept, err := p.script.Kept()
	if err != nil {
		p.note(fmt.Sprintf("The game you stopped before can't be read: %v.", err))
		return 0, true
	}
	if kept == nil {
		return 0, true
	}
	p.script.Start.Kept = kept
	answer, err := p.script.Send(p.host.Start)
	p.script.Start.Kept = nil
	p.mode = answer.Window
	p.cursor = answer.Cursor
	if err != nil || answer.Is != engine.Going {
		if yes, ok := p.yes("You stopped in the middle of this game, but it has been changed since and can't go on from there. Begin again?"); !ok || !yes {
			return p.nothing(ok), false
		}
		p.forget()
		return p.start()
	}
	yes, ok := p.yes("You stopped in the middle of this game. Go on from there?")
	if !ok {
		return p.nothing(ok), false
	}
	if !yes {
		p.forget()
		return p.start()
	}
	return 0, true
}

// forget removes the game that was stopped before, as soon as the player
// says to begin again: however this game stops, that one isn't asked of
// twice.
func (p *player) forget() {
	if err := p.script.Forget(); err != nil {
		p.note(fmt.Sprintf("The game you stopped before couldn't be removed: %v.", err))
	}
}

// start reads the scripts, and shows what is wrong when they can't run.
func (p *player) start() (code int, ready bool) {
	answer, err := p.script.Send(p.host.Start)
	if err != nil {
		return p.fail(err), false
	}
	if answer.Is != engine.Refused {
		p.mode = answer.Window
		p.cursor = answer.Cursor
		return 0, true
	}
	if p.told != nil {
		p.script.Tell(p.out, answer.Problems)
	} else {
		p.script.Show(p.out, answer.Problems)
	}
	if p.isGameScript() {
		p.note(fmt.Sprintf("This is a game's own script. To play the game, write: splat run %s", quoted(filepath.Dir(p.path))))
	}
	return 1, false
}

func (p *player) isGameScript() bool {
	return !p.script.IsGame() && filepath.Base(p.path) == "game"+files.Ending
}

// beginAgain removes what the game kept and wrote, if the player agrees.
func (p *player) beginAgain() (code int, ready bool) {
	names, any, err := p.script.Written()
	if err != nil {
		return p.fail(err), false
	}
	if !any {
		return 0, true
	}
	what := "the game you stopped"
	if len(names) > 0 {
		what = "what the game wrote: " + list(names)
	}
	yes, ok := p.yes(fmt.Sprintf("This removes %s, with %s. Begin again?", p.script.ShownPath(files.Saved), what))
	if !ok || !yes {
		return p.nothing(ok), false
	}
	if err := p.script.BeginAgain(); err != nil {
		return p.fail(err), false
	}
	return 0, true
}

// list is some names in a sentence, and how many more there are.
func list(names []string) string {
	const most = 5
	if len(names) > most {
		return fmt.Sprintf("%s and %d more", strings.Join(names[:most], ", "), len(names)-most)
	}
	return strings.Join(names, ", ")
}

func (p *player) yes(question string) (yes, ok bool) {
	return p.out.Yes(question, p.stop.Done())
}

// nothing is the exit code when the player didn't want to play after all, or
// (not ok) gave no answer.
func (p *player) nothing(ok bool) int {
	switch {
	case ok:
		return 0
	case p.stop.Err() != nil:
		return interrupted
	}
	return 1
}

// stopped keeps the game when the player stops in the middle, and says how
// to go on. It gives the exit code.
//
// A player who closes the game's window has left the game, and it isn't
// kept: neither is one that was kept before, so the next time begins again
// with nothing asked.
func (p *player) stopped() int {
	code := 0
	if p.stop.Err() != nil {
		code = interrupted
	}
	if p.told != nil {
		p.told.stopped = true
		return code
	}
	if p.shut.Load() && code == 0 {
		if p.keeps() {
			p.forget()
		}
		return 0
	}
	if !p.script.IsGame() {
		if code == 0 && !p.out.Flush() {
			return 1
		}
		if code == 0 {
			p.out.Error("The script isn't over, but there is nothing more to read.")
			return 1
		}
		return code
	}
	if !p.keeps() {
		return code
	}
	var game string
	var err error
	if p.kept != nil {
		game = *p.kept
	} else {
		game, err = p.host.Keep()
	}
	if err == nil {
		err = p.script.Keep(game)
	}
	if err != nil {
		p.out.Error(fmt.Sprintf("Your place in the game couldn't be kept: %v.", err))
		return 1
	}
	again := "splat run"
	if p.path != "." {
		again += " " + quoted(p.path)
	}
	p.out.Say("Your place in the game is kept. To go on, write: " + again)
	return code
}

// quoted is a path as it is typed in a terminal.
func quoted(path string) string {
	if strings.ContainsAny(path, " '&()") {
		return `"` + path + `"`
	}
	return path
}

// pictures gives the window the pictures the game shows. One that can't be
// read is told of, and then what it is of isn't seen.
func (p *player) pictures() {
	names := make([]string, 0, len(p.mode.Pictures)+len(p.mode.Images))
	for name := range p.mode.Pictures {
		names = append(names, name)
	}
	sort.Strings(names)
	// The game's own pictures come after the addons', in the host's order.
	names = append(names, p.mode.Images...)
	pictures, wrong := p.script.Drawn(names)
	for _, why := range wrong {
		p.note(why)
	}
	for _, name := range names {
		if picture, read := pictures[name]; read {
			p.window.Picture(name, picture.Kind, picture.Data)
		}
	}
}

// playing plays the script or the game: one with a window in its window, which
// is open for as long as it is played. Closing the window leaves the game.
// However the game stops, its window is closed, and the window's script has
// its rule for that before anything else is done.
func (p *player) playing() (*engine.Over, error) {
	if p.mode == nil || p.options.NoWindow {
		return p.play()
	}
	opened, err := window.Open(p.script.Class(), p.title(), *p.mode, p.options.Debug)
	if err != nil {
		return nil, errors.New(window.Why(err))
	}
	p.window, p.titled, p.icon = opened, p.title(), noIconYet
	p.pictures()
	done, ended := make(chan struct{}), make(chan struct{})
	go func() {
		select {
		case <-p.stop.Done():
		case <-opened.Closed():
			// The window is closed here too once the game is over or
			// stopped, and then it wasn't the player.
			select {
			case <-ended:
			default:
				p.shut.Store(true)
			}
		}
		close(done)
	}()
	p.done = done
	var over *engine.Over
	played := make(chan struct{})
	// The window has this goroutine, which is the program's first, so the
	// game is played on another.
	go func() {
		defer close(played)
		over, err = p.play()
		close(ended)
		opened.Close()
		if err == nil {
			p.closing(over)
		}
	}()
	opened.Run()
	<-played
	p.window = nil
	return over, err
}

// closing gives the window's script its rule for the window being closed,
// once it is: the player closed it, or the game was stopped or is over. The
// window is gone, so nothing is shown in it and nothing is asked.
//
// A game that can be gone on with is kept as it was before, so the rule runs
// each time the window is closed and changes nothing of the game that is
// kept. The rule has the game's time and not the clock's: what it waits for
// comes at once.
func (p *player) closing(over *engine.Over) {
	// A window that never came onto the screen wasn't opened for its script,
	// and so isn't closed for it.
	if !p.opened {
		return
	}
	if over == nil && p.keeps() {
		if game, err := p.host.Keep(); err == nil {
			p.kept = &game
		}
	}
	p.ending(over)
	turn := engine.Turn{Files: p.files}
	for until := time.Now().Add(mostClosing); time.Now().Before(until); {
		turn.Ticks, turn.Now, turn.Closing = scripts.TicksPerSecond, time.Now(), true
		answer, err := p.host.GoOn(turn)
		if err != nil {
			return
		}
		p.show(answer)
		turn = engine.Turn{Files: p.script.Files(answer.Files)}
		if !p.out.Flush() || answer.Closed {
			return
		}
	}
}

// frame has the window show what it shows now, with its title and its icon.
func (p *player) frame(frame engine.Frame) {
	p.window.Show(frame)
	title := frame.Title
	if title == "" {
		title = p.title()
	}
	if title != p.titled {
		p.titled = title
		p.window.Name(title)
	}
	if frame.Icon == p.icon {
		return
	}
	p.icon = frame.Icon
	shown := frame.Icon
	if shown != "" {
		picture, err := p.script.Picture(shown)
		if err == nil {
			err = p.window.Icon(picture)
		}
		if err != nil {
			p.note(fmt.Sprintf("The window's icon can't be %q: %v.", shown, err))
			shown = ""
		}
	}
	// Some desktops only show an icon that a launcher file names. A game
	// with no icon has no launcher file, so one from before goes.
	if err := p.script.Launcher(title, shown); err != nil {
		p.note(fmt.Sprintf("The desktop can't be told of the window's icon: %v.", err))
	}
}

// noIconYet is the icon of a window that no script has said anything of yet.
// No file is called this.
const noIconYet = "\x00"

// title is what the game's window is called until a script says: its
// folder's name.
func (p *player) title() string {
	if whole, err := filepath.Abs(p.path); err == nil {
		return filepath.Base(whole)
	}
	return filepath.Base(p.path)
}

// stopping says whether the player has stopped.
func (p *player) stopping() bool {
	select {
	case <-p.done:
		return true
	default:
		// Another program stops it by ending what it types.
		return p.told != nil && p.told.typed.Over()
	}
}

// answer waits for what the player types, for a little while. came is false
// when that ran out, and ok is false when nothing more will come.
func (p *player) answer() (line string, ok, came bool) {
	if p.told != nil {
		line, came = p.told.typed.Next(between, p.done)
		return line, true, came
	}
	return p.out.Answer(between, p.done)
}

// prompt asks the player for an answer, which answer gives. Another program
// has the question already: it is among what the host showed.
func (p *player) prompt(ask engine.Ask) {
	if p.told == nil {
		p.out.Prompt(ask.Prompt)
	}
}

// play gives the script its time as it passes, shows what it says, and
// brings it what the player types. It ends without an Over when the player
// stops, or when nobody is reading any more.
//
// While the player is asked something, no time passes for the scripts. A
// game's window is still there to be moved and looked at, so with one the
// game is gone on with all the while: that time is the window's script's.
func (p *player) play() (*engine.Over, error) {
	began := time.Now()
	var turn engine.Turn
	// asking: the player is asked something, and the window goes on. Without
	// a window that is only for another program, which may stop it meanwhile.
	asking := false
	// (When it ends before the answer comes, by the window's script.)
	defer p.out.Unask()
	for !p.stopping() {
		if asking {
			line, ok, came := p.answer()
			if came && !ok {
				return nil, nil
			}
			if came {
				// (No time passed for the scripts while they waited: the host
				// counts on from the answer.)
				asking, turn.Typed = false, &line
			} else if p.window == nil {
				continue
			}
		}
		now := time.Now()
		clock := float64(now.Sub(began)) / float64(time.Millisecond)
		turn.Now, turn.Clock = now, &clock
		if p.window != nil {
			// Where the player has the window now, for scripts to read.
			turn.Window = p.window.Where()
			if !p.opened && p.window.IsOpen() {
				p.opened, turn.Opened = true, true
			}
		}
		// Only when it may have moved: a terminal takes a moment to say.
		if p.cursor && p.told == nil && p.out.Moved() {
			turn.Cursor = p.out.Cursor()
		}
		answer, err := p.host.GoOn(turn)
		if err != nil {
			return nil, err
		}
		p.show(answer)
		if p.window != nil {
			if answer.Frame != nil {
				p.frame(*answer.Frame)
			}
			if answer.Place != nil {
				p.window.Put(*answer.Place)
			}
		}
		// Also when it is over: it may have just written one.
		p.files = p.script.Files(answer.Files)
		turn = engine.Turn{Files: p.files}
		for _, name := range p.script.NewOlder(answer.Files) {
			p.note(fmt.Sprintf("%q was changed after the game wrote its own copy in %s. It uses the copy.", name, files.Saved))
		}
		if !p.out.Flush() || answer.Over != nil || answer.Stop {
			return answer.Over, nil
		}
		switch {
		case answer.Ask == nil || asking:
		case p.window != nil || p.told != nil:
			p.prompt(*answer.Ask)
			asking = true
			continue
		default:
			line, ok := p.out.Ask(answer.Ask.Prompt, p.done)
			if !ok {
				return nil, nil
			}
			turn.Typed = &line
			continue
		}
		// What it asked for is there already: it doesn't wait for the clock.
		// (Waiting for an answer is the wait.)
		if len(turn.Files) > 0 || asking {
			continue
		}
		select {
		case <-time.After(between):
		case <-p.done:
		}
	}
	return nil, nil
}

// show writes what an answer shows. For another program the host has made
// events of it, which are written as they are.
func (p *player) show(answer engine.Answer) {
	if p.told != nil {
		p.told.shown(answer.Events)
		return
	}
	lines := answer.Lines
	for _, line := range lines {
		switch line.Kind {
		case "out":
			if line.Parts != nil {
				p.out.SayParts(line.Parts)
			} else {
				p.out.Say(line.Text)
			}
		case "cry":
			p.out.Cry(line.Text, line.Parts)
		case "clear":
			p.out.Clear()
		case "cursor":
			p.out.MoveCursor(line.Column, line.Row)
		default:
			p.out.Note(line.Text)
		}
	}
}
