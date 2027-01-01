package screen

import (
	"sync/atomic"
	"time"
)

// Typed is all the lines that come in, read as they come and not as they are
// asked for. So it is known at once that no more will: that is how another
// program says to stop.
type Typed struct {
	lines chan string
	ended atomic.Bool
}

// mostWaiting is how many lines are read before one of them is used.
const mostWaiting = 1000

// Listen starts to read all the lines. After it, Ask and Prompt get none.
func (s *Screen) Listen() *Typed {
	t := &Typed{lines: make(chan string, mostWaiting)}
	go func() {
		for {
			next := s.next()
			if !next.ok {
				t.ended.Store(true)
				return
			}
			t.lines <- next.line
		}
	}()
	return t
}

// Next waits for a line, for no longer than wait.
func (t *Typed) Next(wait time.Duration, until <-chan struct{}) (line string, came bool) {
	select {
	case line = <-t.lines:
		return line, true
	case <-until:
	case <-time.After(wait):
	}
	return "", false
}

// Over says that every line was used, and that no more will come.
func (t *Typed) Over() bool { return t.ended.Load() && len(t.lines) == 0 }
