//go:build !linux

package window

import "github.com/crgimenes/glaze"

// passMenuKeys is for a web view that keeps the menu key from its page. Here
// the page hears of it.
func passMenuKeys(glaze.WebView) {}
