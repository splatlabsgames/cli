import { config } from "@fortawesome/fontawesome-svg-core";
import "@fortawesome/fontawesome-svg-core/styles.css";
import "@splatlabsgames/ui/styles.css";
import "@splatlabsgames/addons-viewer/styles.css";
import { createRoot } from "react-dom/client";

import { backend, type StudioEvent } from "./backend";
import "../../packages/web-player/src/styles.css";
import "./page.css";
import { Shell } from "./shell";
import "./shell.css";

// The page's rules don't let it add its styles by itself. They are above.
config.autoAddCss = false;

const root = createRoot(document.getElementById("root")!);

/** What came before there was anyone to tell. */
let early: StudioEvent[] = [];
let listener: ((events: StudioEvent[]) => void) | null = null;
let times = 0;

function begin() {
  listener = null;
  early = [];
  void backend.start(
    (boot) => {
      const listen = (to: (events: StudioEvent[]) => void) => {
        listener = to;
        if (early.length) to(early);
        early = [];
      };
      root.render(
        <Shell key={++times} boot={{ ...boot, listen }} retry={begin} />,
      );
    },
    (events) => {
      if (listener) listener(events);
      else early.push(...events);
    },
  );
}
begin();
