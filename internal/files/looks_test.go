package files

import (
	"reflect"
	"strings"
	"testing"
)

func TestLooks(t *testing.T) {
	named := func(json string) string { return string(packed(t, [2]string{manifest, json})) }
	game := opened(t, map[string]string{
		"levels/yard/level.json":        "\uFEFF{\r\n}",
		"levels/yard/level.splatscript": "",
		"levels/yard/other.json":        "no",
		"levels/shed/level.splatscript": "",
		"levels/.git/level.json":        "hidden",
		"levels/level.json":             "not in a level",
		"addons/hammer.addon":           named("\uFEFFhammer"),
		"addons/in/Deep.ADDON":          string(packed(t, [2]string{"Deep/addon.json", "deep"}, [2]string{"Deep/a.png", "A"})),
		"levels/yard/gnome.addon":       named("gnome"),
		"top.addon":                     named("top"),
		"addons/.importing-1.addon":     named("hidden"),
		".save/old.addon":               named("hidden"),
		// An addon is a file, and never a folder.
		"addons/old/addon.json":     "a folder",
		"addons/old.addon/a.addon":  named("in a folder"),
		"images/tree.png":           "",
		"images/Photo.JPG":          "",
		"images/far.webp":           "",
		"images/notes.txt":          "",
		"images/moving.gif":         "",
		"images/.importing-1":       "",
		"images/in/deep.png":        "",
		"tree.png":                  "",
		"levels/yard/gnome.png":     "",
		"levels/yard/gnome.png.txt": "",
		".save/old.png":             "",
		"images/CON.png":            "not a name for every system",
	})
	looks, err := game.Looks()
	if err != nil {
		t.Fatal(err)
	}
	if want := (Looks{
		Maps: map[string]string{"levels/yard": "{\n}"},
		Addons: map[string]string{
			"addons/hammer.addon": "hammer", "addons/in/Deep.ADDON": "deep", "levels/yard/gnome.addon": "gnome", "top.addon": "top",
			"addons/old.addon/a.addon": "in a folder",
		},
		Broken: map[string]string{},
		Images: []string{"images/Photo.JPG", "images/far.webp", "images/in/deep.png", "images/tree.png", "levels/yard/gnome.png", "tree.png"},
	}); !reflect.DeepEqual(looks, want) {
		t.Errorf("got %q, not %q", looks, want)
	}
	// A game with none of it has nothing to say of them.
	looks, err = opened(t, map[string]string{}).Looks()
	if len(looks.Maps)+len(looks.Addons)+len(looks.Broken)+len(looks.Images) != 0 || err != nil {
		t.Errorf("got %q, %v", looks, err)
	}
}

// An addon that can't be read stops nothing: the game may not use it.
func TestLooksBroken(t *testing.T) {
	json := [2]string{manifest, "{}"}
	wanted := map[string]string{
		"addons/big.addon":   "too big",
		"addons/empty.addon": "can't be opened",
		"addons/none.addon":  "has no addon.json",
		"addons/words.addon": "isn't plain text",
		"addons/deep.addon":  "not in folders",
		"addons/out.addon":   "not in folders",
		"addons/link.addon":  "is a link",
		"addons/far.addon":   "is a link",
	}
	game := opened(t, map[string]string{
		"addons/good.addon":  addonOf(t),
		"addons/big.addon":   string(packed(t, [2]string{manifest, strings.Repeat(" ", mostManifest+1)})),
		"addons/empty.addon": "",
		"addons/none.addon":  string(packed(t, [2]string{"a.png", "A"})),
		"addons/words.addon": string(packed(t, [2]string{manifest, "\xff"})),
		"addons/deep.addon":  string(packed(t, json, [2]string{"a/b.png", ""})),
		"addons/out.addon":   string(packed(t, json, [2]string{"../b.png", ""})),
		"../outside.addon":   addonOf(t),
	})
	link(t, game, "good.addon", "addons/link.addon")
	link(t, game, "../../outside.addon", "addons/far.addon")
	looks, err := game.Looks()
	if err != nil {
		t.Fatal(err)
	}
	if len(looks.Addons) != 1 || looks.Addons["addons/good.addon"] != "{}" || len(looks.Broken) != len(wanted) {
		t.Errorf("got %q", looks)
	}
	for name, why := range wanted {
		if got := looks.Broken[name]; !strings.Contains(got, why) || !strings.HasSuffix(got, ".") {
			t.Errorf("%s: %q, and not that it %s", name, got, why)
		}
	}
}

