package window

import (
	"sync"
	"unsafe"

	"github.com/crgimenes/glaze"
	"github.com/ebitengine/purego"
)

// WebKit asks a hidden text box of GTK 4 what each key does. For the menu key
// and Shift+F10 that box opens a menu of its own, for its own hidden words,
// over whatever the page opens. The page can't stop it. So these keys are kept
// from WebKit, and the page hears of them another way.

// What GDK calls the two keys, and Shift.
const (
	keyMenu, keyF10 = 0xff67, 0xffc7
	shift           = 1 << 0
)

// phaseCapture is GTK's word for being asked before what is in the window.
const phaseCapture = 1

// menuKeys are the windows that have been asked for, by the number that GTK
// gives back with a key.
var menuKeys struct {
	lock  sync.Mutex
	views []glaze.WebView
}

// menuKey is what GTK calls for each key. One function serves every window.
// It says whether the key goes no further. It is made when it is first needed,
// which in splat is never.
var menuKey = sync.OnceValue(func() uintptr { return purego.NewCallback(onMenuKey) })

func onMenuKey(_ uintptr, key, _, held uint32, which uintptr) uintptr {
	if key != keyMenu && (key != keyF10 || held&shift == 0) {
		return 0
	}
	menuKeys.lock.Lock()
	view := menuKeys.views[which]
	menuKeys.lock.Unlock()
	view.Eval(`document.activeElement?.dispatchEvent(new KeyboardEvent("keydown", ` +
		`{ key: "ContextMenu", bubbles: true, cancelable: true }))`)
	return 1
}

// passMenuKeys has the page of a window hear of the menu key as any other key,
// with nothing else opened by it. GTK 3 has no such text box.
func passMenuKeys(view glaze.WebView) {
	gtk.once.Do(findGTK)
	var (
		newKeys  func() unsafe.Pointer
		setPhase func(controller unsafe.Pointer, phase int32)
		add      func(widget, controller unsafe.Pointer)
		connect  func(object unsafe.Pointer, signal string, does, data, free uintptr, flags int32) uint64
	)
	window := view.Window()
	if window == nil || !gtk.four ||
		!found(&newKeys, "gtk_event_controller_key_new") ||
		!found(&setPhase, "gtk_event_controller_set_propagation_phase") ||
		!found(&add, "gtk_widget_add_controller") || !found(&connect, "g_signal_connect_data") {
		return
	}
	menuKeys.lock.Lock()
	which := len(menuKeys.views)
	menuKeys.views = append(menuKeys.views, view)
	menuKeys.lock.Unlock()

	keys := newKeys()
	setPhase(keys, phaseCapture)
	connect(keys, "key-pressed", menuKey(), uintptr(which), 0, 0)
	// The window has it from here on, and frees it.
	add(window, keys)
}
