// Compiles each starter project's reference code with arduino-cli and saves the .hex,
// so the simulator can run reference projects with no compiler (offline, demo mode, Vercel).
//
//   node scripts/build-hex-fixtures.mjs        (needs arduino-cli + arduino:avr core)
//
// Output: fixtures/hex/<slug>.hex and fixtures/hex/manifest.json, which maps the
// SHA-256 of the (normalised) source to the slug and the hex text itself (inlined so
// /api/compile can import it as JSON, with no file reads at runtime).

import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
  copyFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const FQBN = "arduino:avr:uno";
const root = process.cwd();
const outDir = join(root, "fixtures", "hex");
mkdirSync(outDir, { recursive: true });

/** Must match lib/compile/hash.ts: line endings and trailing whitespace don't change the program. */
export function normaliseSource(source) {
  return (
    source
      .replace(/\r\n?/g, "\n")
      .replace(/[ \t]+$/gm, "")
      .trimEnd() + "\n"
  );
}
const sha256 = (s) => createHash("sha256").update(normaliseSource(s)).digest("hex");

const manifest = {};

/** Reference code of starter projects, plus starter sketches (data/sketches, e.g. the blank project). */
const sources = [];
for (const dir of ["projects", "sketches"]) {
  const folder = join(root, "data", dir);
  for (const file of readdirSync(folder)
    .filter((f) => f.endsWith(".json"))
    .sort()) {
    const data = JSON.parse(readFileSync(join(folder, file), "utf8"));
    const code = dir === "projects" ? data.referenceCode : data.code;
    if (code) sources.push({ slug: data.slug, referenceCode: code });
  }
}

for (const project of sources) {
  // arduino-cli wants <dir>/<dir>.ino with a valid identifier name.
  const name = project.slug.replaceAll("-", "_");
  const work = mkdtempSync(join(tmpdir(), "cirkit-"));
  const sketchDir = join(work, name);
  const buildDir = join(work, "build");
  mkdirSync(sketchDir);
  writeFileSync(join(sketchDir, `${name}.ino`), project.referenceCode);

  execFileSync("arduino-cli", ["compile", "--fqbn", FQBN, "--output-dir", buildDir, sketchDir], {
    stdio: ["ignore", "ignore", "inherit"],
  });

  const hexName = `${project.slug}.hex`;
  copyFileSync(join(buildDir, `${name}.ino.hex`), join(outDir, hexName));
  rmSync(work, { recursive: true, force: true });

  const hex = readFileSync(join(outDir, hexName), "utf8");
  manifest[sha256(project.referenceCode)] = { slug: project.slug, hex };
  console.log(`${project.slug}: ${hexName}`);
}

writeFileSync(join(outDir, "manifest.json"), JSON.stringify(manifest, null, 2) + "\n");
console.log(
  `manifest: ${Object.keys(manifest).length} entr${Object.keys(manifest).length === 1 ? "y" : "ies"}`,
);
