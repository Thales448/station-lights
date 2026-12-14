// One cava for the station. The music theme paints the keyboard from these
// levels, and the bar strip reads the same numbers over HTTP, so the two move
// together without a second capture.
import { spawn, type Subprocess } from "bun";
import { mkdirSync, writeFileSync } from "fs";
import { homedir } from "os";
import { join } from "path";
import type { Audio } from "./api";

const BARS = 32;
const RANGE = 1000;
const SILENCE = 0.02;

const quiet = (): Audio => ({
  bands: Array(BARS).fill(0), loudness: 0, silent: true,
  bass: 0, mids: 0, highs: 0, beat: 0, beats: 0, pitch: 0,
});

/** Mean of bands [a, b). */
const avg = (xs: number[], a: number, b: number) => { let s = 0; for (let i = a; i < b; i++) s += xs[i]; return s / (b - a); };

function configText() {
  return [
    "[general]",
    "framerate = 30",
    "bars = " + BARS * 2,
    "autosens = 1",
    "",
    "[input]",
    "method = pulse",
    "source = auto",
    "",
    "[output]",
    "method = raw",
    "raw_target = /dev/stdout",
    "data_format = ascii",
    "ascii_max_range = " + RANGE,
    "channels = stereo",
    "",
    "[smoothing]",
    "noise_reduction = 0.40",
    "",
  ].join("\n");
}

function band(parts: string[], index: number) {
  const raw = index < parts.length ? parseInt(parts[index], 10) : 0;
  return Number.isFinite(raw) ? Math.max(0, Math.min(1, raw / RANGE)) : 0;
}

export function startAudio() {
  const dir = join(homedir(), ".local", "state", "station-lights");
  mkdirSync(dir, { recursive: true });
  const conf = join(dir, "cava.conf");
  writeFileSync(conf, configText());

  let levels = quiet();
  const smooth = Array(BARS).fill(0);
  // Beat tracking: bass energy against its own running average, with a short refractory gap.
  let bassAvg = 0, beat = 0, beats = 0, lastBeat = 0;
  // Each group is normalised by a slow-falling peak, so quiet songs still swing the full range.
  const peak = { bass: 0.2, mids: 0.2, highs: 0.2 };
  const norm = (k: keyof typeof peak, v: number) => {
    peak[k] = Math.max(v, peak[k] * 0.995, 0.08);
    return Math.max(0, Math.min(1, v / peak[k]));
  };
  let proc: Subprocess | null = null;
  let stopped = false;
  let failures = 0;

  function ingest(line: string) {
    const parts = line.split(";");
    if (parts.length && parts[parts.length - 1] === "") parts.pop();
    if (parts.length < 2) return;
    let loudness = 0;
    for (let i = 0; i < BARS; i++) {
      // cava lists the left channel high-frequency first. Flip it so band 0 is bass.
      const left = band(parts, BARS - 1 - i);
      const right = band(parts, BARS + i);
      const target = Math.max(left, right);
      const rate = target > smooth[i] ? 0.62 : 0.22;
      smooth[i] += (target - smooth[i]) * rate;
      if (smooth[i] > loudness) loudness = smooth[i];
    }
    const rawBass = avg(smooth, 0, 4), rawMids = avg(smooth, 4, 16), rawHighs = avg(smooth, 16, BARS);
    const now = performance.now();
    bassAvg += (rawBass - bassAvg) * 0.04;
    beat *= 0.8;
    if (rawBass > bassAvg * 1.3 + 0.04 && now - lastBeat > 170) { beat = 1; beats++; lastBeat = now; }
    // Pitch: the spectral centroid, 0 = all bass, 1 = all treble.
    let w = 0, sum = 0;
    for (let i = 0; i < BARS; i++) { w += smooth[i]; sum += smooth[i] * i; }
    const pitch = w > 0.01 ? sum / w / (BARS - 1) : 0;
    const silent = loudness < SILENCE;
    levels = {
      bands: smooth.slice(), loudness, silent,
      bass: silent ? 0 : norm("bass", rawBass), mids: silent ? 0 : norm("mids", rawMids), highs: silent ? 0 : norm("highs", rawHighs),
      beat, beats, pitch,
    };
    failures = 0;
  }

  async function read(child: Subprocess) {
    const stdout = child.stdout;
    if (!stdout || typeof stdout === "number") return;
    const reader = stdout.getReader();
    const dec = new TextDecoder();
    let buf = "";
    try {
      while (!stopped && child === proc) {
        const { done, value } = await reader.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        let nl = buf.indexOf("\n");
        while (nl >= 0) {
          const line = buf.slice(0, nl).trim();
          buf = buf.slice(nl + 1);
          if (line) ingest(line);
          nl = buf.indexOf("\n");
        }
      }
    } catch {
      // The process was killed. The exit handler starts the next one.
    }
  }

  function launch() {
    if (stopped) return;
    const child = spawn(["cava", "-p", conf], { stdout: "pipe", stderr: "ignore", stdin: "ignore" });
    proc = child;
    void read(child);
    void child.exited.then(() => {
      if (stopped || proc !== child) return;
      levels = quiet();
      smooth.fill(0);
      failures += 1;
      const wait = failures >= 4 ? 15000 : 800;
      setTimeout(launch, wait);
    });
  }

  launch();

  return {
    current: () => levels,
    stop() {
      stopped = true;
      proc?.kill();
      proc = null;
    },
  };
}
