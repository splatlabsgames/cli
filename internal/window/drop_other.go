//go:build !linux

package window

import "github.com/crgimenes/glaze"

// takeFiles is only needed on Linux: elsewhere the page gets the files itself.
func takeFiles(glaze.WebView) (files func() []string) { return func() []string { return nil } }
