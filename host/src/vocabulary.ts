/**
 * What scripts can say in a terminal, besides the language's own words. A
 * script that is run by itself needs only these two.
 */
import { defineVocabulary } from "@splatlabsgames/splat-script";

export const TERMINAL = defineVocabulary({
  name: "terminal",
  ownerTraits: [
    {
      key: "kind",
      values: { script: { name: "scripts", one: "a script" } },
    },
  ],
  words: [
    {
      id: "when_start",
      kind: "event",
      patterns: ["when I start"],
      example: "when I start",
      help: "As the script starts.",
    },
    {
      id: "say",
      kind: "step",
      patterns: ["say {text}"],
      example: 'say "Hello!"',
      help: "Write words in the terminal.",
      limits: { text: { min: 1, max: 1000 } },
    },
  ],
});

/** Whose a script is, when it is run by itself. */
export const SCRIPT_OWNER = { traits: { kind: "script" } };
