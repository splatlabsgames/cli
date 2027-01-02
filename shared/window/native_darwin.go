package window

import (
	"image"
	"math"
	"unsafe"

	"github.com/crgimenes/glaze"
	"github.com/ebitengine/purego/objc"
)

// The system's own window on a Mac is an NSWindow, which is asked in
// Objective-C's way. A Mac has no icon for a window: a game's icon is the
// one in the Dock. Every function here is for the window's thread.

// iconMost is how big an icon is at most, across and down.
const iconMost = 512

// How a Mac says where something is and how big. It measures up from the
// bottom of the screen, and a game down from the top.
type (
	spot struct{ x, y float64 }
	rect struct {
		at         spot
		wide, high float64
	}
)

func named(name string) objc.SEL { return objc.RegisterName(name) }

// nobody is the sender of what no button sent.
const nobody = objc.ID(0)

// dress is for a system where a window has to draw its own top to have an
// icon there. This one's windows have the system's top.
func dress(unsafe.Pointer) {}

// above is how much taller a window is than what it shows, by a top of its
// own.
func above(unsafe.Pointer) int { return 0 }

// known is for a system where the desktop asks a window what it is called.
// This one doesn't.
func known(string) {}

// stateOf says how a window is: "normal", "minimized" or "maximized", or ""
// when the system doesn't say.
func stateOf(handle unsafe.Pointer) string {
	window := objc.ID(handle)
	switch {
	case window == 0:
		return ""
	case objc.Send[bool](window, named("isMiniaturized")):
		return "minimized"
	case objc.Send[bool](window, named("isZoomed")):
		return "maximized"
	}
	return "normal"
}

// setState makes a window "normal", "minimized" or "maximized".
func setState(handle unsafe.Pointer, state string) {
	window := objc.ID(handle)
	if window == 0 {
		return
	}
	minimized := objc.Send[bool](window, named("isMiniaturized"))
	if state == "minimized" {
		if !minimized {
			window.Send(named("miniaturize:"), nobody)
		}
		return
	}
	if minimized {
		window.Send(named("deminiaturize:"), nobody)
	}
	// Zooming is both ways: it makes a window fill the screen, and puts one
	// that does back.
	if objc.Send[bool](window, named("isZoomed")) != (state == "maximized") {
		window.Send(named("zoom:"), nobody)
	}
}

// screenHigh is how tall the first screen is, which every place is measured
// from the bottom of.
func screenHigh() (high float64, ok bool) {
	screens := objc.ID(objc.GetClass("NSScreen")).Send(named("screens"))
	if screens == 0 || objc.Send[int](screens, named("count")) < 1 {
		return 0, false
	}
	first := screens.Send(named("objectAtIndex:"), 0)
	return objc.Send[rect](first, named("frame")).high, true
}

// spotOf says where a window's top left corner is on the screen. ok is false
// where the system doesn't say.
func spotOf(handle unsafe.Pointer) (x, y int, ok bool) {
	window := objc.ID(handle)
	high, ok := screenHigh()
	if window == 0 || !ok {
		return 0, 0, false
	}
	frame := objc.Send[rect](window, named("frame"))
	return int(math.Round(frame.at.x)), int(math.Round(high - frame.at.y - frame.high)), true
}

// moveTo puts a window's top left corner somewhere on the screen.
func moveTo(handle unsafe.Pointer, x, y int) {
	window := objc.ID(handle)
	high, ok := screenHigh()
	if window == 0 || !ok {
		return
	}
	window.Send(named("setFrameTopLeftPoint:"), spot{float64(x), high - float64(y)})
}

// setIcon gives the game its small picture, in the Dock.
func setIcon(_ unsafe.Pointer, icon *image.NRGBA) {
	if file := encoded(icon); len(file) > 0 {
		_ = glaze.SetAppIcon(file)
	}
}
