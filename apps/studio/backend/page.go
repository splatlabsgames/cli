package backend

import (
	"bytes"
	"crypto/rand"
	"embed"
	"encoding/base64"
	"html"
	"net/url"
	"path"
	"strings"

	"github.com/splatlabsgames/splatscript/shared/window"
)

// web is what "pnpm build:studio" makes from this repo's studio folder.
//
//go:embed web
var web embed.FS

// site is where the pages are.
const site = window.Scheme + "://" + "studio/"

// kinds are the files that are given to a page, by their endings. What a
// handler of a scheme answers has no headers, so a page's rules for what it
// may load are in the page (apps/studio/page/index.html).
var kinds = map[string]string{
	".html":  "text/html; charset=utf-8",
	".js":    "text/javascript; charset=utf-8",
	".css":   "text/css; charset=utf-8",
	".woff2": "font/woff2",
}

// pictures is where the pictures of the open game are, under site.
const pictures = "game/"

// pages gives what is at an address: the files that this program carries, by
// their whole names, and the pictures of the open game, which picture reads.
func pages(picture func(path string) (body []byte, kind string, ok bool)) func(address string) (body []byte, kind string, ok bool) {
	// The code box adds its own style, and this says that it may.
	random := make([]byte, 16)
	rand.Read(random)
	nonce := base64.StdEncoding.EncodeToString(random)
	return func(address string) ([]byte, string, bool) {
		name, ok := strings.CutPrefix(address, site)
		if !ok {
			return nil, "", false
		}
		if at := strings.IndexAny(name, "?#"); at >= 0 {
			name = name[:at]
		}
		if file, ok := strings.CutPrefix(name, pictures); ok {
			// (A name may have a space in it, which an address writes as %20.)
			file, err := url.PathUnescape(file)
			if err != nil {
				return nil, "", false
			}
			return picture(file)
		}
		kind, ok := kinds[path.Ext(name)]
		if !ok || strings.Contains(name, "/") {
			return nil, "", false
		}
		body, err := web.ReadFile("web/" + name)
		if err != nil {
			return nil, "", false
		}
		if path.Ext(name) == ".html" {
			body = bytes.ReplaceAll(body, []byte("{{nonce}}"), []byte(nonce))
			body = bytes.ReplaceAll(body, []byte("{{name}}"), []byte(html.EscapeString(Name)))
		}
		return body, kind, true
	}
}
