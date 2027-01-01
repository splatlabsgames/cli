import { useCallback, useLayoutEffect, useRef } from "react";
import { Button } from "@splatlabsgames/ui";

import { LongList } from "../../packages/web-player/src/long-list";
import { Words } from "../../packages/web-player/src/words";
import type { Check, Tested } from "./backend";
import { Link, ProblemRow, type LinkTo } from "./problem-row";
import { placeOf, type Entry, type Terminal } from "./terminal";

const WENT = {
  passed: "passed     ",
  failed: "failed     ",
  unchecked: "not checked",
  skipped: "skipped    ",
};

function CheckRow({
  check,
  tested,
  linkTo,
}: {
  check: Check;
  tested: string;
  linkTo: LinkTo;
}) {
  const { went, text, file, line } = check;
  const words = text + (went === "passed" ? "" : placeOf(check, tested));
  return (
    <div className="splat-studio-check">
      <span className={`splat-studio-${went}`}>{WENT[went]}</span>{" "}
      {went === "passed" ? (
        words
      ) : (
        <Link file={file} line={line} linkTo={linkTo}>
          {words}
        </Link>
      )}
    </div>
  );
}

function TestedRow({ tested, linkTo }: { tested: Tested; linkTo: LinkTo }) {
  const { file, tests, skipped } = tested;
  return (
    <div className="splat-studio-tested">
      <Link file={file} line={1} linkTo={linkTo}>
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
            <Link file={test.file} line={test.line} linkTo={linkTo}>
              {test.name}
            </Link>
            {test.passed ? null : (
              <>
                {test.why ? (
                  <div className="splat-studio-check">{test.why}</div>
                ) : null}
                {test.checks.map((check, at) => (
                  <CheckRow
                    key={at}
                    check={check}
                    tested={file}
                    linkTo={linkTo}
                  />
                ))}
              </>
            )}
          </div>
        ))}
      {skipped.map((check, at) => (
        <CheckRow key={at} check={check} tested={file} linkTo={linkTo} />
      ))}
    </div>
  );
}

function Row({ entry, linkTo }: { entry: Entry; linkTo: LinkTo }) {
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
      return <ProblemRow problem={entry.problem} linkTo={linkTo} />;
    case "error":
      return <div className="splat-studio-bad">{entry.message}</div>;
    case "tested":
      return <TestedRow tested={entry.tested} linkTo={linkTo} />;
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
  linkTo,
}: {
  terminal: Terminal;
  onClear: () => void;
  /** The window for an answer is wanted back. */
  onAnswer: () => void;
  linkTo: LinkTo;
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
    (entry: Entry) => <Row key={entry.id} entry={entry} linkTo={linkTo} />,
    [linkTo],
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
