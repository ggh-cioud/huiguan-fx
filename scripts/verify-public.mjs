// Inspect only what Git is about to publish. Report file names, never matched text.
import { spawnSync } from "node:child_process";
import { strictEqual } from "node:assert";

function git(args, noMatchOK = false) {
  const result = spawnSync("git", args, { encoding: "utf8", maxBuffer: 8 * 1024 * 1024 });
  if (result.status === 0 || (noMatchOK && result.status === 1)) return result.stdout;
  throw new Error("Could not read the Git index. Run this check in the root of a Git clone.");
}
if (git(["rev-parse", "--show-prefix"]).trim()) throw new Error("Run from the repository root.");
const tracked = git(["ls-files", "-z"]).split("\0").filter(Boolean);
const blocked = new Set(tracked.filter(name => name !== ".env.example" && (
  /(^|\/)(\.env(?:\..*)?|\.dev\.vars.*|.*\.local\.json|wrangler\.(toml|jsonc?)|.*\.(pem|key|sqlite3?|db|log))$/i.test(name) ||
  /(^|\/)(\.wrangler|\.next|\.openai|\.sites-runtime|work|outputs|dist|node_modules)\//i.test(name)
)));

function match(pattern, ...paths) {
  const names = git(["grep", "--cached", "-I", "-l", "-z", "-E", "-e", pattern, "--", ...paths], true);
  for (const name of names.split("\0").filter(Boolean)) blocked.add(name);
}
match("(^|[^a-zA-Z0-9])[0-9a-fA-F]{32}([^a-zA-Z0-9]|$)|-----BEGIN [A-Z ]*PRIVATE KEY-----|github_pat_[a-zA-Z0-9_]{20,}|gh[pousr]_[a-zA-Z0-9]{25,}");
match("([0-9a-fA-F]{8}-([0-9a-fA-F]{4}-){3}[0-9a-fA-F]{12})|[.][a-zA-Z0-9-]+[.]workers[.]dev",
  ".", ":(exclude)drizzle/meta/*_snapshot.json", ":(exclude)scripts/deployment.mjs");
if (blocked.size) throw new Error("Review private or generated content in: " + [...blocked].join(", "));
const pkg = JSON.parse(git(["show", ":package.json"]));
const lock = JSON.parse(git(["show", ":package-lock.json"]));
strictEqual(lock.version, pkg.version);
strictEqual(lock.packages[""].version, pkg.version);
if (!git(["show", ":CHANGELOG.md"]).includes("## " + pkg.version + " ")) throw new Error("Missing changelog entry.");
console.log("Release checks passed for %d tracked files, v%s.", tracked.length, pkg.version);
