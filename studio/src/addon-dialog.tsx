import { Button } from "@splatlabsgames/ui";

import type { Settle, Taken } from "./backend";
import { Dialog } from "./dialog";

/** Asks what to do with an addon when the game has one of that name. */
export function AddonDialog({
  asked,
  onSettle,
}: {
  asked: Taken;
  onSettle: (how: Settle) => void;
}) {
  const { name, taken, free } = asked;
  return (
    <Dialog title={`Import ${name}`} onClose={() => onSettle("cancel")}>
      <p>
        {`Your game already has an addon called “${taken}”. If you replace it, the old one goes in the trash. If you keep both, the new one is called “${free}”.`}
      </p>
      <div className="splat-studio-dialog-buttons">
        <Button look="main" onClick={() => onSettle("replace")}>
          Replace it
        </Button>
        <Button onClick={() => onSettle("both")}>Keep both</Button>
        <Button onClick={() => onSettle("cancel")}>Cancel</Button>
      </div>
    </Dialog>
  );
}
