package window

import (
	"image"
	"sync"
	"unsafe"

	"github.com/ebitengine/purego"
)

// The system's own window on Linux is GTK's, which the web view has loaded:
// GTK 4, or GTK 3 where that is what the web view found. GTK says how a
// window is and changes it. Where a window is, it leaves to the display: X11
// lets a program say, through Xlib, and Wayland doesn't let any program. So
// under Wayland a window stays where the player has it, and its place isn't
// known.
//
// A window's icon is in three places. At the top of the window, GTK 4 draws
// it: see bar. For a dock, X11 keeps it with the window, and a desktop that
// doesn't look there finds it in the game's launcher file, which the files
// package writes.
//
// Every function here is for the window's thread.

// iconMost is how big an icon is at most, across and down. X11 takes it in
// one message, and a bigger one wouldn't fit.
const iconMost = 128

// What GDK calls a window that is minimized and one that is maximized, in
// GTK 4 (GdkToplevelState) and in GTK 3 (GdkWindowState).
const (
	minimized4, maximized4 = 1 << 0, 1 << 1
	minimized3, maximized3 = 1 << 1, 1 << 2
)

// gtk is what is asked of GTK, found once. ok: all of it is there.
var gtk struct {
	once sync.Once
	ok   bool
	// four: it is GTK 4.
	four bool

	// surface is a window's GdkSurface (GTK 4) or GdkWindow (GTK 3): nil
	// until the window shows.
	surface    func(window unsafe.Pointer) unsafe.Pointer
	display    func(surface unsafe.Pointer) unsafe.Pointer
	state      func(surface unsafe.Pointer) uint32
	minimize   func(window unsafe.Pointer)
	unminimize func(window unsafe.Pointer)
	maximize   func(window unsafe.Pointer)
	unmaximize func(window unsafe.Pointer)
	present    func(window unsafe.Pointer)
	// presentAt is present with the time it was asked for, where GTK has it.
	presentAt func(window unsafe.Pointer, time uint32)
	// typeName is the name of what something is: "GdkX11Display".
	typeName func(instance unsafe.Pointer) string
}

// x11 is what is asked of the display, where it is X11. ok: it is there.
var x11 struct {
	once sync.Once
	ok   bool

	// From GDK: the display's and the window's own names in X11.
	xDisplay func(display unsafe.Pointer) unsafe.Pointer
	xWindow  func(surface unsafe.Pointer) uintptr

	root      func(display unsafe.Pointer) uintptr
	atom      func(display unsafe.Pointer, name string, onlyThere int32) uintptr
	move      func(display unsafe.Pointer, window uintptr, x, y int32) int32
	translate func(display unsafe.Pointer, from, to uintptr, x, y int32, toX, toY *int32, child *uintptr) int32
	property  func(display unsafe.Pointer, window, property uintptr, from, most int, remove int32, kind uintptr,
		isKind *uintptr, isFormat *int32, count, left *uint, data *unsafe.Pointer) int32
	change func(display unsafe.Pointer, window, property, kind uintptr, format, how int32, data unsafe.Pointer, count int32) int32
	free   func(data unsafe.Pointer) int32
	flush  func(display unsafe.Pointer) int32
	// now is the display's clock, where GDK reads it.
	now func(surface unsafe.Pointer) uint32
}

// bar is the top of the window, where its title is, and what is asked of GTK
// to make one. GNOME draws no icon at the top of a window, and a window is
// the only one that can: so a game's window has a top of its own, which GTK
// draws as the desktop draws the others, with the icon at its left. Only
// GTK 4 is asked. ok: all of it is there.
var bar struct {
	once sync.Once
	ok   bool

	// The window's own, once it is dressed: its top, and the icon there.
	top, icon unsafe.Pointer

	newBar      func() unsafe.Pointer
	packStart   func(bar, child unsafe.Pointer)
	setTitlebar func(window, bar unsafe.Pointer)
	addClass    func(widget unsafe.Pointer, class string)
	setVisible  func(widget unsafe.Pointer, visible bool)
	setMargin   func(widget unsafe.Pointer, margin int32)
	measure     func(widget unsafe.Pointer, way, across int32, least, usual, leastBase, usualBase *int32)
	newImage    func() unsafe.Pointer
	setSize     func(image unsafe.Pointer, dots int32)
	setPicture  func(image, picture unsafe.Pointer)
	newBytes    func(data unsafe.Pointer, size uintptr) unsafe.Pointer
	freeBytes   func(bytes unsafe.Pointer)
	newTexture  func(wide, high, format int32, bytes unsafe.Pointer, stride uintptr) unsafe.Pointer
	free        func(object unsafe.Pointer)
}

