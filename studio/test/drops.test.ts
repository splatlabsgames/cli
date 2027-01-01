import assert from "node:assert/strict";
import { test } from "node:test";

import { hasFiles, refuseFiles } from "../src/drops";

/** What is dragged over the window, and what the page said of it. */
function dragged(types: string[], isTaken = false) {
  const event = {
    defaultPrevented: isTaken,
    dataTransfer: { types, dropEffect: isTaken ? "copy" : "move" },
    preventDefault() {
      event.defaultPrevented = true;
    },
  };
  refuseFiles(event as unknown as DragEvent);
  return {
    isCancelled: event.defaultPrevented,
    effect: event.dataTransfer.dropEffect,
  };
}

test("files are told by either of their names", () => {
  assert.equal(hasFiles(["Files"]), true);
  assert.equal(hasFiles(["text/plain", "text/uri-list"]), true);
  assert.equal(hasFiles(["text/plain", "text/html"]), false);
  assert.equal(hasFiles([]), false);
});

test("files that nothing took are refused", () => {
  assert.deepEqual(dragged(["Files"]), { isCancelled: true, effect: "none" });
  assert.deepEqual(dragged(["text/uri-list"]), {
    isCancelled: true,
    effect: "none",
  });
});

test("files that the Files panel took are left to it", () => {
  assert.deepEqual(dragged(["Files"], true), {
    isCancelled: true,
    effect: "copy",
  });
});

test("words that are dragged are left to the page", () => {
  assert.deepEqual(dragged(["text/plain"]), {
    isCancelled: false,
    effect: "move",
  });
});

test("a drag that carries nothing is left alone", () => {
  const event = { defaultPrevented: false, dataTransfer: null };
  refuseFiles(event as unknown as DragEvent);
  assert.equal(event.defaultPrevented, false);
});
