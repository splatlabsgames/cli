import type { ReactNode } from "react";

import type { Problem } from "./backend";
import { pathOf } from "./terminal";

/**
 * Gives what opens a file, at a line if there is one. With nothing, the file
 * can't be opened, or isn't in the game.
 */
export type LinkTo = (path: string, line?: number) => (() => void) | undefined;

/** Words that open a file at a line, when there is one to open. */
export function Link({
  file,
  line,
  linkTo,
  children,
}: {
  file: string | undefined;
  line: number | undefined;
  linkTo: LinkTo;
  children: ReactNode;
}) {
  const opens = file ? linkTo(pathOf(file), line) : undefined;
  if (!opens) return children;
  return (
    <button type="button" className="splat-studio-link" onClick={opens}>
      {children}
    </button>
  );
}

export function ProblemRow({
  problem,
  linkTo,
}: {
  problem: Problem;
  linkTo: LinkTo;
}) {
  const { file, line, column, severity, message, suggestion } = problem;
  return (
    <div className="splat-studio-bad">
      <Link file={file} line={line} linkTo={linkTo}>
        {/* The colon is in it, or it may begin the next line by itself. */}
        {line ? `${file}:${line}:${column}:` : `${file}:`}
      </Link>
      {` ${severity}: ${message}`}
      {suggestion ? <div>{`  Try: ${suggestion.trim()}`}</div> : null}
    </div>
  );
}
