// Keypresses from the HyperX Alloy Origins Core, read from its raw HID nodes (/dev/hidrawN).
// logind already grants the seat user read access to these, so no udev rule or input group is needed.
//
// Privacy: key names live only in this process's memory for a few seconds, so themes can ripple from the key
// you pressed. Nothing is logged or written to disk, and the daemon strips them from /metrics.
import { createReadStream, readdirSync, readFileSync } from "fs";
import type { Typing } from "./metrics";

const VENDOR = "000003F0", PRODUCT = "0000098F"; // HP HyperX Alloy Origins Core
const KEEP_MS = 3000;   // how long a press stays in typing.presses
const GAP_MS = 3000;    // a pause longer than this ends a typing streak

// HID keyboard-page usage → key name in src/keyboard.ts.
const USAGE: Record<number, string> = {
  0x28: "Enter", 0x29: "Escape", 0x2a: "Backspace", 0x2b: "Tab", 0x2c: "Space", 0x2d: "-", 0x2e: "=", 0x2f: "[",
  0x30: "]", 0x31: "\\ (ANSI)", 0x33: ";", 0x34: "'", 0x35: "`", 0x36: ",", 0x37: ".", 0x38: "/", 0x39: "Caps Lock",
  0x46: "Print Screen", 0x47: "Scroll Lock", 0x48: "Pause/Break", 0x49: "Insert", 0x4a: "Home", 0x4b: "Page Up",
  0x4c: "Delete", 0x4d: "End", 0x4e: "Page Down", 0x4f: "Right Arrow", 0x50: "Left Arrow", 0x51: "Down Arrow",
  0x52: "Up Arrow", 0x65: "Menu",
};
for (let i = 0; i < 26; i++) USAGE[0x04 + i] = String.fromCharCode(65 + i);
for (let i = 0; i < 9; i++) USAGE[0x1e + i] = String(i + 1);
USAGE[0x27] = "0";
for (let i = 0; i < 12; i++) USAGE[0x3a + i] = `F${i + 1}`;
const MODS = ["Left Control", "Left Shift", "Left Alt", "Left Windows", "Right Control", "Right Shift", "Right Alt", "Menu"];

/** Keys held in one HID input report, as a set of names. Returns null for reports that aren't key reports. */
export function parseReport(buf: Uint8Array, nkro: boolean): Set<string> | null {
  const held = new Set<string>();
  let mods: number;
  if (nkro) {
    // Report ID 1: modifier byte, then a bitmap of usages 0x00..0x8f.
    if (buf[0] !== 1 || buf.length < 20) return null;
    mods = buf[1];
    for (let u = 0; u < 0x90; u++) if (buf[2 + (u >> 3)] & (1 << (u & 7))) USAGE[u] && held.add(USAGE[u]);
  } else {
    // Boot report: modifiers, reserved, six usage slots.
    if (buf.length < 8) return null;
    mods = buf[0];
    for (let i = 2; i < 8; i++) if (buf[i] > 3 && USAGE[buf[i]]) held.add(USAGE[buf[i]]);
  }
  for (let b = 0; b < 8; b++) if (mods & (1 << b)) held.add(MODS[b]);
  return held;
}

type Node = { path: string; nkro: boolean; vendor?: boolean };

/**
 * Reports that are not keystrokes: consumer keys (report 2), the keyboard's vendor report (report 4) and the
 * vendor interface (input2). The Fn layer (Fn+F1..F3 and friends) arrives here, never as a key. Returned as hex.
 */
