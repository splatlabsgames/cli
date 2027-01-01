package window

import (
	"slices"
	"testing"
	"time"
)

func TestFilesIn(t *testing.T) {
	list := "# a remark\r\nfile:///home/kid/My%20Hero.addon\r\nhttps://example.com/a.addon\r\nfile://localhost/a\nfile://elsewhere/b\r\n\r\nno\r\nfile:///%zz\r\nfile:///100%25"
	if got, want := filesIn([]byte(list)), []string{"/home/kid/My Hero.addon", "/a", "/100%"}; !slices.Equal(got, want) {
		t.Errorf("it gave %q, and not %q", got, want)
	}
	if got := filesIn(nil); got != nil {
		t.Errorf("nothing gave %q", got)
	}
}

func TestDroppedOnce(t *testing.T) {
	d := &fileDrop{}
	if got := d.take(); got != nil {
		t.Errorf("with no drop it gave %q", got)
	}
	d.read, d.files = make(chan struct{}), &[]string{}
	read, files := d.read, d.files
	// The page may be told before the list is there.
	time.AfterFunc(20*time.Millisecond, func() { *files = []string{"/a"}; close(read) })
	if got := d.take(); !slices.Equal(got, []string{"/a"}) {
		t.Errorf("it gave %q", got)
	}
	if got := d.take(); got != nil {
		t.Errorf("the second time it gave %q", got)
	}
}
