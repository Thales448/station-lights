// Builds the visual guide: one self-contained HTML file that runs the real themes and animations in the browser.
//   bun src/guide-build.ts [out.html]     (default dist/guide.html)
import { readdirSync, readFileSync, writeFileSync, mkdirSync, existsSync } from "fs";
import { join, dirname } from "path";

const ROOT = join(import.meta.dir, "..");

export async function buildGuide(): Promise<string> {
  // Only files that load cleanly: a theme mid-edit with a syntax error must not take the whole guide down.
  const loads = (p: string) => { try { delete require.cache[require.resolve(p)]; require(p); return true; } catch { return false; } };
  const list = (dir: string) =>
    readdirSync(join(ROOT, dir)).filter((f) => f.endsWith(".ts")).sort().filter((f) => loads(join(ROOT, dir, f)));
  const themes = list("themes"), anims = list("animations");
  // Registry of every theme and animation, so a new file shows up in the guide on the next build.
  const reg =
    themes.map((f, i) => `import t${i} from "../themes/${f}";`).join("\n") + "\n" +
    anims.map((f, i) => `import a${i} from "../animations/${f}";`).join("\n") + "\n" +
    `export const themes = [${themes.map((_, i) => `t${i}`).join(", ")}];\n` +
    `export const animations = [${anims.map((_, i) => `a${i}`).join(", ")}];\n`;
  // Write only on change: the repo can be an installed shell plugin, where every write reloads the shell.
  const regFile = join(ROOT, "web", "registry.gen.ts");
  if (!existsSync(regFile) || readFileSync(regFile, "utf8") !== reg) writeFileSync(regFile, reg);

  const out = await Bun.build({ entrypoints: [join(ROOT, "web", "guide.ts")], target: "browser", minify: true });
  if (!out.success) throw new Error(out.logs.map(String).join("\n"));
  const js = (await out.outputs[0].text()).replace(/<\/script/gi, "<\\/script");
  const html = readFileSync(join(ROOT, "web", "guide.html"), "utf8");
  return html.replace("<!--SCRIPT-->", `<script>${js}</script>`);
}

if (import.meta.main) {
  const file = process.argv[2] ?? join(ROOT, "dist", "guide.html");
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, await buildGuide());
  console.log(file);
}
