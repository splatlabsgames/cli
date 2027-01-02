package backend

import (
	"encoding/json"
	"sync"
	"time"
)

const (
	// often is how long events are gathered before a page gets them.
	often = 50 * time.Millisecond
	// patience is how long a page has to say that it got some. A window that
	// is put away may take long.
	patience = 2 * time.Second
	// A script can say something for ever. The newest are kept.
	mostEvents = 5000
	mostBytes  = 8 << 20
	// mostAtOnce is how many a page gets at a time. It draws that many between
	// two clicks, so Stop still works while a script says things for ever.
	mostAtOnce = 250
)

// tape is a row of events. When it is too long, its oldest lines go, and
// nothing but lines.
type tape struct {
	events  []event
	size    int
	dropped int
}

type event struct {
	json.RawMessage
	line bool
}

func (t *tape) add(e event) {
	t.events = append(t.events, e)
	t.size += len(e.RawMessage)
	// Not each time: it goes through all of them.
	if len(t.events) < mostEvents+mostEvents/5 && t.size < mostBytes+mostBytes/5 {
		return
	}
	kept := t.events[:0:0]
	left := len(t.events)
	for at, each := range t.events {
		if left <= mostEvents && t.size <= mostBytes {
			kept = append(kept, t.events[at:]...)
			break
		}
		if each.line {
			t.size -= len(each.RawMessage)
			t.dropped++
			left--
			continue
		}
		kept = append(kept, each)
	}
	t.events = kept
}

// all gives the events, and first how many went.
func (t *tape) all() []json.RawMessage {
	all := []json.RawMessage{}
	if t.dropped > 0 {
		all = append(all, encode(map[string]any{"is": "left-out", "count": t.dropped}))
	}
	for _, each := range t.events {
		all = append(all, each.RawMessage)
	}
	return all
}

// take gives the oldest events, as all does, and has only the others left.
func (t *tape) take(most int) []json.RawMessage {
	most = min(most, len(t.events))
	first := tape{events: t.events[:most], dropped: t.dropped}
	t.events, t.dropped = t.events[most:], 0
	for _, each := range first.events {
		t.size -= len(each.RawMessage)
	}
	return first.all()
}

// Batch is some events for a page. A page that was loaded again gets all of
// them from its boot, with another epoch: what is still on its way from
// before isn't for it.
type Batch struct {
	Epoch  int               `json:"epoch"`
	Events []json.RawMessage `json:"events"`
}

// feed brings a page events, some at a time, and no faster than it takes
// them.
type feed struct {
	send func(Batch)

	lock  sync.Mutex
	epoch int
	// open: there is a page that has asked for them.
	open bool
	// log is all since it was last cleared, for a page that opens later.
	log, waiting tape
	// due: they are to be sent soon. sent is when the last ones were, until
	// the page has them.
	due  bool
	sent time.Time
}

// add gives the page something. It may be dropped when it is a line and too
// many come.
func (f *feed) add(what json.RawMessage, line bool) {
	f.lock.Lock()
	defer f.lock.Unlock()
	f.log.add(event{what, line})
	if !f.open {
		return
	}
	f.waiting.add(event{what, line})
	f.soon(often)
}

func (f *feed) soon(wait time.Duration) {
	if !f.due {
		f.due = true
		time.AfterFunc(wait, f.flush)
	}
}

func (f *feed) flush() {
	f.lock.Lock()
	defer f.lock.Unlock()
	f.due = false
	if !f.open || len(f.waiting.events) == 0 {
		return
	}
	if !f.sent.IsZero() && time.Since(f.sent) < patience {
		f.soon(often)
		return
	}
	batch := Batch{Epoch: f.epoch, Events: f.waiting.take(mostAtOnce)}
	f.sent = time.Now()
	f.send(batch)
	if len(f.waiting.events) > 0 {
		f.soon(often)
	}
}

// got is said by the page when it has shown what it was sent.
func (f *feed) got() {
	f.lock.Lock()
	defer f.lock.Unlock()
	f.sent = time.Time{}
}

// forget drops all there was, also what no page has got yet: something else
// begins.
func (f *feed) forget() {
	f.lock.Lock()
	defer f.lock.Unlock()
	f.log, f.waiting = tape{}, tape{}
}

// boot gives a page all there was, and has it get the rest.
func (f *feed) boot() Batch {
	f.lock.Lock()
	defer f.lock.Unlock()
	f.epoch++
	f.open, f.waiting, f.sent = true, tape{}, time.Time{}
	return Batch{Epoch: f.epoch, Events: f.log.all()}
}

// shut is for a page that is gone.
func (f *feed) shut() {
	f.lock.Lock()
	defer f.lock.Unlock()
	f.epoch++
	f.open, f.waiting = false, tape{}
}

// encode is for what is made here, which always can be.
func encode(what any) json.RawMessage {
	data, err := json.Marshal(what)
	if err != nil {
		return json.RawMessage(`null`)
	}
	return data
}
