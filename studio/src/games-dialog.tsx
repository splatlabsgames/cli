import { useEffect, useState } from "react";
import { Button, Says, TextBox } from "@splatlabsgames/ui";

import { backend, type Listed } from "./backend";
import { Dialog } from "./dialog";

/** What is wanted: a new game, one that is there, or a copy of one. */
export type Wanted = { new: string } | { open: string } | "add";

const day = (changed: string) =>
  new Date(changed).toLocaleDateString(undefined, { dateStyle: "medium" });

/**
 * Where a game is opened, made, or added. `onWant` opens it, and gives why it
 * couldn't, or null.
 */
export function GamesDialog({
  isNew,
  current,
  onWant,
  onClose,
}: {
  /** It starts with the name of a new game. */
  isNew: boolean;
  /** The game that is open. */
  current: string | undefined;
  onWant: (wanted: Wanted) => Promise<string | null>;
  onClose: () => void;
}) {
  const [games, setGames] = useState<Listed[] | null>(null);
  const [isNaming, setIsNaming] = useState(isNew);
  const [name, setName] = useState("");
  const [why, setWhy] = useState("");
  const [isBusy, setIsBusy] = useState(false);
  useEffect(() => {
    let isOver = false;
    backend.games().then(
      (games) => isOver || setGames(games),
      (error: Error) => {
        if (isOver) return;
        setGames([]);
        setWhy(error.message);
      },
    );
    return () => void (isOver = true);
  }, []);

  const want = async (wanted: Wanted) => {
    if (isBusy) return;
    setIsBusy(true);
    setWhy("");
    setWhy((await onWant(wanted)) ?? "");
    setIsBusy(false);
  };

  if (isNaming)
    return (
      <Dialog key="new" title="New game" onClose={onClose}>
        <label className="splat-studio-ask">
          What is your game called?
          <TextBox
            label="What is your game called?"
            value={name}
            most={60}
            takesTyping
            onType={(typed) => {
              setName(typed);
              setWhy("");
            }}
            onEnter={() => void want({ new: name })}
          />
        </label>
        <Says good={why ? false : undefined}>{why}</Says>
        <div className="splat-studio-dialog-buttons">
          <Button
            look="main"
            disabled={isBusy || !name.trim()}
            onClick={() => void want({ new: name })}
          >
            Make it
          </Button>
          <Button
            onClick={() => {
              setWhy("");
              setIsNaming(false);
            }}
          >
            Back
          </Button>
        </div>
      </Dialog>
    );
  return (
    <Dialog key="open" title="Open a game" onClose={onClose}>
      {games === null ? null : games.length ? (
        <ul className="splat-studio-games">
          {games.map(({ name, changed }) => (
            <li key={name}>
              <button
                type="button"
                className="splat-tile"
                aria-current={name === current ? "true" : undefined}
                disabled={isBusy}
                onClick={() => void want({ open: name })}
              >
                <span className="splat-tile-label">{name}</span>
                <small>
                  {name === current ? "It is open now" : day(changed)}
                </small>
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p>You have no games yet.</p>
      )}
      <Says good={why ? false : undefined}>{why}</Says>
      <div className="splat-studio-dialog-buttons">
        <Button look="main" disabled={isBusy} onClick={() => setIsNaming(true)}>
          New game
        </Button>
        <Button disabled={isBusy} onClick={() => void want("add")}>
          Add a game
        </Button>
      </div>
    </Dialog>
  );
}
