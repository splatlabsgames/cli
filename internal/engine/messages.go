package engine

// The messages between this program and the game host inside it. The same
// types are in host/src/messages.ts, with what each is for.

// Features are the parts of the language that can be turned off.
var Features = []string{"import", "exit"}

// Script is a script by the name an import would use.
type Script struct {
	Name   string `json:"name"`
	Source string `json:"source"`
}

// Start is a script to read, and to run if it can be.
type Start struct {
	Script Script `json:"script"`
	// Libraries found so far, by name: nil for one that isn't there.
	Libraries      map[string]*string `json:"libraries"`
	Disable        []string           `json:"disable"`
	Seed           int32              `json:"seed"`
	TicksPerSecond int                `json:"ticksPerSecond"`
}

// Problem is something wrong in a script.
type Problem struct {
	Script     string `json:"script"`
	Line       int    `json:"line"`
	Start      int    `json:"start"`
	End        int    `json:"end"`
	Severity   string `json:"severity"`
	Code       string `json:"code"`
	Message    string `json:"message"`
	Suggestion string `json:"suggestion"`
}

// Line is a line to show: "out" from the script, or a "note" about it.
type Line struct {
	Kind string `json:"kind"`
	Text string `json:"text"`
}

// Over is how a script ended.
type Over struct {
	Code  int     `json:"code"`
	Words *string `json:"words"`
}

// What an Answer is.
const (
	Need    = "need"
	Checked = "checked"
	Refused = "refused"
	Going   = "going"
	failed  = "failed"
)

// Answer is what the game host says back. Is tells which fields it has.
type Answer struct {
	Is string `json:"is"`
	// Libraries to find first, for Need.
	Libraries []string `json:"libraries"`
	// Problems, for Checked and Refused.
	Problems []Problem `json:"problems"`
	// Lines to show, Ticks got through and how it ended, for Going.
	Lines []Line `json:"lines"`
	Ticks int    `json:"ticks"`
	Over  *Over  `json:"over"`
	Why   string `json:"why"`
}
