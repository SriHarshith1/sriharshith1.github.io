// Copies files from project repos into this site, as projects.json says.
//   copy:   a whole file, repo path -> site path
//   inject: a slice of a repo file (from `start` to the first `end` after it) replaces the text
//           between <!-- sync:NAME --> and <!-- /sync:NAME --> in a site page
//
//   node scripts/sync-projects.mjs                         clone every project (SITE_SYNC_TOKEN for private repos)
//   node scripts/sync-projects.mjs --only pinwright
//   node scripts/sync-projects.mjs --src pinwright=../pinwright   use a local checkout instead of a clone
// Normal use: scripts/install-hook.sh puts a post-commit hook in the project, which runs scripts/sync-local.sh.
import { readFile, writeFile, mkdir, mkdtemp, rm } from "node:fs/promises";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import path from "node:path";

const site = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const args = process.argv.slice(2);
const opt = (name) => args.flatMap((a, i) => (a === `--${name}` ? [args[i + 1]] : []));
const only = opt("only").filter(Boolean);
const local = Object.fromEntries(opt("src").map((s) => s.split("=")));

const { projects } = JSON.parse(await readFile(path.join(site, "projects.json"), "utf8"));
for (const name of only) if (!projects.some((p) => p.name === name)) throw new Error(`no project "${name}" in projects.json`);

// A site path must stay inside the site and out of .git and .github.
function sitePath(rel) {
  const abs = path.resolve(site, rel);
  const top = path.relative(site, abs).split(path.sep)[0];
  if (!abs.startsWith(site + path.sep) || top === ".git" || top === ".github") throw new Error(`refusing to write ${rel}`);
  return abs;
}
const repoPath = (root, rel) => {
  const abs = path.resolve(root, rel);
  if (!abs.startsWith(root + path.sep)) throw new Error(`refusing to read ${rel}`);
  return abs;
};

const changed = [];
async function write(rel, text) {
  const abs = sitePath(rel);
  const old = await readFile(abs, "utf8").catch(() => null);
  if (old === text) return;
  await mkdir(path.dirname(abs), { recursive: true });
  await writeFile(abs, text);
  changed.push(rel);
}

for (const p of projects.filter((x) => !only.length || only.includes(x.name))) {
  let root = local[p.name] && path.resolve(local[p.name]);
  let temp = null;
  if (!root) {
    temp = await mkdtemp(path.join(tmpdir(), `sync-${p.name}-`));
    const token = process.env.SITE_SYNC_TOKEN;
    const url = token ? `https://x-access-token:${token}@github.com/${p.repo}.git` : `https://github.com/${p.repo}.git`;
    execFileSync("git", ["clone", "--quiet", "--depth", "1", "--branch", p.branch, url, temp], { stdio: ["ignore", "ignore", "inherit"] });
    root = temp;
  }
  try {
    for (const c of p.copy ?? []) await write(c.to, await readFile(repoPath(root, c.from), "utf8"));
    for (const j of p.inject ?? []) {
      const src = await readFile(repoPath(root, j.from), "utf8");
      const a = src.indexOf(j.start);
      const b = a < 0 ? -1 : src.indexOf(j.end, a);
      if (b < 0) throw new Error(`${p.name}: "${j.start}" ... "${j.end}" not found in ${j.from}`);
      const slice = src.slice(a, b + j.end.length);
      const page = await readFile(sitePath(j.to), "utf8");
      const open = `<!-- sync:${j.marker} -->`, close = `<!-- /sync:${j.marker} -->`;
      const i = page.indexOf(open), k = page.indexOf(close);
      if (i < 0 || k < i) throw new Error(`${j.to}: markers for ${j.marker} not found`);
      await write(j.to, page.slice(0, i + open.length) + "\n" + slice + "\n" + page.slice(k));
    }
    console.log(`${p.name}: synced from ${p.repo}@${p.branch}`);
  } finally {
    if (temp) await rm(temp, { recursive: true, force: true });
  }
}
console.log(changed.length ? `changed:\n  ${changed.join("\n  ")}` : "no changes");