func findBar() {
	gtk.once.Do(findGTK)
	bar.ok = gtk.ok && gtk.four
	for into, name := range map[any]string{
		&bar.newBar: "gtk_header_bar_new", &bar.packStart: "gtk_header_bar_pack_start",
		&bar.setTitlebar: "gtk_window_set_titlebar", &bar.addClass: "gtk_widget_add_css_class",
		&bar.setVisible: "gtk_widget_set_visible", &bar.setMargin: "gtk_widget_set_margin_start",
		&bar.measure:  "gtk_widget_measure",
		&bar.newImage: "gtk_image_new", &bar.setSize: "gtk_image_set_pixel_size",
		&bar.setPicture: "gtk_image_set_from_paintable",
		&bar.newBytes:   "g_bytes_new", &bar.freeBytes: "g_bytes_unref",
		&bar.newTexture: "gdk_memory_texture_new", &bar.free: "g_object_unref",
	} {
		bar.ok = bar.ok && found(into, name)
	}
}

// iconShown is how big the icon is at the top of the window, across and down.
const iconShown = 16

// dress gives a window its top, before it first shows: a window that shows
// can't change whose top it has. The icon's place is there from the start,
// with nothing in it.
func dress(handle unsafe.Pointer) {
	bar.once.Do(findBar)
	if !bar.ok || handle == nil {
		return
	}
	top, icon := bar.newBar(), bar.newImage()
	if top == nil || icon == nil {
		return
	}
	// This is what GTK calls the top it makes itself, where the desktop
	// draws none: as small as the other windows' tops.
	bar.addClass(top, "default-decoration")
	bar.setSize(icon, iconShown)
	bar.setMargin(icon, 4)
	bar.setVisible(icon, false)
	bar.packStart(top, icon)
	bar.setTitlebar(handle, top)
	bar.top, bar.icon = top, icon
}

// above is how much taller a window is than what it shows, by a top of its
// own: GTK counts that in the window's size.
func above(unsafe.Pointer) int {
	if bar.top == nil {
		return 0
	}
	const down = 1
	var least, usual int32
	bar.measure(bar.top, down, -1, &least, &usual, nil, nil)
	return int(usual)
}

// found gives a function the web view's libraries have, by its name in C.
func found(into any, name string) bool {
	at, err := purego.Dlsym(purego.RTLD_DEFAULT, name)
	if err != nil || at == 0 {
		return false
	}
	purego.RegisterFunc(into, at)
	return true
}

func findGTK() {
	// Only GTK 4 has a function by this name.
	if at, err := purego.Dlsym(purego.RTLD_DEFAULT, "gtk_window_minimize"); err == nil && at != 0 {
		gtk.four = true
	}
	names := map[any]string{
		&gtk.surface: "gtk_widget_get_window", &gtk.display: "gdk_window_get_display",
		&gtk.state:    "gdk_window_get_state",
		&gtk.minimize: "gtk_window_iconify", &gtk.unminimize: "gtk_window_deiconify",
	}
	if gtk.four {
		names = map[any]string{
			&gtk.surface: "gtk_native_get_surface", &gtk.display: "gdk_surface_get_display",
			&gtk.state:    "gdk_toplevel_get_state",
			&gtk.minimize: "gtk_window_minimize", &gtk.unminimize: "gtk_window_unminimize",
		}
	}
	names[&gtk.maximize], names[&gtk.unmaximize] = "gtk_window_maximize", "gtk_window_unmaximize"
	names[&gtk.present], names[&gtk.typeName] = "gtk_window_present", "g_type_name_from_instance"
	gtk.ok = true
	for into, name := range names {
		gtk.ok = found(into, name) && gtk.ok
	}
	found(&gtk.presentAt, "gtk_window_present_with_time")
}

