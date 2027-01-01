package run

import (
	"github.com/splatlabsgames/cli/internal/engine"
	"github.com/splatlabsgames/cli/internal/screen"
	"github.com/splatlabsgames/cli/internal/scripts"
)

// What --json writes, for another program to read, like an editor that shows
// a game in a window of its own. One object to a line, as each is known. Is
// says which it is. Something new may be added to these, and nothing taken
// away. A problem is in the scripts package, as test has the same.

// jsonStart is the first line, once the scripts can be played.
type jsonStart struct {
	Is string `json:"is"` // "start"
	// Game: it is a game's folder, and not one script.
	Game bool `json:"game"`
	// Window: it has a window, which this command opens.
	Window bool `json:"window"`
}

type jsonLine struct {
	Is   string `json:"is"`   // "line"
	Kind string `json:"kind"` // "out", "note" or "cry"
	jsonText
}

// jsonText is a line's words, and in parts when any of it has a color.
type jsonText struct {
	Text  string     `json:"text"`
	Parts []jsonPart `json:"parts,omitempty"`
}

type jsonPart struct {
	Text  string `json:"text"`
	Color string `json:"color,omitempty"`
}

type jsonClear struct {
	Is string `json:"is"` // "clear"
}

// jsonAsk is a wait for a line on stdin. Lines are what is asked, which was
// written before it too, and Wrong is why the last answer wouldn't do.
type jsonAsk struct {
	Is     string     `json:"is"` // "ask"
	Prompt string     `json:"prompt"`
	Lines  []jsonText `json:"lines"`
	Wrong  string     `json:"wrong,omitempty"`
}

// jsonError is why the command can't go on.
type jsonError struct {
	Is      string `json:"is"` // "error"
	Message string `json:"message"`
}

// jsonEnd is the last line.
type jsonEnd struct {
	Is   string `json:"is"` // "end"
	Code int    `json:"code"`
	// Words are what the game or script ended with.
	Words string `json:"words,omitempty"`
	// Ended: the game was won, lost or played out.
	Ended bool `json:"ended,omitempty"`
	// Stopped: it was still going, and the player or another program stopped
	// it.
	Stopped bool `json:"stopped,omitempty"`
}

// teller writes what happens as objects. A nil one is the plain command,
// which writes it for a person.
type teller struct {
	out *screen.Screen
	// typed is what comes on stdin.
	typed *screen.Typed
	// over is how it ended, and stopped that it didn't.
	over    *engine.Over
	stopped bool
}

func (t *teller) tell(what any) { scripts.Tell(t.out, what) }

func (t *teller) note(line string) {
	t.tell(jsonLine{Is: "line", Kind: "note", jsonText: jsonText{Text: screen.Clean(line)}})
}

func (t *teller) show(lines []engine.Line) {
	for _, line := range lines {
		switch line.Kind {
		case "clear":
			t.tell(jsonClear{Is: "clear"})
		case "cursor":
			// There is no terminal for it to move in.
		default:
			t.tell(jsonLine{Is: "line", Kind: line.Kind, jsonText: textOf(line)})
		}
	}
}

func (t *teller) ask(ask engine.Ask) {
	lines := []jsonText{}
	for _, line := range ask.Lines {
		lines = append(lines, textOf(line))
	}
	t.tell(jsonAsk{Is: "ask", Prompt: screen.Clean(ask.Prompt), Lines: lines, Wrong: screen.Clean(ask.Wrong)})
}

func (t *teller) end(code int) {
	end := jsonEnd{Is: "end", Code: code, Stopped: t.stopped}
	if t.over != nil {
		end.Ended = t.over.Ended
		if t.over.Words != nil {
			end.Words = screen.Clean(*t.over.Words)
		}
	}
	t.tell(end)
}

func textOf(line engine.Line) jsonText {
	text := jsonText{Text: screen.Clean(line.Text)}
	for _, part := range line.Parts {
		text.Parts = append(text.Parts, jsonPart{Text: screen.Clean(part.Text), Color: part.Color})
	}
	return text
}
