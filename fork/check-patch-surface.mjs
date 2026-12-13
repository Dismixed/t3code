import * as NodeChildProcess from "node:child_process";
import * as NodeFS from "node:fs";

// Fails when the fork differs from its upstream base in a file FORK.md does not list,
// or lists a file the fork no longer changes, so the patch surface stays deliberate.
const git = (...args) => NodeChildProcess.execFileSync("git", args, { encoding: "utf8" }).trim();
const lines = (text) => text.split("\n").filter((line) => line !== "");

const doc = NodeFS.readFileSync(new URL("./FORK.md", import.meta.url), "utf8");
const base = process.argv[2] ?? /^Upstream base: `([^`]+)`/m.exec(doc)?.[1];
if (base === undefined) {
  console.error("FORK.md has no 'Upstream base: `<tag>`' line.");
  process.exit(1);
}

const listed = [...doc.matchAll(/^\| `([^`]+)` +\|/gm)].map((match) => match[1]);
const ownedFolders = listed.filter((path) => path.endsWith("/"));
const patchedFiles = new Set(listed.filter((path) => !path.endsWith("/")));

const changed = new Set([
  ...lines(git("diff", "--name-only", "--no-renames", git("merge-base", base, "HEAD"))),
  ...lines(git("ls-files", "--others", "--exclude-standard")),
]);

const errors = [];
for (const path of changed) {
  if (ownedFolders.some((folder) => path.startsWith(folder)) || patchedFiles.has(path)) continue;
  errors.push(`changed but not listed in fork/FORK.md: ${path}`);
}
for (const path of patchedFiles) {
  if (!changed.has(path)) errors.push(`listed in fork/FORK.md but unchanged from ${base}: ${path}`);
}

if (errors.length > 0) {
  console.error(errors.join("\n"));
  process.exit(1);
}
console.log(
  `Patch surface matches fork/FORK.md: ${patchedFiles.size} files outside owned folders since ${base}.`,
);
