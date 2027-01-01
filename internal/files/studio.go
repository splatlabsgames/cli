package files

import (
	"bytes"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"fmt"
	"io"
	"io/fs"
	"os"
	"path"
	"path/filepath"
	"slices"
	"strings"
	"time"
	"unicode"
	"unicode/utf8"
)

// This is what Splat Studio does with a game's files: it lists, reads, saves,
// makes, renames and deletes them. The names come from a web page, so each is
// checked here, and nothing outside the folder of the open game can be named.

const (
	// mostListed is how many files and folders of a game are shown, and
	// mostDeep how many folders in each other.
	mostListed = 2000
	mostDeep   = 8
	// What a game that is copied can be.
	mostCopied     = 2000
	mostCopiedSize = 200 << 20
	// mostNamed is the most letters in a name someone gives.
	mostNamed = 60
	// trash is where what is deleted goes, in the folder the games are in.
	trash = ".trash"
	// trashTime is how a folder in there begins.
	trashTime = "20060102T150405.000Z"
	trashDays = 30
)

// ErrChanged is a file that isn't as it was when it was read.
var ErrChanged = Mistake("This file was changed outside.")

// The kinds of things in a game's folder.
const (
	KindFolder  = "folder"
	KindScript  = "script"
	KindText    = "text"
	KindPicture = "picture"
	KindAddon   = "addon"
)

// kindOf is what a file is, by its name: "" for one that isn't shown.
func kindOf(name string) string {
	switch {
	case strings.HasSuffix(name, Ending):
		return KindScript
	case strings.HasSuffix(name, ".json"), strings.HasSuffix(name, ".txt"):
		return KindText
	case isAddon(name):
		return KindAddon
	}
	switch strings.ToLower(path.Ext(name)) {
	case ".png", ".jpg", ".jpeg", ".gif", ".webp", ".svg":
		return KindPicture
	}
	return ""
}

// WrongName says what is wrong with a name someone gives to something new,
// without its ending. "" is nothing.
func WrongName(name string) string {
	switch {
	case strings.TrimSpace(name) == "":
		return "It needs a name."
	case utf8.RuneCountInString(name) > mostNamed:
		return fmt.Sprintf("That name is too long. It can have %d letters.", mostNamed)
	case strings.TrimSpace(name) != name:
		return "A name can't start or end with a space."
	case strings.ContainsFunc(name, func(letter rune) bool {
		return !unicode.IsLetter(letter) && !unicode.IsMark(letter) && !unicode.IsDigit(letter) &&
			letter != ' ' && letter != '-' && letter != '_'
	}):
		return "A name can only have letters, numbers, spaces, - and _ in it."
	case !allowed(name):
		return "Some computers can't use that name. Pick another."
	}
	return ""
}

// Games is the folder that all the games are in.
type Games struct {
	root *os.Root
	path string
}

// OpenGames opens the folder for games, and makes it when there is none.
func OpenGames(path string) (*Games, error) {
	if err := os.MkdirAll(path, 0o755); err != nil {
		return nil, fmt.Errorf("The folder for your games can't be made: %w.", reason(err))
	}
	root, err := os.OpenRoot(path)
	if err != nil {
		return nil, fmt.Errorf("The folder for your games can't be opened: %w.", reason(err))
	}
	return &Games{root: root, path: path}, nil
}

// Close lets go of the folder.
func (g *Games) Close() { g.root.Close() }

// Path is where the games are.
func (g *Games) Path() string { return g.path }

// Listed is a game in the list of them.
type Listed struct {
	Name string
	// Window: it is played in a window of its own.
	Window bool
	// Changed is when anything in it last was.
	Changed time.Time
}

