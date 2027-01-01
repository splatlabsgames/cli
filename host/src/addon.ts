/**
 * Checks an addon that someone wants in their game. What an addon is, and
 * what can be wrong with one, is the addon format's to say: the same package
 * is what Splat Labs writes and reads them with.
 */
import {
  addonFileNames,
  checkAddonFiles,
  isAddonPointer,
  readAddon,
  type AddonProblem,
} from "@splatlabsgames/addon-format";

import type { AddonRead, AddonRequest, Problem } from "./messages";
import { bytesOf } from "./web";

const told = ({ kind, code, message, at }: AddonProblem): Problem => ({
  script: "",
  path: at,
  line: 0,
  start: 0,
  end: 0,
  severity: kind,
  code: `addon/${code}`,
  message,
});

export async function checkAddon({
  text,
  files,
}: AddonRequest): Promise<AddonRead> {
  const { addon, problems } = readAddon(text);
  const refused = (...more: AddonProblem[]): AddonRead => ({
    is: "addon",
    problems: [...problems, ...more].map(told),
  });
  // (One of a kind that isn't known has only a warning, and can't be used.)
  if (!addon) return refused();
  if (isAddonPointer(addon))
    return refused({
      kind: "error",
      code: "fetch.pointer",
      at: "use",
      message: `This only says that the addon is at ${addon.use}, and addons can't be downloaded yet. Export the addon itself.`,
    });
  const bytes = new Map(
    Object.entries(files).map(([name, start]) => [name, bytesOf(start)]),
  );
  const wrong = await checkAddonFiles(addon, bytes);
  if (wrong.some(({ kind }) => kind === "error")) return refused(...wrong);
  return {
    ...refused(...wrong),
    addon: { name: addon.name, files: addonFileNames(addon) },
  };
}
