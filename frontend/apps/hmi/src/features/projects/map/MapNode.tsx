import type { LucideIcon } from "lucide-react";
import type { MapPart } from "./mapParts.ts";

type Props = {
  part: MapPart;
  icon: LucideIcon;
  /** Another project is pointed at. */
  dim: boolean;
  onPoint: (project?: string) => void;
};

/** One box on the map. With an address it is a link; pages of a project open in their own tab. */
export function MapNode({ part, icon: Icon, dim, onPoint }: Props) {
  const { key, name, note, tone, project, owner, href, title } = part;
  const shared = {
    className: `map-node ${tone}`,
    "data-part": key,
    "data-dim": dim,
    title,
    ...(project && {
      onPointerEnter: () => onPoint(project),
      onPointerLeave: () => onPoint(),
      onFocus: () => onPoint(project),
      onBlur: () => onPoint(),
    }),
  };
  const content = (
    <>
      <span className="map-icon">
        <Icon />
      </span>
      <span className="map-text">
        <b>{name}</b>
        <small>
          {note}
          {owner && <span className="map-owner">, {owner}</span>}
        </small>
      </span>
    </>
  );
  if (!href) return <div {...shared}>{content}</div>;
  const own = href.startsWith("#") ? {} : { target: "_blank", rel: "noreferrer" };
  return (
    <a {...shared} {...own} href={href}>
      {content}
    </a>
  );
}
