// Package engine runs the game host, which is JavaScript with Splat Script
// inside, in QuickJS. No other package knows that there is an engine: they
// send a message and get one back.
//
// The engine is what keeps a game in. It is given no files, no network and
// no Go functions to call, a limit on its memory, and one on the time each
// message takes.
package engine

import (
	_ "embed"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"strings"
	"time"

	"github.com/fastschema/qjs"
)

// Built by "pnpm build" from host.
//
//go:embed js/host.js
var host string

const (
	memoryLimit = 64 << 20
	// The longest a message takes. Reading the longest script is a third of
	// a second on a fast computer, so this leaves room for slow ones.
	timeLimit = 10 * time.Second
)

var (
	// ErrTooLong is a script that kept the engine busy for too long.
	ErrTooLong = errors.New("the script took too long over one step, so it was stopped")
	// ErrTooBig is a script that used all the memory it may have.
	ErrTooBig = errors.New("the script used too much memory, so it was stopped")
)

// Engine holds one script's game.
type Engine struct {
	runtime *qjs.Runtime
	global  *qjs.Value
}

// New starts an engine with the game host in it.
func New() (*Engine, error) { return newEngine(host, timeLimit) }

func newEngine(code string, limit time.Duration) (*Engine, error) {
	options := qjs.Option{
		// Without this, scripts could read, change and delete the files in
		// the folder the program is run from.
		DisableFilesystem: true,
		MemoryLimit:       memoryLimit,
		MaxExecutionTime:  int(limit.Milliseconds()),
		CacheDir:          cacheFolder(),
		Stdout:            io.Discard,
		Stderr:            io.Discard,
	}
	runtime, err := qjs.New(options)
	if err != nil && options.CacheDir != "" {
		// A cache that can't be used only makes starting slower.
		options.CacheDir = ""
		runtime, err = qjs.New(options)
	}
	if err != nil {
		return nil, fmt.Errorf("the engine didn't start: %w", err)
	}
	loaded, err := runtime.Eval("host.js", qjs.Code(code))
	if err != nil {
		runtime.Close()
		return nil, fmt.Errorf("the engine didn't start: %w", plain(err))
	}
	loaded.Free()
	return &Engine{runtime: runtime, global: runtime.Context().Global()}, nil
}

// Close lets go of the engine and the game in it.
func (e *Engine) Close() { e.runtime.Close() }

// Check reads a script and gives its problems, or the libraries it needs.
func (e *Engine) Check(script Start) (Answer, error) {
	return e.ask(startRequest{Do: "check", Start: script})
}

// Start reads a script and gets it ready to run, or says why it can't, or
// which libraries it needs.
func (e *Engine) Start(script Start) (Answer, error) {
	return e.ask(startRequest{Do: "start", Start: script})
}

// Test reads a script or a game and gets it ready to be tested: nothing in
// it starts by itself. Each GoOn after it runs tests. An answer has Tested
// as each script's test is over, and the last of them is Over.
func (e *Engine) Test(script Start) (Answer, error) {
	return e.ask(startRequest{Do: "test", Start: script})
}

// GoOn runs the script for some ticks.
func (e *Engine) GoOn(turn Turn) (Answer, error) {
	files := turn.Files
	if files == nil {
		files = []FileAnswer{}
	}
	_, east := turn.Now.Zone()
	return e.ask(goOnRequest{
		Do:      "go-on",
		Ticks:   turn.Ticks,
		Clock:   turn.Clock,
		Now:     turn.Now.UnixMilli() + int64(east)*1000,
		Files:   files,
		Answer:  turn.Typed,
		Window:  turn.Window,
		Opened:  turn.Opened,
		Closing: turn.Closing,
		Cursor:  turn.Cursor,
	})
}

// Keep gives all of the game as it is now, for Start to go on with.
func (e *Engine) Keep() (string, error) {
	answer, err := e.ask(keepRequest{Do: "keep"})
	return answer.Text, err
}

// Format gives a script's file laid out the standard way. Only its lines
// move, so one with mistakes in it is formatted too.
func (e *Engine) Format(source string) (string, error) {
	answer, err := e.ask(formatRequest{Do: "format", Source: source})
	if err == nil && answer.Is != formatted {
		err = fmt.Errorf("the engine said something odd: %q", answer.Is)
	}
	return answer.Source, err
}

// Words gives the words this command adds to the language: a vocabulary as
// JSON, for a tool that reads scripts.
func (e *Engine) Words() (string, error) {
	answer, err := e.ask(wordsRequest{Do: "words"})
	if err == nil && answer.Is != words {
		err = fmt.Errorf("the engine said something odd: %q", answer.Is)
	}
	return answer.Vocabulary, err
}

// Addon checks an addon: the text of its addon.json, and the files beside it
// by name, of which only the start is needed for all but scripts. The Path of
// a problem is where in addon.json it is. The addon is nil when it can't be
// used.
func (e *Engine) Addon(text string, files map[string][]byte) (*Addon, []Problem, error) {
	answer, err := e.ask(addonRequest{Do: "addon", Text: text, Files: files})
	if err == nil && answer.Is != addon {
		err = fmt.Errorf("the engine said something odd: %q", answer.Is)
	}
	return answer.Addon, answer.Problems, err
}

type startRequest struct {
	Do string `json:"do"`
	Start
}

type goOnRequest struct {
	Do      string       `json:"do"`
	Ticks   int          `json:"ticks"`
	Clock   *float64     `json:"clock,omitempty"`
	Now     int64        `json:"now"`
	Files   []FileAnswer `json:"files"`
	Answer  *string      `json:"answer,omitempty"`
	Window  *Place       `json:"window,omitempty"`
	Opened  bool         `json:"opened,omitempty"`
	Closing bool         `json:"closing,omitempty"`
	Cursor  *Cursor      `json:"cursor,omitempty"`
}

type keepRequest struct {
	Do string `json:"do"`
}

type wordsRequest struct {
	Do string `json:"do"`
}

type addonRequest struct {
	Do    string            `json:"do"`
	Text  string            `json:"text"`
	Files map[string][]byte `json:"files"`
}

type formatRequest struct {
	Do     string `json:"do"`
	Source string `json:"source"`
}

func (e *Engine) ask(request any) (Answer, error) {
	var answer Answer
	said, err := json.Marshal(request)
	if err != nil {
		return answer, err
	}
	given := e.runtime.Context().NewString(string(said))
	defer given.Free()
	back, err := e.global.InvokeJS("splatscript", given)
	if err != nil {
		return answer, plain(err)
	}
	if back.IsPromise() {
		if back, err = back.Await(); err != nil {
			return answer, plain(err)
		}
	}
	defer back.Free()
	if err := json.Unmarshal([]byte(back.String()), &answer); err != nil {
		return answer, fmt.Errorf("the engine said something odd: %w", err)
	}
	if answer.Is == failed {
		return answer, plain(errors.New(answer.Why))
	}
	return answer, nil
}

// plain says what an error of the engine's means for the script.
func plain(err error) error {
	switch said := err.Error(); {
	case strings.Contains(said, "interrupted"):
		return ErrTooLong
	case strings.Contains(said, "out of memory"):
		return ErrTooBig
	}
	return err
}

// cacheFolder is where the engine keeps itself ready between runs, so that
// it starts in a fifth of the time. "" when there is nowhere.
func cacheFolder() string {
	folder, err := os.UserCacheDir()
	if err != nil {
		return ""
	}
	return filepath.Join(folder, "splatscript", "engine")
}
