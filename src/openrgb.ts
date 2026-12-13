// Minimal OpenRGB SDK client (TCP, default 127.0.0.1:6742). No dependencies.
// Protocol reference: OpenRGB NetworkProtocol.md. We negotiate up to version 3.

export type RGB = [number, number, number];

export interface Zone {
  name: string;
  type: number;
  ledsCount: number;
  startIndex: number; // offset into the device's flat LED array
}

export interface Mode {
  name: string;
  value: number;
  flags: number;
}

export interface Device {
  index: number;
  type: number;
  name: string;
  vendor: string;
  description: string;
  location: string;
  activeMode: number;
  modes: Mode[];
  zones: Zone[];
  leds: string[];
  colors: RGB[];
}

const PKT = {
  REQUEST_CONTROLLER_COUNT: 0,
  REQUEST_CONTROLLER_DATA: 1,
  REQUEST_PROTOCOL_VERSION: 40,
  SET_CLIENT_NAME: 50,
  UPDATELEDS: 1050,
  UPDATEZONELEDS: 1051,
  SETCUSTOMMODE: 1100,
} as const;

const CLIENT_PROTOCOL = 3;

function header(dev: number, id: number, size: number): Buffer {
  const b = Buffer.alloc(16);
  b.write("ORGB", 0, "ascii");
  b.writeUInt32LE(dev, 4);
  b.writeUInt32LE(id, 8);
  b.writeUInt32LE(size, 12);
  return b;
}

class Reader {
  o = 0;
  constructor(public b: Buffer) {}
  u16() { const v = this.b.readUInt16LE(this.o); this.o += 2; return v; }
  u32() { const v = this.b.readUInt32LE(this.o); this.o += 4; return v; }
  i32() { const v = this.b.readInt32LE(this.o); this.o += 4; return v; }
  str() {
    const n = this.u16();
    const s = this.b.toString("utf8", this.o, this.o + n).replace(/\0+$/, "");
    this.o += n;
    return s;
  }
  color(): RGB {
    const c: RGB = [this.b[this.o], this.b[this.o + 1], this.b[this.o + 2]];
    this.o += 4;
    return c;
  }
}

export class OpenRGB {
  private sock: any;
  private buf = Buffer.alloc(0);
  private waiters: { id: number; resolve: (b: Buffer) => void }[] = [];
  protocol = 0;

  constructor(private host = "127.0.0.1", private port = 6742, private name = "station-lights") {}

  async connect() {
    this.sock = await Bun.connect({
      hostname: this.host,
      port: this.port,
      socket: {
        data: (_s, chunk) => this.onData(Buffer.from(chunk)),
        error: (_s, e) => console.error("[openrgb] socket error", e),
      },
    });
    const v = await this.request(0, PKT.REQUEST_PROTOCOL_VERSION, u32(CLIENT_PROTOCOL));
    this.protocol = Math.min(CLIENT_PROTOCOL, v.readUInt32LE(0));
    const name = Buffer.from(this.name + "\0", "utf8");
    this.send(0, PKT.SET_CLIENT_NAME, name);
    return this;
  }

  close() { this.sock?.end(); }

  private onData(chunk: Buffer) {
    this.buf = Buffer.concat([this.buf, chunk]);
    while (this.buf.length >= 16) {
      const id = this.buf.readUInt32LE(8);
      const size = this.buf.readUInt32LE(12);
      if (this.buf.length < 16 + size) break;
      const body = this.buf.subarray(16, 16 + size);
      this.buf = this.buf.subarray(16 + size);
      const i = this.waiters.findIndex((w) => w.id === id);
      if (i >= 0) this.waiters.splice(i, 1)[0].resolve(Buffer.from(body));
    }
  }

  private send(dev: number, id: number, body: Buffer = Buffer.alloc(0)) {
    this.sock.write(Buffer.concat([header(dev, id, body.length), body]));
  }

