package window

import (
	"encoding/json"
	"fmt"
	"os"
	"strings"
	"sync"

	"github.com/crgimenes/glaze"
)

// This is the other kind of window: a program's own, with pages that the
// program carries. They load nothing from anywhere else. A game's window is in
// window.go.

// App is a program's own windows. The first that is opened is its main one,
// and the program is over when that is closed.
type App struct {
	options glaze.Options
	// main is the first window. It is there before Run, and until it is over.
	main *View

	lock sync.Mutex
	// open are the windows that are to be there, also those that are only
	// about to be.
	open map[*View]bool
	// over: the main window is gone, and nothing can be opened any more.
	over bool
}

// Page is what one window shows.
type Page struct {
	Title         string
	Width, Height int
	// The smallest that it can be dragged to.
	LeastWide, LeastHigh int
	// Address is one that the program answers, like "app://studio/index.html".
	Address string
	// Calls are what the page can ask for, each a function by this name. A
	// function runs on a goroutine of its own, and may take its time. Its
	// values come as JSON.
	Calls map[string]any
	// TakesFiles: files can be dropped on it. Where the web view doesn't give
	// them to the page, Dropped has them.
	TakesFiles bool
	// Closed is for when the person closes it, and runs on the window's own
	// thread. The window is gone by then.
	Closed func()
}

// View is one window of an App.
type View struct {
	app  *App
	page Page
	// view is nil until the window is made. It is only for the window's own
	// thread, and so is gone, which says that the web view is no more.
	view glaze.WebView
	gone bool
	// dropped gives the files that were dropped, if it takes any.
	dropped func() []string
}

// Scheme is what the addresses of an App's pages begin with.
const Scheme = "app"

// NewApp gets a program's windows ready. class is what the desktop knows them
// by. serve gives what is at an address, and is asked on the windows' own
// thread. debug turns the web view's inspector on.
func NewApp(class string, debug bool, serve func(address string) (body []byte, kind string, ok bool)) *App {
	known(class)
	handler := func(asked *glaze.SchemeRequest) *glaze.SchemeResponse {
		body, kind, ok := serve(asked.URL)
		if !ok {
			return nil
		}
		return &glaze.SchemeResponse{Body: body, MIMEType: kind}
	}
	return &App{
		options: glaze.Options{
			Debug: debug,
			// Windows needs the same ones for all windows of a program.
			SchemeHandlers: map[string]glaze.SchemeHandler{Scheme: handler},
			// The pages keep nothing, so the web view keeps nothing on the disk.
			Ephemeral:       true,
			HideUntilLoaded: true,
		},
		open: map[*View]bool{},
	}
}

// Start opens the main window, and goes on until it is closed. It is for the
// program's first goroutine: a window belongs to the thread the program
// started on. began gets the window before it shows. The error is why it can't
// be opened, where there is no display or no web view.
func (a *App) Start(page Page, began func(*View)) error {
	a.main = &View{app: a, page: page}
	if err := a.main.make(); err != nil {
		return err
	}
	a.lock.Lock()
	a.open[a.main] = true
	a.lock.Unlock()
	menus(a.Quit)
	began(a.main)
	a.main.view.Run()

	a.lock.Lock()
	a.over = true
	left := a.open
	a.open = map[*View]bool{}
	a.lock.Unlock()
	// (Run may also be over because it was told to, with the windows there.)
	for view := range left {
		view.destroy()
	}
	a.main.destroy()
	return nil
}

// Open opens another window, from any goroutine, and doesn't wait for it. One
// that can't be made is as good as closed.
func (a *App) Open(page Page) *View {
	v := &View{app: a, page: page}
	a.lock.Lock()
	defer a.lock.Unlock()
	if a.over {
		return v
	}
	a.open[v] = true
	a.main.view.Dispatch(func() {
		if err := v.make(); err != nil {
			fmt.Fprintf(os.Stderr, "A window can't be opened: %v.\n", err)
			v.closed()
		}
	})
	return v
}

// Quit closes all of it, from any goroutine.
func (a *App) Quit() { a.main.view.Terminate() }

// ChooseFolder has the person pick a folder. It waits until they have, so it
// isn't for the windows' own thread. Not ok: they didn't pick one.
func (a *App) ChooseFolder(title string) (path string, ok bool) {
	path, err := a.main.view.OpenDirectory(glaze.FileDialogOptions{Title: title})
	return path, err == nil && path != ""
}

// ChooseFile is ChooseFolder, for a file whose name has one of these endings.
// kind says what such files are. The person may still pick another one.
func (a *App) ChooseFile(title, kind string, endings ...string) (path string, ok bool) {
	extensions := []string{}
	for _, ending := range endings {
		extensions = append(extensions, strings.TrimPrefix(ending, "."))
	}
	path, err := a.main.view.OpenFile(glaze.FileDialogOptions{
		Title:   title,
		Filters: []glaze.FileFilter{{Name: kind, Extensions: extensions}},
	})
	return path, err == nil && path != ""
}

