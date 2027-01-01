import type { Text } from "@splatscript/game-core";

/** The colors a script can use. Each has a class in styles.css. */
const COLORS = new Set([
  "red",
  "yellow",
  "green",
  "blue",
  "purple",
  "cyan",
  "gray",
  "rainbow",
]);

/** A line that a script made, as text and nothing else, with its colors. */
export function Words({ text, parts }: Text) {
  if (!parts) return text;
  return parts.map(({ text, color }, at) =>
    color && COLORS.has(color) ? (
      <span key={at} className={`splat-play-${color}`}>
        {text}
      </span>
    ) : (
      text
    ),
  );
}
