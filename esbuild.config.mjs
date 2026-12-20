import { readFileSync } from "node:fs";
import esbuild from "esbuild";

const production = process.argv.includes("production");
const licenses = ["LICENSE", "THIRD_PARTY_NOTICES.txt"]
  .map((file) => readFileSync(new URL(file, import.meta.url), "utf8"))
  .join("\n");

const options = {
  banner: { js: `/*!\n${licenses.replaceAll("*/", "* /")}*/` },
  entryPoints: ["src/main.ts"],
  bundle: true,
  external: ["obsidian", "@codemirror/state", "@codemirror/view"],
  format: "cjs",
  target: "es2022",
  sourcemap: production ? false : "inline",
  minify: production,
  outfile: "main.js",
};

if (production) {
  await esbuild.build(options);
} else {
  await (await esbuild.context(options)).watch();
}
