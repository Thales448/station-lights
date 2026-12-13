// The surface every theme and animation is written against. Browser-safe: the visual guide runs this same code.
import type { RGB } from "./color";
import type { Key } from "./keyboard";
import type { Metrics } from "./metrics";
import { BLACK } from "./color";

/** LEDs per RAM stick (Kingston FURY Beast DDR5 RGB has 12). Real device counts are resampled to this. */
export const RAM_LEDS = 12;

/** One frame of light for the whole station. Themes paint it; animations paint over it. */
export class Frame {
  fans = { top: BLACK as RGB, middle: BLACK as RGB, bottom: BLACK as RGB };
  cpu: RGB = BLACK;
  logo: RGB = BLACK;
  bar: RGB = BLACK;
  /** RAM sticks, each a column of LEDs listed bottom to top. Reaches hardware once OpenRGB can see the sticks. */
  ram: RGB[][] = [Array(RAM_LEDS).fill(BLACK), Array(RAM_LEDS).fill(BLACK)];
  keys: RGB[];
  constructor(public layout: Key[], keyCount: number) { this.keys = Array(keyCount).fill(BLACK); }

  private byName = new Map<string, Key>();
  private index() { if (!this.byName.size) this.layout.forEach((k) => this.byName.set(k.name, k)); }
  /** Set one key by its name ("Enter", "F5", "Space", "W"...). */
  key(name: string, c: RGB) {
    this.index();
    const k = this.byName.get(name);
    if (k) this.keys[k.index] = c;
  }
  getKey(name: string): Key | undefined { this.index(); return this.byName.get(name); }
  /** Paint every key from a function of its geometry (x 0..18, y 0..6 in key units). */
  eachKey(fn: (k: Key, current: RGB) => RGB) { for (const k of this.layout) this.keys[k.index] = fn(k, this.keys[k.index]); }
  fill(c: RGB) { this.keys.fill(c); }
  /** Fans, cooler, logo and light bar at once. */
  fillCase(c: RGB) { this.fans = { top: c, middle: c, bottom: c }; this.cpu = c; this.logo = c; this.bar = c; }
  /** Paint every RAM LED from its stick (0 or 1) and height (0 bottom .. 1 top). */
  eachRam(fn: (stick: number, h: number, current: RGB) => RGB) {
    this.ram = this.ram.map((leds, s) => leds.map((c, i) => fn(s, i / (leds.length - 1), c)));
  }
}

export interface Ctx {
  /** seconds since this theme (or animation) started */
  t: number;
  /** seconds since the last frame */
  dt: number;
  m: Metrics;
}

/** What each light means. Shown in the top-bar tooltip and the visual guide. */
export interface Legend {
  top?: string; middle?: string; bottom?: string; cpu?: string; keyboard?: string; logo?: string; ram?: string;
}

/** Live values next to each light, e.g. { top: "CPU 42%" }. */
export type Readout = Partial<Record<keyof Legend, string>>;

export interface Theme {
  name: string;
  description: string;
  legend: Legend;
  /** Two or three plain sentences: how to read this theme at a glance. Shown in the visual guide. */
  explain?: string;
  /** Current value behind each light, shown beside it in the guide. */
  readout?(m: Metrics): Readout;
  /** Called every frame (~30fps). The frame starts black each time. */
  render(f: Frame, ctx: Ctx): void;
}

export interface Animation {
  name: string;
  description: string;
  /** What should trigger it, in a few words ("every git push"). Shown in the guide. */
  when?: string;
  /** seconds */
  duration: number;
  /** Paints over the theme's frame. p is progress 0..1. */
  render(f: Frame, ctx: Ctx & { p: number }): void;
}

export const defineTheme = (t: Theme) => t;
export const defineAnimation = (a: Animation) => a;

/** Formatting helpers for readouts. */
export const pct = (v: number) => `${Math.round(v * 100)}%`;
export function rate(bytesPerSec: number) {
  const u = ["B/s", "KB/s", "MB/s", "GB/s"];
  let i = 0;
  while (bytesPerSec >= 1000 && i < u.length - 1) { bytesPerSec /= 1000; i++; }
  return `${bytesPerSec < 10 && i ? bytesPerSec.toFixed(1) : Math.round(bytesPerSec)} ${u[i]}`;
}

export * from "./color";
export { GROUPS, KB_WIDTH, KB_HEIGHT } from "./keyboard";
export type { Key } from "./keyboard";
export type { Metrics } from "./metrics";
