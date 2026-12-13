// Detect commits and pushes in every repo under ~/Projects by tailing reflogs. No git hooks or config needed,
// so it also works in repos whose core.hooksPath is owned by another tool.
import { readdirSync, existsSync, statSync, openSync, readSync, closeSync } from "fs";
import { join } from "path";
import { homedir } from "os";

type Fire = (event: "commit" | "push", repo: string) => void;

function walk(dir: string, out: string[] = []): string[] {
  if (!existsSync(dir)) return out;
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) walk(p, out); else out.push(p);
  }
  return out;
}

function readFrom(file: string, offset: number, size: number): string {
  const fd = openSync(file, "r");
  try {
    const buf = Buffer.alloc(size - offset);
    readSync(fd, buf, 0, buf.length, offset);
    return buf.toString("utf8");
  } finally { closeSync(fd); }
}

export function watchGit(fire: Fire, root = join(homedir(), "Projects")) {
  const sizes = new Map<string, number>();
  let files: { repo: string; file: string; kind: "head" | "remote" }[] = [];
  const lastPush = new Map<string, number>();

  const scan = () => {
    files = [];
    if (!existsSync(root)) return;
    for (const d of readdirSync(root)) {
      const git = join(root, d, ".git");
      if (!existsSync(join(git, "logs"))) continue;
      files.push({ repo: d, file: join(git, "logs", "HEAD"), kind: "head" });
      for (const f of walk(join(git, "logs", "refs", "remotes"))) files.push({ repo: d, file: f, kind: "remote" });
    }
    // Files seen for the first time start at their current end, so old history never replays.
    for (const { file } of files) if (!sizes.has(file)) sizes.set(file, safeSize(file));
  };

  const poll = () => {
    for (const { repo, file, kind } of files) {
      const size = safeSize(file);
      const prev = sizes.get(file) ?? size;
      sizes.set(file, size);
      if (size <= prev) continue;
      for (const line of readFrom(file, prev, size).split("\n").filter(Boolean)) {
        const msg = line.split("\t")[1] ?? "";
        if (kind === "head" && /^commit( \(amend|\(initial\)| \(merge\))?/.test(msg)) fire("commit", repo);
        if (kind === "remote" && msg.startsWith("update by push")) {
          // One push can move several refs; count it once.
          if (Date.now() - (lastPush.get(repo) ?? 0) > 3000) { lastPush.set(repo, Date.now()); fire("push", repo); }
        }
      }
    }
  };

  scan();
  setInterval(scan, 30_000);
  setInterval(poll, 750);
}

function safeSize(f: string) { try { return statSync(f).size; } catch { return 0; } }
