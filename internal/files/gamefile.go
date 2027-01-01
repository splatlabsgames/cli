package files

import (
	"archive/zip"
	"bytes"
	"encoding/json"
	"errors"
	"fmt"
	"io/fs"
	"maps"
	"os"
	"path"
	"path/filepath"
	"slices"
	"strings"
	"time"
)

// A game as one file: a zip of its folder, whose name ends with ".game". It is
// how a game gets from the computer it was made on to a page that plays it.
// packages/game-core/src/file.ts reads one, and is where the rules of the file
// are. This writes one, and puts nothing in it that would not be read there.

// GameEnding is what a game's file ends with.
const GameEnding = ".game"

const (
	// gameAbout is the file in it that says what it is. A game's own file
	// can't be called this: what starts with a dot is the tools'.
	gameAbout = ".splat.json"
	// gameFormat is how the file is laid out: raised when that changes.
	gameFormat = 1
	// mostGame is the most a game's file can hold, and all its addons
	// together, unpacked.
	mostGame = 64 << 20
)

// GameFile is a game that was made into one file.
type GameFile struct {
	// Data is the file.
	Data []byte
	// LeftOut are the files and folders in the game's folder that aren't in
	// it, as a game can't use them: by their paths in the game, with "/".
	LeftOut []string
}

// Unusable is a file of a game that can't go in its file as it is.
type Unusable struct {
	// Path is the file's, in the game, with "/".
	Path string
	// Why is a sentence.
	Why string
}

// noDay is a day that every zip can say, so the same game makes the same file.
var noDay = time.Date(1980, 1, 1, 0, 0, 0, 0, time.UTC)

var errBigGame = fmt.Errorf("This game is too big. A game's file can hold %d MB.", mostGame>>20)

// inFile is a file or a folder that goes in a game's file.
type inFile struct {
	name   string
	data   []byte
	folder bool
}

// Pack makes one file of the game. name is what the game is called, and
// version the program's. What starts with a dot stays behind: what the game
// wrote when it was played is among it. So does a file of a kind that a game
// doesn't use, and those are named. When a file is of such a kind and can't be
// used as it is, like a picture that is none, nothing is made, and each of
// them is told of.
func (f *Folder) Pack(name, version string) (*GameFile, []Unusable, error) {
	var (
		all      []inFile
		leftOut  []string
		unusable []Unusable
		// Names that are one file on Windows and Macs.
		taken                            = map[string]string{}
		entries, scripts, sources, addon int
		size, unpacked                   int64
	)
	wrong := func(name, why string) { unusable = append(unusable, Unusable{name, why}) }
	err := fs.WalkDir(f.root.FS(), ".", func(name string, entry fs.DirEntry, err error) error {
		if name == "." {
			return err
		}
		if strings.HasPrefix(entry.Name(), ".") {
			if entry.IsDir() {
				return fs.SkipDir
			}
			return nil
		}
		if err != nil {
			return fmt.Errorf("%s can't be read: %w.", f.ShownPath(name), reason(err))
		}
		if entries++; entries > mostEntries {
			return fmt.Errorf("There are more than %d files in %s. Is it the folder of one game?", mostEntries, f.shownFolder())
		}
		folder := entry.IsDir()
		// A link isn't followed, as it could lead out of the game, and no
		// script can use a name that some systems can't have.
		if !folder && !entry.Type().IsRegular() || !allowed(name) || !folder && useOf(name) == "" {
			leftOut = append(leftOut, name)
			if folder {
				return fs.SkipDir
			}
			return nil
		}
		if other, there := taken[strings.ToLower(name)]; there {
			wrong(name, fmt.Sprintf("Only its capitals differ from %s.", path.Base(other)))
			if folder {
				return fs.SkipDir
			}
			return nil
		}
		taken[strings.ToLower(name)] = name
		if folder {
			all = append(all, inFile{name: name, folder: true})
			return nil
		}
		// read gives all of the file, if it isn't bigger than this.
		read := func(most int64, big string) []byte {
			info, err := entry.Info()
			if err == nil && info.Size() > most {
				wrong(name, big)
				return nil
			}
			var data []byte
			if err == nil {
				data, err = whole(info, most, func() (*os.File, error) { return f.root.Open(filepath.FromSlash(name)) })
			}
			if err != nil {
				wrong(name, fmt.Sprintf("It can't be read: %v.", reason(err)))
				return nil
			}
			return data
		}
		var data []byte
		switch useOf(name) {
		case KindScript:
			if data = read(mostBytes, "It is too big for a script."); data == nil {
				return nil
			}
			if !plain(data) {
				wrong(name, "It isn't plain text. Save it as UTF-8.")
				return nil
			}
			scripts++
			if sources += len(data); scripts > mostScripts || sources > mostSources {
				return fmt.Errorf("The scripts in %s are too many: a game can have %d, and %d MB of them.", f.shownFolder(), mostScripts, mostSources>>20)
			}
		case KindText:
			most, big := int64(mostData), "It is too big: it can be 4 MB."
			if _, isMap := LevelOf(name); isMap {
				most, big = mostBytes, "It is too big: it can be 1 MB."
			}
			if data = read(most, big); data == nil {
				return nil
			}
			if !plain(data) {
				wrong(name, "It isn't plain text. Save it as UTF-8.")
				return nil
			}
		case KindPicture:
			if data = read(mostAddonFile, "It is too big. A picture can be 4 MB."); data == nil {
				return nil
			}
			if pictureKind(data) == "" {
				wrong(name, "It isn't a PNG, a JPEG or a WebP picture.")
				return nil
			}
		case KindAddon:
			if addon++; addon > mostAddons {
				return fmt.Errorf("The addons in %s are too many: a game can have %d.", f.shownFolder(), mostAddons)
			}
			if data = read(mostZip, errTooBig.Error()); data == nil {
				return nil
			}
			inside, why := addonHolds(name, data)
			if why != nil {
				for _, each := range why {
					wrong(name, each)
				}
				return nil
			}
			if unpacked += inside; unpacked > mostGame {
				return errBigGame
			}
		}
		if size += int64(len(data)); size > mostGame {
			return errBigGame
		}
		all = append(all, inFile{name: name, data: data})
		return nil
	})
	if err != nil || len(unusable) > 0 {
		return nil, unusable, err
	}
	said := about(name, version)
	if size+int64(len(said)) > mostGame {
		return nil, nil, errBigGame
	}
	data, err := gameZip(said, all)
	if err != nil {
		return nil, nil, err
	}
	return &GameFile{Data: data, LeftOut: leftOut}, nil, nil
}

