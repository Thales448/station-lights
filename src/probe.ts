// Print every device, zone and LED the OpenRGB server exposes.
import { OpenRGB } from "./openrgb";

const c = await new OpenRGB().connect();
console.log(`protocol v${c.protocol}`);
for (const d of await c.devices()) {
  console.log(`\n[${d.index}] ${d.name} (${d.vendor}) type=${d.type} mode=${d.modes[d.activeMode]?.name}`);
  console.log(`    modes: ${d.modes.map((m) => m.name).join(", ")}`);
  for (const [zi, z] of d.zones.entries())
    console.log(`    zone ${zi} "${z.name}" leds=${z.ledsCount} -> ${d.leds.slice(z.startIndex, z.startIndex + z.ledsCount).slice(0, 8).join(" | ")}${z.ledsCount > 8 ? " ..." : ""}`);
}
c.close();
