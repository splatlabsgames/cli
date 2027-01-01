import { useState } from "react";
import { createRoot } from "react-dom/client";
import { PickList } from "@splatlabsgames/ui";
import "@splatlabsgames/ui/styles.css";
import type { Saved } from "@splatscript/game-core";
import { GamePlayer } from "@splatscript/web-player";
import "@splatscript/web-player/styles.css";

import "./page.css";

/** The games that scripts/example.mjs made files of. The last has a window. */
const GAMES = ["cheese-cellar", "stolen-colors", "level-two"];
/** Not a game at all, to see what the player says of one. */
const BROKEN = "a broken file";
const NOT_A_GAME = new TextEncoder().encode("This is no game.");

/** What each game wrote, for as long as the page is there. */
const kept = new Map<string, Saved>();

function Page() {
  const [name, setName] = useState(GAMES[0]!);
  const [isPlaying, setIsPlaying] = useState(false);
  return (
    <main className="page">
      <h1>Games on a page</h1>
      <div className="picks">
        <PickList
          label="Game"
          value={name}
          from={[...GAMES, BROKEN]}
          onPick={setName}
        />
        <p role="status">{isPlaying ? "It is played." : "It isn't played."}</p>
      </div>
      <div className="stage">
        {/* Another game is another player, with nothing of the last one. */}
        <GamePlayer
          key={name}
          {...(name === BROKEN
            ? { file: NOT_A_GAME }
            : { src: `games/${name}.game` })}
          saved={kept.get(name)}
          onSaved={(saved) => kept.set(name, saved)}
          onPlaying={setIsPlaying}
          onProblem={(problems) => console.log(problems.join("\n"))}
        />
      </div>
    </main>
  );
}

createRoot(document.getElementById("page")!).render(<Page />);
