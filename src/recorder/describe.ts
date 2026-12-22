import { computeAccessibleName, getRole } from "dom-accessibility-api";
import { clip } from "../core/text";
import type { Target } from "../core/types";

const TEST_ATTRS = ["data-testid", "data-test", "data-cy", "data-qa"];
const ROW = "tr,li,article,[role=row],[role=listitem]";
const SECRET = /(pass(word|wd)?|contrase|\bnip\b|\bpin\b|cvv|cvc|otp|token|secret|clabe|card.?number|tarjeta)/i;
const SECRET_AC = /(password|one-time-code|cc-(number|csc|exp))/;

const esc = (s: string) => ((globalThis as { CSS?: typeof CSS }).CSS?.escape ?? ((x: string) => x.replace(/[^\w-]/g, (c) => `\\${c}`)))(s);
/** Un id con muchos números o generado por un framework cambia en cada visita. */
const stableId = (id: string) => !!id && !/\d{3,}|[:«»]|^(radix|headlessui|react-)/.test(id);

export function cssPath(el: Element): string {
  const parts: string[] = [];
  let node: Element | null = el;
  while (node && node.nodeType === 1) {
    if (stableId(node.id) && node.ownerDocument.querySelectorAll(`#${esc(node.id)}`).length === 1) {
      parts.unshift(`#${esc(node.id)}`);
      break;
    }
    const tag = node.tagName.toLowerCase();
    const parent: Element | null = node.parentElement;
    if (!parent) { parts.unshift(tag); break; }
    const same = [...parent.children].filter((c) => c.tagName === node!.tagName);
    parts.unshift(same.length > 1 ? `${tag}:nth-of-type(${same.indexOf(node) + 1})` : tag);
    node = parent;
  }
  return parts.join(" > ");
}

const safe = <T,>(f: () => T): T | undefined => { try { return f(); } catch { return undefined; } };
const name = (el: Element) => clip(safe(() => computeAccessibleName(el)) ?? "", 200);

function labelOf(el: Element): string {
  const labels = (el as HTMLInputElement).labels;
  if (!labels?.length) return "";
  // Si la etiqueta envuelve al campo, su texto incluye las opciones de la lista.
  const copy = labels[0]!.cloneNode(true) as Element;
  copy.querySelectorAll("select,textarea,button,datalist").forEach((x) => x.remove());
  return clip(copy.textContent ?? "", 120);
}

export function isSecret(el: Element): boolean {
  const i = el as HTMLInputElement;
  return i.type === "password" || SECRET_AC.test(i.autocomplete || "") ||
    SECRET.test([i.name, i.id, labelOf(el), i.placeholder].filter(Boolean).join(" "));
}

function rowScope(el: Element, role: string | undefined, n: string): Target["scope"] {
  if (!n) return undefined;
  const twins = [...el.ownerDocument.querySelectorAll(el.tagName)]
    .filter((x) => x !== el && (safe(() => getRole(x)) ?? undefined) === role && name(x) === n);
  const row = twins.length ? el.closest(ROW) : null;
  if (!row) return undefined;
  const rows = [...(row.parentElement?.children ?? [])].filter((r) => r !== row);
  const texts = [...row.querySelectorAll("th,td,h1,h2,h3,h4,strong,b,span,p,a")]
    .filter((x) => !x.contains(el) && !el.contains(x))
    .map((x) => clip(x.textContent ?? "", 80)).filter((t) => t.length > 1);
  // Primero un texto con letras: suele ser el nombre; un folio o una fecha dicen menos.
  const own = texts.filter((t) => !rows.some((r) => r.textContent?.includes(t)));
  const text = own.find((t) => /^\p{L}/u.test(t) && !/\d{3,}/.test(t)) ?? own[0];
  return text ? { css: row.tagName.toLowerCase() === "tr" ? "tr" : row.matches("li,article") ? row.tagName.toLowerCase() : `[role=${row.getAttribute("role")}]`, text } : undefined;
}

export function describeTarget(el: Element, forExtract = false): Target {
  const attr = TEST_ATTRS.find((a) => el.getAttribute(a));
  const t: Target = { tag: el.tagName.toLowerCase(), css: cssPath(el) };
  if (attr) t.testId = { attr, value: el.getAttribute(attr)! };
  if (forExtract) {
    // El texto es justo lo que cambia: solo sirve la etiqueta que lo acompaña.
    const dt = el.tagName === "DD" ? el.previousElementSibling : null;
    const l = el.getAttribute("aria-label") || labelOf(el) || (dt?.tagName === "DT" ? dt.textContent : "") || "";
    if (l) t.label = clip(l, 80);
    return t;
  }
  const role = safe(() => getRole(el)) ?? undefined;
  if (role) t.role = role;
  const n = name(el);
  if (n) t.name = n;
  const l = labelOf(el);
  if (l) t.label = l;
  const input = el as HTMLInputElement;
  if (input.placeholder) t.placeholder = input.placeholder;
  if (t.tag === "input") t.inputType = input.type;
  const scope = rowScope(el, role, n);
  if (scope) t.scope = scope;
  return t;
}
