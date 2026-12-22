import type { RecordedEvent } from "../core/types";
import { describeTarget, isSecret } from "./describe";

export type RawEvent = Omit<RecordedEvent, "t" | "tab"> & { at: number };

const CLICKABLE = "a[href],button,summary,[role=button],[role=link],[role=tab],[role=menuitem],[role=option],[role=checkbox],[role=switch],[role=radio],input[type=submit],input[type=button],input[type=image],input[type=reset],[onclick]";
const KEYS = new Set(["Enter", "Escape"]);

const isTextField = (el: Element) => {
  if ((el as HTMLElement).isContentEditable) return true;
  if (el.tagName === "TEXTAREA") return true;
  return el.tagName === "INPUT" &&
    !["checkbox", "radio", "button", "submit", "reset", "image", "file", "hidden"].includes((el as HTMLInputElement).type);
};

export interface Recorder { stop(): void; pickResult(on: boolean): void }

/** Escucha un documento y avisa de cada acción de la persona. No modifica la página. */
export function record(doc: Document, emit: (e: RawEvent) => void, onPicked?: () => void): Recorder {
  const win = doc.defaultView!;
  let href = win.location.href;
  let pending: { el: Element; at: number } | null = null;
  let enterAt = 0;
  let picking = false;
  let outlined: HTMLElement | null = null;

  const url = () => win.location.href;
  const send = (e: Omit<RawEvent, "url" | "at"> & { at?: number }) => emit({ at: Date.now(), url: href, ...e });

  function checkUrl() {
    if (url() === href) return;
    href = url();
    send({ type: "navigate", spa: true });
  }

  function flush() {
    if (!pending) return;
    const { el, at } = pending;
    pending = null;
    const secret = isSecret(el);
    const value = (el as HTMLElement).isContentEditable ? (el as HTMLElement).innerText : (el as HTMLInputElement).value;
    send({ type: "fill", at, target: describeTarget(el), ...(secret ? { secret } : { value }) });
  }

  const origin = (e: Event) => {
    const n = (e.composedPath()[0] ?? e.target) as Node;
    return (n.nodeType === 1 ? n : n.parentElement) as Element | null;
  };

  function outline(el: HTMLElement | null) {
    if (outlined) outlined.style.outline = outlined.dataset.gdhOutline ?? "";
    if (outlined) delete outlined.dataset.gdhOutline;
    outlined = el;
    if (el) { el.dataset.gdhOutline = el.style.outline; el.style.outline = "3px solid #e5432d"; }
  }

  const on: Record<string, (e: any) => void> = {
    input(e: Event) {
      const el = origin(e);
      if (!el || !isTextField(el)) return;
      if (pending?.el !== el) { flush(); checkUrl(); pending = { el, at: Date.now() }; }
    },
    change(e: Event) {
      const el = origin(e) as HTMLInputElement | null;
      if (!el) return;
      if (isTextField(el)) return flush();
      flush(); checkUrl();
      if (el.tagName === "SELECT") {
        const s = el as unknown as HTMLSelectElement;
        const text = (o: HTMLOptionElement) => o.text.trim();
        send({
          type: "select", target: describeTarget(s), value: s.selectedOptions[0] ? text(s.selectedOptions[0]) : "",
          options: [...s.options].filter((o) => !o.disabled && o.value !== "").slice(0, 60).map(text),
        });
      } else if (el.type === "checkbox" || el.type === "radio") send({ type: "check", target: describeTarget(el), checked: el.checked });
      else if (el.type === "file") send({ type: "upload", target: describeTarget(el) });
    },
    click(e: MouseEvent) {
      const raw = origin(e);
      if (!raw) return;
      if (picking) {
        e.preventDefault(); e.stopImmediatePropagation();
        outline(null); picking = false;
        flush(); checkUrl();
        send({ type: "extract", target: describeTarget(raw, true) });
        onPicked?.();
        return;
      }
      const el = raw.closest(CLICKABLE) ?? raw;
      // Enter en un campo dispara un clic sintético en el botón de envío.
      if (e.detail === 0 && Date.now() - enterAt < 100) return;
      const tag = el.tagName;
      if (["SELECT", "OPTION", "HTML", "BODY"].includes(tag)) return;
      if (tag === "INPUT" && ["checkbox", "radio", "file"].includes((el as HTMLInputElement).type)) return;
      if (isTextField(el) && !(el as HTMLInputElement).readOnly) return;
      if (el === raw && raw.closest("label") && (raw.closest("label") as HTMLLabelElement).control) return;
      flush(); checkUrl();
      send({ type: "click", target: describeTarget(el) });
    },
    keydown(e: KeyboardEvent) {
      if (picking && e.key === "Escape") { picking = false; outline(null); onPicked?.(); return; }
      if (!KEYS.has(e.key) || e.isComposing) return;
      const el = origin(e);
      // En un botón, Enter ya produce un clic; en texto largo, solo es un salto de línea.
      if (!el || !isTextField(el) || (e.key === "Enter" && (el.tagName === "TEXTAREA" || (el as HTMLElement).isContentEditable))) return;
      flush(); checkUrl();
      if (e.key === "Enter") enterAt = Date.now();
      send({ type: "press", target: describeTarget(el), value: e.key });
    },
    mouseover(e: Event) { if (picking) outline(origin(e) as HTMLElement | null); },
  };

  for (const [k, f] of Object.entries(on)) doc.addEventListener(k, f, true);
  const later = () => { flush(); checkUrl(); };
  win.addEventListener("pagehide", flush);
  win.addEventListener("hashchange", later);
  win.addEventListener("popstate", later);

  return {
    pickResult(v) { picking = v; if (!v) outline(null); },
    stop() {
      flush(); outline(null);
      for (const [k, f] of Object.entries(on)) doc.removeEventListener(k, f, true);
      win.removeEventListener("pagehide", flush);
      win.removeEventListener("hashchange", later);
      win.removeEventListener("popstate", later);
    },
  };
}
