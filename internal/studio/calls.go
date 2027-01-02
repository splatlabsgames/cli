package studio

import (
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"runtime"
	"sync"
	"time"

	"github.com/splatlabsgames/splatscript/internal/cli"
	"github.com/splatlabsgames/splatscript/internal/files"
)

// Studio is all of it but the windows. Its pages reach it through Call and
// PlayCall, by names that are all in this file. No call takes a folder of the
// computer or a command to run.
type Studio struct {
	places  Places
	kept    keeper
	screens Screens
	stage   *stage
	chooser Chooser

	// lock is for what follows. A game that is stopped or told things has a
	// lock of its own.
	lock     sync.Mutex
	settings Settings
	games    *files.Games
	game     *files.Game
	// held puts an addon or a picture in the open game, which has one of that
	// name. The person is asked what to do.
	held put
	// dropped are the files that were last dropped, where the page only gets
	// their names.
	dropped []string

	// checking is held by the one check that goes on.
	checking sync.Mutex
}

// Chooser asks the person for something on their computer. It may take as long
// as the person does. Not ok: they picked nothing.
type Chooser interface {
	ChooseFolder(title string) (path string, ok bool)
	ChooseFile(title, kind string, endings ...string) (path string, ok bool)
	// SaveFile asks where a file is to go. name is the one to offer.
	SaveFile(title, name, kind, ending string) (path string, ok bool)
}

// New gets it ready.
func New(places Places, screens Screens, chooser Chooser) *Studio {
	s := &Studio{places: places, kept: keeper{places.Config}, screens: screens, stage: newStage(screens), chooser: chooser}
	s.settings = s.kept.settings()
	return s
}

// Close stops the game that is going on, and waits until it is.
func (s *Studio) Close() {
	s.stage.finish()
	s.lock.Lock()
	defer s.lock.Unlock()
	if s.game != nil {
		s.game.Close()
		s.game = nil
	}
	if s.games != nil {
		s.games.Close()
		s.games = nil
	}
}

// PlayClosed is for a play window that the player closed.
func (s *Studio) PlayClosed(number int) { s.stage.closed(number) }

// Reply is what a page gets for a call.
type Reply struct {
	OK    bool `json:"ok"`
	Value any  `json:"value,omitempty"`
	// Why is a sentence for the person, when it couldn't be done.
	Why string `json:"why,omitempty"`
	// Conflict: the file was changed by something else.
	Conflict bool `json:"conflict,omitempty"`
}

type call func(s *Studio, payload json.RawMessage) (any, error)

// with makes a call of a function that wants its payload read.
func with[T any](does func(*Studio, T) (any, error)) call {
	return func(s *Studio, payload json.RawMessage) (any, error) {
		var given T
		if len(payload) > 0 && json.Unmarshal(payload, &given) != nil {
			return nil, errAsked
		}
		return does(s, given)
	}
}

// inGame is with, for what needs a game that is open. The game stays open
// until it is done.
func inGame[T any](does func(*Studio, *files.Game, T) (any, error)) call {
	return with(func(s *Studio, given T) (any, error) {
		s.lock.Lock()
		defer s.lock.Unlock()
		if s.game == nil {
			return nil, errNoGame
		}
		return does(s, s.game, given)
	})
}

var (
	errAsked  = files.Mistake("The page asked for something that isn't there.")
	errNoGame = files.Mistake("No game is open.")
)

type nothing struct{}

type onePath struct {
	Path string `json:"path"`
}

type oneName struct {
	Name string `json:"name"`
}

// calls are those of the main window's page.
var calls map[string]call

