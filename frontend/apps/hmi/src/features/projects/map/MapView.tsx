import { useState, type ReactNode } from "react";
import { Cpu, Monitor, MonitorDown, MonitorPlay, Server, Unplug } from "lucide-react";
import { MapNode } from "./MapNode.tsx";
import type { MapPart, SystemParts } from "./mapParts.ts";
import { useWires } from "./useWires.ts";
import "./map.css";

function Column({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="map-column">
      <h2>{title}</h2>
      <div>{children}</div>
    </div>
  );
}

/** The map: panels, server, projects and PLCs from left to right, with lines between them. */
export function MapView({ parts }: { parts: SystemParts }) {
  const { box, drawn } = useWires(parts.wires);
  const [pointed, setPointed] = useState<string>();
  const dim = (project?: string) => !!pointed && !!project && project !== pointed;
  const node = (part: MapPart, icon: typeof Cpu) => (
    <MapNode key={part.key} part={part} icon={icon} dim={dim(part.project)} onPoint={setPointed} />
  );
  return (
    <div className="map-frame">
      <section className="card system-map" ref={box} aria-label="Connections">
        <svg aria-hidden="true">
          {drawn.map(({ from, to, tone, project, d }) => (
            <path key={`${from} ${to}`} d={d} className={tone} data-dim={dim(project)} />
          ))}
        </svg>
        <Column title="Panels and PCs">
          {parts.panels.map((part) => node(part, part.key === "panels" ? Monitor : MonitorDown))}
        </Column>
        <Column title="Server">{node(parts.server, Server)}</Column>
        <Column title="Projects">{parts.projects.map((part) => node(part, MonitorPlay))}</Column>
        <Column title="PLCs">
          {parts.plcs.length ? (
            parts.plcs.map((part) => node(part, part.tone === "bad" ? Unplug : Cpu))
          ) : (
            <p className="map-none">No PLC connected yet</p>
          )}
        </Column>
      </section>
    </div>
  );
}
