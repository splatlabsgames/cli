import { useEffect, useState } from "react";

import { backend, type Licenses } from "./backend";
import { Dialog } from "./dialog";

/** A license, which is opened by its name. */
function License({ name, text }: { name: string; text: string }) {
  return (
    <details className="splat-studio-license">
      <summary>{name}</summary>
      <pre tabIndex={0} role="group" aria-label={name}>
        {text}
      </pre>
    </details>
  );
}

/** What this program is, and the licenses of it and of what is inside it. */
export function AboutDialog({
  name,
  version,
  onClose,
}: {
  name: string;
  version: string;
  onClose: () => void;
}) {
  const [licenses, setLicenses] = useState<Licenses | null>(null);
  const [why, setWhy] = useState("");
  useEffect(() => {
    backend
      .licenses()
      .then(setLicenses, (error: Error) => setWhy(error.message));
  }, []);
  return (
    <Dialog title={`About ${name}`} onClose={onClose}>
      <div>
        <p className="splat-studio-about-name">{name}</p>
        <p>Version {version}</p>
      </div>
      {why ? <p role="alert">{why}</p> : null}
      {licenses ? (
        <>
          <License name={`${name}’s license`} text={licenses.own} />
          <h3>Other software inside it</h3>
          <div>
            {licenses.others.map((each) => (
              <License key={each.name} {...each} />
            ))}
          </div>
        </>
      ) : null}
    </Dialog>
  );
}
