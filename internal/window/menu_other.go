//go:build !darwin

package window

// menus is for a system that always has a menu. This one doesn't, and all that
// a person needs is in the window.
func menus(func()) {}
