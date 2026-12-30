/** Types for project widget scripts that run in the sandboxed frame. */
type WidgetValue = string | number | boolean | null;

interface WidgetTag {
  id: string;
  label: string;
  unit: string;
  type: string;
  min: number;
  max: number;
  writable: boolean;
}

interface WidgetState {
  label: string;
  props: Record<string, string | number | boolean>;
  tag: WidgetTag | null;
  value: WidgetValue;
  values: Record<string, WidgetValue>;
  theme: Record<string, string>;
}

interface UptimeHmi {
  readonly state: WidgetState | null;
  onUpdate(listener: (state: WidgetState) => void): () => void;
  write(tag: string, value: string | number | boolean): number;
  h(type: string, props: Record<string, unknown> | null, ...children: unknown[]): Node;
  Fragment: string;
}

declare const uptime_hmi: UptimeHmi;

declare namespace JSX {
  interface Element extends Node {}
  interface IntrinsicElements {
    [name: string]: Record<string, unknown>;
  }
}
