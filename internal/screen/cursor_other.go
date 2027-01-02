//go:build !linux && !darwin && !windows

package screen

import (
	"os"

	"github.com/splatlabsgames/splatscript/internal/engine"
)

// whereCursor can't tell here.
func whereCursor(*os.File) (cursor engine.Cursor, typed []byte, ok bool) {
	return cursor, nil, false
}
