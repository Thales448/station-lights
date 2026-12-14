// What the monitor is showing, as a small grid of colors, for themes that light the room from the screen.
// Grabs full-resolution frames with grim (fast and nearly free on CPU; grim's own -s scaling is the expensive
// part) and downsamples here by averaging a few pixels per cell. Runs only while a theme asks for it.
import type { RGB } from "./color";

/** Grid size. 16:9, enough detail for 87 keys and a few RAM LEDs. */
export const SCREEN_W = 96;
export const SCREEN_H = 54;

export interface Screen {
  w: number;
  h: number;
  /** Row-major RGB, 0..255, top-left first. */
  px: Float32Array;
  /** Frames captured since start; a reader can tell a new one arrived. */
  frame: number;
  /** ms timestamp of the newest frame. */
  at: number;
  /** Mean color of a region given in 0..1 screen fractions (x0,y0 top-left to x1,y1 bottom-right). */
  mean(x0: number, y0: number, x1: number, y1: number): RGB;
  /**
   * The region's color as a person would name it: vivid and bright pixels weigh more than grey and black ones,
   * so a blue sky over a dark street reads blue rather than muddy grey. Also returns its brightness 0..1.
   */
  vivid(x0: number, y0: number, x1: number, y1: number): { c: RGB; v: number };
}

function makeScreen(): Screen {
  const px = new Float32Array(SCREEN_W * SCREEN_H * 3);
  const region = (x0: number, y0: number, x1: number, y1: number) => {
    const cx0 = Math.max(0, Math.min(SCREEN_W - 1, Math.floor(x0 * SCREEN_W)));
    const cy0 = Math.max(0, Math.min(SCREEN_H - 1, Math.floor(y0 * SCREEN_H)));
    const cx1 = Math.max(cx0 + 1, Math.min(SCREEN_W, Math.ceil(x1 * SCREEN_W)));
    const cy1 = Math.max(cy0 + 1, Math.min(SCREEN_H, Math.ceil(y1 * SCREEN_H)));
    return [cx0, cy0, cx1, cy1];
  };
  return {
    w: SCREEN_W, h: SCREEN_H, px, frame: 0, at: 0,
    mean(x0, y0, x1, y1) {
      const [a, b, c, d] = region(x0, y0, x1, y1);
      let r = 0, g = 0, bl = 0, n = 0;
      for (let y = b; y < d; y++) for (let x = a; x < c; x++) {
        const i = (y * SCREEN_W + x) * 3;
        r += px[i]; g += px[i + 1]; bl += px[i + 2]; n++;
      }
      return [r / n, g / n, bl / n];
    },
    vivid(x0, y0, x1, y1) {
      const [a, b, c, d] = region(x0, y0, x1, y1);
      let r = 0, g = 0, bl = 0, wsum = 0, lum = 0, n = 0;
      for (let y = b; y < d; y++) for (let x = a; x < c; x++) {
        const i = (y * SCREEN_W + x) * 3;
        const R = px[i], G = px[i + 1], B = px[i + 2];
        const mx = Math.max(R, G, B), mn = Math.min(R, G, B);
        const sat = mx > 0 ? (mx - mn) / mx : 0;
        const w = 0.02 + (mx / 255) * (0.35 + sat * sat * 2.5); // bright and colorful pixels lead
        r += R * w; g += G * w; bl += B * w; wsum += w;
        lum += 0.2126 * R + 0.7152 * G + 0.0722 * B; n++;
      }
      return { c: [r / wsum, g / wsum, bl / wsum], v: lum / n / 255 };
    },
  };
}

export interface ScreenFeed { current(): Screen | undefined; want(on: boolean): void; stop(): void }

/** Starts idle; call want(true) while a theme needs the screen. */
export function startScreen(output = process.env.STATION_SCREEN_OUTPUT ?? "", fps = 12): ScreenFeed {
  const screen = makeScreen();
  let wanted = false, running = false, stopped = false, lastWarn = 0;

  async function grab(): Promise<boolean> {
    const args = ["grim", "-t", "ppm", ...(output ? ["-o", output] : []), "-"];
    const p = Bun.spawn(args, { stdout: "pipe", stderr: "ignore" });
    const killer = setTimeout(() => p.kill(), 2000); // a hung grim must not freeze the lights
    const buf = new Uint8Array(await new Response(p.stdout).arrayBuffer());
    await p.exited;
    clearTimeout(killer);
    if (p.exitCode !== 0 || buf.length < 32) return false;
    // PPM header: P6 <w> <h> <max>\n then raw RGB.
    let pos = 0;
    const fields: number[] = [];
    while (fields.length < 4 && pos < 64) {
      while (pos < buf.length && (buf[pos] === 32 || buf[pos] === 10 || buf[pos] === 13 || buf[pos] === 9)) pos++;
      let s = "";
      while (pos < buf.length && !(buf[pos] === 32 || buf[pos] === 10 || buf[pos] === 13 || buf[pos] === 9)) s += String.fromCharCode(buf[pos++]);
      fields.push(s === "P6" ? 6 : Number(s));
    }
    pos++; // single whitespace after maxval
    const [, W, H] = fields;
    if (!W || !H || buf.length < pos + W * H * 3) return false;
    // Each cell averages a 4x4 sample of pixels spread across it: cheap, and stable against film grain.
    const cw = W / SCREEN_W, ch = H / SCREEN_H;
    for (let gy = 0; gy < SCREEN_H; gy++) for (let gx = 0; gx < SCREEN_W; gx++) {
      let r = 0, g = 0, b = 0;
      for (let sy = 0; sy < 4; sy++) {
        const y = Math.min(H - 1, Math.floor((gy + (sy + 0.5) / 4) * ch));
        for (let sx = 0; sx < 4; sx++) {
          const x = Math.min(W - 1, Math.floor((gx + (sx + 0.5) / 4) * cw));
          const i = pos + (y * W + x) * 3;
          r += buf[i]; g += buf[i + 1]; b += buf[i + 2];
        }
      }
      const o = (gy * SCREEN_W + gx) * 3;
      screen.px[o] = r / 16; screen.px[o + 1] = g / 16; screen.px[o + 2] = b / 16;
    }
    screen.frame++;
    screen.at = Date.now();
    return true;
  }

  async function loop() {
    running = true;
    while (wanted && !stopped) {
      const t0 = performance.now();
      let ok = false;
      try { ok = await grab(); } catch {}
      if (!ok && Date.now() - lastWarn > 60_000) { lastWarn = Date.now(); console.error("[screen] grim capture failed"); }
      const wait = Math.max(5, 1000 / fps - (performance.now() - t0));
      await Bun.sleep(ok ? wait : 1000);
    }
    running = false;
  }

  return {
    current: () => (screen.frame ? screen : undefined),
    want(on) {
      wanted = on;
      if (on && !running && !stopped) void loop();
    },
    stop() { stopped = true; wanted = false; },
  };
}
