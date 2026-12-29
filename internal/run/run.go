// Package run is "splatscript run": it plays a script in the terminal.
package run

import (
	"time"

	"github.com/splatlabsgames/cli/internal/engine"
	"github.com/splatlabsgames/cli/internal/screen"
	"github.com/splatlabsgames/cli/internal/scripts"
)

const (
	aTick = time.Second / scripts.TicksPerSecond
	// How often the script is given the time that has passed.
	between = 2 * aTick
	// A computer that can't keep up falls this far behind at most. Then the
	// script goes slower, and doesn't rush to catch up.
	mostBehind = time.Second / 4
)

// Options are how a script is run.
type Options struct {
	Disable []string
	// Seed picks the script's chances.
	Seed int32
}

// Script runs the script at a path until it is over, and gives its exit code.
func Script(out *screen.Screen, path string, options Options) int {
	script, err := scripts.Open(path, options.Disable, options.Seed)
	if err != nil {
		return scripts.Fail(out, err)
	}
	defer script.Close()
	host, err := engine.New()
	if err != nil {
		return scripts.Fail(out, err)
	}
	defer host.Close()
	answer, err := script.Send(host.Start)
	if err != nil {
		return scripts.Fail(out, err)
	}
	if answer.Is == engine.Refused {
		script.Show(out, answer.Problems)
		return 1
	}
	over, err := play(out, host, script)
	if err != nil {
		return scripts.Fail(out, err)
	}
	return end(out, over)
}

// play gives the script its time as it passes, and shows what it says. It
// ends without an Over when nobody is reading any more.
func play(out *screen.Screen, host *engine.Engine, script *scripts.Script) (*engine.Over, error) {
	started, ran := time.Now(), 0
	var files []engine.FileAnswer
	for {
		now := time.Now()
		if behind := now.Sub(started) - time.Duration(ran)*aTick; behind > mostBehind {
			started = started.Add(behind - mostBehind)
		}
		// The first tick is at once.
		due := int(now.Sub(started)/aTick) + 1 - ran
		if due > 0 {
			answer, err := host.GoOn(due, now, files)
			if err != nil {
				return nil, err
			}
			ran += answer.Ticks
			for _, line := range answer.Lines {
				if line.Kind == "out" {
					out.Say(line.Text)
				} else {
					out.Note(line.Text)
				}
			}
			// Also when it is over: it may have just written one.
			files = script.Files(answer.Files)
			if !out.Flush() || answer.Over != nil {
				return answer.Over, nil
			}
			if len(files) > 0 {
				continue
			}
		}
		time.Sleep(between)
	}
}

// end says a script's last words, and gives its exit code.
func end(out *screen.Screen, over *engine.Over) int {
	if over == nil {
		return 1
	}
	if over.Words != nil {
		if over.Code == 0 {
			out.Say(*over.Words)
		} else {
			out.Note(*over.Words)
		}
	}
	// A terminal has no codes under 0: -1 is 255 on Linux and a Mac, so it is
	// on Windows too.
	return over.Code & 0xff
}
