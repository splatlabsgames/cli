import { useCallback, useLayoutEffect, useRef, type ReactNode } from "react";
import { Button } from "@splatlabsgames/ui";

import type { Check, Problem, Tested } from "./backend";
import { LongList } from "./long-list";
import { pathOf, placeOf, type Entry, type Terminal } from "./terminal";
import { Words } from "./words";

type GoTo = (path: string, line: number) => void;

const SCRIPT = /\.splatscript$/;

/** Words that open a file at a line, when there is one to open. */
function Link({
  file,
  line,
  goTo,
  children,
}: {
  file: string | undefined;
  line: number | undefined;
  goTo: GoTo;
  children: ReactNode;
}) {
  if (!file || !SCRIPT.test(file)) return children;
  return (
    <button
      type="button"
      className="splat-studio-link"
      onClick={() => goTo(pathOf(file), line ?? 1)}
    >
      {children}
    </button>
  );
}

function ProblemRow({ problem, goTo }: { problem: Problem; goTo: GoTo }) {
  const { file, line, column, severity, message, suggestion } = problem;
  return (
    <div className="splat-studio-bad">
      <Link file={file} line={line} goTo={goTo}>
        {line ? `${file}:${line}:${column}` : file}
      </Link>
      {`: ${severity}: ${message}`}
      {suggestion ? <div>{`  Try: ${suggestion.trim()}`}</div> : null}
    </div>
  );
}

const WENT = {
  passed: "passed     ",
  failed: "failed     ",
  unchecked: "not checked",
  skipped: "skipped    ",
};

function CheckRow({
  check,
  tested,
  goTo,
}: {
  check: Check;
  tested: string;
  goTo: GoTo;
}) {
  const { went, text, file, line } = check;
  const words = text + (went === "passed" ? "" : placeOf(check, tested));
  return (
    <div className="splat-studio-check">
      <span className={`splat-studio-${went}`}>{WENT[went]}</span>{" "}
      {went === "passed" ? (
        words
      ) : (
        <Link file={file} line={line} goTo={goTo}>
          {words}
        </Link>
      )}
    </div>
  );
}

function TestedRow({ tested, goTo }: { tested: Tested; goTo: GoTo }) {
  const { file, tests, skipped } = tested;
  return (
    <div className="splat-studio-tested">
      <Link file={file} line={1} goTo={goTo}>
        {file}
      </Link>
      {tests
        // A rule around the tests is only worth a line when it went wrong.
        .filter(({ passed, around }) => !(passed && around))
        .map((test, at) => (
          <div key={at} className="splat-studio-test">
            <span
              className={
                test.passed ? "splat-studio-passed" : "splat-studio-failed"
              }
            >
              {test.passed ? "passed" : "failed"}
            </span>{" "}
            <Link file={test.file} line={test.line} goTo={goTo}>
              {test.name}
            </Link>
            {test.passed ? null : (
              <>
                {test.why ? (
                  <div className="splat-studio-check">{test.why}</div>
                ) : null}
                {test.checks.map((check, at) => (
                  <CheckRow key={at} check={check} tested={file} goTo={goTo} />
                ))}
              </>
            )}
          </div>
        ))}
      {skipped.map((check, at) => (
        <CheckRow key={at} check={check} tested={file} goTo={goTo} />
      ))}
    </div>
  );
}

function Row({ entry, goTo }: { entry: Entry; goTo: GoTo }) {
  switch (entry.is) {
    case "line":
      return (
        <div className={`splat-studio-${entry.kind}`}>
          {/* An empty line is as tall as another. */}
          {entry.text ? <Words {...entry} /> : "\u00a0"}
        </div>
      );
    case "says":
      return <div className="splat-studio-says">{entry.text}</div>;
    case "problem":
      return <ProblemRow problem={entry.problem} goTo={goTo} />;
    case "error":
      return <div className="splat-studio-bad">{entry.message}</div>;
    case "tested":
      return <TestedRow tested={entry.tested} goTo={goTo} />;
    case "summary":
      return (
        <div
          className={`splat-studio-summary ${entry.good ? "splat-studio-passed" : "splat-studio-failed"}`}
        >
          {entry.text}
        </div>
      );
  }
}

/** What Run, Test and Format told. Nothing can be typed in it. */
export function TerminalPanel({
  terminal,
  onClear,
  onAnswer,
  goTo,
}: {
  terminal: Terminal;
  onClear: () => void;
  /** The window for an answer is wanted back. */
  onAnswer: () => void;
  goTo: GoTo;
}) {
  const { entries, left, gone, run } = terminal;
  const logRef = useRef<HTMLDivElement>(null);
  /** The newest line is in sight, and stays so. */
  const follows = useRef(true);
  useLayoutEffect(() => {
    const log = logRef.current!;
    if (follows.current) log.scrollTop = log.scrollHeight;
  }, [entries]);
  const draw = useCallback(
    (entry: Entry) => <Row key={entry.id} entry={entry} goTo={goTo} />,
    [goTo],
  );
  return (
    <section className="splat-studio-terminal" aria-label="Terminal">
      <header>
        <h2>Terminal</h2>
        {run?.state === "asking" && run.windowed ? (
          <Button look="main" onClick={onAnswer}>
            Waiting for your answer
          </Button>
        ) : null}
        <Button disabled={!entries.length} onClick={onClear}>
          Clear
        </Button>
      </header>
      <div
        ref={logRef}
        className="splat-studio-log"
        role="log"
        aria-live="polite"
        aria-label="What happened"
        tabIndex={0}
        onScroll={({ currentTarget: log }) => {
          follows.current =
            log.scrollHeight - log.scrollTop - log.clientHeight < 24;
        }}
      >
        {left ? (
          <div className="splat-studio-note">
            {left === 1
              ? "1 older line was left out."
              : `${left} older lines were left out.`}
          </div>
        ) : null}
        <LongList lines={entries} gone={gone} draw={draw} />
      </div>
    </section>
  );
}
