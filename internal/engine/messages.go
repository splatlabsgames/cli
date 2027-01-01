package engine

import (
	"encoding/json"
	"time"
)

// The messages between this program and the game host inside it. The same
// types are in packages/game-core/src/messages.ts, with what each is for.

// Features are the parts of the language that can be turned off.
var Features = []string{"import", "files", "exit"}

// Script is a script by the name an import would use.
type Script struct {
	Name   string `json:"name"`
	Source string `json:"source"`
}

// Folder is a game's: names go from there, with "/" between folders.
type Folder struct {
	Scripts []Script `json:"scripts"`
	// Folders are all the ones in it, as a level may have no scripts.
	Folders []string `json:"folders"`
	// Maps are what is in each level's level.json, by the level's folder
	// ("levels/cellar").
	Maps map[string]string `json:"maps,omitempty"`
	// Addons are what is in each addon's addon.json, by the addon's file
	// ("addons/hammer.addon").
	Addons map[string]string `json:"addons,omitempty"`
	// Broken are the addons that can't be read, and why, in a sentence.
	Broken map[string]string `json:"broken,omitempty"`
	// Images are the game's own pictures, by their files ("images/tree.png").
	Images []string `json:"images,omitempty"`
}

// Start is a script or a game to read, and to run if it can be.
type Start struct {
	// Script or Folder: the script to run by itself, or the game to play.
	Script *Script `json:"script,omitempty"`
	Folder *Folder `json:"folder,omitempty"`
	// Libraries found so far, by name: nil for one that isn't there.
	Libraries      map[string]*string `json:"libraries"`
	Disable        []string           `json:"disable"`
	Seed           int32              `json:"seed"`
	TicksPerSecond int                `json:"ticksPerSecond"`
	// Debug shows what a game's scripts log, and the remarks about them.
	Debug bool `json:"debug,omitempty"`
	// Level is the one to begin at. "" leaves it to the game.
	Level string `json:"level,omitempty"`
	// Kept is a game to go on with, from Keep.
	Kept *string `json:"kept,omitempty"`
	// Only are the scripts of a game to test, by name. Nil is every one that
	// has a test.
	Only []string `json:"only,omitempty"`
	// Line is where the one test to run begins, in the one script that is
	// tested. 0 is all of its tests.
	Line int `json:"line,omitempty"`
	// Events asks for what each answer shows as Events, the ones that --json
	// writes, and not as Lines.
	Events bool `json:"events,omitempty"`
}

// Turn is what a script is given to go on.
type Turn struct {
	// Ticks that have come since the last one.
	Ticks int
	// Clock is the time on a clock that only goes forward, in milliseconds
	// from anywhere. With it Ticks isn't read: the host works out how many
	// are due, the same for whoever plays the game.
	Clock *float64
	// Now is the time to tell it.
	Now time.Time
	// Files are what came of those it asked for.
	Files []FileAnswer
	// Typed is what the player did, when it asked.
	Typed *string
	// Window is where the game's window is now, when that changed.
	Window *Place
	// Opened says that the game's window is on the screen now: once, as it
	// opens.
	Opened bool
	// Closing says that the game's window is closed: by the player, or as
	// the game is stopped or over. Every turn from the first that says so
	// says so, and none has anything Typed. The answer is Closed once the
	// window's rule for it is over.
	Closing bool
	// Cursor is where the terminal's is, when it was looked at since the
	// last turn. Nil when it wasn't, and when there is no terminal.
	Cursor *Cursor
}

// Cursor is a terminal's cursor: its column and row, from 1 at the top
// left, and how many of each the terminal has.
type Cursor struct {
	Column  int `json:"column"`
	Row     int `json:"row"`
	Columns int `json:"columns"`
	Rows    int `json:"rows"`
}

// Problem is something wrong in a script, or in a game's folder.
type Problem struct {
	Script string `json:"script"`
	// Path is the file or folder that is wrong, when it isn't something in a
	// script: "" for the game's own. Then there is no Line.
	Path       *string `json:"path"`
	Line       int     `json:"line"`
	Start      int     `json:"start"`
	End        int     `json:"end"`
	Severity   string  `json:"severity"`
	Code       string  `json:"code"`
	Message    string  `json:"message"`
	Suggestion string  `json:"suggestion"`
	// File is a file the script reads: this is only a problem when there is
	// none by that name.
	File string `json:"file"`
}

// FileAsk is a file a script waits for: to read, or to write Text to.
type FileAsk struct {
	Token string  `json:"token"`
	Name  string  `json:"name"`
	Text  *string `json:"text"`
}

// FileAnswer is what came of one. Text is nil for no such file, and for one
// that was written. Problem is why it couldn't be done.
type FileAnswer struct {
	Token   string  `json:"token"`
	Text    *string `json:"text"`
	Problem string  `json:"problem,omitempty"`
}

