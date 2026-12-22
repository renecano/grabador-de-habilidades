import { clip, plain, slug, unique } from "./text";
import type { Draft, Param, Program, ProgramStep, RecordedEvent, Recording, Step, Target } from "./types";

/** Una navegación que llega poco después de un clic es consecuencia de ese clic. */
const CAUSED_BY_ACTION_MS = 5000;
/** Margen para quien empieza a hablar justo después de actuar. */
const SPEECH_LAG_MS = 500;

const FIXED = /\b(no cambia|nunca cambia|fij[oa]s?|siempre (es|son|va|igual|lo mismo|la misma|el mismo|pon\w*|dej\w*|elij\w*|us\w*))\b/;
const VARIES = /\b(cambia|cambian|varia|varian|cada vez|depende|segun|distint[oa]s?|diferentes?|que toque|que corresponda)\b/;
const GOAL = /^(voy a|vamos a|quiero|esta tarea|este proceso|aqui voy|te voy|lo que (hago|voy)|asi se|para )/;
const RISKY = /\b(pagar|comprar|eliminar|borrar|enviar|transferir|confirmar|publicar|firmar|timbrar|autorizar|cancelar (pedido|factura|cuenta)|pay|buy|purchase|delete|remove|send|submit order|place order|confirm|publish)\b/;
const ASK = /\b(preguntame|pregunta antes|confirma conmigo|pide permiso|avisame antes)\b/;

const label = (t?: Target) => t?.label || t?.name || t?.placeholder || t?.scope?.text || t?.tag || "elemento";

function sameTarget(a?: Target, b?: Target) {
  return !!a && !!b && a.css === b.css && a.name === b.name && a.scope?.text === b.scope?.text;
}

function describe(s: Pick<Step, "action" | "target" | "url" | "value" | "checked" | "output">): string {
  const l = clip(label(s.target), 60);
  switch (s.action) {
    case "goto": return `Abrir ${clip(s.url, 80)}`;
    case "click": {
      const where = s.target?.scope ? ` en «${clip(s.target.scope.text, 40)}»` : "";
      return `Hacer clic en «${l}»${where}`;
    }
    case "fill": return `Escribir en «${l}»`;
    case "select": return `Elegir una opción en «${l}»`;
    case "check": return `${s.checked ? "Marcar" : "Desmarcar"} «${l}»`;
    case "press": return `Pulsar ${s.value} en «${l}»`;
    case "upload": return `Subir un archivo en «${l}»`;
    case "extract": return `Leer el resultado «${s.output}»`;
  }
}

/** Junta eventos repetidos y separa las navegaciones provocadas de las pedidas. */
function toSteps(events: RecordedEvent[]): Step[] {
  const steps: Step[] = [];
  const outputs = new Set<string>();
  for (const e of [...events].sort((a, b) => a.t - b.t)) {
    const last = steps.at(-1);
    if (e.type === "navigate") {
      const causer = [...steps].reverse().find((s) => s.action !== "extract");
      const caused = causer && ["click", "press"].includes(causer.action) &&
        (e.spa || e.t - causer.t <= CAUSED_BY_ACTION_MS);
      if (caused) { causer.navigates = true; continue; }
      if (causer && e.spa) continue;
      // Redirección: la página de destino manda a otra sin que nadie toque nada.
      if (last?.action === "goto" && last.tab === e.tab && e.t - last.t < 2000) continue;
      // Una pestaña abierta por la página ya existe cuando se repite la tarea.
      steps.push(step({ t: e.t, action: "goto", tab: e.tab, url: e.url }));
      continue;
    }
    if (["fill", "select", "check", "upload"].includes(e.type) && last?.action === e.type && sameTarget(last.target, e.target)) {
      last.value = e.value;
      last.checked = e.checked;
      last.secret ||= e.secret;
      continue;
    }
    const s = step({
      t: e.t, action: e.type, tab: e.tab, url: e.url, target: e.target,
      value: e.secret ? undefined : e.value, checked: e.checked, options: e.options, secret: e.secret,
    });
    if (s.action === "extract") {
      s.output = unique(slug(e.target?.label || e.target?.testId?.value || "resultado", "_", 32) || "resultado", outputs);
      outputs.add(s.output);
    }
    steps.push(s);
  }
  steps.forEach((s, i) => { s.id = `p${i + 1}`; s.title = describe(s); });
  return steps;

  function step(s: Omit<Step, "id" | "title" | "say">): Step {
    return { id: "", title: "", say: "", ...s };
  }
}

/** Asigna cada frase al paso que se estaba haciendo, o al siguiente si aún no empezaba. */
function attachNarration(steps: Step[], rec: Recording): string {
  let goal = "";
  const firstAction = steps.find((s) => s.action !== "goto");
  const phrases = [...rec.narration].sort((a, b) => a.t0 - b.t0).filter((u) => u.text.trim());
  phrases.forEach((u, i) => {
    const text = u.text.replace(/\s+/g, " ").trim();
    if (i === 0 && firstAction && u.t0 < firstAction.t && GOAL.test(plain(text))) { goal = text; return; }
    const s = steps.find((x) => x.action !== "goto" && x.t >= u.t0 - SPEECH_LAG_MS) ?? steps.at(-1);
    if (s) s.say = s.say ? `${s.say} ${text}` : text;
  });
  return goal;
}