func TestLooksThatCantBe(t *testing.T) {
	for name, test := range map[string]struct {
		all  map[string]string
		want string
	}{
		"a big level": {map[string]string{"levels/a/level.json": strings.Repeat("a", mostBytes+1)}, "too big"},
		"not text":    {map[string]string{"levels/a/level.json": "\x00"}, "isn't plain text"},
		"a folder":    {map[string]string{"levels/a/level.json/b": ""}, "isn't a file"},
	} {
		if _, err := opened(t, test.all).Looks(); err == nil || !strings.Contains(err.Error(), test.want) {
			t.Errorf("%s gave %v", name, err)
		}
	}
	game := opened(t, map[string]string{"../outside.json": "{}", "levels/first/a.txt": ""})
	link(t, game, "../../../outside.json", "levels/first/level.json")
	if _, err := game.Looks(); err == nil || !strings.Contains(err.Error(), "is a link") {
		t.Errorf("a link gave %v", err)
	}
	// A folder that is a link isn't a level, and isn't looked in for addons.
	game = opened(t, map[string]string{"../elsewhere/level.json": "{}", "../elsewhere/hammer.addon": addonOf(t), "levels/first/a.txt": ""})
	link(t, game, "../../elsewhere", "levels/second")
	link(t, game, "../elsewhere", "addons")
	if looks, err := game.Looks(); len(looks.Maps)+len(looks.Addons)+len(looks.Broken) != 0 || err != nil {
		t.Errorf("got %q, %v", looks, err)
	}
	// Neither is a picture that is a link, or any in an images that is one.
	game = opened(t, map[string]string{"../elsewhere/tree.png": "", "images/own.png": ""})
	link(t, game, "../../elsewhere/tree.png", "images/tree.png")
	if looks, err := game.Looks(); !reflect.DeepEqual(looks.Images, []string{"images/own.png"}) || err != nil {
		t.Errorf("got the images %q, %v", looks.Images, err)
	}
	game = opened(t, map[string]string{"../elsewhere/tree.png": "", "levels/first/a.txt": ""})
	link(t, game, "../elsewhere", "images")
	if looks, err := game.Looks(); looks.Images != nil || err != nil {
		t.Errorf("got the images %q, %v", looks.Images, err)
	}
}

func TestDrawn(t *testing.T) {
	file := string(png) + "the rest of a picture"
	webp := "RIFF\x10\x00\x00\x00WEBPVP8 "
	game := opened(t, map[string]string{
		"addons/hammer.addon": string(packed(t,
			[2]string{"Hammer/addon.json", "{}"},
			[2]string{"Hammer/swing.png", file},
			[2]string{"Hammer/walk.webp", webp},
			// What a file is called doesn't say what it is.
			[2]string{"Hammer/named.gif", file},
			[2]string{"Hammer/words.png", "not a picture"},
			[2]string{"Hammer/big.png", string(png) + strings.Repeat("a", mostAddonFile)},
		)),
		"den/gnome.addon":          addonOf(t, [2]string{"a.png", file}),
		"addons/broken.addon":      "not a zip",
		"addons/.hidden.addon":     addonOf(t, [2]string{"swing.png", file}),
		"addons/old/swing.png":     file,
		"addons/f.addon/swing.png": file,
		"addons/swing.png":         file,
		"icons/game.png":           file,
		"../outside.png":           file,
		"../outside.addon":         addonOf(t, [2]string{"swing.png", file}),
		// The game's own pictures.
		"images/tree.png":    file,
		"images/photo.jpg":   "\xff\xd8\xff\xe0 and the rest",
		"images/words.png":   "not a picture",
		"images/in/deep.png": file,
		"images/.hidden.png": file,
		"levels/den/a.webp":  webp,
		"levels/den/a.txt":   file,
	})
	wanted := map[string]string{
		"addons/hammer.addon/none.png":         "no such file",
		"addons/hammer.addon/words.png":        "isn't a PNG, a JPEG or a WebP",
		"addons/hammer.addon/addon.json":       "isn't a PNG, a JPEG or a WebP",
		"addons/hammer.addon/big.png":          "too big",
		"addons/hammer.addon/Swing.png":        "isn't a folder",
		"addons/hammer.addon/deep/swing.png":   "isn't a folder",
		"addons/hammer.addon/../swing.png":     "isn't a picture of the game's",
		"den/gnome.addon/../x":                 "isn't a picture of the game's",
		"den/../den/gnome.addon/a.png":         "isn't a picture of the game's",
		"den/gnome.addon/../../outside.png":    "isn't a picture of the game's",
		"addons/hammer.addon":                  "isn't a picture of the game's",
		"addons/none.addon/swing.png":          "no such file",
		"addons/broken.addon/swing.png":        "can't be opened",
		"addons/f.addon/swing.png":             "isn't a file",
		"addons/.hidden.addon/swing.png":       "isn't a picture of the game's",
		"levels/den/a.txt":                     "isn't a picture of the game's",
		"levels/den/A.webp":                    "with other capitals",
		"Levels/den/a.webp":                    "with other capitals",
		"levels/./den/a.webp":                  "isn't a picture of the game's",
		"images/none.png":                      "no such file",
		"images/Tree.png":                      "with other capitals",
		"images/words.png":                     "isn't a PNG, a JPEG or a WebP",
		"images/.hidden.png":                   "isn't a picture of the game's",
		"images":                               "isn't a picture of the game's",
		"images/../hero.splatscript":           "isn't a picture of the game's",
		"../outside.png":                       "isn't a picture of the game's",
		"../outside.addon/swing.png":           "isn't a picture of the game's",
		"addons/../../outside.addon/swing.png": "isn't a picture of the game's",
		"/etc/hammer.addon/swing.png":          "isn't a picture of the game's",
		`addons\hammer.addon\swing.png`:        "isn't a picture of the game's",
		"addons/hammer.addon/swing.png\x00":    "isn't a picture of the game's",
	}
	names := []string{"addons/hammer.addon/swing.png", "addons/hammer.addon/walk.webp", "addons/hammer.addon/named.gif", "den/gnome.addon/a.png", "images/tree.png", "images/photo.jpg", "images/in/deep.png", "addons/swing.png", "levels/den/a.webp"}
	for name := range wanted {
		names = append(names, name)
	}
	pictures, wrong := game.Drawn(names)
	if want := map[string]Drawing{
		"addons/hammer.addon/swing.png": {Data: []byte(file), Kind: "image/png"},
		"addons/hammer.addon/walk.webp": {Data: []byte(webp), Kind: "image/webp"},
		"addons/hammer.addon/named.gif": {Data: []byte(file), Kind: "image/png"},
		"den/gnome.addon/a.png":         {Data: []byte(file), Kind: "image/png"},
		"images/tree.png":               {Data: []byte(file), Kind: "image/png"},
		"images/photo.jpg":              {Data: []byte("\xff\xd8\xff\xe0 and the rest"), Kind: "image/jpeg"},
		"images/in/deep.png":            {Data: []byte(file), Kind: "image/png"},
		"addons/swing.png":              {Data: []byte(file), Kind: "image/png"},
		"levels/den/a.webp":             {Data: []byte(webp), Kind: "image/webp"},
	}; !reflect.DeepEqual(pictures, want) {
		t.Errorf("got %d pictures: %v", len(pictures), wrong)
	}
	if len(wrong) != len(wanted) {
		t.Errorf("%d were wrong, not %d: %q", len(wrong), len(wanted), wrong)
	}
	for name, why := range wanted {
		_, wrong := game.Drawn([]string{name})
		if len(wrong) != 1 || !strings.Contains(wrong[0], why) || !strings.HasPrefix(wrong[0], "The picture ") || !strings.HasSuffix(wrong[0], ".") {
			t.Errorf("%q gave %q, and not that %s", name, wrong, why)
		}
	}
}