// List gives the games, the one that was changed last first.
func (g *Games) List() ([]Listed, error) {
	entries, err := fs.ReadDir(g.root.FS(), ".")
	if err != nil {
		return nil, fmt.Errorf("The folder for your games can't be read: %w.", reason(err))
	}
	var games []Listed
	for _, entry := range entries {
		name := entry.Name()
		if !entry.IsDir() || !oneName(name) || !IsGame(filepath.Join(g.path, name)) {
			continue
		}
		each := Listed{Name: name}
		game, err := g.Open(name)
		if err != nil {
			continue
		}
		each.Window = game.Window()
		seen := 0
		game.walk(func(_ string, entry fs.DirEntry) error {
			if seen++; seen > mostListed {
				return fs.SkipAll
			}
			if info, err := entry.Info(); err == nil && info.ModTime().After(each.Changed) {
				each.Changed = info.ModTime()
			}
			return nil
		})
		game.Close()
		games = append(games, each)
	}
	slices.SortStableFunc(games, func(one, other Listed) int { return other.Changed.Compare(one.Changed) })
	return games, nil
}

// oneName says that a name is a file's or folder's own, with no folder.
func oneName(name string) bool { return allowed(name) && !strings.Contains(name, "/") }

// there finds what has a name, whatever its capitals.
func there(root *os.Root, folder, name string) (string, error) {
	entries, err := fs.ReadDir(root.FS(), folder)
	if err != nil {
		return "", reason(err)
	}
	for _, entry := range entries {
		if strings.EqualFold(entry.Name(), name) {
			return entry.Name(), nil
		}
	}
	return "", nil
}

// New makes a game out of these files, by their names with "/" between
// folders.
func (g *Games) New(name string, files map[string]string) error {
	if wrong := WrongName(name); wrong != "" {
		return Mistake(wrong)
	}
	if other, err := there(g.root, ".", name); err != nil {
		return fmt.Errorf("The game can't be made: %w.", err)
	} else if other != "" {
		return Mistake(fmt.Sprintf("You have a game called %s already.", other))
	}
	return g.make(name, func(half *os.Root) error {
		for file, text := range files {
			at := filepath.FromSlash(file)
			if err := half.MkdirAll(filepath.Dir(at), 0o755); err != nil {
				return err
			}
			if err := writeWhole(half, at, text, 0o644); err != nil {
				return err
			}
		}
		return nil
	})
}

// make fills a folder, and only then gives it its name: nobody sees half a
// game.
func (g *Games) make(name string, fill func(*os.Root) error) error {
	half := fmt.Sprintf(".making-%d", os.Getpid())
	failed := func(err error) error {
		g.root.RemoveAll(half)
		var wrong Mistake
		if errors.As(err, &wrong) {
			return wrong
		}
		return fmt.Errorf("The game can't be made: %w.", reason(err))
	}
	g.root.RemoveAll(half)
	if err := g.root.Mkdir(half, 0o755); err != nil {
		return failed(err)
	}
	into, err := g.root.OpenRoot(half)
	if err != nil {
		return failed(err)
	}
	err = fill(into)
	into.Close()
	if err == nil {
		err = g.root.Rename(half, name)
	}
	if err != nil {
		return failed(err)
	}
	return nil
}

// Add copies a game from anywhere on the computer, and gives what it is
// called here. The one it copies stays as it is.
func (g *Games) Add(from string) (name string, err error) {
	if !IsGame(from) {
		return "", Mistake("There is no game in that folder. A game's folder has a game" + Ending + " in it, or a folder called " + levels + ".")
	}
	from, here, err := apart(from, g.path)
	if err != nil {
		return "", err
	}
	if inside(here, from) {
		return "", Mistake("That game is in your games already.")
	}
	if inside(from, here) {
		return "", Mistake("That folder has all your games in it. Pick the folder of one game.")
	}
	source, err := os.OpenRoot(from)
	if err != nil {
		return "", fmt.Errorf("That folder can't be read: %w.", reason(err))
	}
	defer source.Close()
	var folders, files []string
	var size int64
	err = walk(source, func(name string, entry fs.DirEntry) error {
		if entry.IsDir() {
			folders = append(folders, name)
			return nil
		}
		if !entry.Type().IsRegular() {
			return nil
		}
		info, err := entry.Info()
		if err != nil {
			return err
		}
		size += info.Size()
		files = append(files, name)
		if len(files)+len(folders) > mostCopied || size > mostCopiedSize {
			return Mistake(fmt.Sprintf("That folder is too big to be one game: it can have %d files, and %d MB of them.", mostCopied, mostCopiedSize>>20))
		}
		return nil
	})
	var wrong Mistake
	if errors.As(err, &wrong) {
		return "", wrong
	}
	if err != nil {
		return "", fmt.Errorf("That folder can't be read: %w.", reason(err))
	}
	name = filepath.Base(from)
	if !oneName(name) {
		name = "My game"
	}
	for first, count := name, 2; ; count++ {
		other, err := there(g.root, ".", name)
		if err != nil {
			return "", fmt.Errorf("The game can't be added: %w.", err)
		}
		if other == "" {
			break
		}
		name = fmt.Sprintf("%s %d", first, count)
	}
	return name, g.make(name, func(half *os.Root) error {
		for _, folder := range folders {
			if err := half.MkdirAll(filepath.FromSlash(folder), 0o755); err != nil {
				return err
			}
		}
		for _, file := range files {
			if err := copyFile(source, half, filepath.FromSlash(file)); err != nil {
				return err
			}
		}
		return nil
	})
}

