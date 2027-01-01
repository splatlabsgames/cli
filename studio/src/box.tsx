/**
 * A box that opens and shuts, drawn as the Files panel is: the library's
 * drawer. Its own `Drawer` keeps to itself whether it is shut, and a map has
 * to know, since the box that is pressed in is the one its presses are for.
 */
import { useId, useState, type ReactNode } from "react";
import {
  faChevronDown,
  type IconDefinition,
} from "@fortawesome/free-solid-svg-icons";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";

/**
 * The boxes that are shut, by the editor they are in. An editor is made anew
 * each time it is shown, so this isn't its own: it is kept for as long as
 * Studio is open.
 */
const keptShut = new Map<string, ReadonlySet<string>>();

/** Which of an editor's boxes are shut, and what opens or shuts one. */
export function useBoxes<Name extends string>(editor: string) {
  const [shut, setShut] = useState(
    () => (keptShut.get(editor) ?? new Set()) as ReadonlySet<Name>,
  );
  const turn = (box: Name, isOpen: boolean) => {
    const next = new Set(shut);
    if (isOpen) next.delete(box);
    else next.add(box);
    keptShut.set(editor, next);
    setShut(next);
  };
  return [shut, turn] as const;
}

export function Box({
  title,
  icon,
  isOpen,
  onTurn,
  onPress,
  children,
}: {
  title: string;
  icon: IconDefinition;
  isOpen: boolean;
  onTurn: (isOpen: boolean) => void;
  /** Something in it was pressed. The header isn't in it. */
  onPress?: () => void;
  children: ReactNode;
}) {
  const bodyId = useId();
  return (
    <section
      className="splat-drawer splat-studio-box"
      data-shut={isOpen ? undefined : ""}
    >
      <header className="splat-drawer-header">
        <button
          type="button"
          className="splat-drawer-toggle"
          aria-expanded={isOpen}
          aria-controls={bodyId}
          onClick={() => onTurn(!isOpen)}
        >
          <span className="splat-drawer-name">
            <span className="splat-drawer-icon" aria-hidden="true">
              <FontAwesomeIcon icon={icon} />
            </span>
            <h2 className="splat-drawer-title">{title}</h2>
          </span>
          <span className="splat-drawer-chevron" aria-hidden="true">
            <FontAwesomeIcon icon={faChevronDown} />
          </span>
        </button>
      </header>
      {/* It stays on the page while shut, so a half-typed number isn't lost.
          A key on a button is a click, and a drag begins with a press. */}
      <div
        id={bodyId}
        className="splat-drawer-body"
        hidden={!isOpen}
        onPointerDownCapture={onPress}
        onClickCapture={onPress}
      >
        {children}
      </div>
    </section>
  );
}
