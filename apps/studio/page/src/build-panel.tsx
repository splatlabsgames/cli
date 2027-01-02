import { useState } from "react";
import { faCircleCheck } from "@fortawesome/free-solid-svg-icons";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";

import { friendly, inOrder, NO_ERRORS, outcome, type Build } from "./build";
import { ProblemRow, type LinkTo } from "./problem-row";

/** It keeps its emoji until there is an error, and has another after that. */
function NoErrors() {
  const [emoji] = useState(() => friendly());
  return (
    <div className="splat-studio-no-errors">
      <FontAwesomeIcon icon={faCircleCheck} />
      <span>{NO_ERRORS}</span>
      <span aria-hidden="true">{emoji}</span>
    </div>
  );
}

/** What is wrong with the game as it is now, before anyone presses Run. */
export function BuildPanel({
  build: { found, isChecking },
  linkTo,
}: {
  build: Build;
  linkTo: LinkTo;
}) {
  const now = found && outcome(found);
  return (
    <section
      className="splat-studio-terminal splat-studio-build"
      aria-label="Build"
    >
      <header>
        <h2>Build</h2>
        {isChecking ? (
          <span className="splat-studio-note">Checking…</span>
        ) : null}
        {/* Only this is read out, and only when it changes. The same words
            are under it when there is nothing to count. */}
        <span
          role="status"
          className={
            now?.text === NO_ERRORS
              ? "splat-hidden"
              : now?.isGood
                ? "splat-studio-passed"
                : "splat-studio-bad"
          }
        >
          {now?.text}
        </span>
      </header>
      <div
        className="splat-studio-log"
        role="region"
        aria-label="Problems in the game"
        tabIndex={0}
      >
        {found?.error ? (
          <div className="splat-studio-bad">{found.error}</div>
        ) : null}
        {now?.isGood ? <NoErrors /> : null}
        {inOrder(found?.problems ?? []).map((problem, at) => (
          <ProblemRow key={at} problem={problem} linkTo={linkTo} />
        ))}
      </div>
    </section>
  );
}
