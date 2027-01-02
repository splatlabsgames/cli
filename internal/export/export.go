// Package export is "splat export": a game as one file, for a site that plays
// it online. Splat Studio's Export makes the same file.
package export

import (
	"errors"
	"fmt"
	"io/fs"
	"os"
	"path/filepath"
	"strings"

	"github.com/splatlabsgames/splatscript/internal/check"
	"github.com/splatlabsgames/splatscript/internal/engine"
	"github.com/splatlabsgames/splatscript/internal/files"
	"github.com/splatlabsgames/splatscript/internal/screen"
	"github.com/splatlabsgames/splatscript/internal/scripts"
)

// Game checks a game that was opened, as "splat check" does, and makes one
// file of it. name is what the game is called, and version the program's. It
// gives all that is wrong with the game. With an error among that, there is no
// file: a game that can't be played isn't for others to play.
func Game(script *scripts.Script, name, version string) (*files.GameFile, []engine.Problem, error) {
	problems, err := check.Problems(script)
	if err != nil || HasError(problems) {
		return nil, problems, err
	}
	file, unusable, err := script.Pack(name, version)
	for _, each := range unusable {
		problems = append(problems, engine.Problem{Path: &each.Path, Severity: "error", Code: "export/unusable", Message: each.Why})
	}
	return file, problems, err
}

// HasError says whether one of these problems keeps a game from being played.
func HasError(problems []engine.Problem) bool {
	for _, problem := range problems {
		if problem.Severity == "error" {
			return true
		}
	}
	return false
}

// mostNamed is how many files are named in one sentence.
const mostNamed = 5

// LeftOut is a sentence that names the files that aren't in a game's file, as
// a game can't use them.
func LeftOut(names []string) string {
	if len(names) > mostNamed {
		return fmt.Sprintf("Left out: %s and %d more.", strings.Join(names[:mostNamed], ", "), len(names)-mostNamed)
	}
	return fmt.Sprintf("Left out: %s.", strings.Join(names, ", "))
}

// Next is what to do with a game's file.
const Next = "Import it in your Lab on splatlabs.games to play it online."

// Path makes one file of the game in the folder at a path. The file goes
// beside that folder, with its name, or to where "to" says. It asks before it
// writes over a file, unless it is told to replace it. It gives the exit code:
// 1 when the game has an error, and then it writes nothing.
func Path(out *screen.Screen, path, to, version string, replace bool) int {
	script, err := scripts.Open(path, nil)
	if err != nil {
		return scripts.Fail(out, err)
	}
	defer script.Close()
	if !script.IsGame() {
		return scripts.Fail(out, files.Mistake(fmt.Sprintf("Only a game can be exported, and %s is one script. Name the game's folder.", path)))
	}
	folder, err := filepath.Abs(path)
	if err != nil {
		return scripts.Fail(out, err)
	}
	name := filepath.Base(folder)
	file, problems, err := Game(script, name, version)
	if err != nil {
		return scripts.Fail(out, err)
	}
	script.Show(out, problems)
	if file == nil {
		out.Error(fmt.Sprintf("%s has an error, so no file was made of it.", script.ShownPath("")))
		return 1
	}
	at := place(folder, name, to)
	shown := files.Short(at)
	if _, err := os.Lstat(at); !replace && !errors.Is(err, fs.ErrNotExist) {
		yes, ok := out.Yes(fmt.Sprintf("There is a %s already. Write over it?", shown), nil)
		if !ok {
			out.Error(fmt.Sprintf("There is a %s already. To write over it, add --replace.", shown))
			return 1
		}
		if !yes {
			return 0
		}
	}
	if err := files.WriteOut(at, file.Data); err != nil {
		return scripts.Fail(out, err)
	}
	if len(file.LeftOut) > 0 {
		out.Say(LeftOut(file.LeftOut))
	}
	out.Say(fmt.Sprintf("Saved %s. %s", shown, Next))
	return 0
}

// place is where a game's file goes: beside the game's folder, or where the
// person said. A folder they name gets the file in it, and a name with another
// ending gets the right one after it.
func place(folder, name, to string) string {
	own := name + files.GameEnding
	if to == "" {
		return filepath.Join(filepath.Dir(folder), own)
	}
	if info, err := os.Stat(to); err == nil && info.IsDir() {
		return filepath.Join(to, own)
	}
	if !strings.EqualFold(filepath.Ext(to), files.GameEnding) {
		to += files.GameEnding
	}
	if full, err := filepath.Abs(to); err == nil {
		return full
	}
	return to
}