func findX11() {
	// GDK only has these where it was made for X11, and then Xlib is loaded.
	names := map[any]string{&x11.xDisplay: "gdk_x11_display_get_xdisplay", &x11.xWindow: "gdk_x11_window_get_xid"}
	if gtk.four {
		names[&x11.xWindow] = "gdk_x11_surface_get_xid"
	}
	for into, name := range map[any]string{
		&x11.root: "XDefaultRootWindow", &x11.atom: "XInternAtom", &x11.move: "XMoveWindow",
		&x11.translate: "XTranslateCoordinates", &x11.property: "XGetWindowProperty",
		&x11.change: "XChangeProperty", &x11.free: "XFree", &x11.flush: "XFlush",
	} {
		names[into] = name
	}
	x11.ok = true
	for into, name := range names {
		x11.ok = found(into, name) && x11.ok
	}
	found(&x11.now, "gdk_x11_get_server_time")
}

// known gives the program's windows the name the desktop knows them by: the
// one in WM_CLASS under X11, and the app id under Wayland. A desktop finds a
// window's launcher file by it, and its icon there. GTK takes it from the
// program's name when it starts, so this is for before there is a web view.
func known(class string) {
	glib, err := purego.Dlopen("libglib-2.0.so.0", purego.RTLD_NOW|purego.RTLD_GLOBAL)
	if err != nil {
		return
	}
	at, err := purego.Dlsym(glib, "g_set_prgname")
	if err != nil || at == 0 {
		return
	}
	var name func(string)
	purego.RegisterFunc(&name, at)
	name(class)
}

// surfaceOf is a window's surface, when GTK can be asked and it shows.
func surfaceOf(handle unsafe.Pointer) unsafe.Pointer {
	gtk.once.Do(findGTK)
	if !gtk.ok || handle == nil {
		return nil
	}
	return gtk.surface(handle)
}

// stateOf says how a window is: "normal", "minimized" or "maximized", or ""
// when the system doesn't say.
func stateOf(handle unsafe.Pointer) string {
	surface := surfaceOf(handle)
	if surface == nil {
		return ""
	}
	is := gtk.state(surface)
	minimized, maximized := uint32(minimized3), uint32(maximized3)
	if gtk.four {
		minimized, maximized = minimized4, maximized4
	}
	switch {
	case is&minimized != 0:
		return "minimized"
	case is&maximized != 0:
		return "maximized"
	}
	return "normal"
}

// setState makes a window "normal", "minimized" or "maximized".
func setState(handle unsafe.Pointer, state string) {
	if surfaceOf(handle) == nil {
		return
	}
	was := stateOf(handle)
	if state == "minimized" {
		gtk.minimize(handle)
		return
	}
	if state == "maximized" {
		gtk.maximize(handle)
	} else {
		gtk.unmaximize(handle)
	}
	if was == "minimized" {
		// Some desktops only bring a window back when it asks to be in front.
		gtk.unminimize(handle)
		front(handle)
	}
}

// front asks for a window to be in front. A desktop won't put a window over
// the one the player is using for a request older than what the player last
// did, and GTK's own is as old as the last key or click in this window. So
// under X11 the request has the time it is now.
func front(handle unsafe.Pointer) {
	if _, _, ok := onX11(handle); ok && x11.now != nil && gtk.presentAt != nil {
		gtk.presentAt(handle, x11.now(surfaceOf(handle)))
		return
	}
	gtk.present(handle)
}

// onX11 gives a window's display and its name there, where that is X11.
func onX11(handle unsafe.Pointer) (display unsafe.Pointer, window uintptr, ok bool) {
	surface := surfaceOf(handle)
	if surface == nil {
		return nil, 0, false
	}
	shown := gtk.display(surface)
	if shown == nil || gtk.typeName(shown) != "GdkX11Display" {
		return nil, 0, false
	}
	x11.once.Do(findX11)
	if !x11.ok {
		return nil, 0, false
	}
	display, window = x11.xDisplay(shown), x11.xWindow(surface)
	return display, window, display != nil && window != 0
}

