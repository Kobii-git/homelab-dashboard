import { readdir, readFile, writeFile } from "node:fs/promises";
import { brotliCompressSync, gzipSync } from "node:zlib";
import { createHash } from "node:crypto";

const assets = new URL("../dist/client/assets/", import.meta.url);
let variants = 0;
for (const name of await readdir(assets)) {
  if (!/\.(js|css)$/.test(name)) continue;
  const source = await readFile(new URL(name, assets));
  if (source.length < 1024) continue;
  for (const [suffix, compress] of [["br", brotliCompressSync], ["gz", gzipSync]]) {
    const encoded = compress(source);
    if (encoded.length >= source.length) continue;
    await writeFile(new URL(`${name}.${suffix}`, assets), encoded);
    variants += 1;
  }
}
console.log(`Generated ${variants} compressed JS/CSS variants.`);

// Generate an immutable copy of the public entry document. The ordinary HTML
// response remains no-store. Only entry assets linked by Vite go into the worker.
const html = await readFile(new URL("../index.html", assets), "utf8");
const version = createHash("sha256").update(html).digest("hex");
const shell = `/assets/start-${version}.html`;
const entries = [...html.matchAll(/(?:src|href)="(\/assets\/[\w-]+\.(?:js|css))"/g)].map(match => match[1]);
if (!entries.some(path => path.endsWith(".js")) || !entries.some(path => path.endsWith(".css"))) {
  throw new Error("Missing Home entry assets");
}
await writeFile(new URL(shell.slice("/assets/".length), assets), html);
const files = [];
for (const path of [shell, ...entries]) {
  const bytes = await readFile(new URL(path.slice("/assets/".length), assets));
  files.push({ path, integrity: "sha256-" + createHash("sha256").update(bytes).digest("base64") });
}
const worker = await readFile(new URL("./home-worker.js", import.meta.url), "utf8");
await writeFile(new URL("../home-worker.js", assets),
  `const build = ${JSON.stringify({ version, shell, files })};\n${worker}`);
console.log(`Prepared ${files.length} public Home files for local startup.`);
