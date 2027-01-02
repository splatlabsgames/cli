package backend

import (
	"encoding/json"
	"fmt"
)

// licenses are what the About box lists: Studio's own license, and those of
// the software inside it. "pnpm build:studio" finds them.
func licenses() (any, error) {
	all, err := web.ReadFile("web/licenses.json")
	if err != nil {
		return nil, fmt.Errorf("The licenses can't be read: %w.", err)
	}
	return json.RawMessage(all), nil
}
