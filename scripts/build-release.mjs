/**
 * Makes everything a release has, in dist/:
 *
 *   dist/npm/<package>      Each npm package, ready for `pnpm publish`
 *   dist/downloads          An archive for each system, and their checksums
 *
 *   pnpm release:build
 */
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { programOf, SYSTEMS } from "./systems.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const at = (...parts) => path.join(ROOT, ...parts);
const run = (program, args, options = {}) =>
  execFileSync(program, args, { cwd: ROOT, encoding: "utf8", ...options });
const write = (file, text) => {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text);
};

const { version } = JSON.parse(fs.readFileSync(at("package.json"), "utf8"));
const REPO = "https://github.com/splatlabsgames/cli";
const THIRD_PARTY = "THIRD_PARTY_LICENSES.txt";

/** What every package's package.json has. */
const COMMON = {
  version,
  license: "MIT",
  homepage: "https://splatscript.com",
  repository: { type: "git", url: `git+${REPO}.git` },
  bugs: `${REPO}/issues`,
};

/**
 * The licenses of what is in the program: the Go packages it uses, Go itself,
 * and what is inside the JavaScript engine (licenses/).
 */
function thirdParty() {
  const modules = run("go", [
    "list",
    "-deps",
    "-f",
    "{{with .Module}}{{if not .Main}}{{.Path}} {{.Version}}\t{{.Dir}}{{end}}{{end}}",
    "./cmd/splat",
  ]);
  const found = new Map(
    // golang.org/x/sys is another one on each system, but the same module.
    modules
      .split("\n")
      .filter(Boolean)
      .map((line) => line.split("\t")),
  );
  found.set(
    `Go ${run("go", ["env", "GOVERSION"]).trim().replace(/^go/, "")}`,
    run("go", ["env", "GOROOT"]).trim(),
  );
  const parts = [...found].map(([name, folder]) => {
    const files = fs
      .readdirSync(folder)
      .filter((file) => /^(licen[sc]e|notice|patents|copying)/i.test(file))
      .sort();
    if (!files.some((file) => /^(licen[sc]e|copying)/i.test(file)))
      throw new Error(`${name} has no license in ${folder}.`);
    const texts = files.map((file) =>
      fs.readFileSync(path.join(folder, file), "utf8").trim(),
    );
    return [name, texts.join("\n\n")];
  });
  for (const file of fs.readdirSync(at("licenses")).sort())
    parts.push([
      file.replace(/\.txt$/, ""),
      fs.readFileSync(at("licenses", file), "utf8").trim(),
    ]);
  const line = "=".repeat(72);
  return [
    "The splat program has the software below in it.",
    ...parts.map(([name, text]) => `${line}\n${name}\n${line}\n\n${text}`),
    "",
  ].join("\n\n");
}

fs.rmSync(at("dist"), { recursive: true, force: true });
run("pnpm", ["build:host"], {
  stdio: "inherit",
  shell: process.platform === "win32",
});

const licenses = thirdParty();
const license = fs.readFileSync(at("LICENSE"), "utf8");
const downloads = at("dist", "downloads");
fs.mkdirSync(downloads, { recursive: true });

for (const system of SYSTEMS) {
  const {
    name,
    go: [os, arch],
    npm: [npmOs, cpu],
  } = system;
  const folder = at("dist", "npm", name);
  const program = programOf(system);
  run(
    "go",
    [
      "build",
      "-trimpath",
      "-ldflags",
      `-s -w -X github.com/splatlabsgames/cli/internal/cli.Version=${version}`,
      "-o",
      path.join(folder, "bin", program),
      "./cmd/splat",
    ],
    { env: { ...process.env, CGO_ENABLED: "0", GOOS: os, GOARCH: arch } },
  );
  write(path.join(folder, "LICENSE"), license);
  write(path.join(folder, THIRD_PARTY), licenses);
  write(
    path.join(folder, "README.md"),
    `# @splatscript/${name}\n\nThe [splatscript](https://www.npmjs.com/package/splatscript) program for one kind of system.\nInstall \`splatscript\`, which picks the right one.\n`,
  );
  write(
    path.join(folder, "package.json"),
    `${JSON.stringify(
      {
        name: `@splatscript/${name}`,
        description: `The splat program for ${name}. Install "splatscript", not this.`,
        ...COMMON,
        os: [npmOs],
        cpu: [cpu],
        files: ["bin", THIRD_PARTY],
        // pnpm would leave out that the program can be run.
        publishConfig: {
          access: "public",
          executableFiles: [`bin/${program}`],
        },
      },
      null,
      2,
    )}\n`,
  );

  // The download has the program at the top, next to its licenses.
  const title = `splat-${version}-${name}`;
  const staged = at("dist", "staged", title);
  fs.mkdirSync(staged, { recursive: true });
  fs.copyFileSync(
    path.join(folder, "bin", program),
    path.join(staged, program),
  );
  write(path.join(staged, "LICENSE.txt"), license);
  write(path.join(staged, THIRD_PARTY), licenses);
  if (os === "windows")
    run("zip", ["-qr", path.join(downloads, `${title}.zip`), title], {
      cwd: at("dist", "staged"),
    });
  else
    run("tar", ["-czf", path.join(downloads, `${title}.tar.gz`), title], {
      cwd: at("dist", "staged"),
    });
  console.log(`Built ${name}`);
}
fs.rmSync(at("dist", "staged"), { recursive: true });

const main = at("dist", "npm", "splatscript");
fs.cpSync(at("npm", "splatscript"), main, { recursive: true });
fs.copyFileSync(at("CHANGELOG.md"), path.join(main, "CHANGELOG.md"));
write(path.join(main, "LICENSE"), license);
write(path.join(main, THIRD_PARTY), licenses);
write(
  path.join(main, "package.json"),
  `${JSON.stringify(
    {
      name: "splatscript",
      description: "Runs games written in Splat Script in your terminal.",
      keywords: [
        "splat-script",
        "splatscript",
        "cli",
        "programming-language",
        "text-adventure",
        "game",
      ],
      ...COMMON,
      type: "module",
      engines: { node: ">=18" },
      // The old name of the command still works.
      bin: { splat: "bin/splat.js", splatscript: "bin/splat.js" },
      files: ["bin", "CHANGELOG.md", THIRD_PARTY],
      // Just this version of each: they are one program.
      optionalDependencies: Object.fromEntries(
        SYSTEMS.map(({ name }) => [`@splatscript/${name}`, version]),
      ),
      publishConfig: { access: "public" },
    },
    null,
    2,
  )}\n`,
);

write(
  path.join(downloads, "checksums.txt"),
  fs
    .readdirSync(downloads)
    .sort()
    .map((file) => {
      const bytes = fs.readFileSync(path.join(downloads, file));
      return `${createHash("sha256").update(bytes).digest("hex")}  ${file}\n`;
    })
    .join(""),
);
console.log(`Version ${version} is in dist/.`);
