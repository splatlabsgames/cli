package studio

import (
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"sync"

	"github.com/splatlabsgames/splatscript/internal/window"
)

// debugEnv turns the web view's inspector on.
const debugEnv = "SPLAT_STUDIO_DEBUG"

// Run is the program: its windows, until the main one is closed. It is for the
// program's first goroutine.
func Run() int {
	places, err := FindPlaces()
	if err != nil {
		return fails(places, err.Error())
	}
	d := &desktop{}
	app := window.NewApp(ID, os.Getenv(debugEnv) == "1", pages(func(path string) ([]byte, string, bool) { return d.studio.Picture(path) }))
	d.app = app
	d.studio = New(places, d, app)
	err = app.Start(window.Page{
		Title:     Name,
		Width:     1100,
		Height:    720,
		LeastWide: 720,
		LeastHigh: 480,
		Address:   site + "index.html",
		Calls:     map[string]any{"studioCall": answers(d.studio.Call)},
		// (Addons, on the Files panel.)
		TakesFiles: true,
	}, func(main *window.View) { d.main = main })
	// No game goes on without its Studio.
	d.studio.Close()
	if err != nil {
		return fails(places, window.WhyNot(Name, err))
	}
	return 0
}

// answers makes a page's one function of what answers its calls.
func answers(call func(string, json.RawMessage) Reply) any {
	return func(name string, payload json.RawMessage) (Reply, error) { return call(name, payload), nil }
}

// fails says why it can't start. Where a program has no terminal, nobody sees
// that, so it is also in a file.
func fails(places Places, why string) int {
	fmt.Fprintln(os.Stderr, why)
	if places.Config != "" && os.MkdirAll(places.Config, 0o755) == nil {
		os.WriteFile(filepath.Join(places.Config, "last-error.txt"), []byte(why+"\n"), 0o644)
	}
	return 1
}

// desktop is the real Screens.
type desktop struct {
	app    *window.App
	studio *Studio
	main   *window.View

	lock sync.Mutex
	play *window.View
	// number is the play window's.
	number int
}

func (d *desktop) Title(title string) { d.main.Name(title) }

func (d *desktop) Dropped() []string { return d.main.Dropped() }

func (d *desktop) Send(batch Batch) { d.main.Tell("studioEvents", batch) }

func (d *desktop) SendPlay(batch Batch) {
	d.lock.Lock()
	defer d.lock.Unlock()
	if d.play != nil {
		d.play.Tell("studioEvents", batch)
	}
}

func (d *desktop) OpenPlay(number int, mode, title string) {
	d.lock.Lock()
	defer d.lock.Unlock()
	if d.play != nil && d.number == number {
		d.play.Raise()
		return
	}
	if d.play != nil {
		d.play.Close()
	}
	page := window.Page{
		Title:     title,
		Width:     520,
		Height:    560,
		LeastWide: 320,
		LeastHigh: 240,
		Address:   site + "play.html",
		Calls:     map[string]any{"studioCall": answers(d.studio.PlayCall)},
		// (Not on the window's thread, which must wait for nothing.)
		Closed: func() { go d.studio.PlayClosed(number) },
	}
	if mode == PlayAnswer {
		page.Title, page.Width, page.Height = "Type your answer", 420, 260
	}
	d.play, d.number = d.app.Open(page), number
}

func (d *desktop) ClosePlay(number int) {
	d.lock.Lock()
	defer d.lock.Unlock()
	if d.play != nil && d.number == number {
		d.play.Close()
		d.play = nil
	}
}
