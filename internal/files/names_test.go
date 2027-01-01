package files

import (
	"encoding/json"
	"os"
	"testing"
)

// The names in tests/rules/names.json, which the game core is held to as
// well (packages/game-core/src/files.ts): a page that plays a game has to
// allow just the names this program does.
func TestSharedNames(t *testing.T) {
	data, err := os.ReadFile("../../tests/rules/names.json")
	if err != nil {
		t.Fatal(err)
	}
	var shared struct {
		Names []struct {
			Name                        string
			Allowed, Readable, Writable bool
		}
	}
	if err := json.Unmarshal(data, &shared); err != nil {
		t.Fatal(err)
	}
	if len(shared.Names) < 40 {
		t.Fatalf("there are only %d names", len(shared.Names))
	}
	for _, each := range shared.Names {
		if got := allowed(each.Name); got != each.Allowed {
			t.Errorf("allowed(%q) is %v", each.Name, got)
		}
		if got := readable(each.Name); got != each.Readable {
			t.Errorf("readable(%q) is %v", each.Name, got)
		}
		if got := Writable(each.Name); got != each.Writable {
			t.Errorf("Writable(%q) is %v", each.Name, got)
		}
	}
}
