/**
 * Rewrites `workspace:*` / `workspace:^` dependency ranges in each publishable
 * package to the concrete version of the referenced workspace package. `npm
 * publish` does not understand yarn's `workspace:` protocol, so this runs
 * before publishing in CI.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const packages = ["core", "nuxt"];

const versions = Object.fromEntries(
  packages.map((p) => {
    const pkg = JSON.parse(
      readFileSync(join(root, "packages", p, "package.json"), "utf8"),
    );
    return [pkg.name, pkg.version];
  }),
);

for (const p of packages) {
  const path = join(root, "packages", p, "package.json");
  const pkg = JSON.parse(readFileSync(path, "utf8"));
  let changed = false;
  for (const field of [
    "dependencies",
    "peerDependencies",
    "optionalDependencies",
  ]) {
    const deps = pkg[field];
    if (!deps) continue;
    for (const [name, range] of Object.entries(deps)) {
      if (
        typeof range === "string" &&
        range.startsWith("workspace:") &&
        versions[name]
      ) {
        deps[name] = `^${versions[name]}`;
        changed = true;
        console.log(`${pkg.name}: ${name} ${range} -> ^${versions[name]}`);
      }
    }
  }
  if (changed) writeFileSync(path, JSON.stringify(pkg, null, 2) + "\n");
}
