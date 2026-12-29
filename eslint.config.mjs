import tseslint from "typescript-eslint";

export default tseslint.config(tseslint.configs.recommended, {
  // It runs in a bare JavaScript engine: nothing of Node's or a browser's.
  files: ["host/src/**/*.ts"],
  rules: {
    "no-restricted-imports": [
      "error",
      {
        patterns: [
          {
            group: ["node:*"],
            message: "The engine in the splatscript command has no Node.",
          },
        ],
      },
    ],
  },
});
