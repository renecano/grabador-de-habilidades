import { chromium, expect, test, type BrowserContext } from "@playwright/test";
import { mkdtempSync } from "node:fs";
import { createServer, type Server } from "node:http";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { install, runSkill } from "./helpers";

/** Un sitio con sesión, recargas completas, filas con botones iguales y una pestaña nueva. */
const people = ["Ana Solís", "Bruno Paz", "Carla Ruiz"];
let changed = false;
function site(): Server {
  const page = (body: string) => `<!doctype html><html lang="es"><meta charset="utf-8"><title>Recibos</title><body>${body}</body></html>`;
  return createServer((req, res) => {
    const u = new URL(req.url!, "http://x");
    let body = "";
    req.on("data", (d) => (body += d)).on("end", () => {
      const html = (s: string, h = {}) => { res.writeHead(200, { "content-type": "text/html; charset=utf-8", ...h }); res.end(page(s)); };
      const to = (l: string, h = {}) => { res.writeHead(303, { location: l, ...h }); res.end(); };
      if (u.pathname === "/entrar" && req.method === "POST")
        return new URLSearchParams(body).get("clave") === "abre-te" ? to("/buscar", { "set-cookie": "s=1" }) : to("/entrar");
      if (u.pathname === "/entrar") return html(`<form method="post"><label>Usuario<input name="u"></label><label>Contraseña<input type="password" name="clave"></label><button>Entrar</button></form>`);
      if (!req.headers.cookie?.includes("s=1")) return to("/entrar");
      if (u.pathname === "/buscar") {
        const q = u.searchParams.get("q") ?? "";
        return html(`<form><label>Persona<input name="q" value="${q}"></label><button>Buscar</button></form><table>${people.map((p, i) => `<tr><td>${p}</td><td><a href="/recibo?i=${i}" target="_blank">${changed ? "Consultar" : "Ver recibo"}</a></td></tr>`).join("")}</table>`);
      }
      if (u.pathname === "/recibo") return html(`<h1>Recibo</h1><dl><dt>Total</dt><dd>$${100 + Number(u.searchParams.get("i"))}</dd></dl>`);
      res.writeHead(404); res.end();
    });
  });
}

let server: Server, origin: string, context: BrowserContext;
test.beforeAll(async () => {
  server = site().listen(0);
  origin = `http://localhost:${(server.address() as { port: number }).port}`;
  const ext = resolve("dist-extension-test");
  context = await chromium.launchPersistentContext(mkdtempSync(join(tmpdir(), "perfil-")), {
    executablePath: process.env.CHROMIUM_PATH || undefined, channel: process.env.CHROMIUM_PATH ? undefined : "chromium",
    args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`], acceptDownloads: true,
  });
});
test.afterAll(async () => { await context?.close(); server?.close(); });

test("graba en otro sitio, protege la contraseña y la habilidad funciona con otra persona", async () => {
  const worker = context.serviceWorkers()[0] ?? await context.waitForEvent("serviceworker");
  const id = worker.url().split("/")[2];
  const page = await context.newPage();
  await page.goto(`${origin}/entrar`);
  // El panel lateral se abre como pestaña: es la misma página, y Playwright no maneja el panel.
  const panel = await context.newPage();
  await panel.goto(`chrome-extension://${id}/panel.html`);
  await panel.getByLabel("Qué tarea es").fill("Consultar el recibo de una persona");
  await panel.getByLabel("Usar el micrófono").uncheck();
  // Un clic real en el panel deja activa la pestaña de la página.
  await page.bringToFront();
  await panel.evaluate(() => document.getElementById("grabar")!.click());
  await expect(panel.locator("#grabando")).toBeVisible();

  await page.getByLabel("Usuario").fill("rene");
  await page.getByLabel("Contraseña").fill("abre-te");
  await page.getByRole("button", { name: "Entrar" }).click();
  await panel.locator("#nota").fill("Busco a la persona, cambia cada vez");
  await panel.evaluate(() => (document.getElementById("notas") as HTMLFormElement).requestSubmit());
  await page.getByLabel("Persona").fill("Bruno Paz");
  await page.getByLabel("Persona").press("Enter");
  await page.waitForURL(/q=Bruno/);
  const [receipt] = await Promise.all([context.waitForEvent("page"), page.getByRole("row", { name: "Bruno Paz" }).getByRole("link").click()]);
  await receipt.waitForLoadState();
  await panel.evaluate(() => document.getElementById("marcar")!.click());
  await expect(panel.locator("#marcar")).toHaveAttribute("aria-pressed", "true");
  await receipt.getByText("$101").click();
  await expect(panel.locator("#marcar")).toHaveAttribute("aria-pressed", "false");
  await panel.evaluate(() => document.getElementById("terminar")!.click());
  await expect(panel.locator("#listo")).toBeVisible();

  const stored = await panel.evaluate(async () => JSON.stringify(await chrome.storage.session.get()));
  expect(stored).not.toContain("abre-te");

  await panel.bringToFront();
  const [download] = await Promise.all([panel.waitForEvent("download"), panel.getByRole("button", { name: "Descargar habilidad" }).click()]);
  const dir = install(await download.path());

  const missing = await runSkill(dir, ["--set", "persona=Carla Ruiz"]);
  expect(missing.out.error).toContain("SKILL_CONTRASENA");
  const ok = await runSkill(dir, ["--set", "persona=Carla Ruiz"], { SKILL_CONTRASENA: "abre-te" });
  expect(ok.out).toMatchObject({ status: "ok", outputs: { total: "$102" } });
  expect(JSON.stringify(ok.out)).not.toContain("abre-te");

  // Si la página cambia, falla con contexto en vez de tocar la fila equivocada.
  changed = true;
  const broken = await runSkill(dir, ["--set", "persona=Carla Ruiz", "--timeout", "1500"], { SKILL_CONTRASENA: "abre-te" });
  expect(broken.code).toBe(2);
  expect(broken.out).toMatchObject({ status: "failed", step: { action: "click" } });
  expect(broken.out.screenshot).toBeTruthy();
});
