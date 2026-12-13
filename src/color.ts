import type { RGB } from "./openrgb";
export type { RGB };

export const BLACK: RGB = [0, 0, 0];
export const WHITE: RGB = [255, 255, 255];

export const clamp01 = (v: number) => Math.max(0, Math.min(1, v));

/** Hex like "#ff8800" or "ff8800" to RGB. */
export function hex(h: string): RGB {
  const s = h.replace("#", "");
  return [parseInt(s.slice(0, 2), 16), parseInt(s.slice(2, 4), 16), parseInt(s.slice(4, 6), 16)];
}

/** h in degrees, s and v 0..1 */
export function hsv(h: number, s = 1, v = 1): RGB {
  h = ((h % 360) + 360) % 360;
  const c = v * s, x = c * (1 - Math.abs(((h / 60) % 2) - 1)), m = v - c;
  const [r, g, b] =
    h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x] : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x];
  return [(r + m) * 255, (g + m) * 255, (b + m) * 255];
}

export const mix = (a: RGB, b: RGB, t: number): RGB => {
  t = clamp01(t);
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
};

export const scale = (c: RGB, k: number): RGB => [c[0] * k, c[1] * k, c[2] * k];

export const add = (a: RGB, b: RGB): RGB => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];

/** Sample a gradient of evenly spaced stops at t in 0..1. */
export function gradient(stops: RGB[], t: number): RGB {
  t = clamp01(t) * (stops.length - 1);
  const i = Math.min(Math.floor(t), stops.length - 2);
  return mix(stops[i], stops[i + 1], t - i);
}

/** The standard "health" ramp: calm teal at 0, amber in the middle, red at 1. */
export const HEALTH: RGB[] = [hex("#00d1b2"), hex("#3ddc5a"), hex("#ffc400"), hex("#ff6a00"), hex("#ff0030")];

/** 0..1 breathing wave. period in seconds. */
export const breathe = (t: number, period: number) => 0.5 - 0.5 * Math.cos((2 * Math.PI * t) / period);