func copyFile(from, to *os.Root, name string) error {
	source, err := from.Open(name)
	if err != nil {
		return err
	}
	defer source.Close()
	file, err := to.OpenFile(name, os.O_CREATE|os.O_EXCL|os.O_WRONLY, 0o644)
	if err != nil {
		return err
	}
	// It may have grown since it was looked at.
	_, err = io.Copy(file, io.LimitReader(source, mostCopiedSize))
	return errors.Join(err, file.Close())
}

// apart gives where two folders really are, whatever links lead to them.
func apart(one, other string) (string, string, error) {
	for _, folder := range []*string{&one, &other} {
		full, err := filepath.Abs(*folder)
		if err == nil {
			full, err = filepath.EvalSymlinks(full)
		}
		if err != nil {
			return "", "", fmt.Errorf("That folder can't be read: %w.", reason(err))
		}
		*folder = full
	}
	return one, other, nil
}

// inside says whether a path is a folder or in it.
func inside(folder, path string) bool {
	between, err := filepath.Rel(folder, path)
	return err == nil && between != ".." && !strings.HasPrefix(between, ".."+string(filepath.Separator))
}

// EmptyOldTrash removes what was deleted more than some weeks ago.
func (g *Games) EmptyOldTrash(now time.Time) {
	bin, err := g.trash(false)
	if bin == nil || err != nil {
		return
	}
	defer bin.Close()
	entries, _ := fs.ReadDir(bin.FS(), ".")
	for _, entry := range entries {
		when, _, _ := strings.Cut(entry.Name(), "-")
		if deleted, err := time.Parse(trashTime, when); err == nil && now.Sub(deleted) > trashDays*24*time.Hour {
			bin.RemoveAll(entry.Name())
		}
	}
}

// trash opens the folder for what is deleted. It gives nil when there is
// none, unless it is to be made.
func (g *Games) trash(made bool) (*os.Root, error) {
	info, err := g.root.Lstat(trash)
	if errors.Is(err, fs.ErrNotExist) {
		if !made {
			return nil, nil
		}
		if err := g.root.Mkdir(trash, 0o755); err != nil {
			return nil, err
		}
	} else if err != nil {
		return nil, err
	} else if !info.IsDir() {
		return nil, fmt.Errorf("%s isn't a folder", trash)
	}
	return g.root.OpenRoot(trash)
}

// Game is a game that is open to be changed.
type Game struct {
	games *Games
	root  *os.Root
	name  string
}

// Open opens the game with this name.
func (g *Games) Open(name string) (*Game, error) {
	missing := Mistake("That game isn't in your games any more.")
	if !oneName(name) {
		return nil, missing
	}
	info, err := g.root.Lstat(name)
	if err != nil || !info.IsDir() || !IsGame(filepath.Join(g.path, name)) {
		return nil, missing
	}
	root, err := g.root.OpenRoot(name)
	if err != nil {
		return nil, fmt.Errorf("The game can't be opened: %w.", reason(err))
	}
	return &Game{games: g, root: root, name: name}, nil
}

