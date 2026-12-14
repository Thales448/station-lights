// Color palettes the user picks in the bar menu, the guide or `station palette <name>`.
// Themes read the active one from ctx.palette. A theme whose colors carry a fixed meaning
// (red = too hot) can ignore it; themes that are about mood should use it.
import { hex, type RGB } from "./color";

export interface Palette {
  name: string;
  label: string;
  /** Low → high, 6 stops. Use with gradient(p.ramp, v). */
  ramp: RGB[];
  /** The resting color when nothing is happening. */
  base: RGB;
  /** A bright accent for flashes and hits. */
  flash: RGB;
}

const P = (name: string, label: string, ramp: string[], base: string, flash: string): Palette =>
  ({ name, label, ramp: ramp.map(hex), base: hex(base), flash: hex(flash) });

export const PALETTES: Palette[] = [
  P("ocean", "Ocean", ["#1e3a8a", "#3b82f6", "#22d3ee", "#34d399", "#fbbf24", "#fff4d6"], "#0b1030", "#ffffff"),
  P("ember", "Ember", ["#450a0a", "#b91c1c", "#ea580c", "#f59e0b", "#fde047", "#fff7e0"], "#1a0505", "#ffe8c2"),
  P("aurora", "Aurora", ["#2e1065", "#7c3aed", "#c026d3", "#22d3ee", "#4ade80", "#ecfff4"], "#0c0820", "#e0fff0"),
  P("sakura", "Sakura", ["#4a0d2e", "#be185d", "#ec4899", "#f9a8d4", "#fbcfe8", "#ffffff"], "#1a0710", "#fff0f8"),
  P("daylight", "Daylight", ["#7dd3fc", "#a5b4fc", "#c4b5fd", "#fbcfe8", "#fde68a", "#ffffff"], "#5b6478", "#ffffff"),
  P("mono", "Mono", ["#262626", "#525252", "#8a8a8a", "#bdbdbd", "#e5e5e5", "#ffffff"], "#0c0c0c", "#ffffff"),
];

export const DEFAULT_PALETTE = PALETTES[0];
export const paletteByName = (name: string | undefined) => PALETTES.find((p) => p.name === name) ?? DEFAULT_PALETTE;
