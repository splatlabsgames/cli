import { useState, type KeyboardEvent, type PointerEvent } from "react";

const STEP = 0.05;

/**
 * The bar between two things, one over the other. It is dragged, or moved with
 * the arrow keys, to give one of them more room. It goes right between the
 * two. (It is the code-editor repo's, without what isn't needed here.)
 */
export function Handle({
  label,
  share,
  least,
  most,
  onShare,
  onDone,
}: {
  label: string;
  /** What the thing under the bar has of the room, of 1. */
  share: number;
  least: number;
  most: number;
  onShare: (share: number) => void;
  /** It was let go. */
  onDone: () => void;
}) {
  const [isDragging, setIsDragging] = useState(false);
  const move = (to: number) => onShare(Math.min(most, Math.max(least, to)));

  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const bar = event.currentTarget;
    if (!bar.hasPointerCapture(event.pointerId)) return;
    const { top } = bar.previousElementSibling!.getBoundingClientRect();
    const { bottom } = bar.nextElementSibling!.getBoundingClientRect();
    if (bottom > top) move((bottom - event.clientY) / (bottom - top));
  };
  const onKeyDown = (event: KeyboardEvent) => {
    const to = {
      ArrowUp: share + STEP,
      ArrowDown: share - STEP,
      Home: most,
      End: least,
    }[event.key];
    if (to === undefined) return;
    event.preventDefault();
    move(to);
  };
  const stop = () => {
    if (isDragging) onDone();
    setIsDragging(false);
  };

  return (
    <div
      className="splat-studio-handle"
      role="separator"
      aria-orientation="horizontal"
      aria-label={label}
      aria-valuenow={Math.round(share * 100)}
      aria-valuemin={least * 100}
      aria-valuemax={most * 100}
      tabIndex={0}
      data-dragging={isDragging ? "" : undefined}
      onPointerDown={(event) => {
        // The editor keeps the focus.
        event.preventDefault();
        // Held, so the drag goes on outside the bar.
        event.currentTarget.setPointerCapture(event.pointerId);
        setIsDragging(true);
      }}
      onPointerMove={onPointerMove}
      onPointerUp={stop}
      onPointerCancel={stop}
      onLostPointerCapture={stop}
      onKeyDown={onKeyDown}
      onKeyUp={onDone}
    >
      <span aria-hidden="true" />
    </div>
  );
}
