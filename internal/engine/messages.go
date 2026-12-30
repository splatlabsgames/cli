package engine

import "time"

// The messages between this program and the game host inside it. The same
// types are in host/src/messages.ts, with what each is for.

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
}

// Turn is what a script is given to go on.
type Turn struct {
	// Ticks that have come since the last one.
	Ticks int
	// Now is the time to tell it.
	Now time.Time
	// Files are what came of those it asked for.
	Files []FileAnswer
	// Typed is what the player did, when it asked.
	Typed *string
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

// Ask is a wait for the player, who sees Prompt before what they type.
type Ask struct {
	Prompt string `json:"prompt"`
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
	failed    = "failed"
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
	Lines []Line    `json:"lines"`
	Ticks int       `json:"ticks"`
	Files []FileAsk `json:"files"`
	Ask   *Ask      `json:"ask"`
	Stop  bool      `json:"stop"`
	Over  *Over     `json:"over"`
	// Cursor says that the scripts read or move the cursor, so each turn
	// should say where it is.
	Cursor bool `json:"cursor"`
	// Text is the kept game, for Keep.
	Text string `json:"text"`
	// Source is a script's file as it should be written, for Format.
	Source string `json:"source"`
	Why    string `json:"why"`
}
