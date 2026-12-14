// System metrics sampled from /proc, /sys and nvidia-smi. Values are smoothed so lights glide instead of jitter.
import { readFileSync, readdirSync, existsSync } from "fs";
import { join } from "path";
import { homedir } from "os";

export interface Metrics {
  cpu: number;            // 0..1 total utilisation
  cores: number[];        // 0..1 per logical core
  mem: number;            // 0..1 used (excluding cache)
  swap: number;           // 0..1
  load1: number;          // 1-minute load average / core count, 0..1+ (can exceed 1)
  cpuTemp: number;        // °C, package
  gpu: number;            // 0..1, -1 when unavailable
  gpuTemp: number;        // °C, -1 when unavailable
  netRx: number;          // bytes/s
  netTx: number;          // bytes/s
  diskRead: number;       // bytes/s
  diskWrite: number;      // bytes/s
  commitsHour: number;    // your commits in ~/Projects repos in the last 60 minutes
  commitsToday: number;
  pushesHour: number;     // pushes the station saw in the last 60 minutes
  eventsHour: number;     // every fired event in the last 60 minutes
  market: Market;
  typing: Typing;
}

/** Your typing on the HyperX keyboard. Key names stay inside stationd; /metrics and the studio only see the numbers. */
export interface Typing {
  /** keys per minute over the last ~10 s, smoothed (fast typing is 300+) */
  kpm: number;
  /** seconds since the last keypress (1e6 before the first one) */
  idle: number;
  /** seconds of unbroken typing (no pause over 3 s), 0 when idle */
  streak: number;
  /** Date.now() of the last keypress, 0 before the first one */
  lastAt: number;
  /** presses in the last 3 s, oldest first; key matches f.key() names. Age in seconds: (Date.now() - at) / 1000 */
  presses: { key: string; at: number }[];
}

export interface Market {
  phase: "closed" | "pre" | "open" | "after";
  /** 0..1 progress through the current phase */
  progress: number;
  /** minutes until the phase ends */
  minutesLeft: number;
}

const ema = (prev: number, next: number, k: number) => (Number.isFinite(prev) ? prev + (next - prev) * k : next);

function readCpu(): number[][] {
  return readFileSync("/proc/stat", "utf8")
    .split("\n")
    .filter((l) => /^cpu\d*\s/.test(l))
    .map((l) => l.trim().split(/\s+/).slice(1).map(Number));
}

function cpuBusy(a: number[], b: number[]) {
  const idle = (x: number[]) => x[3] + (x[4] ?? 0);
  const total = (x: number[]) => x.reduce((s, v) => s + v, 0);
  const dt = total(b) - total(a);
  return dt > 0 ? 1 - (idle(b) - idle(a)) / dt : 0;
}

function findHwmon(name: string): string | null {
  for (const d of readdirSync("/sys/class/hwmon")) {
    const p = join("/sys/class/hwmon", d);
    try { if (readFileSync(join(p, "name"), "utf8").trim() === name) return p; } catch {}
  }
  return null;
}

function netBytes(): [number, number] {
  let rx = 0, tx = 0;
  for (const l of readFileSync("/proc/net/dev", "utf8").split("\n").slice(2)) {
    const [iface, rest] = l.split(":");
    if (!rest || /^\s*(lo|docker|veth|br-|virbr|tailscale)/.test(iface)) continue;
    const f = rest.trim().split(/\s+/).map(Number);
    rx += f[0]; tx += f[8];
  }
  return [rx, tx];
}

function diskBytes(): [number, number] {
  let r = 0, w = 0;
  for (const l of readFileSync("/proc/diskstats", "utf8").split("\n")) {
    const f = l.trim().split(/\s+/);
    if (!/^(nvme\d+n\d+|sd[a-z])$/.test(f[2] ?? "")) continue;
    r += Number(f[5]) * 512; w += Number(f[9]) * 512;
  }
  return [r, w];
}

/** US equities session in New York time. Weekends closed; exchange holidays are not modelled. */
export function marketNow(now = new Date()): Market {
  const ny = new Date(now.toLocaleString("en-US", { timeZone: "America/New_York" }));
  const day = ny.getDay();
  const m = ny.getHours() * 60 + ny.getMinutes() + ny.getSeconds() / 60;
  const phases: [Market["phase"], number, number][] = [["pre", 240, 570], ["open", 570, 960], ["after", 960, 1200]];
  if (day > 0 && day < 6) {
    for (const [phase, a, b] of phases) if (m >= a && m < b) return { phase, progress: (m - a) / (b - a), minutesLeft: b - m };
  }
  return { phase: "closed", progress: 0, minutesLeft: 0 };
}

