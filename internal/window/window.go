// Package window is the window of a game that has one: a web page with a
// canvas, in the web view the system already has. The page is in page.html.
//
// The page only draws. It is sent what to show as data, and no words of a
// script are ever run in it. No other package knows that there is a web view.
//
// A web view can be asked for a window's title and size, and no more. Where
// the window is, whether it is minimized or maximized, and its icon are asked
// of the system's own window: native_linux.go, native_windows.go and
// native_darwin.go.
//
// The web view keeps nothing on the disk, and this package writes no file. On
// Linux a desktop shows a window's icon through a launcher file, which is the
// files package's to write: here the window is only given the class that the
// launcher file names.
package window

import (
	_ "embed"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"math"
	"sync"
	"time"

	"github.com/crgimenes/glaze"

	"github.com/splatlabsgames/splatscript/internal/engine"
)

//go:embed page.html
var page string

// The smallest a window can be dragged to.
const (
	leastWide = 160
	leastHigh = 120
)

// looks is how often the window is asked where it is. Nothing says when the
// player moves it, on every system.
const looks = 200 * time.Millisecond

// settles is how long a window stays as it is before anyone is told where it
// is. One that is being dragged, or is on its way to being as big as the
// screen, is many sizes on the way: only the last is told.
const settles = 300 * time.Millisecond

// Window is a game's window.
type Window struct {
	view glaze.WebView
	// closed is over when the window is, by the player or by Close.
	closed chan struct{}

	lock sync.Mutex
	// ready: the page can be told things. Until then they are kept in wait.
	// So are the places asked for, in puts: a window that is only just
	// opening forgets a size it is given.
	ready bool
	wait  []string
	puts  []engine.Place
	// sized: the page has said how big it is, so the window is on the screen.
	sized bool
	// gone: the web view is no more, and nothing can be sent to it.
	gone bool
	// at is where the window was when it was last looked at, and moved says
	// that nobody has been told of it yet. changed is when it last wasn't
	// where it was before.
	at      place
	moved   bool
	changed time.Time
}

// place is where a window is and how. The size is the page's, which is what
// the window shows. spot: the system says where the window is.
type place struct {
	x, y       int
	spot       bool
	wide, high int
	state      string
}

// Open makes a window for a game, laid out as mode says. Nothing shows until
// Run. It fails where there is no display, or no web view to use. debug shows
// the edges of the cells.
//
// class is what the desktop knows the window by, where a desktop asks: the
// game's own, so that the desktop can tell one game's window from another's.
//
// Open and Run are for the program's first goroutine: a window belongs to the
// thread the program started on.
func Open(class, title string, mode engine.Mode, debug bool) (*Window, error) {
	known(class)
	// The page keeps nothing, so the web view keeps nothing of it on the disk.
	view, err := glaze.NewWithOptions(glaze.Options{Ephemeral: true})
	if err != nil {
		return nil, err
	}
	w := &Window{view: view, closed: make(chan struct{})}
	w.at = place{wide: mode.Width, high: mode.Height, state: "normal"}
	for name, does := range map[string]any{"pageReady": w.pageReady, "pageSized": w.pageSized} {
		if err := view.Bind(name, does); err != nil {
			view.Destroy()
			return nil, err
		}
	}
	view.SetTitle(title)
	// (The first size shows the window.)
	dress(view.Window())
	top := above(view.Window())
	view.SetSize(leastWide, leastHigh+top, glaze.HintMin)
	view.SetSize(max(mode.Width, leastWide), max(mode.Height, leastHigh)+top, glaze.HintNone)
	w.tell("start", mode, debug)
	view.SetHtml(page)
	return w, nil
}

// Run shows the window until it is closed: by the player, or by Close.
func (w *Window) Run() {
	w.view.Run()
	w.lock.Lock()
	w.gone = true
	w.lock.Unlock()
	close(w.closed)
	w.view.Destroy()
}

// Closed is over when the window is closed.
func (w *Window) Closed() <-chan struct{} { return w.closed }

// Close closes the window, from any goroutine. Then Run is over.
func (w *Window) Close() { w.view.Terminate() }

// Show has the window show a frame, from any goroutine. Its title and icon are
// not the page's: Name and Icon.
func (w *Window) Show(frame engine.Frame) { w.tell("show", frame) }

// Picture gives the window one of the pictures its mode names, by its file,
// from any goroutine. kind is what the picture is: "image/png". The page gets
// the picture itself, in an address that begins "data:", and never a file's
// place on the disk.
func (w *Window) Picture(file, kind string, data []byte) {
	w.tell("picture", file, "data:"+kind+";base64,"+base64.StdEncoding.EncodeToString(data))
}

// Name changes what the top of the window says, from any goroutine.
func (w *Window) Name(title string) {
	w.do(func() { w.view.SetTitle(title) })
}

// Icon gives the window the small picture in a PNG file, from any goroutine.
// The error is why the picture can't be one. Where the system gives a window
// no icon of its own, nothing changes.
func (w *Window) Icon(png []byte) error {
	icon, err := picture(png, iconMost)
	if err != nil {
		return err
	}
	w.do(func() { setIcon(w.view.Window(), icon) })
	return nil
}

