/**
 * An addon of the game, as @splatlabsgames/addons-viewer shows it: its
 * pictures on a canvas, its sounds and its scripts. Nothing here changes the
 * addon.
 */
import { useEffect, useMemo, useState } from "react";
import { readViewed } from "@splatlabsgames/addons-viewer";
import { AddonViewer } from "@splatlabsgames/addons-viewer/react";

import { backend, pictureAt } from "./backend";

/** An address with no sound in it, for a sound that can't be read. */
const NO_SOUND = "data:,";
const NO_SOUNDS: ReadonlyMap<string, string> = new Map();

/** A few letters that are others when the words are. */
function markOf(words: string) {
  let sum = 0;
  for (let at = 0; at < words.length; at++)
    sum = (sum * 31 + words.charCodeAt(at)) | 0;
  return (sum >>> 0).toString(36);
}

export function AddonView({
  folder,
  json,
  textOf,
}: {
  /** The addon's folder in the game: addons/<name>. */
  folder: string;
  /** The words of its addon.json, as they are in the editor. */
  json: string;
  /** The words of a file that is open, as they are in the editor. */
  textOf: (path: string) => string | undefined;
}) {
  const files = useMemo(
    () => [...new Set(readViewed(json).sounds.map(({ file }) => file))],
    [json],
  );
  // A page can't play a sound from Go's own addresses, as it shows a picture.
  // So each sound is asked for, and played from an address that holds it.
  const of = `${folder}\n${json}`;
  const [read, setRead] = useState<{
    of: string;
    sounds: ReadonlyMap<string, string>;
  } | null>(null);
  useEffect(() => {
    if (!files.length) return;
    let isWanted = true;
    void Promise.all(
      files.map(
        async (file) =>
          [
            file,
            await backend.sound(`${folder}/${file}`).catch(() => NO_SOUND),
          ] as const,
      ),
    ).then((all) => {
      if (isWanted) setRead({ of, sounds: new Map(all) });
    });
    return () => {
      isWanted = false;
    };
  }, [folder, files, of]);
  const sounds = !files.length
    ? NO_SOUNDS
    : read?.of === of
      ? read.sounds
      : null;

  // The addon's file names its pictures' files with what is in them. So an
  // addon that was put in the place of another shows its own pictures.
  const mark = useMemo(() => markOf(json), [json]);
  return (
    <div className="splat-studio-addon">
      {sounds ? (
        <AddonViewer
          json={json}
          url={(file) =>
            sounds.get(file) ?? `${pictureAt(`${folder}/${file}`)}?${mark}`
          }
          text={async (file) => {
            const path = `${folder}/${file}`;
            return textOf(path) ?? (await backend.read(path)).text;
          }}
        />
      ) : null}
    </div>
  );
}