// gameZip writes the file: what says that it is a game first, and then the
// game's files in the order that a folder is walked in. A folder is only
// listed when no file in the zip is in it, or it wouldn't be known of. Nothing
// has a date, so the same game makes the same file.
func gameZip(said []byte, all []inFile) ([]byte, error) {
	slices.SortFunc(all, func(one, other inFile) int { return walked(one.name, other.name) })
	// The folders that a file is in, however deep.
	filled := map[string]bool{}
	for _, each := range all {
		for folder := path.Dir(each.name); !each.folder && folder != "." && !filled[folder]; folder = path.Dir(folder) {
			filled[folder] = true
		}
	}
	var out bytes.Buffer
	to := zip.NewWriter(&out)
	add := func(name string, data []byte, method uint16) error {
		file, err := to.CreateHeader(&zip.FileHeader{Name: name, Method: method, Modified: noDay})
		if err == nil && data != nil {
			_, err = file.Write(data)
		}
		return err
	}
	err := add(gameAbout, said, zip.Deflate)
	for _, each := range all {
		switch {
		case each.folder && !filled[each.name]:
			err = errors.Join(err, add(each.name+"/", nil, zip.Store))
		case each.folder:
		case isPictureName(each.name) || isAddon(each.name):
			// A picture and an addon are small already.
			err = errors.Join(err, add(each.name, each.data, zip.Store))
		default:
			err = errors.Join(err, add(each.name, each.data, zip.Deflate))
		}
	}
	if err = errors.Join(err, to.Close()); err != nil {
		return nil, fmt.Errorf("The game's file can't be made: %w.", err)
	}
	return out.Bytes(), nil
}

// useOf is what a game uses a file for, by its name: "" for one that it
// doesn't use.
func useOf(name string) string {
	switch {
	case strings.HasSuffix(name, Ending):
		return KindScript
	case strings.HasSuffix(name, ".json"), strings.HasSuffix(name, ".txt"):
		return KindText
	case isPictureName(name):
		return KindPicture
	case isAddon(name):
		return KindAddon
	}
	return ""
}

// plain says whether a file is text, as text tells it.
func plain(data []byte) bool {
	_, err := text(data)
	return err == nil
}

// addonHolds reads an addon that is in a game, and gives how much is in it,
// unpacked. why is what keeps it out of a game's file, if anything does: each
// a sentence.
func addonHolds(name string, data []byte) (size int64, why []string) {
	addon, err := ReadAddon(path.Base(name), data)
	if err != nil {
		return 0, []string{err.Error()}
	}
	size = int64(len(addon.json))
	for _, own := range slices.Sorted(maps.Keys(addon.files)) {
		each := addon.files[own]
		size += int64(len(each))
		if pictureKind(each) == "" && !isSound(each) && !plain(each) {
			why = append(why, fmt.Sprintf("A game can't use the file %s in it.", own))
		}
	}
	return size, why
}

// isSound says whether a file is a sound that an addon can have: a WAV or an
// Ogg, by how it begins.
func isSound(data []byte) bool {
	return len(data) >= 12 && string(data[:4]) == "RIFF" && string(data[8:12]) == "WAVE" || bytes.HasPrefix(data, []byte("OggS"))
}

// about is the file that says what a game's file is.
func about(name, version string) []byte {
	var said bytes.Buffer
	to := json.NewEncoder(&said)
	to.SetEscapeHTML(false)
	// (Of these, nothing can fail to be written.)
	to.Encode(struct {
		Game  int    `json:"game"`
		Name  string `json:"name"`
		Splat string `json:"splat"`
	}{gameFormat, name, version})
	return said.Bytes()
}

// walked compares two paths in the order that a folder is walked in: each
// folder before what is in it.
func walked(one, other string) int {
	return slices.Compare(strings.Split(one, "/"), strings.Split(other, "/"))
}