// SaveFile has the person say where a file is to go, and what it is called
// there. name is what it is called to begin with. kind and ending say what it
// is, as for ChooseFile. Not each system adds the ending when they leave it
// out. The system asks before it gives the path of a file that is there.
func (a *App) SaveFile(title, name, kind, ending string) (path string, ok bool) {
	path, err := a.main.view.SaveFile(glaze.FileDialogOptions{
		Title:    title,
		Filename: name,
		Filters:  []glaze.FileFilter{{Name: kind, Extensions: []string{strings.TrimPrefix(ending, ".")}}},
	})
	return path, err == nil && path != ""
}

// make makes the window, on its own thread.
func (v *View) make() error {
	if v.gone {
		return nil
	}
	options := v.app.options
	options.OnClose = v.closed
	view, err := glaze.NewWithOptions(options)
	if err != nil {
		return err
	}
	for name, does := range v.page.Calls {
		if err := view.Bind(name, does); err != nil {
			view.Destroy()
			return err
		}
	}
	v.view = view
	passMenuKeys(view)
	if v.page.TakesFiles {
		v.dropped = takeFiles(view)
	}
	view.SetTitle(v.page.Title)
	if v.page.LeastWide > 0 {
		view.SetSize(v.page.LeastWide, v.page.LeastHigh, glaze.HintMin)
	}
	view.SetSize(v.page.Width, v.page.Height, glaze.HintNone)
	view.Navigate(v.page.Address)
	return nil
}

// closed is for when the person has closed the window.
func (v *View) closed() {
	if v.gone {
		return
	}
	v.gone = true
	v.app.lock.Lock()
	delete(v.app.open, v)
	left := make([]*View, 0, len(v.app.open))
	for each := range v.app.open {
		left = append(left, each)
	}
	isMain := v == v.app.main
	if isMain {
		v.app.over = true
	}
	v.app.lock.Unlock()
	if v.page.Closed != nil {
		v.page.Closed()
	}
	if !isMain {
		// Not now: the web view is still busy with it.
		v.app.do(func() {
			if v.view != nil {
				v.view.Destroy()
			}
		})
		return
	}
	// The program is over. Not each system stops by itself while another
	// window is there, and on Windows only a window that is still there can
	// be used to say so.
	for _, each := range left {
		if each.view != nil && !each.gone {
			each.view.Terminate()
		}
	}
	v.view.Terminate()
}

// destroy is for a window that the program closes, on the window's thread.
func (v *View) destroy() {
	if v.view != nil {
		v.view.Destroy()
		v.view = nil
	}
	v.gone = true
}

// do runs something on the windows' own thread, while there is one.
func (a *App) do(something func()) {
	a.lock.Lock()
	defer a.lock.Unlock()
	if !a.over {
		a.main.view.Dispatch(something)
	}
}

// Close closes the window, from any goroutine. Closed isn't run for it.
func (v *View) Close() {
	v.app.lock.Lock()
	delete(v.app.open, v)
	v.app.lock.Unlock()
	v.app.do(func() {
		if !v.gone {
			v.destroy()
		}
	})
}

// with runs something with the web view, on its own thread, if it is there.
func (v *View) with(something func(glaze.WebView)) {
	v.app.do(func() {
		if v.view != nil && !v.gone {
			something(v.view)
		}
	})
}

// Raise brings the window to the front, from any goroutine.
func (v *View) Raise() { v.with(func(view glaze.WebView) { view.Raise() }) }

// Name changes what the top of the window says, from any goroutine.
func (v *View) Name(title string) { v.with(func(view glaze.WebView) { view.SetTitle(title) }) }

// Dropped gives the files that were just dropped on the window, for when its
// page only knows that there were some. It may wait a little, so it isn't for
// the windows' own thread. Each drop is given once.
func (v *View) Dropped() []string {
	if v.dropped == nil {
		return nil
	}
	return v.dropped()
}

// Tell calls a function of the page with a value, from any goroutine. The
// value goes as JSON, which is data to the page whatever a script wrote. The
// name is the program's own, and never comes from anywhere else.
func (v *View) Tell(does string, value any) {
	// (This also keeps a "<" or a line end out of what the page reads.)
	written, err := json.Marshal(value)
	if err != nil {
		return
	}
	// A page that is being loaded has no functions yet.
	call := fmt.Sprintf("window.%s&&%s(%s)", does, does, written)
	v.with(func(view glaze.WebView) { view.Eval(call) })
}

// WhyNot says why a program's own window couldn't be opened.
func WhyNot(name string, err error) string {
	return fmt.Sprintf("%s can't open its window here: %v. %s", name, err, needs)
}
