package window

import (
	"bytes"
	"net/url"
	"strings"
	"sync"
	"time"
	"unsafe"

	"github.com/crgimenes/glaze"
	"github.com/ebitengine/purego"
)

// WebKitGTK tells a page that something was dropped on it, but not which files:
// since 2.50.3 they are kept from every page, as one page could get at files
// that nobody had dropped (CVE-2025-13947). So the program asks GTK itself. It
// only listens, and says to GTK that it doesn't want what is dragged. So the
// page hears of it as ever.

// dropWait is how long the list of files may take to come.
const dropWait = 3 * time.Second

// mostDropped is far more than a list of files is.
const mostDropped = 1 << 20

// drops are the windows that files can be dropped on, by the number that GTK
// gives back.
var drops struct {
	lock sync.Mutex
	all  []*fileDrop
}

// fileDrop is what was last dragged over a window.
type fileDrop struct {
	// read is closed once files has it. Both are made anew for each drag.
	read  chan struct{}
	files *[]string
}

// gdkDrop are the functions for it. All of them are there, or ok isn't set.
var gdkDrop struct {
	once       sync.Once
	ok         bool
	newTarget  func(formats unsafe.Pointer, actions uint32) unsafe.Pointer
	add        func(widget, controller unsafe.Pointer)
	connect    func(object unsafe.Pointer, signal string, does, data, free uintptr, flags int32) uint64
	read       func(drop uintptr, kinds **byte, priority int32, cancel, does, data uintptr)
	readEnd    func(drop, result uintptr, kind, err unsafe.Pointer) uintptr
	newMemory  func() uintptr
	splice     func(to, from uintptr, flags uint32, priority int32, cancel, does, data uintptr)
	spliceEnd  func(to, result uintptr, err unsafe.Pointer) int
	memory     func(stream uintptr) unsafe.Pointer
	memorySize func(stream uintptr) uintptr
	unref      func(object uintptr)
	// These are what GTK calls.
	accept, opened, copied uintptr
}

func findDrop() {
	gtk.once.Do(findGTK)
	d := &gdkDrop
	d.ok = gtk.four &&
		found(&d.newTarget, "gtk_drop_target_async_new") &&
		found(&d.add, "gtk_widget_add_controller") &&
		found(&d.connect, "g_signal_connect_data") &&
		found(&d.read, "gdk_drop_read_async") &&
		found(&d.readEnd, "gdk_drop_read_finish") &&
		found(&d.newMemory, "g_memory_output_stream_new_resizable") &&
		found(&d.splice, "g_output_stream_splice_async") &&
		found(&d.spliceEnd, "g_output_stream_splice_finish") &&
		found(&d.memory, "g_memory_output_stream_get_data") &&
		found(&d.memorySize, "g_memory_output_stream_get_data_size") &&
		found(&d.unref, "g_object_unref")
	if d.ok {
		d.accept = purego.NewCallback(onDrag)
		d.opened = purego.NewCallback(onDragOpened)
		d.copied = purego.NewCallback(onDragCopied)
	}
}

// takeFiles has a window know which files are dropped on it. files gives
// those, and may be called once the page says that there was a drop.
func takeFiles(view glaze.WebView) (files func() []string) {
	gdkDrop.once.Do(findDrop)
	window := view.Window()
	if window == nil || !gdkDrop.ok {
		return func() []string { return nil }
	}
	drop := &fileDrop{}
	drops.lock.Lock()
	which := len(drops.all)
	drops.all = append(drops.all, drop)
	drops.lock.Unlock()

	target := gdkDrop.newTarget(nil, 0)
	gdkDrop.connect(target, "accept", gdkDrop.accept, uintptr(which), 0, 0)
	// The window has it from here on, and frees it.
	gdkDrop.add(window, target)
	return drop.take
}

// take gives the files once, and then they are forgotten.
func (d *fileDrop) take() []string {
	drops.lock.Lock()
	read, files := d.read, d.files
	d.read, d.files = nil, nil
	drops.lock.Unlock()
	if read == nil {
		return nil
	}
	select {
	case <-read:
		return *files
	case <-time.After(dropWait):
		return nil
	}
}

// reading is a list that is on its way, by the number that GTK gives back.
var reading struct {
	lock sync.Mutex
	next uintptr
	all  map[uintptr]func(list []byte)
}

// uriList is the kind of data that every file manager gives.
var uriList = []byte("text/uri-list\x00")

// onDrag is for something that is dragged into a window. 0 is that it isn't
// wanted.
func onDrag(_, drop, which uintptr) uintptr {
	read, files := make(chan struct{}), new([]string)
	drops.lock.Lock()
	drops.all[which].read, drops.all[which].files = read, files
	drops.lock.Unlock()

	reading.lock.Lock()
	if reading.all == nil {
		reading.all = map[uintptr]func([]byte){}
	}
	reading.next++
	number := reading.next
	reading.all[number] = func(list []byte) {
		*files = filesIn(list)
		close(read)
	}
	reading.lock.Unlock()
	kinds := [2]*byte{&uriList[0], nil}
	gdkDrop.read(drop, &kinds[0], 0, 0, gdkDrop.opened, number)
	return 0
}

// was ends the reading of a list.
func was(number uintptr, list []byte) {
	reading.lock.Lock()
	done := reading.all[number]
	delete(reading.all, number)
	reading.lock.Unlock()
	done(list)
}

// onDragOpened is for when the list can be read.
func onDragOpened(drop, result, number uintptr) uintptr {
	var kind unsafe.Pointer
	from := gdkDrop.readEnd(drop, result, unsafe.Pointer(&kind), nil)
	if from == 0 {
		was(number, nil)
		return 0
	}
	to := gdkDrop.newMemory()
	// 3: both are closed at the end.
	gdkDrop.splice(to, from, 3, 0, 0, gdkDrop.copied, number)
	gdkDrop.unref(from)
	return 0
}

// onDragCopied is for when all of the list is there.
func onDragCopied(to, result, number uintptr) uintptr {
	var list []byte
	if gdkDrop.spliceEnd(to, result, nil) > 0 {
		if size := gdkDrop.memorySize(to); size <= mostDropped {
			list = bytes.Clone(unsafe.Slice((*byte)(gdkDrop.memory(to)), size))
		}
	}
	gdkDrop.unref(to)
	was(number, list)
	return 0
}

// filesIn gives the files of this computer in a list of addresses.
func filesIn(list []byte) []string {
	var files []string
	for line := range strings.Lines(string(list)) {
		at, err := url.Parse(strings.TrimSpace(line))
		if err == nil && at.Scheme == "file" && (at.Host == "" || at.Host == "localhost") && at.Path != "" {
			files = append(files, at.Path)
		}
	}
	return files
}