// Put puts the window where a script asked and how, from any goroutine: only
// the parts of the place that are there. What the system won't do for a
// program stays as it is.
func (w *Window) Put(asked engine.Place) {
	w.lock.Lock()
	if !w.ready {
		w.puts = append(w.puts, asked)
		w.lock.Unlock()
		return
	}
	w.lock.Unlock()
	w.do(func() {
		handle := w.view.Window()
		// A window that is minimized or maximized has no size or place to
		// change, so it is made normal first and the others last.
		if asked.State == "normal" {
			setState(handle, asked.State)
		}
		now := w.look()
		if asked.Width != nil || asked.Height != nil {
			wide, high := or(asked.Width, now.wide), or(asked.Height, now.high)
			w.view.SetSize(max(wide, leastWide), max(high, leastHigh)+above(handle), glaze.HintNone)
		}
		if asked.X != nil || asked.Y != nil {
			moveTo(handle, or(asked.X, now.x), or(asked.Y, now.y))
		}
		if asked.State != "" && asked.State != "normal" {
			setState(handle, asked.State)
		}
	})
}

func or(asked *int, now int) int {
	if asked != nil {
		return *asked
	}
	return now
}

// Where says where the window is and how, when that has changed since it was
// last asked: by the player, by a script, or by the system. It is nil when
// nothing has, and while the window is still changing. X and Y are left out
// where the system doesn't say them.
func (w *Window) Where() *engine.Place {
	w.lock.Lock()
	defer w.lock.Unlock()
	if !w.moved || time.Since(w.changed) < settles {
		return nil
	}
	w.moved = false
	at := w.at
	now := engine.Place{Width: &at.wide, Height: &at.high, State: at.state}
	if at.spot {
		now.X, now.Y = &at.x, &at.y
	}
	return &now
}

// look asks the system's window where it is and how, and keeps the answer.
// It is for the window's own thread.
func (w *Window) look() place {
	handle := w.view.Window()
	state := stateOf(handle)
	x, y, spot := spotOf(handle)
	w.lock.Lock()
	defer w.lock.Unlock()
	now := w.at
	if state != "" {
		now.state = state
	}
	// A minimized window is nowhere, so it keeps the place it had.
	if spot && now.state != "minimized" {
		now.x, now.y, now.spot = x, y, true
	}
	w.is(now)
	return now
}

// is keeps where the window is now. It is for whoever has the lock.
func (w *Window) is(now place) {
	if now == w.at {
		return
	}
	w.at, w.moved, w.changed = now, true, time.Now()
}

// pageSized is the page saying how big it is now, which is how big the
// window is inside its edges.
func (w *Window) pageSized(wide, high float64) error {
	w.lock.Lock()
	defer w.lock.Unlock()
	now := w.at
	// (A minimized window's page can say it has no size.)
	if wide >= 1 && high >= 1 && wide < math.MaxInt32 && high < math.MaxInt32 {
		now.wide, now.high = int(math.Round(wide)), int(math.Round(high))
	}
	if now != w.at && w.ready {
		// A new size often comes with a new state, which is told with it.
		// (do takes the lock itself.)
		go w.do(func() { w.look() })
	}
	w.is(now)
	w.sized = true
	return nil
}

// IsOpen says whether the window is on the screen yet, with its page ready
// to show things. It takes a moment after Run begins.
func (w *Window) IsOpen() bool {
	w.lock.Lock()
	defer w.lock.Unlock()
	return w.ready && w.sized && !w.gone
}

func (w *Window) pageReady() error {
	w.lock.Lock()
	defer w.lock.Unlock()
	if !w.ready {
		go w.watch()
	}
	w.ready = true
	for _, call := range w.wait {
		w.send(call)
	}
	puts := w.puts
	w.wait, w.puts = nil, nil
	// (Put takes the lock itself.)
	go func() {
		for _, asked := range puts {
			w.Put(asked)
		}
	}()
	return nil
}

// watch looks at the window again and again, for as long as it is open.
func (w *Window) watch() {
	tick := time.NewTicker(looks)
	defer tick.Stop()
	for {
		select {
		case <-tick.C:
			w.do(func() { w.look() })
		case <-w.closed:
			return
		}
	}
}

// do runs something on the window's own thread, while there is a window.
func (w *Window) do(something func()) {
	w.lock.Lock()
	defer w.lock.Unlock()
	if !w.gone {
		w.view.Dispatch(something)
	}
}

// tell calls one of the page's functions with some values. They go as JSON,
// which is data to the page however a script wrote it.
func (w *Window) tell(does string, values ...any) {
	call := "splat." + does + "("
	for at, value := range values {
		// (This also keeps a "<" or a line end out of what the page reads.)
		written, err := json.Marshal(value)
		if err != nil {
			return
		}
		if at > 0 {
			call += ","
		}
		call += string(written)
	}
	call += ")"
	w.lock.Lock()
	defer w.lock.Unlock()
	switch {
	case w.gone:
	case w.ready:
		w.send(call)
	default:
		w.wait = append(w.wait, call)
	}
}

// send has the page run a call, on the window's own thread.
func (w *Window) send(call string) {
	w.view.Dispatch(func() { w.view.Eval(call) })
}

// Why says why a window couldn't be opened, in words for the player.
func Why(err error) string {
	return fmt.Sprintf("This game has a window, and it can't be opened here: %v. %sTo play without the window, add --no-window.", err, needs)
}
