/**
 * A box that opens and shuts, drawn as the Files panel is: the library's
 * drawer. Its own `Drawer` keeps to itself whether it is shut, and a map has
 * to know, since the box that is pressed in is the one its presses are for.
 */
import { useId, type ReactNode } from "react";
import {
  faChevronDown,
  type IconDefinition,
} from "@fortawesome/free-solid-svg-icons";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";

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
