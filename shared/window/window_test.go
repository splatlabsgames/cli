package window

import (
	"bytes"
	"errors"
	"image"
	"image/color"
	"image/png"
	"strings"
	"testing"
)

// A big picture is made an icon's size, in its own shape, and what isn't a
// picture is said to be none.
func TestPicture(t *testing.T) {
	big := image.NewNRGBA(image.Rect(0, 0, 400, 200))
	for at := 0; at < len(big.Pix); at += 4 {
		// Red at the left, and see-through blue at the right.
		if at/4%400 < 200 {
			big.Pix[at], big.Pix[at+3] = 255, 255
		} else {
			big.Pix[at+2] = 255
		}
	}
	var file bytes.Buffer
	if err := png.Encode(&file, big); err != nil {
		t.Fatal(err)
	}
	icon, err := picture(file.Bytes(), 100)
	if err != nil {
		t.Fatal(err)
	}
	if icon.Rect.Dx() != 100 || icon.Rect.Dy() != 50 {
		t.Fatalf("it is %d by %d, not 100 by 50", icon.Rect.Dx(), icon.Rect.Dy())
	}
	if left := icon.NRGBAAt(10, 10); left != (color.NRGBA{R: 255, A: 255}) {
		t.Errorf("the left is %v", left)
	}
	if right := icon.NRGBAAt(90, 10); right.A != 0 {
		t.Errorf("the right is %v", right)
	}
	small, err := picture(file.Bytes(), 512)
	if err != nil || small.Rect.Dx() != 400 || small.Rect.Dy() != 200 {
		t.Errorf("a small one: %v, %v", small.Rect, err)
	}
	for name, not := range map[string][]byte{
		"nothing": nil,
		"words":   []byte("a picture"),
		"half":    file.Bytes()[:40],
	} {
		if _, err := picture(not, 100); err == nil {
			t.Errorf("%s is a picture", name)
		}
	}
	huge := image.NewNRGBA(image.Rect(0, 0, mostPicture+1, 1))
	file.Reset()
	if err := png.Encode(&file, huge); err != nil {
		t.Fatal(err)
	}
	if _, err := picture(file.Bytes(), 100); err == nil || !strings.Contains(err.Error(), "too big") {
		t.Errorf("a huge one: %v", err)
	}
}

// The page asks nothing of a network, and runs nothing that it is sent.
func TestPageKeepsToItself(t *testing.T) {
	if !strings.Contains(page, `default-src 'none'`) {
		t.Error("the page may fetch")
	}
	// A picture is only ever one that the command gave the page whole.
	if !strings.Contains(page, `img-src data:"`) && !strings.Contains(page, `img-src data:;`) {
		t.Error("the page may get a picture from somewhere")
	}
	for _, risky := range []string{"eval(", "innerHTML", "new Function", "fetch(", "http:", "https:", "file:", "app:"} {
		if strings.Contains(page, risky) {
			t.Errorf("the page has %q in it", risky)
		}
	}
}

func TestWhy(t *testing.T) {
	why := Why(errors.New("no display"))
	if !strings.Contains(why, "no display") || !strings.HasSuffix(why, "add --no-window.") {
		t.Errorf("got %q", why)
	}
}
