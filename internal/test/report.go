package test

import (
	"bytes"
	"encoding/json"

	"github.com/splatlabsgames/cli/internal/engine"
	"github.com/splatlabsgames/cli/internal/files"
	"github.com/splatlabsgames/cli/internal/scripts"
)

// What --json writes, for another program to read: one object to a line, as
// each is known. Is says which it is. Lines and columns count from 1, and a
// file is written from the folder the person is in. Something new may be
// added to these, and nothing taken away.

// jsonLine is what a script said or logged, which only comes with Debug.
type jsonLine struct {
	Is   string `json:"is"` // "line"
	Kind string `json:"kind"`
	Text string `json:"text"`
}

// jsonProblem is something wrong in a script that couldn't be tested.
type jsonProblem struct {
	Is         string `json:"is"` // "problem"
	File       string `json:"file"`
	Line       int    `json:"line,omitempty"`
	Column     int    `json:"column,omitempty"`
	EndColumn  int    `json:"endColumn,omitempty"`
	Severity   string `json:"severity"`
	Code       string `json:"code,omitempty"`
	Message    string `json:"message"`
	Suggestion string `json:"suggestion,omitempty"`
}

// jsonTested is how the tests of one script went.
type jsonTested struct {
	Is      string      `json:"is"` // "tested"
	File    string      `json:"file"`
	Tests   []jsonTest  `json:"tests"`
	Skipped []jsonCheck `json:"skipped"`
}

type jsonTest struct {
	Name string `json:"name"`
	// File is where the test is written: a family's test is in another
	// file than the script that was tested.
	File   string      `json:"file"`
	Line   int         `json:"line"`
	Around bool        `json:"around,omitempty"`
	Passed bool        `json:"passed"`
	Why    string      `json:"why,omitempty"`
	Checks []jsonCheck `json:"checks"`
}

type jsonCheck struct {
	Text string `json:"text"`
	Went string `json:"went"`
	// There is no File or Line for one in a library's function.
	File string `json:"file,omitempty"`
	Line int    `json:"line,omitempty"`
}

// jsonEnd is the last line, unless the command was stopped or went wrong.
type jsonEnd struct {
	Is        string   `json:"is"` // "end"
	Passed    int      `json:"passed"`
	Failed    int      `json:"failed"`
	Around    int      `json:"around"`
	NotTested []string `json:"notTested"`
}

// tell writes one object on a line of its own, and shows it at once.
func (t *tester) tell(what any) {
	var line bytes.Buffer
	to := json.NewEncoder(&line)
	to.SetEscapeHTML(false)
	if to.Encode(what) == nil {
		t.out.Out(line.String())
		t.out.Flush()
	}
}

func (t *tester) tellProblems(script *scripts.Script, problems []engine.Problem) {
	for _, problem := range problems {
		told := jsonProblem{
			Is:         "problem",
			Severity:   problem.Severity,
			Code:       problem.Code,
			Message:    problem.Message,
			Suggestion: problem.Suggestion,
		}
		if problem.Path != nil {
			told.File = files.Short(script.ShownPath(*problem.Path))
		} else {
			told.File = files.Short(script.Shown(problem.Script))
		}
		if problem.Line > 0 {
			told.Line = problem.Line
			told.Column = problem.Start + 1
			told.EndColumn = problem.End + 1
		}
		t.tell(told)
	}
}

func (t *tester) tellTested(tested engine.Tested, shown func(string) string) {
	file := tested.Tests[0].Script
	where := func(script string) string {
		if script == "" {
			script = file
		}
		return shown(script)
	}
	told := jsonTested{Is: "tested", File: where(""), Tests: []jsonTest{}, Skipped: []jsonCheck{}}
	for _, test := range tested.Tests {
		each := jsonTest{
			Name:   test.Name,
			File:   where(test.From),
			Line:   test.Line,
			Around: test.Around,
			Passed: test.Passed,
			Why:    test.Why,
			Checks: []jsonCheck{},
		}
		for _, check := range test.Checks {
			its := jsonCheck{Text: check.Text, Went: check.Is}
			if check.Line > 0 {
				its.File, its.Line = where(check.Script), check.Line
			}
			each.Checks = append(each.Checks, its)
		}
		told.Tests = append(told.Tests, each)
	}
	for _, skipped := range tested.Skipped {
		told.Skipped = append(told.Skipped, jsonCheck{Text: skipped.Text, Went: "skipped", File: where(skipped.Script), Line: skipped.Line})
	}
	t.tell(told)
}
