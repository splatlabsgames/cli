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

func TestActionAfter(t *testing.T) {
	const copied, moved, linked, asked = 1, 2, 4, 8
	for _, one := range []uint32{0, copied, moved, linked, asked} {
		if !isOneAction(one) {
			t.Errorf("%d is one action", one)
		}
	}
	for actions, want := range map[uint32]uint32{
		copied | moved | linked:         copied,
		copied | moved | linked | asked: copied,
		moved | linked:                  linked,
		moved | asked:                   0,
	} {
		if isOneAction(actions) {
			t.Errorf("%d is more than one action", actions)
		}
		if got := actionAfter(actions); got != want {
			t.Errorf("after %d it gave %d, and not %d", actions, got, want)
		}
	}
}
