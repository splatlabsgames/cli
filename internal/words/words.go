// Package words is "splat words": what a script can say here besides the
// language's own words, to read or for another program.
package words

import (
	"encoding/json"

	"github.com/splatlabsgames/splatscript/internal/engine"
	"github.com/splatlabsgames/splatscript/internal/screen"
	"github.com/splatlabsgames/splatscript/internal/scripts"
)

// List writes the words, each with what it does. With asJSON it writes the
// whole vocabulary, as an editor needs it. It gives the exit code.
func List(out *screen.Screen, asJSON bool) int {
	host, err := engine.New()
	if err != nil {
		return scripts.Fail(out, err)
	}
	defer host.Close()
	text, err := host.Words()
	if err != nil {
		return scripts.Fail(out, err)
	}
	if asJSON {
		out.Out(text + "\n")
		return 0
	}
	var known struct {
		Words []struct{ Example, Help string }
	}
	if err := json.Unmarshal([]byte(text), &known); err != nil {
		return scripts.Fail(out, err)
	}
	for _, word := range known.Words {
		out.Say(word.Example)
		out.Say("    " + word.Help)
	}
	return 0
}