  private request(dev: number, id: number, body?: Buffer): Promise<Buffer> {
    return new Promise((resolve, reject) => {
      const t = setTimeout(() => reject(new Error(`openrgb timeout on packet ${id}`)), 3000);
      this.waiters.push({ id, resolve: (b) => { clearTimeout(t); resolve(b); } });
      this.send(dev, id, body);
    });
  }

  async count(): Promise<number> {
    return (await this.request(0, PKT.REQUEST_CONTROLLER_COUNT)).readUInt32LE(0);
  }

  async device(index: number): Promise<Device> {
    const b = await this.request(index, PKT.REQUEST_CONTROLLER_DATA, u32(this.protocol));
    return parseDevice(index, b, this.protocol);
  }

  async devices(): Promise<Device[]> {
    const n = await this.count();
    const out: Device[] = [];
    for (let i = 0; i < n; i++) out.push(await this.device(i));
    return out;
  }

  setCustomMode(dev: number) { this.send(dev, PKT.SETCUSTOMMODE); }

  updateLeds(dev: number, colors: RGB[]) {
    const body = Buffer.alloc(4 + 2 + colors.length * 4);
    body.writeUInt32LE(body.length, 0);
    body.writeUInt16LE(colors.length, 4);
    colors.forEach((c, i) => writeColor(body, 6 + i * 4, c));
    this.send(dev, PKT.UPDATELEDS, body);
  }

  updateZone(dev: number, zone: number, colors: RGB[]) {
    const body = Buffer.alloc(4 + 4 + 2 + colors.length * 4);
    body.writeUInt32LE(body.length, 0);
    body.writeUInt32LE(zone, 4);
    body.writeUInt16LE(colors.length, 8);
    colors.forEach((c, i) => writeColor(body, 10 + i * 4, c));
    this.send(dev, PKT.UPDATEZONELEDS, body);
  }
}

function u32(v: number) { const b = Buffer.alloc(4); b.writeUInt32LE(v, 0); return b; }

function writeColor(b: Buffer, o: number, [r, g, bl]: RGB) {
  b[o] = clamp(r); b[o + 1] = clamp(g); b[o + 2] = clamp(bl); b[o + 3] = 0;
}

const clamp = (v: number) => Math.max(0, Math.min(255, Math.round(v)));

function parseDevice(index: number, b: Buffer, ver: number): Device {
  const r = new Reader(b);
  r.u32(); // data size
  const type = r.i32();
  const name = r.str();
  const vendor = ver >= 1 ? r.str() : "";
  const description = r.str();
  r.str(); // version
  r.str(); // serial
  const location = r.str();
  const numModes = r.u16();
  const activeMode = r.i32();
  const modes: Mode[] = [];
  for (let i = 0; i < numModes; i++) {
    const m = { name: r.str(), value: r.i32(), flags: r.u32() };
    r.u32(); r.u32(); // speed min/max
    if (ver >= 3) { r.u32(); r.u32(); } // brightness min/max
    r.u32(); r.u32(); // colors min/max
    r.u32(); // speed
    if (ver >= 3) r.u32(); // brightness
    r.u32(); r.u32(); // direction, color mode
    const nc = r.u16();
    for (let c = 0; c < nc; c++) r.u32();
    modes.push(m);
  }
  const numZones = r.u16();
  const zones: Zone[] = [];
  let start = 0;
  for (let i = 0; i < numZones; i++) {
    const zname = r.str();
    const ztype = r.i32();
    r.u32(); r.u32(); // leds min/max
    const count = r.u32();
    const matrixLen = r.u16();
    if (matrixLen > 0) r.o += matrixLen;
    zones.push({ name: zname, type: ztype, ledsCount: count, startIndex: start });
    start += count;
  }
  const numLeds = r.u16();
  const leds: string[] = [];
  for (let i = 0; i < numLeds; i++) { leds.push(r.str()); r.u32(); }
  const numColors = r.u16();
  const colors: RGB[] = [];
  for (let i = 0; i < numColors; i++) colors.push(r.color());
  return { index, type, name, vendor, description, location, activeMode, modes, zones, leds, colors };
}
