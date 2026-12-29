/** The systems a release is made for, by the name of each one's package. */
export const SYSTEMS = [
  { name: "linux-x64", go: ["linux", "amd64"], npm: ["linux", "x64"] },
  { name: "linux-arm64", go: ["linux", "arm64"], npm: ["linux", "arm64"] },
  { name: "mac-x64", go: ["darwin", "amd64"], npm: ["darwin", "x64"] },
  { name: "mac-arm64", go: ["darwin", "arm64"], npm: ["darwin", "arm64"] },
  { name: "windows-x64", go: ["windows", "amd64"], npm: ["win32", "x64"] },
  { name: "windows-arm64", go: ["windows", "arm64"], npm: ["win32", "arm64"] },
];

/** The program's file name on a system. */
export const programOf = ({ go: [os] }) =>
  os === "windows" ? "splatscript.exe" : "splatscript";
