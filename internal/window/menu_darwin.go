package window

import "github.com/crgimenes/glaze/menu"

// menus gives the program the menu that a Mac always has at the top of the
// screen. Without its Edit menu, the keys for copy and paste don't reach a web
// view. It is for the first thread, before the windows run.
func menus(quit func()) {
	menu.Set([]menu.Item{
		{Title: "App", Submenu: []menu.Item{
			{Title: "Quit", Shortcut: "cmd+q", OnClick: quit},
		}},
		{Title: "Edit", Submenu: []menu.Item{
			{Title: "Undo", Shortcut: "cmd+z", Selector: "undo:"},
			{Title: "Redo", Shortcut: "cmd+shift+z", Selector: "redo:"},
			{Separator: true},
			{Title: "Cut", Shortcut: "cmd+x", Selector: "cut:"},
			{Title: "Copy", Shortcut: "cmd+c", Selector: "copy:"},
			{Title: "Paste", Shortcut: "cmd+v", Selector: "paste:"},
			{Title: "Select All", Shortcut: "cmd+a", Selector: "selectAll:"},
		}},
	}, menu.Options{})
}
