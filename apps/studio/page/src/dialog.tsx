import { useId, useLayoutEffect, useRef, type ReactNode } from "react";
import { faXmark } from "@fortawesome/free-solid-svg-icons";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";

/**
 * A box over the page, which waits until it is closed. The browser keeps the
 * focus in it, and gives it back afterwards.
 */
export function Dialog({
  title,
  onClose,
  children,
}: {
  title: string;
  /** Escape was pressed, or its close button. */
  onClose: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useLayoutEffect(() => {
    const box = ref.current!;
    const before = document.activeElement;
    box.showModal();
    (
      box.querySelector<HTMLElement>("[data-first], input") ??
      box.querySelector<HTMLElement>(".splat-studio-dialog-body button")
    )?.focus();
    return () => {
      box.close();
      if (before instanceof HTMLElement) before.focus();
    };
  }, []);
  return (
    <dialog
      ref={ref}
      className="splat-studio-dialog"
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
    >
      <header>
        <h2 id={titleId}>{title}</h2>
        <button
          type="button"
          className="splat-studio-icon-button"
          aria-label="Close"
          title="Close"
          onClick={onClose}
        >
          <FontAwesomeIcon icon={faXmark} aria-hidden="true" />
        </button>
      </header>
      <div className="splat-studio-dialog-body">{children}</div>
    </dialog>
  );
}