// Close lets go of the game's folder.
func (g *Game) Close() { g.root.Close() }

// Name is its folder's.
func (g *Game) Name() string { return g.name }

// Path is its folder.
func (g *Game) Path() string { return filepath.Join(g.games.path, g.name) }

// Window says whether the game is played in a window of its own.
func (g *Game) Window() bool {
	info, err := g.root.Lstat("window" + Ending)
	return err == nil && info.Mode().IsRegular()
}

// HasScript says whether there is a script by this name, with its ending.
func (g *Game) HasScript(name string) bool {
	kind, err := g.kindAt(name)
	return err == nil && kind == KindScript
}

// Entry is a file or folder of a game, by its name with "/" between folders.
type Entry struct {
	Path string `json:"path"`
	Kind string `json:"kind"`
}

// walk goes through a folder and those in it, without what starts with a dot
// and without following a link.
func walk(root *os.Root, each func(name string, entry fs.DirEntry) error) error {
	return fs.WalkDir(root.FS(), ".", func(name string, entry fs.DirEntry, err error) error {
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
			return err
		}
		return each(name, entry)
	})
}

func (g *Game) walk(each func(string, fs.DirEntry) error) error { return walk(g.root, each) }

// List gives what there is to show, by name. more says that it isn't all.
func (g *Game) List() (entries []Entry, more bool, err error) {
	entries = []Entry{}
	err = g.walk(func(name string, entry fs.DirEntry) error {
		kind := KindFolder
		if !entry.IsDir() {
			kind = kindOf(name)
			if !entry.Type().IsRegular() || kind == "" {
				return nil
			}
		}
		if !reachable(name) {
			if entry.IsDir() {
				return fs.SkipDir
			}
			return nil
		}
		if len(entries) == mostListed {
			more = true
			return fs.SkipAll
		}
		entries = append(entries, Entry{Path: name, Kind: kind})
		return nil
	})
	if err != nil {
		return nil, false, fmt.Errorf("The game's folder can't be read: %w.", reason(err))
	}
	return entries, more, nil
}

// reachable says whether a page may name this at all.
func reachable(name string) bool {
	return allowed(name) && strings.Count(name, "/") < mostDeep
}

// at finds a file or folder that a page names. It gives an error for one it
// may not have.
func (g *Game) at(name string) (file string, there bool, err error) {
	if !reachable(name) {
		return "", false, Mistake("That file can't be used here.")
	}
	there, missing, err := find(g.root, name)
	if err != nil {
		return "", false, fmt.Errorf("That file can't be used here: %w.", err)
	}
	if !there && missing > 0 {
		return "", false, Mistake("The folder it goes in isn't there any more.")
	}
	return filepath.FromSlash(name), there, nil
}

// textAt is at, for a file that can be opened in an editor.
func (g *Game) textAt(name string) (file string, there bool, err error) {
	if kind := kindOf(name); kind != KindScript && kind != KindText {
		return "", false, Mistake("This file can't be opened here.")
	}
	return g.at(name)
}

func (g *Game) bytes(file string) ([]byte, error) {
	info, err := g.root.Lstat(file)
	if err != nil {
		return nil, err
	}
	return whole(info, mostBytes, func() (*os.File, error) { return g.root.Open(file) })
}

func version(data []byte) string {
	sum := sha256.Sum256(data)
	return hex.EncodeToString(sum[:])
}

// packed gives a file in an addon of the game. own is its name there, and a
// page names it too, so both are checked.
func (g *Game) packed(name, own string) ([]byte, error) {
	if !reachable(name) {
		return nil, Mistake("That file can't be used here.")
	}
	addon, err := findZipped(g.root, name)
	if err != nil {
		return nil, err
	}
	gone := Mistake("That file isn't there any more.")
	if addon == nil {
		return nil, gone
	}
	defer addon.Close()
	data, err := addon.read(own)
	if err == nil && data == nil {
		err = gone
	}
	return data, err
}

