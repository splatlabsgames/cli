// Package backend is Splat Studio: a desktop editor for kids who write games.
// It has all of it but the windows, which are the window package's, and the
// rules for a game's files, which are the files package's. The page it shows
// is made from the "studio" folder of this repo.
//
// The page is only shown things and asks for them (calls.go). A game is
// played by another process: this program again, as the splat command
// (child.go).
package backend

// Name is what people call it. It is written here and nowhere else.
const Name = "Splat Studio"

// ID is its name for the system.
const ID = "splat-studio"
