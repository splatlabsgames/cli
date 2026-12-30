package window

import (
	"image"
	"unsafe"

	"golang.org/x/sys/windows"
)

// The system's own window on Windows is asked through user32, which every
// program with a window has. Every function here is for the window's thread.

// iconMost is how big an icon is at most, across and down: the most Windows
// takes as a PNG.
const iconMost = 256

var (
	user32        = windows.NewLazySystemDLL("user32.dll")
	isIconic      = user32.NewProc("IsIconic")
	isZoomed      = user32.NewProc("IsZoomed")
	showWindow    = user32.NewProc("ShowWindow")
	getWindowRect = user32.NewProc("GetWindowRect")
	setWindowPos  = user32.NewProc("SetWindowPos")
	sendMessage   = user32.NewProc("SendMessageW")
	createIcon    = user32.NewProc("CreateIconFromResourceEx")
	destroyIcon   = user32.NewProc("DestroyIcon")

	// iconNow is the icon the window has from a game, to let go of when it
	// gets another.
	iconNow uintptr
)

// What ShowWindow is asked for.
const (
	showMaximized = 3
	showMinimized = 6
	showRestored  = 9
)

func asks(ask *windows.LazyProc, handle unsafe.Pointer) bool {
	answer, _, _ := ask.Call(uintptr(handle))
	return answer != 0
}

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
	switch {
	case handle == nil:
		return ""
	case asks(isIconic, handle):
		return "minimized"
	case asks(isZoomed, handle):
		return "maximized"
	}
	return "normal"
}

// setState makes a window "normal", "minimized" or "maximized".
func setState(handle unsafe.Pointer, state string) {
	if handle == nil {
		return
	}
	show := func(how uintptr) { showWindow.Call(uintptr(handle), how) }
	switch state {
	case "minimized":
		show(showMinimized)
	case "maximized":
		show(showMaximized)
	default:
		show(showRestored)
		// A window that was minimized while it was maximized comes back
		// maximized, and is restored from that too.
		if asks(isZoomed, handle) {
			show(showRestored)
		}
	}
}

// spotOf says where a window's top left corner is on the screen. ok is false
// where the system doesn't say.
func spotOf(handle unsafe.Pointer) (x, y int, ok bool) {
	var edges struct{ left, top, right, bottom int32 }
	if handle == nil || asks(isIconic, handle) {
		return 0, 0, false
	}
	if got, _, _ := getWindowRect.Call(uintptr(handle), uintptr(unsafe.Pointer(&edges))); got == 0 {
		return 0, 0, false
	}
	return int(edges.left), int(edges.top), true
}

// moveTo puts a window's top left corner somewhere on the screen.
func moveTo(handle unsafe.Pointer, x, y int) {
	if handle == nil {
		return
	}
	// The same size, as far to the front, and no more the one in use.
	const sameSize, sameOrder, notActive = 0x0001, 0x0004, 0x0010
	setWindowPos.Call(uintptr(handle), 0, uintptr(x), uintptr(y), 0, 0, sameSize|sameOrder|notActive)
}

// setIcon gives a window its small picture.
func setIcon(handle unsafe.Pointer, icon *image.NRGBA) {
	file := encoded(icon)
	if handle == nil || len(file) == 0 {
		return
	}
	// Windows reads an icon from a PNG file as it is.
	const isIcon, version = 1, 0x00030000
	made, _, _ := createIcon.Call(uintptr(unsafe.Pointer(&file[0])), uintptr(len(file)), isIcon, version, 0, 0, 0)
	if made == 0 {
		return
	}
	// The small one is in the window's corner, and the big one where the
	// player changes windows.
	const setsIcon, small, big = 0x0080, 0, 1
	sendMessage.Call(uintptr(handle), setsIcon, small, made)
	sendMessage.Call(uintptr(handle), setsIcon, big, made)
	if iconNow != 0 {
		destroyIcon.Call(iconNow)
	}
	iconNow = made
}