function makeParam(s: Step, taken: string[]): Param {
  const l = label(s.target);
  return {
    name: unique(slug(l, "_", 32) || "valor", taken),
    description: clip(l, 80),
    default: s.secret || s.action === "upload" ? undefined : s.value,
    required: !!s.secret || s.action === "upload",
    secret: !!s.secret,
    ...(s.options?.length ? { options: s.options } : {}),
  };
}

export const canBeParam = (s: Step) => ["fill", "select", "upload"].includes(s.action);
/** Un secreto o un archivo no se guardan, así que alguien tiene que darlos cada vez. */
export const mustBeParam = (s: Step) => !!s.secret || s.action === "upload";

export function setParam(draft: Draft, stepId: string, on: boolean): Draft {
  const steps = draft.steps.map((s) => ({ ...s }));
  const s = steps.find((x) => x.id === stepId);
  if (!s || !canBeParam(s) || (!on && mustBeParam(s)) || on === !!s.param) return draft;
  if (on) {
    const p = makeParam(s, draft.params.map((x) => x.name));
    s.param = p.name;
    return { ...draft, steps, params: [...draft.params, p] };
  }
  const gone = s.param;
  s.param = undefined;
  return { ...draft, steps, params: draft.params.filter((p) => p.name !== gone) };
}

export function renameParam(draft: Draft, from: string, to: string): Draft {
  const name = slug(to, "_", 32);
  if (!name || name === from || draft.params.some((p) => p.name === name)) return draft;
  return {
    ...draft,
    params: draft.params.map((p) => (p.name === from ? { ...p, name } : p)),
    steps: draft.steps.map((s) => (s.param === from ? { ...s, param: name } : s)),
  };
}

export function compile(rec: Recording): Draft {
  const steps = toSteps(rec.events);
  const spokenGoal = attachNarration(steps, rec);
  const title = clip(rec.title, 80) || clip(spokenGoal, 80) || "Tarea grabada";
  const goal = spokenGoal || title;
  for (const s of steps) {
    s.confirm = (s.action === "click" && RISKY.test(plain(s.target?.name ?? ""))) || ASK.test(plain(s.say)) || undefined;
  }
  let draft: Draft = {
    name: slug(title, "-", 64) || "tarea-grabada",
    title,
    description: "",
    goal,
    createdAt: rec.createdAt,
    steps,
    params: [],
  };
  draft.description = defaultDescription(draft);
  for (const s of steps) {
    const said = plain(s.say);
    if (!canBeParam(s)) continue;
    const fixed = FIXED.test(said) || (/\bsiempre\b/.test(said) && !VARIES.test(said));
    if (mustBeParam(s) || !fixed) draft = setParam(draft, s.id, true);
  }
  return draft;
}

export const defaultDescription = (d: Pick<Draft, "title">) =>
  clip(`${d.title.replace(/[.\s]+$/, "")}. Úsala cuando pidan hacer esta tarea en el navegador.`, 160);

const envName = (p: Param) => `SKILL_${p.name.toUpperCase()}`;

/** Sustituye los valores de ejemplo por `{{parametro}}` donde aparezcan en la página. */
function templater(params: Param[]) {
  const usable = params
    .filter((p) => !p.secret && p.default && p.default.trim().length >= 3)
    .sort((a, b) => b.default!.length - a.default!.length);
  return (s: string) => {
    for (const p of usable) {
      const i = s.indexOf(p.default!);
      if (i < 0) continue;
      const edge = (c: string | undefined) => !c || !/[\p{L}\p{N}]/u.test(c);
      if (edge(s[i - 1]) && edge(s[i + p.default!.length])) {
        return s.slice(0, i) + `{{${p.name}}}` + s.slice(i + p.default!.length);
      }
    }
    return s;
  };
}

export function toProgram(draft: Draft): Program {
  const known = new Map(draft.params.map((p) => [p.name, p]));
  const seen: Param[] = [];
  const steps = draft.steps.map((s): ProgramStep => {
    // Solo cuentan los parámetros ya usados: un clic no depende de lo que se escribe después.
    const tpl = templater(seen);
    const t = s.target;
    const target = t && s.action !== "extract" && !s.param
      ? { ...t, ...(t.name ? { name: tpl(t.name) } : {}), ...(t.scope ? { scope: { ...t.scope, text: tpl(t.scope.text) } } : {}) }
      : t;
    if (s.param && known.has(s.param)) seen.push(known.get(s.param)!);
    return {
      id: s.id, action: s.action, tab: s.tab, title: s.title,
      ...(s.say ? { say: s.say } : {}),
      ...(s.action === "goto" ? { url: s.url } : {}),
      ...(target ? { target } : {}),
      ...(s.param ? { value: `{{${s.param}}}` } : s.value !== undefined ? { value: s.value } : {}),
      ...(s.checked !== undefined ? { checked: s.checked } : {}),
      ...(s.output ? { output: s.output } : {}),
      ...(s.navigates ? { navigates: true } : {}),
      ...(s.confirm ? { confirm: true } : {}),
    };
  });
  return {
    version: 1,
    name: draft.name,
    params: draft.params.map((p) => (p.secret ? { ...p, env: envName(p) } : p)),
    steps,
  };
}
