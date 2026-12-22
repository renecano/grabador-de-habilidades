#!/usr/bin/env node
// Ejecuta la habilidad grabada. Lee steps.json y necesita Playwright.
import { readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";

const EXIT = { ok: 0, usage: 1, failed: 2, needsConfirmation: 3 };
const finish = (code, body) => { process.stdout.write(JSON.stringify(body, null, 2) + "\n"); process.exitCode = code; };
class UsageError extends Error {}

const here = dirname(fileURLToPath(import.meta.url));
const program = JSON.parse(await readFile(join(here, "steps.json"), "utf8"));

function readOptions() {
  const { values } = parseArgs({
    options: {
      set: { type: "string", multiple: true, default: [] },
      yes: { type: "boolean", default: false },
      headed: { type: "boolean", default: false },
      "dry-run": { type: "boolean", default: false },
      profile: { type: "string" },
      cdp: { type: "string" },
      timeout: { type: "string", default: "10000" },
    },
  });
  const given = {};
  for (const pair of values.set) {
    const i = pair.indexOf("=");
    if (i < 1) throw new UsageError(`Usa --set nombre=valor (recibí «${pair}»).`);
    given[pair.slice(0, i)] = pair.slice(i + 1);
  }
  const known = new Map(program.params.map((p) => [p.name, p]));
  for (const k of Object.keys(given)) {
    if (!known.has(k)) throw new UsageError(`No existe el parámetro «${k}». Hay: ${[...known.keys()].join(", ") || "ninguno"}.`);
    if (known.get(k).secret) throw new UsageError(`«${k}» es secreto: pásalo en la variable ${known.get(k).env}, no en la línea de comandos.`);
  }
  const params = {};
  const usedDefaults = [];
  for (const p of program.params) {
    const v = p.secret ? process.env[p.env] : given[p.name];
    if (v !== undefined) params[p.name] = v;
    else if (p.default !== undefined) { params[p.name] = p.default; usedDefaults.push(p.name); }
    else throw new UsageError(p.secret ? `Falta la variable ${p.env}.` : `Falta --set ${p.name}=...`);
    if (p.options?.length && !p.options.includes(params[p.name]))
      throw new UsageError(`«${params[p.name]}» no es una opción de ${p.name}. Opciones: ${p.options.join(", ")}.`);
  }
  const timeout = Number(values.timeout);
  if (!(timeout > 0)) throw new UsageError("--timeout debe ser un número de milisegundos.");
  return { ...values, timeout, params, usedDefaults };
}

const fill = (text, params) => text.replace(/\{\{(\w+)\}\}/g, (all, k) => (k in params ? params[k] : all));

function candidates(page, step, params) {
  const t = step.target;
  const templated = /\{\{\w+\}\}/.test((t.name ?? "") + (t.scope?.text ?? ""));
  const name = t.name && fill(t.name, params);
  const root = t.scope ? page.locator(t.scope.css).filter({ hasText: fill(t.scope.text, params) }) : page;
  const list = [];
  if (t.testId) list.push(root.locator(`[${t.testId.attr}=${JSON.stringify(t.testId.value)}]`));
  if (t.role && name) list.push(root.getByRole(t.role, { name, exact: true }));
  if (t.label && step.action !== "extract") list.push(root.getByLabel(t.label, { exact: true }));
  if (t.placeholder) list.push(root.getByPlaceholder(t.placeholder, { exact: true }));
  if (name && !t.role) list.push(root.getByText(name, { exact: true }));
  // La ruta CSS apunta a una posición: si el elemento depende de un parámetro, sería otro.
  if (!templated) list.push(page.locator(t.css));
  return list;
}

async function find(page, step, params, timeout) {
  const end = Date.now() + timeout;
  let ambiguous = false;
  do {
    for (const c of candidates(page, step, params)) {
      const visible = step.action === "upload" ? c : c.filter({ visible: true });
      const n = await visible.count().catch(() => 0);
      if (n === 1) return visible;
      ambiguous ||= n > 1;
    }
    await page.waitForTimeout(100);
  } while (Date.now() < end);
  throw new Error(ambiguous ? "Hay varios elementos que coinciden y no se puede saber cuál es." : "No se encontró el elemento.");
}

async function perform(page, step, params, opts, outputs) {
  const timeout = opts.timeout;
  if (step.action === "goto") { await page.goto(step.url, { waitUntil: "domcontentloaded", timeout: Math.max(timeout, 30000) }); return; }
  const el = await find(page, step, params, timeout);
  const value = step.value === undefined ? undefined : fill(step.value, params);
  const moved = step.navigates ? page.waitForEvent("framenavigated", { timeout: 5000 }).catch(() => {}) : null;
  switch (step.action) {
    case "click": await el.click({ timeout }); break;
    case "fill": await el.fill(value, { timeout }); break;
    case "select": await el.selectOption({ label: value }, { timeout }); break;
    case "check": await el.setChecked(step.checked, { timeout }); break;
    case "press": await el.press(value, { timeout }); break;
    case "upload": await el.setInputFiles(value, { timeout }); break;
    case "extract": outputs[step.output] = (await el.evaluate((n) => ("value" in n && typeof n.value === "string" ? n.value : n.innerText))).trim(); break;
    default: throw new Error(`Acción desconocida: ${step.action}`);
  }
  if (moved) { await moved; await page.waitForLoadState("domcontentloaded").catch(() => {}); }
}

async function openBrowser(opts) {
  let chromium;
  try { ({ chromium } = await import("playwright")); }
  catch { throw new UsageError("Falta Playwright. Ejecuta en la carpeta scripts: npm install && npx playwright install chromium"); }
  const launch = { headless: !opts.headed, executablePath: process.env.SKILL_BROWSER_PATH || undefined };
  if (opts.cdp) {
    const browser = await chromium.connectOverCDP(opts.cdp);
    const context = browser.contexts()[0] ?? (await browser.newContext());
    const page = await context.newPage();
    return { context, page, close: async () => { await page.close().catch(() => {}); await browser.close(); } };
  }
  if (opts.profile) {
    const context = await chromium.launchPersistentContext(opts.profile, launch);
    return { context, page: await context.newPage(), close: () => context.close() };
  }
  const browser = await chromium.launch(launch);
  const context = await browser.newContext();
  return { context, page: await context.newPage(), close: () => browser.close() };
}

async function main() {
  const opts = readOptions();
  const secrets = new Set(program.params.filter((p) => p.secret).map((p) => p.name));
  const shown = Object.fromEntries(Object.entries(opts.params).map(([k, v]) => [k, secrets.has(k) ? "(secreto)" : v]));
  const base = { skill: program.name, params: shown, ...(opts.usedDefaults.length ? { usedDefaults: opts.usedDefaults } : {}) };
  if (opts["dry-run"]) {
    return finish(EXIT.ok, { status: "plan", ...base, steps: program.steps.map((s) => ({ id: s.id, title: s.title, ...(s.confirm ? { confirm: true } : {}) })) });
  }
  const session = await openBrowser(opts);
  const tabs = [session.page];
  const adopt = (p) => { if (!tabs.includes(p)) tabs.push(p); };
  const follow = (p) => { p.on("popup", (q) => { adopt(q); follow(q); }); };
  follow(session.page);
  const outputs = {};
  const done = [];
  try {
    for (const step of program.steps) {
      if (step.confirm && !opts.yes) {
        return finish(EXIT.needsConfirmation, {
          status: "needs_confirmation", ...base, step: { id: step.id, title: step.title }, completed: done, outputs,
          message: "Este paso tiene consecuencias. Pide permiso a la persona y vuelve a ejecutar con --yes.",
        });
      }
      if (step.action === "goto") while (!tabs[step.tab]) { const p = await session.context.newPage(); adopt(p); follow(p); }
      for (let i = 0; !tabs[step.tab] && i < 50; i++) await session.page.waitForTimeout(100);
      const page = tabs[step.tab];
      try {
        if (!page) throw new Error("No se abrió la pestaña que usa este paso.");
        await perform(page, step, opts.params, opts, outputs);
        done.push(step.id);
      } catch (err) {
        const shot = join(tmpdir(), `${program.name}-${step.id}-${Date.now()}.png`);
        const saved = await page?.screenshot({ path: shot }).then(() => true, () => false);
        return finish(EXIT.failed, {
          status: "failed", ...base, step, completed: done, outputs, url: page?.url(),
          ...(saved ? { screenshot: shot } : {}), error: String(err.message).split("\n")[0],
        });
      }
    }
    finish(EXIT.ok, { status: "ok", ...base, outputs, url: tabs.at(-1).url() });
  } finally { await session.close().catch(() => {}); }
}

try { await main(); }
catch (err) { finish(EXIT.usage, { status: "error", error: err.message }); }