// Line is a line to show: "out" from the script, a "cry" of its for stderr,
// or a "note" about it. A "clear" takes away all that was shown, and a
// "cursor" moves the cursor.
type Line struct {
	Kind string `json:"kind"`
	Text string `json:"text"`
	// Parts are the same text, when any of it has a color.
	Parts []Part `json:"parts"`
	// Column or Row is where a "cursor" goes, from 1.
	Column *int `json:"column"`
	Row    *int `json:"row"`
}

// Part is some of a line, in a color by its name. "" is none.
type Part struct {
	Text  string `json:"text"`
	Color string `json:"color"`
}

// Over is how a script ended.
type Over struct {
	Code  int     `json:"code"`
	Words *string `json:"words"`
	// Ended is a game that was won, lost or played out: there is nothing to
	// go on with.
	Ended bool `json:"ended"`
}

// Check is one "test if" line, and how it went.
type Check struct {
	// Text is its name, or else its check as it is written.
	Text string `json:"text"`
	// Line is the one it is on. 0 for one in a library.
	Line int `json:"line"`
	// Is says how it went: Passed, Failed, or Unchecked.
	Is string `json:"is"`
	// Script is the one it is in, when that isn't the one tested. "" when
	// it is.
	Script string `json:"script,omitempty"`
}

// How a Check went. Unchecked is one in the test's own rule that was never
// come to.
const (
	Passed    = "passed"
	Failed    = "failed"
	Unchecked = "unchecked"
)

// Test is one test, and all that it checked: a script's "when testing" rules
// with one name, or those with none, with its "before test" and its "after
// test". Name is its own, or else its script's.
type Test struct {
	// Script is the one it is in, by the name an import would use.
	Script string `json:"script"`
	Name   string `json:"name"`
	// Line is where its rule begins, and From the script that is in, when it
	// is the family's. "" when it isn't.
	Line int    `json:"line"`
	From string `json:"from,omitempty"`
	// Around says that it is no test, but the script's "before testing" or
	// its "after testing", whose words are its Name. One of them is only
	// listed when it failed, and isn't counted as a test.
	Around bool    `json:"around,omitempty"`
	Passed bool    `json:"passed"`
	Checks []Check `json:"checks"`
	// Why is what went wrong that no check says. "" when nothing did.
	Why string `json:"why,omitempty"`
}

// Skipped is a "test if" line under another rule that no test made run.
type Skipped struct {
	Script string `json:"script"`
	Text   string `json:"text"`
	Line   int    `json:"line"`
}

// Tested is how a script's tests went, in the order they started. It has no
// Tests when the script has no "when testing".
type Tested struct {
	Tests   []Test    `json:"tests"`
	Skipped []Skipped `json:"skipped"`
}

// Mode is the graphics mode of a game with a window: how its screen is laid
// out, for the whole game.
type Mode struct {
	// The screen is a grid of cells, this many across and down.
	Columns int `json:"columns"`
	Rows    int `json:"rows"`
	// Tile is how big one cell is, in dots, before the window is made to fit.
	Tile int `json:"tile"`
	// Perspective is where the viewer is: "top-down" or "side".
	Perspective string `json:"perspective"`
	// The window opens this big, in dots of the screen.
	Width  int `json:"width"`
	Height int `json:"height"`
	// Pictures are all that the game can show, by their file in the game's
	// folder ("addons/hammer.addon/walk-down.png").
	Pictures map[string]Picture `json:"pictures,omitempty"`
	// Images are the game's own pictures that it can show, by their file
	// ("images/tree.png"). A window loads them too, and finds out how big
	// each is.
	Images []string `json:"images,omitempty"`
}

// Picture is a picture of an addon's. Its file may have more than one, side
// by side: the first is the one that shows.
type Picture struct {
	// How big one is, in the file's own dots.
	Width  int `json:"width"`
	Height int `json:"height"`
	// Cell is how many of those dots are one cell of the window.
	Cell int `json:"cell"`
	// Smooth is made bigger with soft edges, and not with sharp dots.
	Smooth bool `json:"smooth,omitempty"`
}

// Shown is one thing to draw, in a cell. Column 1 and row 1 are the top left
// cell.
type Shown struct {
	// Picture is its picture's file, one of a Mode's Pictures or Images.
	Picture string `json:"picture"`
	Column  int    `json:"column"`
	Row     int    `json:"row"`
}

// Scene is the level a window shows: what is in each cell, under the things.
type Scene struct {
	// Key is the picture's file that each character is.
	Key map[string]string `json:"key"`
	// Ground and Top have a line of characters for each row of cells, the
	// top row first. "." is a cell with nothing in it. Top is drawn over
	// Ground.
	Ground []string `json:"ground"`
	Top    []string `json:"top"`
	// Images are the game's own pictures on it, in the order they are drawn:
	// over Top, and under the things.
	Images []SceneImage `json:"images,omitempty"`
}

