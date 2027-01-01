/**
 * What each level of a game shows as it opens, with no script run: for a
 * picture of a level that nobody is playing, like one a site checks before
 * it shows the game to anyone.
 */
import type { Folder, Frame, Mode, Shown } from "./messages";
import { readFolder } from "./reading";

export type LevelScene = {
  /** The level's ID, and its folder in the game's: "levels/cellar". */
  id: string;
  folder: string;
  frame: Frame;
};

/**
 * Each level that has a good level.json, with the things and the hero whose
 * place and picture are known before any rule runs. A game with no window
 * has none.
 */
export function levelScenes(folder: Folder): {
  mode?: Mode;
  levels: LevelScene[];
} {
  const {
    window: mode,
    drawn,
    plan,
  } = readFolder({
    do: "check",
    folder,
    libraries: {},
    disable: [],
    seed: 1,
    ticksPerSecond: 1,
  });
  if (!mode || !drawn || !plan) return { levels: [] };
  const levels = plan.levels.flatMap((level): LevelScene[] => {
    const shown = drawn.levels.get(level.ref);
    if (!shown) return [];
    const placed = [
      ...level.things.map(({ ref }) => ({ ref, cell: drawn.cells.get(ref) })),
      // In a row, the hero is over the rest.
      { ref: plan.hero.ref, cell: shown.hero },
    ];
    const things = placed
      .flatMap(({ ref, cell }, order): { order: number; shown: Shown }[] => {
        const picture = drawn.looks.get(ref)?.own?.still;
        return cell && picture !== undefined
          ? [{ order, shown: { picture, ...cell } }]
          : [];
      })
      .sort(
        (one, other) =>
          one.shown.row - other.shown.row || one.order - other.order,
      )
      .map(({ shown }) => shown);
    return [
      {
        id: level.id,
        folder: level.folder,
        frame: {
          background: "",
          title: "",
          icon: "",
          level: shown.scene,
          ...(things.length ? { things } : {}),
        },
      },
    ];
  });
  return { mode, levels };
}