// cardinal is the kind of an X11 property that holds whole numbers.
const cardinal = 6

// edges is how much a window has around it at the left and the top: what
// the window manager put there ("_NET_FRAME_EXTENTS"), or the shadow GTK
// draws itself ("_GTK_FRAME_EXTENTS"). Without the property it is nothing.
func edges(display unsafe.Pointer, window uintptr, name string) (left, top int) {
	var (
		kind        uintptr
		format      int32
		count, more uint
		data        unsafe.Pointer
	)
	property := x11.atom(display, name, 1)
	if property == 0 || x11.property(display, window, property, 0, 4, 0, cardinal, &kind, &format, &count, &more, &data) != 0 || data == nil {
		return 0, 0
	}
	defer x11.free(data)
	if kind != cardinal || format != 32 || count != 4 {
		return 0, 0
	}
	// Left, right, top and bottom, each as long as C's long.
	sides := (*[4]int)(data)
	return sides[0], sides[2]
}

// spotOf says where a window's top left corner is on the screen: the corner
// of all the player sees of it, its edge too. ok is false where the system
// doesn't say.
func spotOf(handle unsafe.Pointer) (x, y int, ok bool) {
	display, window, ok := onX11(handle)
	if !ok {
		return 0, 0, false
	}
	var (
		insideX, insideY int32
		child            uintptr
	)
	if x11.translate(display, window, x11.root(display), 0, 0, &insideX, &insideY, &child) == 0 {
		return 0, 0, false
	}
	left, top := edges(display, window, "_NET_FRAME_EXTENTS")
	shadowLeft, shadowTop := edges(display, window, "_GTK_FRAME_EXTENTS")
	return int(insideX) - left + shadowLeft, int(insideY) - top + shadowTop, true
}

// moveTo puts a window's top left corner somewhere on the screen, where the
// system lets a program.
func moveTo(handle unsafe.Pointer, x, y int) {
	display, window, ok := onX11(handle)
	if !ok {
		return
	}
	shadowLeft, shadowTop := edges(display, window, "_GTK_FRAME_EXTENTS")
	x11.move(display, window, int32(x-shadowLeft), int32(y-shadowTop))
	x11.flush(display)
}

// setIcon gives a window its small picture, where the system has one for a
// window.
func setIcon(handle unsafe.Pointer, icon *image.NRGBA) {
	topIcon(icon)
	display, window, ok := onX11(handle)
	if !ok {
		return
	}
	property := x11.atom(display, "_NET_WM_ICON", 0)
	if property == 0 {
		return
	}
	// How wide and how tall, then every dot as one number, each in a long.
	wide, high := icon.Rect.Dx(), icon.Rect.Dy()
	data := make([]uint, 0, 2+wide*high)
	data = append(data, uint(wide), uint(high))
	for at := 0; at < len(icon.Pix); at += 4 {
		dot := icon.Pix[at : at+4 : at+4]
		data = append(data, uint(dot[3])<<24|uint(dot[0])<<16|uint(dot[1])<<8|uint(dot[2]))
	}
	const replace = 0
	x11.change(display, window, property, cardinal, 32, replace, unsafe.Pointer(&data[0]), int32(len(data)))
	x11.flush(display)
}

// topIcon shows the icon at the top of the window, where the window has a
// top of its own.
func topIcon(icon *image.NRGBA) {
	if bar.icon == nil || len(icon.Pix) == 0 {
		return
	}
	// Red, green, blue and how solid, a byte each: GDK_MEMORY_R8G8B8A8.
	const format = 5
	bytes := bar.newBytes(unsafe.Pointer(&icon.Pix[0]), uintptr(len(icon.Pix)))
	if bytes == nil {
		return
	}
	defer bar.freeBytes(bytes)
	picture := bar.newTexture(int32(icon.Rect.Dx()), int32(icon.Rect.Dy()), format, bytes, uintptr(icon.Stride))
	if picture == nil {
		return
	}
	defer bar.free(picture)
	bar.setPicture(bar.icon, picture)
	bar.setVisible(bar.icon, true)
}
