/**
 * Gives the command its next version, in package.json, and puts the
 * changelog's "Unreleased" notes under it. The packages in packages/ get the
 * same version: they are released together. The release workflow commits
 * what this changes.
 *
 *   node scripts/release.mjs --bump minor --today 2026-12-29
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";

/**
 * The npm packages in packages/, by their folders, in the order they are
 * published: one that needs another comes after it.
 */
export const PACKAGES = ["game-core", "web-player"];

/** Something the person releasing has to put right first. */
export class ReleaseProblem extends Error {}

export function nextVersion(version, bump) {
  const parts = /^(\d+)\.(\d+)\.(\d+)$/.exec(version);
  if (!parts)
    throw new ReleaseProblem(`"${version}" isn't a plain x.y.z version.`);
  const [major, minor, patch] = parts.slice(1).map(Number);
  if (bump === "major") return `${major + 1}.0.0`;
  if (bump === "minor") return `${major}.${minor + 1}.0`;
  if (bump === "patch") return `${major}.${minor}.${patch + 1}`;
  throw new ReleaseProblem(`"${bump}" isn't patch, minor or major.`);
}

/** A package.json's text, with its version changed and nothing else. */
export const versioned = (manifest, old, version) =>
  manifest.replace(`"version": "${old}"`, `"version": "${version}"`);

const UNRELEASED = /^## Unreleased[ \t]*\n([^]*?)(?=^## |$(?![^]))/m;

/** What the notes are, and the changelog with them under the version. */
export function datedChangelog(changelog, version, today) {
  const notes = UNRELEASED.exec(changelog)?.[1].trim();
  if (!notes)
    throw new ReleaseProblem(
      'CHANGELOG.md has no notes under "## Unreleased". Write what changed there first.',
    );
  return {
    notes,
    changelog: changelog.replace(UNRELEASED, (_all, _notes, at) =>
      [
        `## Unreleased\n\n## ${version} (${today})\n\n${notes}\n`,
        changelog.slice(at + _all.length) ? "\n" : "",
      ].join(""),
    ),
  };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
  const { values } = parseArgs({
    options: {
      bump: { type: "string" },
      today: {
        type: "string",
        default: new Date().toISOString().slice(0, 10),
      },
      // Where to write the notes, for the release on GitHub.
      notes: { type: "string" },
    },
  });
  const manifestFile = path.join(root, "package.json");
  const changelogFile = path.join(root, "CHANGELOG.md");
  try {
    const manifest = fs.readFileSync(manifestFile, "utf8");
    const { version: old } = JSON.parse(manifest);
    const version = nextVersion(old, values.bump ?? "");
    const { notes, changelog } = datedChangelog(
      fs.readFileSync(changelogFile, "utf8"),
      version,
      values.today,
    );
    fs.writeFileSync(manifestFile, versioned(manifest, old, version));
    for (const name of PACKAGES) {
      const file = path.join(root, "packages", name, "package.json");
      const own = fs.readFileSync(file, "utf8");
      fs.writeFileSync(file, versioned(own, JSON.parse(own).version, version));
    }
    fs.writeFileSync(changelogFile, changelog);
    if (values.notes) fs.writeFileSync(values.notes, `${notes}\n`);
    console.log(version);
  } catch (problem) {
    if (!(problem instanceof ReleaseProblem)) throw problem;
    console.error(problem.message);
    process.exitCode = 1;
  }
}
