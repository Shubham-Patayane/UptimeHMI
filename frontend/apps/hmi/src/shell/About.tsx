import { useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import { Dialog } from "../components/Dialog.tsx";
import logo from "../brand/uptimehmi-icon.svg";
import "./about.css";

/** The version in pyproject.toml, filled in by vite.config.ts. */
declare const __APP_VERSION__: string;

/** Where users get the source of this version. A changed version must link to its own source here. */
const SOURCE = "https://github.com/UptimeHMI/UptimeHMI";
const WEBSITE = "https://uptimehmi.com/";

/** The texts are part of the app, so they can be read on a plant network without internet. */
const texts = {
  License: () => import("../../../../../LICENSE?raw"),
  "Notices and additional terms": () => import("../../../../../NOTICE?raw"),
};
type Text = keyof typeof texts;

/** A button that opens the copyright, license and source information. */
export function About({
  className,
  label,
  children,
}: {
  className: string;
  label: string;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        className={className}
        title={label}
        aria-label={label}
        onClick={() => setOpen(true)}
      >
        {children}
      </button>
      {open && createPortal(<AboutDialog onClose={() => setOpen(false)} />, document.body)}
    </>
  );
}

function AboutDialog({ onClose }: { onClose: () => void }) {
  const [shown, setShown] = useState<Text>();
  const [text, setText] = useState("");
  const show = async (name: Text) => {
    if (shown === name) return setShown(undefined);
    setShown(name);
    setText("Loading…");
    try {
      setText((await texts[name]()).default);
    } catch {
      setText("This text could not be loaded. Reload the page and try again.");
    }
  };
  return (
    <Dialog className="about" labelledBy="about-title" onClose={onClose}>
      <header>
        <img src={logo} alt="UptimeHMI logo" />
        <div>
          <h2 id="about-title">UptimeHMI</h2>
          <span>Version {__APP_VERSION__}</span>
        </div>
        <button type="button" className="btn" aria-label="Close" onClick={onClose}>
          <X />
        </button>
      </header>
      <p>
        <b>© 2026 UptimeHMI, an open-source project</b>
      </p>
      <p>
        Free software under the GNU Affero General Public License, version 3 or later, with
        additional terms. You may use it, change it and pass it on under that license. The UptimeHMI
        name and the logo must stay. It comes with no warranty.
      </p>
      <dl>
        <dt>Source code</dt>
        <dd>
          <a href={SOURCE} target="_blank" rel="noreferrer">
            {SOURCE.replace("https://", "")}
          </a>
        </dd>
        <dt>Website</dt>
        <dd>
          <a href={WEBSITE} target="_blank" rel="noreferrer">
            uptimehmi.com
          </a>
        </dd>
      </dl>
      <div className="about-texts">
        {(Object.keys(texts) as Text[]).map((name) => (
          <button
            type="button"
            className="btn"
            key={name}
            aria-expanded={shown === name}
            onClick={() => void show(name)}
          >
            {name}
          </button>
        ))}
      </div>
      {shown && (
        <pre tabIndex={0} role="region" aria-label={shown}>
          {text}
        </pre>
      )}
    </Dialog>
  );
}