// SceneImage is a picture of the game's own on a level, anywhere and of any
// size.
type SceneImage struct {
	// File is one of a Mode's Images.
	File string `json:"file"`
	// Column and Row are where its middle is: 3 is the middle of column 3.
	Column float64 `json:"column"`
	Row    float64 `json:"row"`
	// Width is how many cells wide it is. Its height follows the picture's
	// shape.
	Width float64 `json:"width"`
	// Turn is degrees clockwise.
	Turn float64 `json:"turn"`
}

// Frame is what the window shows now.
type Frame struct {
	// Background is the color behind everything, as CSS writes it: a name or
	// a code like "#ff0000". "" until a script sets one.
	Background string `json:"background"`
	// Title is what the top of the window says. "": the game folder's name.
	Title string `json:"title"`
	// Icon is the file of the window's small picture, a PNG in the game's
	// folder. "": the one the system gives it.
	Icon string `json:"icon"`
	// Level is the one being played, when it has a level.json.
	Level *Scene `json:"level,omitempty"`
	// Things are what is drawn over it, and the hero, in the order they are
	// drawn: from the top row down.
	Things []Shown `json:"things,omitempty"`
}

// Place is where the window is and how: all of it, or only the parts that
// are known or asked for. The numbers are dots of the screen. X and Y are of
// the window's top left corner, and Width and Height of what it shows.
type Place struct {
	X      *int `json:"x,omitempty"`
	Y      *int `json:"y,omitempty"`
	Width  *int `json:"width,omitempty"`
	Height *int `json:"height,omitempty"`
	// State is "normal", "minimized" or "maximized".
	State string `json:"state,omitempty"`
}

// Ask is a wait for the player, who sees Prompt before what they type. The
// question's own lines, or the menu's, are in Lines. They are among those to
// show too. Wrong is why the last answer to it wouldn't do.
type Ask struct {
	Prompt string `json:"prompt"`
	Lines  []Line `json:"lines"`
	Wrong  string `json:"wrong"`
}

// Addon is an addon that was checked: its name, for people, and the files
// beside its addon.json that it names.
type Addon struct {
	Name  string   `json:"name"`
	Files []string `json:"files"`
}

// What an Answer is.
const (
	Need    = "need"
	Checked = "checked"
	Refused = "refused"
	Going   = "going"
	// Changed is a kept game that these scripts can't go on with.
	Changed = "changed"
	// formatted is a script's file laid out the standard way.
	formatted = "formatted"
	// words are the ones this command adds to the language.
	words = "words"
	// addon is an addon that was checked.
	addon  = "addon"
	failed = "failed"
)

// Answer is what the game host says back. Is tells which fields it has.
type Answer struct {
	Is string `json:"is"`
	// Libraries to find first, for Need.
	Libraries []string `json:"libraries"`
	// Problems, for Checked and Refused.
	Problems []Problem `json:"problems"`
	// Lines to show, Ticks got through, Files to find or keep, what the player
	// is asked, that they want to stop, and how it ended, for Going.
	Lines []Line `json:"lines"`
	Ticks int    `json:"ticks"`
	// Events are what it shows, when the start asked for them: each is one
	// line of --json, as the host wrote it.
	Events []json.RawMessage `json:"events"`
	Files  []FileAsk         `json:"files"`
	Ask    *Ask              `json:"ask"`
	Stop   bool              `json:"stop"`
	Over   *Over             `json:"over"`
	// Window is the mode of the game's window, in the answer to Start: nil for
	// a game with none. Frame is what it shows from now on, when that changed.
	Window *Mode  `json:"window"`
	Frame  *Frame `json:"frame"`
	// Place is where a script asked for the window to be, just now.
	Place *Place `json:"place"`
	// Closed, in an answer to a Closing turn: the window's rule for being
	// closed is over, or has had all the time it gets, or there is none.
	Closed bool `json:"closed"`
	// Cursor says that the scripts read or move the cursor, so each turn
	// should say where it is.
	Cursor bool `json:"cursor"`
	// Untested says, of what Test refused, that none of it has a test as
	// far as it can be read: nothing is missed by not running it.
	Untested bool `json:"untested"`
	// Tested is how the test of one script went, after Test, as it is over.
	// A game has one for each script that is tested, and the last comes
	// with Over.
	Tested *Tested `json:"tested"`
	// Again says, after Test, that the script's tests go on in a new game:
	// what it wrote to files is gone from here on.
	Again bool `json:"again"`
	// Text is the kept game, for Keep.
	Text string `json:"text"`
	// Source is a script's file as it should be written, for Format.
	Source string `json:"source"`
	// Addon is one that can be used, for Addon. Nil: the Problems say why not.
	Addon *Addon `json:"addon"`
	// Vocabulary is JSON, for Words.
	Vocabulary string `json:"vocabulary"`
	Why        string `json:"why"`
}
