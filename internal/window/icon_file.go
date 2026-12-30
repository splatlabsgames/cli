//go:build !linux

package window

import (
	"bytes"
	"image"
	"image/png"
)

// encoded is a picture as a PNG file again.
func encoded(picture *image.NRGBA) []byte {
	var file bytes.Buffer
	if err := png.Encode(&file, picture); err != nil {
		return nil
	}
	return file.Bytes()
}