func init() {
	calls = map[string]call{
		"boot":           with(func(s *Studio, _ nothing) (any, error) { return s.boot() }),
		"about.licenses": with(func(*Studio, nothing) (any, error) { return licenses() }),
		"events.got":     with(func(s *Studio, _ nothing) (any, error) { s.stage.main.got(); return nil, nil }),
		"games.list":     with(func(s *Studio, _ nothing) (any, error) { return s.list() }),
		"games.new":      with(func(s *Studio, given oneName) (any, error) { return s.newGame(given.Name) }),
		"games.open":     with(func(s *Studio, given oneName) (any, error) { return s.open(given.Name) }),
		"games.add":      with(func(s *Studio, _ nothing) (any, error) { return s.add() }),
		"import.choose":  with(func(s *Studio, _ nothing) (any, error) { return s.chooseImport() }),
		"import.drop":    with((*Studio).dropImport),
		"import.dropped": with(func(s *Studio, _ nothing) (any, error) { return s.droppedFiles(), nil }),
		"import.take":    with((*Studio).takeImport),
		"import.settle":  inGame((*Studio).settleImport),
		"export.choose":  with((*Studio).export),
		"export.game":    with((*Studio).exportGame),
		"check.game":     with((*Studio).checkGame),
		"settings.set":   with((*Studio).set),
		"run.stop":       with(func(s *Studio, _ nothing) (any, error) { s.stage.stop(); return nil, nil }),
		"run.showAnswer": with(func(s *Studio, _ nothing) (any, error) { return nil, s.stage.showAnswer() }),
		"files.list": inGame(func(s *Studio, game *files.Game, _ nothing) (any, error) {
			return listed(game)
		}),
		"files.read": inGame(func(s *Studio, game *files.Game, given onePath) (any, error) {
			text, version, err := game.Read(given.Path)
			return map[string]string{"text": text, "version": version}, err
		}),
		"files.sound": inGame(func(s *Studio, game *files.Game, given onePath) (any, error) {
			data, kind, err := game.Sound(given.Path)
			if err != nil {
				return nil, err
			}
			// (A page can't play what comes from Go's own addresses.)
			return map[string]string{"kind": kind, "data": base64.StdEncoding.EncodeToString(data)}, nil
		}),
		"files.write": inGame(func(s *Studio, game *files.Game, given struct{ Path, Text, Version string }) (any, error) {
			return versioned(game.Write(given.Path, given.Text, given.Version))
		}),
		"files.create": inGame(func(s *Studio, game *files.Game, given struct{ Path, Text string }) (any, error) {
			return versioned(game.Create(given.Path, given.Text))
		}),
		"files.mkdir": inGame(func(s *Studio, game *files.Game, given onePath) (any, error) {
			return nil, game.Mkdir(given.Path)
		}),
		"files.rename": inGame(func(s *Studio, game *files.Game, given struct{ From, To string }) (any, error) {
			return nil, game.Rename(given.From, given.To)
		}),
		"files.delete": inGame(func(s *Studio, game *files.Game, given onePath) (any, error) {
			return nil, game.Delete(given.Path, time.Now())
		}),
		"session.keep": inGame(func(s *Studio, game *files.Game, given struct {
			// Game is the one that this is of: another may be open by now.
			Game string `json:"game"`
			Recovery
		}) (any, error) {
			if given.Game != game.Name() {
				return nil, nil
			}
			return nil, s.kept.keepRecovery(game.Name(), given.Recovery)
		}),
		"run.start": inGame(func(s *Studio, game *files.Game, _ nothing) (any, error) {
			return nil, s.stage.run(game.Name(), game.Path())
		}),
		"test.start": inGame(func(s *Studio, game *files.Game, given onePath) (any, error) {
			if given.Path != "" && !game.HasScript(given.Path) {
				return nil, files.Mistake("That script isn't there any more.")
			}
			return nil, s.stage.test(game.Name(), game.Path(), given.Path)
		}),
		"format.start": inGame(func(s *Studio, game *files.Game, _ nothing) (any, error) {
			return nil, s.stage.format(game.Name(), game.Path())
		}),
	}
}

// playCalls are those of the play window's page.
var playCalls = map[string]call{
	"play.boot":  with(func(s *Studio, _ nothing) (any, error) { return s.stage.playing(), nil }),
	"events.got": with(func(s *Studio, _ nothing) (any, error) { s.stage.play.got(); return nil, nil }),
	"play.answer": with(func(s *Studio, given struct{ Text string }) (any, error) {
		return nil, s.stage.answer(given.Text)
	}),
	"play.again": inGame(func(s *Studio, game *files.Game, _ nothing) (any, error) {
		return nil, s.stage.run(game.Name(), game.Path())
	}),
}

// Picture gives a picture of the open game, for the main window's page to
// show. The page names it, so the name is checked as any other.
func (s *Studio) Picture(path string) (data []byte, kind string, ok bool) {
	s.lock.Lock()
	defer s.lock.Unlock()
	if s.game == nil {
		return nil, "", false
	}
	data, kind, err := s.game.Picture(path)
	return data, kind, err == nil
}

// Call does what the main window's page asks for.
func (s *Studio) Call(name string, payload json.RawMessage) Reply {
	return s.reply(calls, name, payload)
}

// PlayCall does what the play window's page asks for.
func (s *Studio) PlayCall(name string, payload json.RawMessage) Reply {
	return s.reply(playCalls, name, payload)
}

func (s *Studio) reply(all map[string]call, name string, payload json.RawMessage) Reply {
	does, ok := all[name]
	if !ok {
		return Reply{Why: errAsked.Error()}
	}
	value, err := does(s, payload)
	if err != nil {
		return Reply{Why: err.Error(), Conflict: errors.Is(err, files.ErrChanged)}
	}
	return Reply{OK: true, Value: value}
}

func versioned(version string, err error) (any, error) {
	return map[string]string{"version": version}, err
}

type entries struct {
	Entries []files.Entry `json:"entries"`
	// More: there are too many to list them all.
	More bool `json:"more"`
}

func listed(game *files.Game) (entries, error) {
	all, more, err := game.List()
	return entries{all, more}, err
}

// opened is a game as the page gets it.
type opened struct {
	Name string `json:"name"`
	entries
	Recovery *Recovery `json:"recovery,omitempty"`
}

