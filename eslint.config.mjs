import tseslint from "typescript-eslint";

export default tseslint.config(
  // What a package is built into.
  { ignores: ["packages/*/dist/**", "packages/*/example/dist/**"] },
  tseslint.configs.recommended,
  {
    // It runs in a bare JavaScript engine: nothing of Node's or a browser's.
    files: ["packages/game-core/src/**/*.ts"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: ["node:*"],
              message: "The engine in the splat command has no Node.",
            },
          ],
        },
      ],
    },
  },
  {
    // It runs in a web view or on a page, and what Studio's can ask of Go
    // is in one file.
    files: [
      "apps/studio/page/src/**/*.{ts,tsx}",
      "shared/window/page/src/**/*.ts",
      "packages/web-player/src/**/*.{ts,tsx}",
      "packages/web-player/example/**/*.tsx",
    ],
    ignores: ["apps/studio/page/src/backend.ts"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [{ group: ["node:*"], message: "The page has no Node." }],
        },
      ],
      "no-restricted-properties": [
        "error",
        { property: "studioCall", message: "Ask through backend.ts." },
        { property: "studioEvents", message: "Ask through backend.ts." },
        { property: "innerHTML", message: "Show it as text." },
      ],
      "no-restricted-syntax": [
        "error",
        {
          selector: "JSXAttribute[name.name='dangerouslySetInnerHTML']",
          message: "Show it as text.",
        },
      ],
      "no-eval": "error",
      "no-new-func": "error",
    },
  },
);
