#!/usr/bin/env node
// Runs the splatscript program for this system. It is in a package of its own,
// like @splatscript/linux-x64, and npm installs only the one that fits.
import { spawn } from "node:child_process";
import { createRequire } from "node:module";

const SYSTEMS = { linux: "linux", darwin: "mac", win32: "windows" };
const DOWNLOADS = "https://github.com/splatlabsgames/cli/releases";

const { platform, arch } = process;
const name = `${SYSTEMS[platform] ?? platform}-${arch}`;
const file = platform === "win32" ? "splatscript.exe" : "splatscript";

function fail(message) {
  console.error(message);
  process.exit(1);
}

let program;
try {
  program = createRequire(import.meta.url).resolve(
    `@splatscript/${name}/bin/${file}`,
  );
} catch {
  fail(
    SYSTEMS[platform] && ["x64", "arm64"].includes(arch)
      ? `The package @splatscript/${name} is missing. Install splatscript again, without leaving out optional packages.`
      : `There is no splatscript for this system (${platform} ${arch}). It is made for Linux, Mac and Windows, on x64 and arm64: ${DOWNLOADS}`,
  );
}

const child = spawn(program, process.argv.slice(2), { stdio: "inherit" });
child.on("error", ({ message }) =>
  fail(`splatscript couldn't start: ${message}`),
);
// Ctrl+C goes to the program too, which keeps the game before it stops.
process.on("SIGINT", () => {});
for (const signal of ["SIGTERM", "SIGHUP"])
  process.on(signal, () => child.kill(signal));
child.on("exit", (code, signal) => {
  if (code !== null) process.exit(code);
  process.removeAllListeners(signal);
  process.kill(process.pid, signal);
});
