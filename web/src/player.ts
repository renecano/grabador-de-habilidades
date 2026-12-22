import { computeAccessibleName, getRole } from "dom-accessibility-api";
import type { Program, ProgramStep } from "../../src/core/types";

export interface PlayResult { status: "ok" | "failed" | "needs_confirmation"; outputs: Record<string, string>; step?: ProgramStep; error?: string }

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const fill = (t: string, p: Record<string, string>) => t.replace(/\{\{(\w+)\}\}/g, (a, k) => p[k] ?? a);

/** Repite la tarea dentro del portal de práctica. El script descargado hace lo mismo con Playwright. */
export async function play(
  frame: HTMLIFrameElement, program: Program, params: Record<string, string>,
  opts: { pace: number; confirmed: boolean; onStep(id: string): void },
): Promise<PlayResult> {
  const outputs: Record<string, string> = {};
  for (const step of program.steps) {
    if (step.confirm && !opts.confirmed) return { status: "needs_confirmation", outputs, step };
    opts.onStep(step.id);
    try { await perform(frame, step, params, outputs, opts.pace); }
    catch (e) { return { status: "failed", outputs, step, error: (e as Error).message }; }
    await sleep(opts.pace);
  }
  return { status: "ok", outputs };
}

function locate(doc: Document, step: ProgramStep, params: Record<string, string>): HTMLElement | null {
  const t = step.target!;
  const visible = (els: Iterable<Element>) => [...els].filter((e) => e.getClientRects().length > 0) as HTMLElement[];
  const only = (els: HTMLElement[]) => (els.length === 1 ? els[0]! : null);
  const scopeText = t.scope && fill(t.scope.text, params);
  const roots: ParentNode[] = t.scope ? [...doc.querySelectorAll(t.scope.css)].filter((r) => r.textContent?.includes(scopeText!)) : [doc];
  const all = (sel: string) => roots.flatMap((r) => visible(r.querySelectorAll(sel)));
  if (t.testId) { const el = only(all(`[${t.testId.attr}=${JSON.stringify(t.testId.value)}]`)); if (el) return el; }
  if (t.role && t.name) {
    const name = fill(t.name, params);
    const el = only(all(t.tag).filter((e) => getRole(e) === t.role && computeAccessibleName(e).replace(/\s+/g, " ").trim() === name));
    if (el) return el;
  }
  if (/\{\{\w+\}\}/.test((t.name ?? "") + (t.scope?.text ?? ""))) return null;
  return only(visible(doc.querySelectorAll(t.css)));
}

async function perform(frame: HTMLIFrameElement, step: ProgramStep, params: Record<string, string>, outputs: Record<string, string>, pace: number) {
  if (step.action === "goto") {
    // La práctica siempre empieza en su portada; no se navega a direcciones de una grabación ajena.
    const u = new URL(step.url!);
    if (u.origin !== location.origin || !u.pathname.startsWith("/practica/")) throw new Error("Esta grabación es de otro sitio. Descárgala y ejecútala con el script.");
    frame.contentWindow!.location.hash = u.hash || "#/";
    await sleep(100);
    return;
  }
  let el: HTMLElement | null = null;
  for (let i = 0; !el && i < 40; i++) {
    el = locate(frame.contentDocument!, step, params);
    if (!el) await sleep(100);
  }
  if (!el) throw new Error("No se encontró el elemento.");
  const node = el;
  node.scrollIntoView({ block: "center" });
  const old = node.style.outline;
  node.style.outline = "3px solid #e5432d";
  await sleep(pace);
  node.style.outline = old;
  const value = step.value === undefined ? "" : fill(step.value, params);
  const fire = (type: string) => node.dispatchEvent(new Event(type, { bubbles: true }));
  switch (step.action) {
    case "fill": (node as HTMLInputElement).value = value; fire("input"); fire("change"); break;
    case "select": {
      const s = node as HTMLSelectElement;
      const o = [...s.options].find((x) => x.text.trim() === value);
      if (!o) throw new Error(`No existe la opción «${value}».`);
      s.value = o.value; fire("change"); break;
    }
    case "check": if ((node as HTMLInputElement).checked !== step.checked) node.click(); break;
    case "press": if (value === "Enter") (node as HTMLInputElement).form?.requestSubmit(); break;
    case "extract": outputs[step.output!] = ((node as HTMLInputElement).value ?? node.innerText).trim(); break;
    case "click": node.click(); break;
    default: throw new Error("Esta acción solo funciona con el script descargado.");
  }
}
