import { inOrder, outcome, type Build } from "./build";
import { ProblemRow, type LinkTo } from "./problem-row";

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
        {/* Only this is read out, and only when it changes. */}
        <span
          role="status"
          className={now?.isGood ? "splat-studio-passed" : "splat-studio-bad"}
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
        {inOrder(found?.problems ?? []).map((problem, at) => (
          <ProblemRow key={at} problem={problem} linkTo={linkTo} />
        ))}
      </div>
    </section>
  );
}
