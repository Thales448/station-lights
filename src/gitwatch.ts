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
  let repos: string[] = [];
  const lastPush = new Map<string, number>();
  const known = new Set<string>(); // repos whose existing history has been skipped

  const scan = () => {
    repos = existsSync(root) ? readdirSync(root).filter((d) => existsSync(join(root, d, ".git", "logs"))) : [];
  };

  // Remote ref logs are listed on every poll: a push to a new branch or remote creates a new file,
  // and that push is in it.
  const files = () =>
    repos.flatMap((d) => {
      const logs = join(root, d, ".git", "logs");
      return [
        { repo: d, file: join(logs, "HEAD"), kind: "head" as const },
        ...walk(join(logs, "refs", "remotes")).map((f) => ({ repo: d, file: f, kind: "remote" as const })),
      ];
    });

  const poll = () => {
    const all = files();
    // The first time a repo is seen (startup, or a fresh clone) its files start at their current end, so
    // old history never replays. A file that appears later in a known repo is new activity: read it whole.
    for (const r of new Set(all.map((f) => f.repo))) {
      if (known.has(r)) continue;
      known.add(r);
      for (const f of all) if (f.repo === r) sizes.set(f.file, safeSize(f.file));
    }
    for (const { repo, file, kind } of all) {
      if (!sizes.has(file)) sizes.set(file, 0);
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
  poll();
  setInterval(scan, 30_000);
  setInterval(poll, 750);
}

function safeSize(f: string) { try { return statSync(f).size; } catch { return 0; } }