// readPacked is Read for an addon and for what is in one, which Write won't
// change. An addon's own words are its addon.json.
func (g *Game) readPacked(addon, own string) (words, version_ string, err error) {
	if kind := kindOf(own); kind != KindScript && kind != KindText {
		return "", "", Mistake("This file can't be opened here.")
	}
	data, err := g.packed(addon, own)
	if err != nil {
		return "", "", err
	}
	if words, err = text(data); err != nil {
		return "", "", fmt.Errorf("This file can't be opened here: %w.", err)
	}
	return words, version(data), nil
}

// Read gives a file's words, with every line ending the same. The version is
// what Write wants, to know that the file is still that one.
func (g *Game) Read(name string) (words, version_ string, err error) {
	if isAddon(name) {
		return g.readPacked(name, manifest)
	}
	if addon, own, ok := inAddon(name); ok {
		return g.readPacked(addon, own)
	}
	file, there, err := g.textAt(name)
	if err != nil {
		return "", "", err
	}
	if !there {
		return "", "", Mistake("That file isn't there any more.")
	}
	data, err := g.bytes(file)
	if err == nil {
		words, err = text(data)
	}
	if err != nil {
		return "", "", fmt.Errorf("This file can't be opened here: %w.", reason(err))
	}
	return words, version(data), nil
}

// Write saves a file, with the line endings it has. It gives ErrChanged when
// the file isn't the version it was read as. With no version, it is written
// whatever is there, and also when nothing is.
func (g *Game) Write(name, words, was string) (string, error) {
	file, there, err := g.textAt(name)
	if err != nil {
		return "", err
	}
	if err := fits(words); err != nil {
		return "", err
	}
	if !there {
		if was != "" {
			return "", ErrChanged
		}
		return g.write(name, file, words)
	}
	old, err := g.bytes(file)
	if err != nil {
		return "", fmt.Errorf("It can't be saved: %w.", reason(err))
	}
	if was != "" && version(old) != was {
		return "", ErrChanged
	}
	windows := bytes.Contains(old, []byte("\r\n"))
	if err := rewrite(g.root, file, words, windows); err != nil {
		return "", fmt.Errorf("It can't be saved: %w.", err)
	}
	if windows {
		words = strings.ReplaceAll(words, "\n", "\r\n")
	}
	return version([]byte(words)), nil
}

// mostShown is the biggest a picture or a sound can be for Studio to show it.
// It is the most that a file of an addon can be.
const mostShown = 4 << 20

// shown gives what is in a file that a page shows or plays. what and done are
// the words for it in an error: a picture that can't be shown.
func (g *Game) shown(name, what, done string) ([]byte, error) {
	file, there, err := g.at(name)
	if err != nil {
		return nil, err
	}
	if !there {
		return nil, Mistake("That file isn't there any more.")
	}
	info, err := g.root.Lstat(file)
	var data []byte
	if err == nil {
		data, err = whole(info, mostShown, func() (*os.File, error) { return g.root.Open(file) })
	}
	if err != nil {
		return nil, fmt.Errorf("That %s can't be %s: %w.", what, done, reason(err))
	}
	return data, nil
}

// Picture gives a picture of the game, for a page to show: a PNG, a JPEG or a WebP,
// by how the file begins and not only by its name. kind is what a page is
// told it is.
func (g *Game) Picture(name string) (data []byte, kind string, err error) {
	if kindOf(name) != KindPicture {
		return nil, "", Mistake("That isn't a picture.")
	}
	if addon, own, ok := inAddon(name); ok {
		data, err = g.packed(addon, own)
	} else {
		data, err = g.shown(name, "picture", "shown")
	}
	if err != nil {
		return nil, "", err
	}
	if kind = pictureKind(data); kind == "" {
		return nil, "", Mistake("That picture can't be shown: it isn't a PNG, a JPEG or a WebP.")
	}
	return data, kind, nil
}

