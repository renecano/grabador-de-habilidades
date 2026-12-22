// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it } from "vitest";
import { record, type RawEvent, type Recorder } from "../src/recorder/recorder";

let events: RawEvent[];
let r: Recorder;
const $ = <T extends HTMLElement>(s: string) => document.querySelector<T>(s)!;
const fire = (el: Element, type: string) => el.dispatchEvent(new Event(type, { bubbles: true }));
const click = (el: Element, detail = 1) => el.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, detail }));
const type = (el: HTMLInputElement, v: string) => { el.value = v; fire(el, "input"); };
function mount(html: string) { document.body.innerHTML = html; events = []; r = record(document, (e) => events.push(e)); }
beforeEach(() => { events = []; });
afterEach(() => r.stop());

it("registra lo escrito una sola vez, antes del clic siguiente", () => {
  mount(`<label>Nombre<input id="n"></label><button>Guardar</button>`);
  type($("#n"), "A"); type($("#n"), "Ana");
  click($("button"));
  expect(events.map((e) => [e.type, e.value])).toEqual([["fill", "Ana"], ["click", undefined]]);
  expect(events[0]!.target).toMatchObject({ role: "textbox", name: "Nombre", label: "Nombre" });
});

it.each([
  `<input type="password">`, `<input autocomplete="cc-number">`, `<input autocomplete="one-time-code">`,
  `<label>Contraseña<input></label>`, `<input name="cvv">`, `<label>NIP<input></label>`,
])("no captura el valor de %s", (html) => {
  mount(html);
  type($("input"), "secreto123"); fire($("input"), "change");
  expect(events[0]).toMatchObject({ type: "fill", secret: true });
  expect(JSON.stringify(events)).not.toContain("secreto123");
});

it("no duplica el envío con Enter", () => {
  mount(`<form><input id="q"><button>Buscar</button></form>`);
  type($("#q"), "tóner");
  $("#q").dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
  click($("button"), 0);
  expect(events.map((e) => e.type)).toEqual(["fill", "press"]);
});

it("registra casillas y listas por su cambio", () => {
  mount(`<label id="l"><input type="checkbox">Urgente</label><select aria-label="Mes"><option value="">Elige</option><option value="1">Enero</option><option value="2">Febrero</option></select>`);
  click($("#l"));
  $<HTMLSelectElement>("select").value = "2"; fire($("select"), "change");
  expect(events).toHaveLength(2);
  expect(events[0]).toMatchObject({ type: "check", checked: true });
  expect(events[1]).toMatchObject({ type: "select", value: "Febrero", options: ["Enero", "Febrero"] });
});

it("distingue botones iguales por el texto de su fila", () => {
  mount(`<table><tr><td>P-1042</td><td>Café Tres Ríos</td><td><button>Ver</button></td></tr><tr><td>P-1041</td><td>Taller Mendoza</td><td><button id="b">Ver</button></td></tr></table>`);
  click($("#b"));
  expect(events[0]!.target!.scope).toEqual({ css: "tr", text: "Taller Mendoza" });
});

it("marcar un resultado no hace clic ni guarda el texto como identificador", () => {
  mount(`<dl><dt>Folio</dt><dd>P-1043</dd></dl>`);
  let clicked = false;
  $("dd").addEventListener("click", () => { clicked = true; });
  r.pickResult(true); click($("dd"));
  expect(clicked).toBe(false);
  expect(events[0]).toMatchObject({ type: "extract", target: { label: "Folio" } });
  expect(JSON.stringify(events)).not.toContain("P-1043");
});

it("deja de escuchar al terminar y entrega lo pendiente", () => {
  mount(`<input id="n"><button>Ok</button>`);
  type($("#n"), "x"); r.stop(); click($("button"));
  expect(events.map((e) => e.type)).toEqual(["fill"]);
});

it("la etiqueta que envuelve una lista no incluye sus opciones", () => {
  mount(`<label>Cliente<select><option>Luna</option><option>Sol</option></select></label>`);
  fire($("select"), "change");
  expect(events[0]!.target).toMatchObject({ label: "Cliente", name: "Cliente" });
});
