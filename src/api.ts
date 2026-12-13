// The surface every theme and animation is written against.
import type { RGB } from "./color";
import type { Key } from "./keyboard";
import type { Metrics } from "./metrics";
import { BLACK } from "./color";

/** One frame of light for the whole station. Themes paint it; animations paint over it. */
export class Frame {
  fans = { top: BLACK as RGB, middle: BLACK as RGB, bottom: BLACK as RGB };
  cpu: RGB = BLACK;
  logo: RGB = BLACK;
  bar: RGB = BLACK;
  keys: RGB[];
  constructor(public layout: Key[], keyCount: number) { this.keys = Array(keyCount).fill(BLACK); }

  private byName = new Map<string, Key>();
  /** Set one key by its name ("Enter", "F5", "Space", "W"...). */
  key(name: string, c: RGB) {
    if (!this.byName.size) this.layout.forEach((k) => this.byName.set(k.name, k));
    const k = this.byName.get(name);
    if (k) this.keys[k.index] = c;
  }
  getKey(name: string): Key | undefined {
    if (!this.byName.size) this.layout.forEach((k) => this.byName.set(k.name, k));
    return this.byName.get(name);
  }
  /** Paint every key from a function of its geometry (x 0..18, y 0..6 in key units). */
  eachKey(fn: (k: Key, current: RGB) => RGB) { for (const k of this.layout) this.keys[k.index] = fn(k, this.keys[k.index]); }
  fill(c: RGB) { this.keys.fill(c); }
  /** Fans, cooler, logo and light bar at once. */
  fillCase(c: RGB) { this.fans = { top: c, middle: c, bottom: c }; this.cpu = c; this.logo = c; this.bar = c; }
}

export interface Ctx {
  /** seconds since this theme (or animation) started */
  t: number;
  /** seconds since the last frame */
  dt: number;
  m: Metrics;
}

/** What each light means. Shown in the top-bar tooltip so a glance tells you what you're looking at. */
export interface Legend {
  top?: string; middle?: string; bottom?: string; cpu?: string; keyboard?: string; logo?: string;
}

export interface Theme {
  name: string;
  description: string;
  legend: Legend;
  /** Called every frame (~30fps). The frame starts black each time. */
  render(f: Frame, ctx: Ctx): void;
}

export interface Animation {
  name: string;
  description: string;
  /** seconds */
  duration: number;
  /** Paints over the theme's frame. p is progress 0..1. */
  render(f: Frame, ctx: Ctx & { p: number }): void;
}

export const defineTheme = (t: Theme) => t;
export const defineAnimation = (a: Animation) => a;

export * from "./color";
export { GROUPS, KB_WIDTH, KB_HEIGHT } from "./keyboard";
export type { Key } from "./keyboard";
export type { Metrics } from "./metrics";