// Sound gives a sound of one of the game's addons, for a page to play: a WAV
// or an Ogg, by how the file begins and not only by its name. Only an addon
// has sounds, so only a file in one is given.
func (g *Game) Sound(name string) (data []byte, kind string, err error) {
	addon, own, ok := inAddon(name)
	ending := path.Ext(name)
	if !ok || (ending != ".wav" && ending != ".ogg") {
		return nil, "", Mistake("That isn't a sound of an addon.")
	}
	data, err = g.packed(addon, own)
	if err != nil {
		return nil, "", err
	}
	switch {
	case ending == ".wav" && len(data) > 12 && string(data[:4]) == "RIFF" && string(data[8:12]) == "WAVE":
		return data, "audio/wav", nil
	case ending == ".ogg" && bytes.HasPrefix(data, []byte("OggS")):
		return data, "audio/ogg", nil
	}
	return nil, "", Mistake("That sound can't be played: it isn't a WAV or an Ogg.")
}

func fits(words string) error {
	if len(words) > mostBytes {
		return Mistake("That is too much for one file: it can be 1 MB.")
	}
	if !utf8.ValidString(words) || strings.ContainsRune(words, 0) {
		return Mistake("There is something in it that isn't text.")
	}
	return nil
}

func (g *Game) write(name, file, words string) (string, error) {
	err := writeNew(g.root, file, words)
	if err != nil {
		return "", fmt.Errorf("%s can't be saved: %w.", path.Base(name), reason(err))
	}
	return version([]byte(words)), nil
}

// writeNew makes a file where there is none.
func writeNew(root *os.Root, file, words string) error {
	half := filepath.Join(filepath.Dir(file), fmt.Sprintf(".writing-%d", os.Getpid()))
	err := writeWhole(root, half, words, 0o644)
	if err == nil {
		err = root.Rename(half, file)
	}
	if err != nil {
		root.Remove(half)
	}
	return err
}

// free checks a name that something in the game is to get. but is what has
// it already and may: the same thing, with other capitals.
func (g *Game) free(name, kind, but string) error {
	if !reachable(name) {
		return Mistake("Some computers can't use that name. Pick another.")
	}
	folder, own := path.Split(name)
	folder = path.Clean(folder)
	stem := own
	if kind != KindFolder {
		words := func(kind string) bool { return kind == KindScript || kind == KindText }
		stem = strings.TrimSuffix(own, path.Ext(own))
		if kind == KindAddon && kindOf(own) != kind {
			return Mistake("An addon's name has to end with " + AddonEnding + ".")
		}
		if kindOf(own) != kind && !(words(kind) && words(kindOf(own))) {
			return Mistake("A file's name has to end with " + Ending + ", .json or .txt.")
		}
	}
	if wrong := WrongName(stem); wrong != "" {
		return Mistake(wrong)
	}
	lower := strings.ToLower(own)
	if folder != "." && (kind != KindFolder && lower == "game"+Ending || kind == KindFolder && lower == levels) {
		return Mistake("A game can't be inside another game.")
	}
	if folder != "." {
		if there, _, err := find(g.root, folder); err != nil {
			return fmt.Errorf("It can't go there: %w.", err)
		} else if !there {
			return Mistake("The folder it goes in isn't there any more.")
		} else if info, err := g.root.Lstat(filepath.FromSlash(folder)); err == nil && !info.IsDir() {
			return Mistake(fmt.Sprintf("%s isn't a folder.", path.Base(folder)))
		}
	}
	other, err := there(g.root, folder, own)
	if err != nil {
		return fmt.Errorf("It can't go there: %w.", err)
	}
	if other != "" && path.Join(folder, other) != but {
		return Mistake(fmt.Sprintf("There is a %s here already.", other))
	}
	return nil
}

// Create makes a file, and the folders of the game's own that it goes in.
func (g *Game) Create(name, words string) (string, error) {
	kind := kindOf(name)
	if kind != KindScript && kind != KindText {
		return "", Mistake("A file's name has to end with " + Ending + ", .json or .txt.")
	}
	if err := fits(words); err != nil {
		return "", err
	}
	// levels/cave/level.splatscript makes the level's folder too, and it is
	// only there when the script is.
	var made []string
	undo := func() {
		for _, folder := range slices.Backward(made) {
			g.root.Remove(filepath.FromSlash(folder))
		}
	}
	parts := strings.Split(name, "/")
	for at := 1; at < len(parts) && reachable(name); at++ {
		folder := strings.Join(parts[:at], "/")
		if there, _, err := find(g.root, folder); err != nil {
			undo()
			return "", fmt.Errorf("It can't go there: %w.", err)
		} else if there {
			continue
		}
		if err := g.Mkdir(folder); err != nil {
			undo()
			return "", err
		}
		made = append(made, folder)
	}
	err := g.free(name, kind, "")
	if err != nil {
		undo()
		return "", err
	}
	version, err := g.write(name, filepath.FromSlash(name), words)
	if err != nil {
		undo()
	}
	return version, err
}

