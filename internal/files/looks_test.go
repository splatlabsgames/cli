package files

import (
	"os"
	"path/filepath"
	"reflect"
	"strings"
	"testing"
)

func TestLooks(t *testing.T) {
	game := opened(t, map[string]string{
		"levels/yard/level.json":         "\uFEFF{\r\n}",
		"levels/yard/level.splatscript":  "",
		"levels/yard/other.json":         "no",
		"levels/shed/level.splatscript":  "",
		"levels/.git/level.json":         "hidden",
		"levels/level.json":              "not in a level",
		"addons/hammer/addon.json":       "hammer",
		"addons/hammer/swing.png":        "",
		"addons/empty/swing.png":         "",
		"addons/.importing-1/addon.json": "hidden",
		"addons/addon.json":              "not in an addon",
		"addon.json":                     "not in an addon",
	})
	maps, manifests, err := game.Looks()
	if err != nil {
		t.Fatal(err)
	}
	if want := map[string]string{"levels/yard": "{\n}"}; !reflect.DeepEqual(maps, want) {
		t.Errorf("got the maps %q, not %q", maps, want)
	}
	if want := map[string]string{"hammer": "hammer"}; !reflect.DeepEqual(manifests, want) {
		t.Errorf("got the addons %q, not %q", manifests, want)
	}
	// A game with neither has nothing to say of them.
	maps, manifests, err = opened(t, map[string]string{}).Looks()
	if maps != nil || manifests != nil || err != nil {
		t.Errorf("got %q, %q, %v", maps, manifests, err)
	}
}

func TestLooksThatCantBe(t *testing.T) {
	for name, test := range map[string]struct {
		all  map[string]string
		want string
	}{
		"a big level": {map[string]string{"levels/a/level.json": strings.Repeat("a", mostBytes+1)}, "too big"},
		"a big addon": {map[string]string{"addons/a/addon.json": strings.Repeat("a", mostManifest+1)}, "too big"},
		"not text":    {map[string]string{"addons/a/addon.json": "\x00"}, "isn't plain text"},
		"a folder":    {map[string]string{"levels/a/level.json/b": ""}, "isn't a file"},
	} {
		if _, _, err := opened(t, test.all).Looks(); err == nil || !strings.Contains(err.Error(), test.want) {
			t.Errorf("%s gave %v", name, err)
		}
	}
	for from, to := range map[string]string{
		"levels/first/level.json":  "../../../outside.json",
		"addons/hammer/addon.json": "other.json",
	} {
		game := opened(t, map[string]string{"../outside.json": "{}", "levels/first/a.txt": "", "addons/hammer/other.json": "{}"})
		link(t, game, to, from)
		if _, _, err := game.Looks(); err == nil || !strings.Contains(err.Error(), "is a link") {
			t.Errorf("%s gave %v", from, err)
		}
	}
	// A folder that is a link isn't a level or an addon: it isn't followed.
	game := opened(t, map[string]string{"../elsewhere/hammer/addon.json": "{}", "levels/first/a.txt": ""})
	link(t, game, "../elsewhere/hammer", "levels/second")
	if err := os.Mkdir(filepath.Join(game.path, "addons"), 0o755); err != nil {
		t.Fatal(err)
	}
	link(t, game, "../../elsewhere/hammer", "addons/hammer")
	if maps, manifests, err := game.Looks(); maps != nil || manifests != nil || err != nil {
		t.Errorf("got %q, %q, %v", maps, manifests, err)
	}
}