func TestDrawnTogether(t *testing.T) {
	var all [][2]string
	var names []string
	big := string(png) + strings.Repeat("a", mostAddonFile-len(png))
	for _, name := range []string{"a", "b", "c", "d", "e"} {
		all = append(all, [2]string{name + ".png", big})
		names = append(names, "addons/hammer.addon/"+name+".png")
	}
	pictures, wrong := opened(t, map[string]string{"addons/hammer.addon": addonOf(t, all...)}).Drawn(names)
	if len(pictures) != 4 || len(wrong) != 1 || !strings.Contains(wrong[0], "too big together") {
		t.Errorf("got %d pictures, and %q", len(pictures), wrong)
	}
}

func TestDrawnLinks(t *testing.T) {
	file := string(png) + "secret"
	hammer := addonOf(t, [2]string{"swing.png", file})
	for from, to := range map[string]string{
		"addons/own.addon": "hammer.addon",
		"addons/far.addon": "../../outside.addon",
		"other":            "addons",
		"elsewhere":        "../elsewhere",
	} {
		game := opened(t, map[string]string{"../outside.addon": hammer, "../elsewhere/hammer.addon": hammer, "addons/hammer.addon": hammer})
		link(t, game, to, from)
		name := from + "/swing.png"
		if !strings.HasSuffix(from, AddonEnding) {
			name = from + "/hammer.addon/swing.png"
		}
		if pictures, wrong := game.Drawn([]string{name}); len(pictures) != 0 || len(wrong) != 1 {
			t.Errorf("%s gave %d pictures, %q", name, len(pictures), wrong)
		}
	}
	// The same for the game's own pictures.
	for from, to := range map[string]string{"images/link.png": "../../outside.png", "images/own.png": "tree.png", "images": "../elsewhere"} {
		game := opened(t, map[string]string{"../outside.png": file, "../elsewhere/tree.png": file, "hero.splatscript": ""})
		if from != "images" {
			game = opened(t, map[string]string{"../outside.png": file, "images/tree.png": file})
		}
		link(t, game, to, from)
		name := from
		if from == "images" {
			name += "/tree.png"
		}
		if pictures, wrong := game.Drawn([]string{name}); len(pictures) != 0 || len(wrong) != 1 {
			t.Errorf("%s gave %d pictures, %q", name, len(pictures), wrong)
		}
	}
}
