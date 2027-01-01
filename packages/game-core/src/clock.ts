/**
 * How many ticks are due, by a clock. It is worked out in here so that a game
 * goes at the same pace in a terminal, in Splat Studio and on a page.
 */

/** How long whoever plays a game waits between two requests to go on. */
export const BETWEEN_MS = 10;
/**
 * A computer that can't keep up falls this far behind at most. Then the game
 * goes slower, and doesn't rush to catch up.
 */
export const MOST_BEHIND_MS = 250;

/** When the ticks are counted from, on the clock, and how many have run. */
export type Timing = { started: number; ran: number };

/**
 * The ticks that are due at `clock`, and the timing to count on from.
 * Without one it starts now, and the first tick is at once.
 */
export function due(
  timing: Timing | undefined,
  clock: number,
  tickMs: number,
): { timing: Timing; ticks: number } {
  const ran = timing?.ran ?? 0;
  let started = timing?.started ?? clock;
  // (A clock that went back is one that stood still.)
  const behind = Math.max(0, clock - started) - ran * tickMs;
  if (behind > MOST_BEHIND_MS) started += behind - MOST_BEHIND_MS;
  const ticks = Math.floor(Math.max(0, clock - started) / tickMs) + 1 - ran;
  return { timing: { started, ran }, ticks: Math.max(0, ticks) };
}
