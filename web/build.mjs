#!/usr/bin/env node
// Builds the site into dist/. Run `forge build` first: the practice page uses the compiled contracts.
import { build } from "esbuild";
import fs from "node:fs";

const here = (path) => new URL(path, import.meta.url).pathname;
const artifact = (name, file = name) => JSON.parse(fs.readFileSync(here(`../out/${file}.sol/${name}.json`)));
fs.writeFileSync(here("contracts.json"), JSON.stringify({
  reader: artifact("OneClick").bytecode.object, nests: artifact("Nests").bytecode.object, playMoney: artifact("PlayMoney", "Coop").deployedBytecode.object,
}));

fs.rmSync(here("../dist"), { recursive: true, force: true });
await build({
  entryPoints: [here("main.js"), here("practice-worker.js")], outdir: here("../dist"), bundle: true, splitting: true, format: "esm",
  minify: true, target: "es2022", chunkNames: "code/[name]-[hash]", define: { global: "globalThis" }, logLevel: "warning",
  plugins: [{
    // A test can point the site at a local chain: NETWORKS=file.json
    name: "networks",
    setup: ({ onLoad }) => process.env.NETWORKS && onLoad({ filter: /networks\.json$/ }, () => ({ contents: fs.readFileSync(process.env.NETWORKS, "utf8"), loader: "json" })),
  }],
});
for (const file of ["index.html", "style.css", "logo.svg", "fonts"]) fs.cpSync(here(file), here(`../dist/${file}`), { recursive: true });
fs.cpSync(here("art"), here("../dist/art"), { recursive: true, filter: (file) => !file.endsWith(".mjs") });