func TestDrawn(t *testing.T) {
	file := string(png) + "the rest of a picture"
	webp := "RIFF\x10\x00\x00\x00WEBPVP8 "
	game := opened(t, map[string]string{
		"addons/hammer/swing.png": file,
		"addons/hammer/walk.webp": webp,
		// What a file is called doesn't say what it is.
		"addons/hammer/named.gif":      file,
		"addons/hammer/words.png":      "not a picture",
		"addons/hammer/big.png":        string(png) + strings.Repeat("a", mostAddonFile),
		"addons/hammer/deep/swing.png": file,
		"addons/.hidden/swing.png":     file,
		"addons/swing.png":             file,
		"icons/game.png":               file,
		"../outside.png":               file,
	})
	wanted := map[string]string{
		"addons/hammer/none.png":       "no such file",
		"addons/hammer/Swing.png":      "no such file",
		"addons/Hammer/swing.png":      "no such file",
		"addons/hammer/words.png":      "isn't a PNG or a WebP",
		"addons/hammer/big.png":        "too big",
		"addons/hammer/deep/swing.png": "isn't a file of an addon",
		"addons/hammer":                "isn't a file of an addon",
		"addons/swing.png":             "isn't a file of an addon",
		"addons/.hidden/swing.png":     "isn't a file of an addon",
		"icons/game.png":               "isn't a file of an addon",
		"../outside.png":               "isn't a file of an addon",
		"addons/../../outside.png":     "isn't a file of an addon",
		"addons/hammer/../../a.png":    "isn't a file of an addon",
		"/etc/addons/hammer/swing.png": "isn't a file of an addon",
		`addons\hammer\swing.png`:      "isn't a file of an addon",
		"addons/hammer/swing.png\x00":  "isn't a file of an addon",
	}
	names := []string{"addons/hammer/swing.png", "addons/hammer/walk.webp", "addons/hammer/named.gif"}
	for name := range wanted {
		names = append(names, name)
	}
	pictures, wrong := game.Drawn(names)
	if want := map[string]Drawing{
		"addons/hammer/swing.png": {Data: []byte(file), Kind: "image/png"},
		"addons/hammer/walk.webp": {Data: []byte(webp), Kind: "image/webp"},
		"addons/hammer/named.gif": {Data: []byte(file), Kind: "image/png"},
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
	all, names := map[string]string{}, []string{}
	big := string(png) + strings.Repeat("a", mostAddonFile-len(png))
	for _, name := range []string{"a", "b", "c", "d", "e"} {
		all["addons/hammer/"+name+".png"] = big
		names = append(names, "addons/hammer/"+name+".png")
	}
	pictures, wrong := opened(t, all).Drawn(names)
	if len(pictures) != 4 || len(wrong) != 1 || !strings.Contains(wrong[0], "too big together") {
		t.Errorf("got %d pictures, and %q", len(pictures), wrong)
	}
}

func TestDrawnLinks(t *testing.T) {
	file := string(png) + "secret"
	for from, to := range map[string]string{
		"addons/hammer/link.png": "../../../outside.png",
		"addons/hammer/own.png":  "swing.png",
		"addons/other":           "hammer",
		"addons/far":             "../../elsewhere",
	} {
		game := opened(t, map[string]string{
			"../outside.png": file, "../elsewhere/swing.png": file, "addons/hammer/swing.png": file,
		})
		link(t, game, to, from)
		name := from
		if !strings.HasSuffix(name, ".png") {
			name += "/swing.png"
		}
		// (A folder that leads out of the game can't even be looked in.)
		why := "link"
		if from == "addons/far" {
			why = "no such file"
		}
		if pictures, wrong := game.Drawn([]string{name}); len(pictures) != 0 || len(wrong) != 1 || !strings.Contains(wrong[0], why) {
			t.Errorf("%s gave %d pictures, %q", name, len(pictures), wrong)
		}
	}
	// A whole addons folder that is one leads nowhere either.
	game := opened(t, map[string]string{"../elsewhere/hammer/swing.png": file})
	link(t, game, "../elsewhere", "addons")
	if pictures, wrong := game.Drawn([]string{"addons/hammer/swing.png"}); len(pictures) != 0 || len(wrong) != 1 {
		t.Errorf("got %d pictures, %q", len(pictures), wrong)
	}
}
