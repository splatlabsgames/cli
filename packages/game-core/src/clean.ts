/**
 * Takes out of some words what could do more than be read: a terminal's
 * commands, which could change its title or hide what it shows, and marks
 * that make words read in another order than they are. A tab becomes a
 * space. internal/screen has the same in Go, and tests/rules/clean.json holds
 * the two together.
 */
const NOT_SHOWN =
  /[\u0000-\u0008\u000B-\u001F\u007F-\u009F\u2028\u2029\u202A-\u202E\u2066-\u2069]/g;

export const clean = (text: string): string =>
  text.replaceAll("\t", " ").replace(NOT_SHOWN, "");