export function specialReport(buf: Uint8Array, node: Node): string | null {
  if (!node.nkro && !node.vendor) return null;
  if (node.nkro && buf[0] !== 2 && buf[0] !== 4) return null;
  // On the vendor interface the keyboard answers every OpenRGB lighting write with a2 (and the odd a7):
  // that is lighting traffic, not a key.
  if (node.vendor && (buf[0] === 0xa2 || buf[0] === 0xa7)) return null;
  // 0x73 echoes every key event as [73 00 00 02 <usage> <1 down | 2 up>]. Only presses go on, and the
  // watcher drops any that line up with a normal keystroke, so ordinary typing never leaves this file.
  if (node.vendor && buf[0] === 0x73 && buf[5] !== 1) return null;
  // A release is all zeros after the report id; only presses count.
  let any = false;
  for (let i = 1; i < buf.length; i++) if (buf[i]) { any = true; break; }
  if (!any) return null;
  return Array.from(buf.subarray(0, Math.min(buf.length, 16)), (b) => b.toString(16).padStart(2, "0")).join("");
}

function findNodes(): Node[] {
  const out: Node[] = [];
  let dirs: string[] = [];
  try { dirs = readdirSync("/sys/class/hidraw"); } catch { return out; }
  for (const d of dirs) {
    try {
      const ev = readFileSync(`/sys/class/hidraw/${d}/device/uevent`, "utf8");
      if (!ev.includes(`HID_ID=0003:${VENDOR}:${PRODUCT}`)) continue;
      const iface = ev.match(/HID_PHYS=.*\/input(\d+)/)?.[1];
      if (iface === "0") out.push({ path: `/dev/${d}`, nkro: false });
      if (iface === "1") out.push({ path: `/dev/${d}`, nkro: true });
      if (iface === "2") out.push({ path: `/dev/${d}`, nkro: false, vendor: true });
    } catch {}
  }
  return out;
}

/** Feeds typing into `t` (mutated in place) and keeps it fresh. Reopens the keyboard if it is unplugged. */
export function watchTyping(t: Typing, onError: (msg: string) => void = console.error, onSpecial?: (hex: string) => void) {
  const times: number[] = [];  // press times in the last 10 s, for kpm
  let streakStart = 0;
  const open = new Set<string>();
  let lastKeyAt = 0;           // last normal keystroke, to tell Fn-layer keys from echoes of typing
  const ECHO_MS = 120;

  const press = (key: string) => {
    const now = Date.now();
    lastKeyAt = now;
    if (now - t.lastAt > GAP_MS) streakStart = now;
    t.lastAt = now;
    times.push(now);
    t.presses.push({ key, at: now });
  };

  const attach = () => {
    for (const node of findNodes()) {
      const { path, nkro } = node;
      if (open.has(path)) continue;
      open.add(path);
      let prev = new Set<string>();
      const s = createReadStream(path, { highWaterMark: 64 });
      s.on("data", (chunk) => {
        const special = specialReport(chunk as Buffer, node);
        if (special) {
          if (!onSpecial) return;
          if (special.startsWith("73")) {
            // Fn-layer keys have no normal keystroke; echoes of typing do, just before or just after.
            const at = Date.now();
            setTimeout(() => { if (lastKeyAt < at - ECHO_MS) onSpecial(special); }, ECHO_MS);
          } else onSpecial(special);
          return;
        }
        if (node.vendor) return;
        const held = parseReport(chunk as Buffer, nkro);
        if (!held) return;
        for (const k of held) if (!prev.has(k)) press(k);
        prev = held;
      });
      s.on("error", (e) => { onError(`[typing] ${path}: ${e.message}`); open.delete(path); });
      s.on("close", () => open.delete(path));
    }
  };
  attach();
  setInterval(attach, 5000);

  // Rate, idle and streak, plus pruning. 4 Hz is plenty for numbers that themes smooth anyway.
  setInterval(() => {
    const now = Date.now();
    while (times.length && now - times[0] > 10_000) times.shift();
    t.kpm += (times.length * 6 - t.kpm) * 0.3;
    if (t.kpm < 0.5) t.kpm = 0;
    t.idle = t.lastAt ? (now - t.lastAt) / 1000 : 1e6;
    t.streak = t.lastAt && now - t.lastAt <= GAP_MS ? (now - streakStart) / 1000 : 0;
    const keep = t.presses.findIndex((p) => now - p.at <= KEEP_MS);
    t.presses.splice(0, keep < 0 ? t.presses.length : keep);
  }, 250);
}
