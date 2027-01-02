import { useLayoutEffect, useRef, type KeyboardEvent } from "react";

export type MenuItem = {
  name: string;
  /** Why it can't be picked now. */
  off?: string;
  onPick: () => void;
};

/** Where a menu is, and what is in it. */
export type MenuAt = { x: number; y: number; label: string; items: MenuItem[] };

/** The menu of a right-click. It goes away when it is used, or left. */
export function Menu({
  x,
  y,
  label,
  items,
  onClose,
}: MenuAt & { onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const now = useRef(onClose);
  useLayoutEffect(() => {
    now.current = onClose;
  });
  useLayoutEffect(() => {
    const box = ref.current!;
    const before = document.activeElement;
    // Whole, also when the click was near an edge.
    const { width, height } = box.getBoundingClientRect();
    box.style.left = `${Math.max(0, Math.min(x, innerWidth - width - 4))}px`;
    box.style.top = `${Math.max(0, Math.min(y, innerHeight - height - 4))}px`;
    box.querySelector<HTMLElement>("button:not(:disabled)")?.focus();
    const leave = (event: Event) => {
      if (!(event.target instanceof Node && box.contains(event.target)))
        now.current();
    };
    const close = () => now.current();
    addEventListener("pointerdown", leave, true);
    addEventListener("blur", close);
    addEventListener("resize", close);
    return () => {
      removeEventListener("pointerdown", leave, true);
      removeEventListener("blur", close);
      removeEventListener("resize", close);
      if (before instanceof HTMLElement && box.contains(document.activeElement))
        before.focus();
    };
  }, [x, y]);

  const onKeyDown = (event: KeyboardEvent) => {
    const buttons = [
      ...ref.current!.querySelectorAll<HTMLElement>("button:not(:disabled)"),
    ];
    const at = buttons.indexOf(document.activeElement as HTMLElement);
    const to = {
      ArrowDown: at + 1,
      ArrowUp: at - 1,
      Home: 0,
      End: buttons.length - 1,
    }[event.key];
    if (to !== undefined) buttons.at(to % buttons.length)?.focus();
    else if (event.key === "Escape" || event.code === "Tab") onClose();
    else return;
    event.preventDefault();
    event.stopPropagation();
  };

  return (
    <div
      ref={ref}
      className="splat-studio-menu"
      role="menu"
      aria-label={label}
      onKeyDown={onKeyDown}
    >
      {items.map(({ name, off, onPick }) => (
        <button
          key={name}
          type="button"
          role="menuitem"
          tabIndex={-1}
          disabled={off !== undefined}
          title={off}
          onClick={() => {
            onClose();
            onPick();
          }}
        >
          {name}
        </button>
      ))}
    </div>
  );
}
