// Package format is "splat format": scripts laid out the standard way, as
// the Format button of Splat Labs lays them out. Only their lines move.
package format

import (
	"fmt"
	"path/filepath"

	"github.com/splatlabsgames/splatscript/internal/engine"
	"github.com/splatlabsgames/splatscript/internal/files"
	"github.com/splatlabsgames/splatscript/internal/screen"
	"github.com/splatlabsgames/splatscript/internal/scripts"
)

// Paths formats the script at each path, or every script in the folder
// there and the folders in it. With check it changes nothing, and says which
// it would change. It gives the exit code: 1 when check found some, or when
// a script couldn't be read or written.
func Paths(out *screen.Screen, paths []string, check bool) int {
	host, err := engine.New()
	if err != nil {
		return scripts.Fail(out, err)
	}
	defer func() { host.Close() }()
	code, all, changed := 0, 0, 0
	failed := func(shown, what string, err error) {
		out.Error(fmt.Sprintf("%s can't be %s: %v.", shown, what, err))
		code = max(code, 1)
	}
	// A script that is named twice, or is in a folder that is named too.
	done := map[string]bool{}
	for _, path := range paths {
		folder, names, err := files.OpenScripts(path)
		if err != nil {
			code = max(code, scripts.Fail(out, err))
			continue
		}
		for _, name := range names {
			shown := folder.Shown(name)
			if full, err := filepath.Abs(shown); err == nil {
				if done[full] {
					continue
				}
				done[full] = true
			}
			all++
			source, windows, err := folder.Source(name)
			if err != nil {
				failed(shown, "read", err)
				continue
			}
			tidy, err := host.Format(source)
			if err != nil {
				failed(shown, "formatted", err)
				// One that was stopped halfway may not answer again.
				host.Close()
				if host, err = engine.New(); err != nil {
					folder.Close()
					return scripts.Fail(out, err)
				}
				continue
			}
			switch {
			case tidy == source:
			case check:
				changed++
				out.Say(shown + " isn't formatted.")
			default:
				if err := folder.Rewrite(name, tidy, windows); err != nil {
					failed(shown, "written", err)
					continue
				}
				changed++
				out.Say("Formatted " + shown)
			}
		}
		folder.Close()
	}
	switch {
	case all == 0:
	case check && changed > 0:
		out.Say(fmt.Sprintf("%s formatted. Write \"splat format\" to format %s.", count(changed, all, "isn't", "aren't"), them(changed)))
		code = max(code, 1)
	case changed == 0 && code != 0:
		// What went wrong is said already.
	case changed == 0 && check:
		out.Say(every(all) + ".")
	case changed == 0:
		out.Say(every(all) + " already.")
	case all > 1:
		out.Say(fmt.Sprintf("Formatted %d of %d scripts.", changed, all))
	}
	return code
}

// count is "1 of 12 scripts isn't", "3 of 12 scripts aren't".
func count(some, all int, one, more string) string {
	if all == 1 {
		return "The script " + one
	}
	if some == 1 {
		more = one
	}
	return fmt.Sprintf("%d of %d scripts %s", some, all, more)
}

func them(some int) string {
	if some == 1 {
		return "it"
	}
	return "them"
}

// every is "All 12 scripts are formatted".
func every(all int) string {
	if all == 1 {
		return "The script is formatted"
	}
	return fmt.Sprintf("All %d scripts are formatted", all)
}
