package window

import (
	"bytes"
	"errors"
	"image"
	"image/draw"
	"image/png"
)

// mostPicture is the most dots a picture can have across or down. More would
// take a long time to read, and no icon is that big.
const mostPicture = 2048

// picture reads a PNG file and gives its picture no more than most dots
// across or down, in the same shape. The error is why it can't, in words for
// the player.
func picture(file []byte, most int) (*image.NRGBA, error) {
	about, err := png.DecodeConfig(bytes.NewReader(file))
	if err != nil {
		return nil, errors.New("it isn't a PNG picture")
	}
	if about.Width > mostPicture || about.Height > mostPicture {
		return nil, errors.New("it is too big: a picture can be 2048 dots across and down")
	}
	read, err := png.Decode(bytes.NewReader(file))
	if err != nil {
		return nil, errors.New("it isn't a PNG picture")
	}
	whole := image.NewNRGBA(image.Rect(0, 0, about.Width, about.Height))
	draw.Draw(whole, whole.Bounds(), read, read.Bounds().Min, draw.Src)
	return shrunk(whole, most), nil
}

// shrunk is a picture made no more than most dots across or down. Each dot
// of it is all the dots it stands for, mixed.
func shrunk(from *image.NRGBA, most int) *image.NRGBA {
	wide, high := from.Rect.Dx(), from.Rect.Dy()
	if wide <= most && high <= most {
		return from
	}
	across, down := most, most
	if wide > high {
		down = max(1, high*most/wide)
	} else {
		across = max(1, wide*most/high)
	}
	to := image.NewNRGBA(image.Rect(0, 0, across, down))
	for y := range down {
		top, bottom := y*high/down, max((y+1)*high/down, y*high/down+1)
		for x := range across {
			left, right := x*wide/across, max((x+1)*wide/across, x*wide/across+1)
			// A dot that can be seen through counts for less of the color.
			var red, green, blue, solid, count uint64
			for fromY := top; fromY < bottom; fromY++ {
				for fromX := left; fromX < right; fromX++ {
					dot := from.Pix[from.PixOffset(fromX, fromY):]
					alpha := uint64(dot[3])
					red += uint64(dot[0]) * alpha
					green += uint64(dot[1]) * alpha
					blue += uint64(dot[2]) * alpha
					solid += alpha
					count++
				}
			}
			if solid == 0 {
				continue
			}
			dot := to.Pix[to.PixOffset(x, y):]
			dot[0], dot[1], dot[2] = uint8(red/solid), uint8(green/solid), uint8(blue/solid)
			dot[3] = uint8(solid / count)
		}
	}
	return to
}
