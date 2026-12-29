/**
 * Writes the specification's examples to tests/spec, from the clone of
 * github.com/splatlabsgames/splat-script that is named:
 *
 *   pnpm spec:tests ../splat-script
 *
 * Its pages were written for a village, with people and doors, at 20 ticks a
 * second. An example fits when it reads as cleanly in a terminal, and writes
 * what its page says.
 */
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { isDeepStrictEqual } from "node:util";

import {
  play,
  printed,
  SHARED,
  type Printed,
  type SharedTest,
} from "../test/support/shared";

/** What the language's own tests read its pages with. */
type SpecReader = {
  specPages(folder: string): Map<string, string>;
  specScripts(
    file: string,
    page: string,
  ): {
    scripts: readonly { who: string; source: string }[];
    libraries: ReadonlyMap<string, string>;
    files: ReadonlyMap<string, string>;
    logs?: readonly Printed[];
    seconds: number;
  }[];
};

const clone = process.argv[2];
if (!clone) {
  console.error(
    "Name a clone of splat-script: pnpm spec:tests ../splat-script",
  );
  process.exit(2);
}
const language = path.resolve(clone, "packages/splat-script");
const { specPages, specScripts } = (await import(
  pathToFileURL(path.join(language, "test/support/spec.ts")).href
)) as SpecReader;

const folder = path.join(SHARED, "spec");
fs.rmSync(folder, { recursive: true, force: true });

function write(file: string, text: string) {
  const to = path.join(folder, file);
  fs.mkdirSync(path.dirname(to), { recursive: true });
  fs.writeFileSync(to, text);
}

let examples = 0;
let fit = 0;
for (const [file, text] of specPages(path.join(language, "spec"))) {
  const page = file.replace(".md", "");
  let number = 0;
  for (const { scripts: cast, libraries, files, logs, seconds } of specScripts(
    file,
    text,
  )) {
    if (!logs) continue;
    examples += 1;
    // One script runs in a terminal, and these are several.
    if (cast.length !== 1) continue;
    const scripts = new Map([
      ["main", `${cast[0]!.source}\n`],
      ...[...libraries].map(([name, source]) => [name, `${source}\n`] as const),
    ]);
    const about = `An example on ${page}`;
    const played = play(scripts, { about, seconds }, files);
    if (played.problems.length) continue;
    if (!isDeepStrictEqual(printed(played, "out", logs), logs)) continue;
    const wanted: SharedTest = { about, seconds, prints: [...logs] };
    const notes = printed(played, "note");
    if (notes.length) wanted.notes = notes;
    if (played.over) wanted.over = played.over;
    if (Object.keys(played.saved).length) wanted.saved = played.saved;
    number += 1;
    fit += 1;
    for (const [name, source] of scripts)
      write(`${page}-${number}/${name}.splatscript`, source);
    for (const [name, text] of files)
      if (cast[0]!.source.includes(name))
        write(`${page}-${number}/${name}`, text);
    write(
      `${page}-${number}/test.json`,
      `${JSON.stringify(wanted, null, 2)}\n`,
    );
  }
}
console.log(`${fit} of the ${examples} examples fit in a terminal.`);
