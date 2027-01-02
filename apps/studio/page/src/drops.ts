// What a page does with files that are dragged over it.

/**
 * Whether what is dragged is files. (On Linux the web view doesn't say that
 * they are files, only that it is a list of addresses.)
 */
export const hasFiles = (types: readonly string[]) =>
  types.includes("Files") || types.includes("text/uri-list");

/**
 * For `dragover` on the window, which hears of it last. Files that no part of
 * the page has taken by then are refused, so that the program they come from
 * knows that nothing is done with them. (Only cancelling the event would take
 * them, and as moved here: a program may then delete its own.)
 */
export function refuseFiles(event: DragEvent) {
  const dragged = event.dataTransfer;
  if (event.defaultPrevented || !dragged || !hasFiles(dragged.types)) return;
  event.preventDefault();
  dragged.dropEffect = "none";
}

/** For `drop` on the window: a dropped file must never take the page's place. */
export const keepPage = (event: Event) => event.preventDefault();
