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

/** How far an arrow key moves the bar between two things side by side. */
const SIDE_STEP = 16;
/** The most of the room the thing on the left can have, of 1. */
const SIDE_MOST = 0.5;

/** How wide the thing on the left of a SideHandle is, and what changes it. */
export type Side = {
  width: number;
  onWidth: (width: number) => void;
  /** The bar was let go. */
  onDone: () => void;
};

/**
 * The bar between two things side by side. It is dragged, or moved with the
 * arrow keys, to make the one on its left wider or narrower. It is as wide as
 * the room between any two boxes, and it is that room. The one on its left
 * begins where what they are both in does.
 */
export function SideHandle({
  label,
  least,
  most,
  side: { width, onWidth, onDone },
}: {
  label: string;
  least: number;
  most: number;
  side: Side;
}) {
  const [isDragging, setIsDragging] = useState(false);
  const move = (to: number) =>
    onWidth(Math.round(Math.min(most, Math.max(least, to))));

  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const bar = event.currentTarget;
    if (!bar.hasPointerCapture(event.pointerId)) return;
    const room = bar.parentElement!;
    const { paddingLeft, paddingRight } = getComputedStyle(room);
    const left = room.getBoundingClientRect().left + parseFloat(paddingLeft);
    const inside =
      room.clientWidth - parseFloat(paddingLeft) - parseFloat(paddingRight);
    // No wider than it is drawn, or the way back would begin with nothing.
    move(
      Math.min(event.clientX - left - bar.offsetWidth / 2, inside * SIDE_MOST),
    );
  };
  const onKeyDown = (event: KeyboardEvent) => {
    const to = {
      ArrowRight: width + SIDE_STEP,
      ArrowLeft: width - SIDE_STEP,
      Home: least,
      End: most,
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
      aria-orientation="vertical"
      aria-label={label}
      aria-valuenow={width}
      aria-valuemin={least}
      aria-valuemax={most}
      tabIndex={0}
      data-dragging={isDragging ? "" : undefined}
      onPointerDown={(event) => {
        event.preventDefault();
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
