import { useState } from "react";
import { Button, PickList, Says, TextBox } from "@splatlabsgames/ui";

import { Dialog } from "./dialog";
import type { Thing } from "./names";

const KINDS: { what: Thing; name: string; ask: string }[] = [
  { what: "level", name: "Level", ask: "What is the level called?" },
  { what: "thing", name: "Thing", ask: "What is it called?" },
  { what: "family", name: "Family", ask: "What is the family called?" },
  { what: "helper", name: "Helper script", ask: "What is it called?" },
  { what: "hero", name: "Hero", ask: "" },
  { what: "window", name: "Window", ask: "" },
];

/** Asks what to make for the game, in game view. */
export function NewDialog({
  levels,
  level,
  hasHero,
  hasWindow,
  onMake,
  onClose,
}: {
  levels: readonly { name: string; folder: string }[];
  /** The folder of the level that is picked, for a thing to go in. */
  level: string | undefined;
  hasHero: boolean;
  hasWindow: boolean;
  /** Makes it, and gives why it couldn't, or null. */
  onMake: (what: Thing, name: string, level: string) => Promise<string | null>;
  onClose: () => void;
}) {
  const [what, setWhat] = useState<Thing | null>(null);
  const [name, setName] = useState("");
  const [folder, setFolder] = useState(level ?? levels[0]?.folder ?? "");
  const [why, setWhy] = useState("");
  const [isBusy, setIsBusy] = useState(false);

  const make = async (what: Thing) => {
    if (isBusy) return;
    setIsBusy(true);
    setWhy((await onMake(what, name, folder)) ?? "");
    setIsBusy(false);
  };
  const kind = KINDS.find((each) => each.what === what);

  if (!kind)
    return (
      <Dialog key="kind" title="What do you want to make?" onClose={onClose}>
        <div className="splat-studio-kinds">
          {KINDS.filter(
            ({ what }) =>
              !(what === "hero" && hasHero) &&
              !(what === "window" && hasWindow),
          ).map(({ what, name, ask }) => (
            <Button
              key={what}
              disabled={what === "thing" && !levels.length}
              title={
                what === "thing" && !levels.length
                  ? "Make a level for it first."
                  : undefined
              }
              // There is only one of these, so it needs no name.
              onClick={() => (ask ? setWhat(what) : void make(what))}
            >
              {name}
            </Button>
          ))}
        </div>
        <Says good={why ? false : undefined}>{why}</Says>
      </Dialog>
    );
  return (
    <Dialog
      key="name"
      title={`New ${kind.name.toLowerCase()}`}
      onClose={onClose}
    >
      <label className="splat-studio-ask">
        {kind.ask}
        <TextBox
          label={kind.ask}
          value={name}
          most={60}
          takesTyping
          onType={(typed) => {
            setName(typed);
            setWhy("");
          }}
          onEnter={() => void make(kind.what)}
        />
      </label>
      {kind.what === "thing" ? (
        <label className="splat-studio-ask">
          Which level is it in?
          <PickList
            label="Which level is it in?"
            value={levels.find((each) => each.folder === folder)?.name ?? ""}
            from={levels.map(({ name }) => name)}
            onPick={(name) =>
              setFolder(
                levels.find((each) => each.name === name)?.folder ?? folder,
              )
            }
          />
        </label>
      ) : null}
      <Says good={why ? false : undefined}>{why}</Says>
      <div className="splat-studio-dialog-buttons">
        <Button
          look="main"
          disabled={isBusy || !name.trim()}
          onClick={() => void make(kind.what)}
        >
          Make it
        </Button>
        <Button
          onClick={() => {
            setWhy("");
            setWhat(null);
          }}
        >
          Back
        </Button>
      </div>
    </Dialog>
  );
}