export class MetricSampler {
  m: Metrics = {
    cpu: 0, cores: [], mem: 0, swap: 0, load1: 0, cpuTemp: 0, gpu: -1, gpuTemp: -1,
    netRx: 0, netTx: 0, diskRead: 0, diskWrite: 0, commitsHour: 0, commitsToday: 0,
    pushesHour: 0, eventsHour: 0, market: marketNow(), typing: { kpm: 0, idle: 1e6, streak: 0, lastAt: 0, presses: [] },
  };
  private lastCpu = readCpu();
  private lastNet = netBytes();
  private lastDisk = diskBytes();
  private lastT = performance.now();
  private tempPath = (() => { const h = findHwmon("coretemp") ?? findHwmon("k10temp"); return h ? join(h, "temp1_input") : null; })();
  private timers: Timer[] = [];
  eventLog: { name: string; at: number }[] = [];

  start() {
    this.timers.push(setInterval(() => this.fast(), 500));
    this.timers.push(setInterval(() => this.commits(), 60_000));
    this.commits();
    this.gpuStream();
    return this;
  }

  stop() { this.timers.forEach(clearInterval); }

  private fast() {
    const now = performance.now(), dt = (now - this.lastT) / 1000;
    this.lastT = now;
    const cpu = readCpu();
    const busy = cpu.map((c, i) => cpuBusy(this.lastCpu[i] ?? c, c));
    this.lastCpu = cpu;
    const k = 0.35;
    this.m.cpu = ema(this.m.cpu, busy[0], k);
    this.m.cores = busy.slice(1).map((v, i) => ema(this.m.cores[i], v, 0.5));

    const mi: Record<string, number> = {};
    for (const l of readFileSync("/proc/meminfo", "utf8").split("\n")) {
      const [key, v] = l.split(":"); if (v) mi[key] = parseInt(v);
    }
    this.m.mem = ema(this.m.mem, 1 - mi.MemAvailable / mi.MemTotal, k);
    this.m.swap = mi.SwapTotal ? 1 - mi.SwapFree / mi.SwapTotal : 0;
    this.m.load1 = Number(readFileSync("/proc/loadavg", "utf8").split(" ")[0]) / Math.max(1, this.m.cores.length);
    if (this.tempPath) this.m.cpuTemp = ema(this.m.cpuTemp, Number(readFileSync(this.tempPath, "utf8")) / 1000, k);

    const [rx, tx] = netBytes();
    this.m.netRx = ema(this.m.netRx, Math.max(0, rx - this.lastNet[0]) / dt, 0.4);
    this.m.netTx = ema(this.m.netTx, Math.max(0, tx - this.lastNet[1]) / dt, 0.4);
    this.lastNet = [rx, tx];
    const [dr, dw] = diskBytes();
    this.m.diskRead = ema(this.m.diskRead, Math.max(0, dr - this.lastDisk[0]) / dt, 0.4);
    this.m.diskWrite = ema(this.m.diskWrite, Math.max(0, dw - this.lastDisk[1]) / dt, 0.4);
    this.lastDisk = [dr, dw];

    const hourAgo = Date.now() - 3_600_000;
    this.eventLog = this.eventLog.filter((e) => e.at > hourAgo);
    this.m.eventsHour = this.eventLog.length;
    this.m.pushesHour = this.eventLog.filter((e) => e.name === "push").length;
    this.m.market = marketNow();
  }

  private gpuStream() {
    if (!Bun.which("nvidia-smi")) return;
    const p = Bun.spawn(["nvidia-smi", "--query-gpu=utilization.gpu,temperature.gpu", "--format=csv,noheader,nounits", "-lms", "1000"], {
      stdout: "pipe", stderr: "ignore",
    });
    (async () => {
      const dec = new TextDecoder();
      for await (const chunk of p.stdout) {
        const line = dec.decode(chunk).trim().split("\n").pop() ?? "";
        const [u, t] = line.split(",").map((s) => Number(s.trim()));
        if (Number.isFinite(u)) { this.m.gpu = ema(this.m.gpu < 0 ? NaN : this.m.gpu, u / 100, 0.5); this.m.gpuTemp = t; }
      }
    })();
  }

  private async commits() {
    const root = join(homedir(), "Projects");
    if (!existsSync(root)) return;
    const email = (await Bun.$`git config --global user.email`.nothrow().quiet()).stdout.toString().trim();
    let hour = 0, today = 0;
    const midnight = new Date(); midnight.setHours(0, 0, 0, 0);
    for (const d of readdirSync(root)) {
      const repo = join(root, d);
      if (!existsSync(join(repo, ".git"))) continue;
      const args = email ? [`--author=${email}`] : [];
      const out = (await Bun.$`git -C ${repo} log --all --no-merges --since=${midnight.toISOString()} --format=%ct ${args}`.nothrow().quiet()).stdout.toString();
      for (const ts of out.split("\n").filter(Boolean)) {
        today++;
        if (Number(ts) * 1000 > Date.now() - 3_600_000) hour++;
      }
    }
    this.m.commitsHour = hour;
    this.m.commitsToday = today;
  }
}
