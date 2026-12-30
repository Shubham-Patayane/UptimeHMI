import type { CSSProperties, ReactNode } from "react";
import { LogOut, Pin, PinOff, type LucideIcon } from "lucide-react";
import type { User } from "@uptimehmi/model/protocol.ts";
import "./rail.css";

/** The version in pyproject.toml, filled in by vite.config.ts. */
declare const __APP_VERSION__: string;

type RailItem<Key extends string> = {
  key: Key;
  title: string;
  icon: LucideIcon;
  /** Shown beside the name when it is not 0, such as the active alarms. */
  count?: number;
};
type RailGroup<Key extends string> = { title: string; items: RailItem<Key>[] };

type Props<Key extends string> = {
  /** What the menu is for, for screen readers. */
  label: string;
  brand: ReactNode;
  user: User;
  groups: RailGroup<Key>[];
  active: Key;
  onPick: (key: Key) => void;
  /** Only the symbols, on a floating bar. */
  mini?: boolean;
  /** Beside the page. Unpinned, it hides when the mouse leaves. */
  pinned?: boolean;
  onPin?: () => void;
  onSignOut: () => void;
};

/** The side menu: the logo, groups of pages and who is signed in. */
export function RailFrame<Key extends string>({
  label,
  brand,
  user,
  groups,
  active,
  onPick,
  mini = false,
  pinned = true,
  onPin,
  onSignOut,
}: Props<Key>) {
  const pinTitle = pinned ? "Unpin the menu, so it hides by itself" : "Keep the menu open";
  // A narrow window shows the menu as rows of up to five pages.
  const columns = Math.min(5, groups.flatMap((group) => group.items).length);
  return (
    <aside className="rail" data-mini={mini} style={{ "--rail-columns": columns } as CSSProperties}>
      <div className="rail-head">
        {brand}
        {onPin && (
          <button
            type="button"
            className="rail-pin"
            onClick={onPin}
            title={pinTitle}
            aria-label="Pin the menu"
            aria-pressed={pinned}
          >
            {pinned ? <Pin size={15} /> : <PinOff size={15} />}
          </button>
        )}
      </div>
      <nav aria-label={label}>
        {groups.map(({ title, items }) => (
          <div key={title} style={{ display: "contents" }}>
            <span className="section">
              <span>{title}</span>
            </span>
            {items.map(({ key, title: name, icon: Icon, count }) => (
              <button
                key={key}
                className={active === key ? "active" : ""}
                title={mini ? name : undefined}
                onClick={() => onPick(key)}
              >
                <Icon />
                <span className="rail-label">{name}</span>
                {!!count && (
                  <span className="rail-count">{mini ? ` ${count}` : ` (${count})`}</span>
                )}
              </button>
            ))}
          </div>
        ))}
      </nav>
      <footer>
        <div className="rail-user">
          <span
            className="rail-avatar"
            aria-hidden="true"
            title={mini ? `${user.name}, ${user.role} · v${__APP_VERSION__}` : undefined}
          >
            {user.name.slice(0, 1).toUpperCase()}
          </span>
          <div className="rail-user-info">
            <strong>{user.name}</strong>
            <span>
              {user.role}
              <small title={`UptimeHMI version ${__APP_VERSION__}`}>v{__APP_VERSION__}</small>
            </span>
          </div>
          {!user.local && (
            <button
              type="button"
              className="rail-logout"
              onClick={onSignOut}
              title="Sign out / Switch user"
              aria-label="Sign out / Switch user"
            >
              <LogOut size={16} />
            </button>
          )}
        </div>
      </footer>
    </aside>
  );
}
