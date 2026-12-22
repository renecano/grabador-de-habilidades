// Compila la extensión y la empaqueta para descargarla desde la web.
// Con --test deja una copia con permisos ya concedidos: Playwright no puede aceptar el aviso de Chrome.
import { build } from "esbuild";
import { zipSync } from "fflate";
import { cp, mkdir, readFile, readdir, rm, writeFile } from "node:fs/promises";

const test = process.argv.includes("--test");
const out = test ? "dist-extension-test" : "dist-extension";
await rm(out, { recursive: true, force: true });
await mkdir(out, { recursive: true });
const runnerAsText = {
  name: "runner-como-texto",
  setup: (b) => b.onLoad({ filter: /src[\\/]runner[\\/]run\.mjs$/ }, async (a) => ({ contents: await readFile(a.path, "utf8"), loader: "text" })),
};
await build({
  entryPoints: ["background", "content", "panel", "microfono"].map((f) => `extension/${f}.ts`),
  outdir: out, bundle: true, format: "iife", target: "chrome116", plugins: [runnerAsText], minify: !test, charset: "utf8",
});
for (const f of ["panel.html", "panel.css", "microfono.html"]) await cp(`extension/${f}`, `${out}/${f}`);
await cp("extension/public/icono.png", `${out}/icono.png`);
const manifest = JSON.parse(await readFile("extension/manifest.json", "utf8"));
if (test) { manifest.host_permissions = manifest.optional_host_permissions; delete manifest.optional_host_permissions; }
await writeFile(`${out}/manifest.json`, JSON.stringify(manifest, null, 2));
if (!test) {
  const files = {};
  for (const f of await readdir(out)) files[`grabador-de-habilidades/${f}`] = new Uint8Array(await readFile(`${out}/${f}`));
  await mkdir("web/public", { recursive: true });
  await writeFile("web/public/extension.zip", zipSync(files));
}
