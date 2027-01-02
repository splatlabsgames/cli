package run

import (
	"encoding/json"

	"github.com/splatlabsgames/splatscript/internal/engine"
	"github.com/splatlabsgames/splatscript/internal/screen"
	"github.com/splatlabsgames/splatscript/internal/scripts"
)

// What --json writes, for another program to read, like an editor that shows
// a game in a window of its own. One object to a line, as each is known. Is
// says which it is. Something new may be added to these, and nothing taken
// away. A problem is in the scripts package, as test has the same.
//
// What a script says and asks ("line", "clear", "ask") is written by the game
// host (packages/game-core/src/events.ts), so that a page which plays a game
// without this program is told the same. The types of all of them are in
// packages/game-core/src/messages.ts too.

// jsonStart is the first line, once the scripts can be played.
type jsonStart struct {
	Is string `json:"is"` // "start"
	// Game: it is a game's folder, and not one script.
	Game bool `json:"game"`
	// Window: it has a window, which this command opens.
	Window bool `json:"window"`
}

// jsonLine is a remark of this program's. The lines of a script are the
// host's, and may have "parts" too, when any of one has a color.
type jsonLine struct {
	Is   string `json:"is"`   // "line"
	Kind string `json:"kind"` // "note"
	Text string `json:"text"`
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
	t.tell(jsonLine{Is: "line", Kind: "note", Text: screen.Clean(line)})
}

// shown writes the events the host made of what an answer shows.
func (t *teller) shown(events []json.RawMessage) {
	for _, event := range events {
		t.tell(event)
	}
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
