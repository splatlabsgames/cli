/**
 * The licenses of the software that is inside the programs. Each is the name
 * of a piece of software with its version, and the text of its license.
 */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const at = (...parts) => path.join(ROOT, ...parts);
const read = (file) => fs.readFileSync(file, "utf8").trim();
const go = (...args) =>
  execFileSync("go", args, { cwd: ROOT, encoding: "utf8" });

/** The file with them that goes beside a program. */
export const THIRD_PARTY = "THIRD_PARTY_LICENSES.txt";

/** What the license files in a package's folder say. */
function textIn(name, folder) {
  const files = fs
    .readdirSync(folder)
    .filter((file) => /^(licen[sc]e|notice|patents|copying)/i.test(file))
    .sort();
  if (!files.some((file) => /^(licen[sc]e|copying)/i.test(file)))
    throw new Error(`${name} has no license in ${folder}.`);
  return files.map((file) => read(path.join(folder, file))).join("\n\n");
}

/**
 * What is in a Go program: the Go packages it uses, Go itself, and what is
 * inside the JavaScript engine (licenses/).
 */
export function licensesOfGo(program) {
  const modules = go(
    "list",
    "-deps",
    "-f",
    "{{with .Module}}{{if not .Main}}{{.Path}} {{.Version}}\t{{.Dir}}{{end}}{{end}}",
    program,
  );
  const found = new Map(
    // golang.org/x/sys is another one on each system, but the same module.
    modules
      .split("\n")
      .filter(Boolean)
      .map((line) => line.split("\t")),
  );
  found.set(
    `Go ${go("env", "GOVERSION").trim().replace(/^go/, "")}`,
    go("env", "GOROOT").trim(),
  );
  const all = [...found].map(([name, folder]) => ({
    name,
    text: textIn(name, folder),
  }));
  for (const file of fs.readdirSync(at("licenses")).sort())
    all.push({
      name: file.replace(/\.txt$/, ""),
      text: read(at("licenses", file)),
    });
  return all;
}

/** The npm packages that are in what esbuild made, by its metafile. */
export function licensesOfPage({ outputs }) {
  const folders = new Set(
    Object.values(outputs)
      .flatMap(({ inputs }) => Object.keys(inputs))
      .map((file) => /^.*node_modules\/(@[^/]+\/)?[^/]+/.exec(file)?.[0])
      .filter(Boolean),
  );
  return [...folders].map((folder) => {
    const { name, version } = JSON.parse(read(at(folder, "package.json")));
    return { name: `${name} ${version}`, text: textIn(name, at(folder)) };
  });
}

/** Them all in one text. */
export function asText(program, all) {
  const line = "=".repeat(72);
  return [
    `${program} has the software below in it.`,
    ...all.map(({ name, text }) => `${line}\n${name}\n${line}\n\n${text}`),
    "",
  ].join("\n\n");
}