// Mkdir makes a folder.
func (g *Game) Mkdir(name string) error {
	if err := g.free(name, KindFolder, ""); err != nil {
		return err
	}
	if err := g.root.Mkdir(filepath.FromSlash(name), 0o755); err != nil {
		return fmt.Errorf("The folder can't be made: %w.", reason(err))
	}
	return nil
}

// Rename gives a file or folder another name, or puts it in another folder.
func (g *Game) Rename(from, to string) error {
	kind, err := g.kindAt(from)
	if err != nil {
		return err
	}
	if from == to {
		return nil
	}
	if strings.HasPrefix(to, from+"/") {
		return Mistake("A folder can't go inside itself.")
	}
	if err := g.free(to, kind, from); err != nil {
		return err
	}
	if err := g.stays(from, to); err != nil {
		return err
	}
	if err := g.root.Rename(filepath.FromSlash(from), filepath.FromSlash(to)); err != nil {
		return fmt.Errorf("It can't be renamed: %w.", reason(err))
	}
	return nil
}

func (g *Game) kindAt(name string) (string, error) {
	file, there, err := g.at(name)
	if err != nil {
		return "", err
	}
	if !there {
		return "", Mistake("That file isn't there any more.")
	}
	info, err := g.root.Lstat(file)
	if err != nil {
		return "", fmt.Errorf("That file can't be used here: %w.", reason(err))
	}
	if info.IsDir() {
		return KindFolder, nil
	}
	if kind := kindOf(name); kind != "" && info.Mode().IsRegular() {
		return kind, nil
	}
	return "", Mistake("That file can't be used here.")
}

// stays checks that the folder is still a game's once something in it is
// gone, or has another name. Without it the game would be in no list.
func (g *Game) stays(gone, instead string) error {
	entries, err := fs.ReadDir(g.root.FS(), ".")
	if err != nil {
		return fmt.Errorf("The game's folder can't be read: %w.", reason(err))
	}
	is := func(name string) bool {
		name = strings.ToLower(name)
		return name == "game"+Ending || name == levels
	}
	for _, entry := range entries {
		if entry.Name() != gone && is(entry.Name()) {
			return nil
		}
	}
	if is(instead) {
		return nil
	}
	return Mistake("A game needs its game script or its levels, and this is the last of them.")
}

// Delete puts a file or folder in the trash.
func (g *Game) Delete(name string, now time.Time) error {
	if _, err := g.kindAt(name); err != nil {
		return err
	}
	if err := g.stays(name, ""); err != nil {
		return err
	}
	failed := func(err error) error { return fmt.Errorf("It can't be deleted: %w.", reason(err)) }
	bin, err := g.games.trash(true)
	if err != nil {
		return failed(err)
	}
	defer bin.Close()
	first := now.UTC().Format(trashTime) + "-" + g.name
	folder := first
	for count := 2; ; count++ {
		if _, err := bin.Lstat(folder); errors.Is(err, fs.ErrNotExist) {
			break
		} else if err != nil {
			return failed(err)
		}
		folder = fmt.Sprintf("%s-%d", first, count)
	}
	to := filepath.Join(folder, filepath.FromSlash(name))
	if err := bin.MkdirAll(filepath.Dir(to), 0o755); err != nil {
		return failed(err)
	}
	if err := g.games.root.Rename(filepath.Join(g.name, filepath.FromSlash(name)), filepath.Join(trash, to)); err != nil {
		return failed(err)
	}
	return nil
}