// booted is what the page starts with, also when it is loaded again.
type booted struct {
	Name     string   `json:"name"`
	Version  string   `json:"version"`
	System   string   `json:"system"`
	Folder   string   `json:"gamesFolder"`
	Settings Settings `json:"settings"`
	Game     *opened  `json:"game,omitempty"`
	// Problem is why there can't be any games.
	Problem string `json:"problem,omitempty"`
	Batch
}

func (s *Studio) boot() (any, error) {
	s.lock.Lock()
	defer s.lock.Unlock()
	start := booted{Name: Name, Version: cli.Version, System: runtime.GOOS, Folder: s.places.Games, Settings: s.settings}
	if err := s.ready(); err != nil {
		start.Problem = err.Error()
	} else {
		if s.game == nil && s.settings.LastGame != "" {
			// One that is gone is no problem: another is picked.
			s.game, _ = s.games.Open(s.settings.LastGame)
		}
		if s.game != nil {
			if game, err := s.shown(); err == nil {
				start.Game = game
			}
		}
	}
	start.Batch = s.stage.main.boot()
	return start, nil
}

// ready opens the folder for games.
func (s *Studio) ready() error {
	if s.games != nil {
		return nil
	}
	games, err := files.OpenGames(s.places.Games)
	if err != nil {
		return err
	}
	s.games = games
	games.EmptyOldTrash(time.Now())
	return nil
}

func (s *Studio) shown() (*opened, error) {
	all, err := listed(s.game)
	if err != nil {
		return nil, err
	}
	s.screens.Title(s.game.Name() + " - " + Name)
	return &opened{Name: s.game.Name(), entries: all, Recovery: s.kept.recovery(s.game.Name())}, nil
}

func (s *Studio) list() (any, error) {
	s.lock.Lock()
	defer s.lock.Unlock()
	if err := s.ready(); err != nil {
		return nil, err
	}
	games, err := s.games.List()
	if err != nil {
		return nil, err
	}
	type game struct {
		Name      string    `json:"name"`
		HasWindow bool      `json:"hasWindow"`
		Changed   time.Time `json:"changed"`
	}
	all := []game{}
	for _, each := range games {
		all = append(all, game{each.Name, each.Window, each.Changed})
	}
	return all, nil
}

func (s *Studio) open(name string) (any, error) {
	s.lock.Lock()
	if err := s.ready(); err != nil {
		s.lock.Unlock()
		return nil, err
	}
	// Before the one that is open is closed: this may not be there.
	next, err := s.games.Open(name)
	s.lock.Unlock()
	if err != nil {
		return nil, err
	}
	s.stage.finish()
	s.lock.Lock()
	defer s.lock.Unlock()
	if s.game != nil {
		s.game.Close()
	}
	s.game, s.held = next, nil
	s.settings.LastGame = name
	// (When this fails, it only isn't opened by itself the next time.)
	s.kept.keepSettings(s.settings)
	return s.shown()
}

func (s *Studio) newGame(name string) (any, error) {
	s.lock.Lock()
	err := s.ready()
	if err == nil {
		err = s.games.New(name, starterFiles())
	}
	s.lock.Unlock()
	if err != nil {
		return nil, err
	}
	// An older game with this name may have left some.
	s.kept.dropRecovery(name)
	return s.open(name)
}

func (s *Studio) add() (any, error) {
	s.lock.Lock()
	err := s.ready()
	s.lock.Unlock()
	if err != nil {
		return nil, err
	}
	// Nothing is locked while the person looks for it.
	folder, ok := s.chooser.ChooseFolder("Pick the folder of a game")
	if !ok {
		return map[string]bool{"cancelled": true}, nil
	}
	s.lock.Lock()
	name, err := s.games.Add(folder)
	s.lock.Unlock()
	if err != nil {
		return nil, err
	}
	s.kept.dropRecovery(name)
	return s.open(name)
}

func (s *Studio) set(given struct {
	View          *string
	FilesShut     *bool
	TerminalShare *float64
	BuildShare    *float64
	SideWidth     *int
	FilesWidth    *int
}) (any, error) {
	s.lock.Lock()
	defer s.lock.Unlock()
	if given.View != nil {
		s.settings.View = *given.View
	}
	if given.FilesShut != nil {
		s.settings.FilesShut = *given.FilesShut
	}
	if given.TerminalShare != nil {
		s.settings.TerminalShare = *given.TerminalShare
	}
	if given.BuildShare != nil {
		s.settings.BuildShare = *given.BuildShare
	}
	if given.SideWidth != nil {
		s.settings.SideWidth = *given.SideWidth
	}
	if given.FilesWidth != nil {
		s.settings.FilesWidth = *given.FilesWidth
	}
	s.settings.right()
	if err := s.kept.keepSettings(s.settings); err != nil {
		return nil, fmt.Errorf("It can't be remembered: %w.", err)
	}
	return nil, nil
}
