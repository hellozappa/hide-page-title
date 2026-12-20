import assert from "node:assert/strict";
import { readFileSync, statSync } from "node:fs";

function readJson(name) {
  return JSON.parse(readFileSync(new URL(`../${name}`, import.meta.url), "utf8"));
}

const manifest = readJson("manifest.json");
const metadata = readJson("package.json");
const lock = readJson("package-lock.json");
const versions = readJson("versions.json");

assert.equal(manifest.id, "hide-page-title");
assert.equal(metadata.name, manifest.id);
assert.match(manifest.version, /^\d+\.\d+\.\d+$/);
assert.match(manifest.minAppVersion, /^\d+\.\d+\.\d+$/);
assert.equal(metadata.version, manifest.version);
assert.equal(lock.version, manifest.version);
assert.equal(lock.packages[""].version, manifest.version);
assert.equal(lock.packages[""].license, "MIT");
assert.equal(metadata.license, "MIT");
assert.equal(versions[manifest.version], manifest.minAppVersion);
assert.ok(manifest.description.length <= 250 && manifest.description.endsWith("."));

if (process.env.GITHUB_REF_TYPE === "tag") {
  assert.equal(process.env.GITHUB_REF_NAME, manifest.version);
}

for (const asset of ["main.js", "manifest.json", "styles.css"]) {
  const info = statSync(new URL(`../${asset}`, import.meta.url));
  assert.ok(info.isFile() && info.size > 0, `${asset} is missing or empty`);
}
console.log(`Verified release files for ${manifest.id} ${manifest.version}`);
