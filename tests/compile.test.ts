import { describe, expect, it } from "vitest";
import { compile, renameParam, setParam, toProgram } from "../src/core/compile";
import { ev, rec, target } from "./fixtures";

const cliente = target({ role: "textbox", name: "Cliente", label: "Cliente", css: "#cliente" });
const boton = (name: string, css = "#b") => target({ tag: "button", role: "button", name, css });

describe("pasos", () => {
  it("junta escrituras seguidas en el mismo campo y guarda la última", () => {
    const d = compile(rec([ev(100, "fill", { target: cliente, value: "Lu" }), ev(200, "fill", { target: cliente, value: "Luna" })]));
    expect(d.steps.map((s) => [s.action, s.value])).toEqual([["goto", undefined], ["fill", "Luna"]]);
  });
  it("marca la navegación que causa un clic en vez de repetirla", () => {
    const d = compile(rec([ev(100, "click", { target: boton("Nuevo") }), ev(900, "navigate", { url: "https://ejemplo.mx/nuevo" })]));
    expect(d.steps.map((s) => s.action)).toEqual(["goto", "click"]);
    expect(d.steps[1]!.navigates).toBe(true);
  });
  it("conserva la navegación que la persona pidió", () => {
    const d = compile(rec([ev(100, "click", { target: boton("Nuevo") }), ev(20000, "navigate", { url: "https://otro.mx/" })]));
    expect(d.steps.at(-1)).toMatchObject({ action: "goto", url: "https://otro.mx/" });
  });
  it("ordena los eventos por tiempo", () => {
    const d = compile(rec([ev(500, "click", { target: boton("B") }), ev(100, "fill", { target: cliente, value: "a" })]));
    expect(d.steps.map((s) => s.action)).toEqual(["goto", "fill", "click"]);
  });
});

describe("narración", () => {
  const events = [ev(5000, "fill", { target: cliente, value: "Luna" }), ev(9000, "click", { target: boton("Guardar") })];
  it("separa el objetivo y asigna cada frase al paso que anuncia", () => {
    const d = compile(rec(events, [
      { t0: 500, t1: 2000, text: "Voy a registrar un pedido" },
      { t0: 3000, t1: 4800, text: "Pongo el cliente" },
      { t0: 7000, t1: 8000, text: "Y guardo" },
    ]));
    expect(d.goal).toBe("Voy a registrar un pedido");
    expect(d.steps.map((s) => s.say)).toEqual(["", "Pongo el cliente", "Y guardo"]);
  });
  it("pega al último paso lo que se dice al final", () => {
    const d = compile(rec(events, [{ t0: 12000, t1: 13000, text: "Con eso queda" }]));
    expect(d.steps.at(-1)!.say).toBe("Con eso queda");
  });
  it.each([
    ["ese cambia cada vez", true], ["no cambia", false], ["siempre pongo lo mismo", false],
    ["siempre es Luna", false], ["siempre cambia", true], ["según el correo", true], ["pongo el nombre", true],
  ])("«%s» → parámetro: %s", (text, isParam) => {
    const d = compile(rec(events, [{ t0: 4000, t1: 4900, text }]));
    expect(!!d.steps[1]!.param).toBe(isParam);
  });
});

describe("parámetros", () => {
  it("nunca guarda el valor de un secreto y no deja fijarlo", () => {
    const d = compile(rec([ev(1, "fill", { target: target({ label: "Contraseña" }), value: "hunter2", secret: true })]));
    expect(JSON.stringify(toProgram(d))).not.toContain("hunter2");
    expect(toProgram(d).params[0]).toMatchObject({ name: "contrasena", secret: true, required: true, env: "SKILL_CONTRASENA" });
    expect(setParam(d, "p2", false)).toBe(d);
  });
  it("da nombres distintos a campos con la misma etiqueta", () => {
    const d = compile(rec([ev(1, "fill", { target: cliente, value: "a" }), ev(2, "fill", { target: { ...cliente, css: "#otro" }, value: "b" })]));
    expect(d.params.map((p) => p.name)).toEqual(["cliente", "cliente_2"]);
  });
  it("usa el parámetro en los clics posteriores que lo mencionan", () => {
    const d = compile(rec([
      ev(1, "fill", { target: cliente, value: "Luna" }),
      ev(2, "click", { target: { ...boton("Ver"), scope: { css: "tr", text: "Ferretería Luna" } } }),
      ev(3, "click", { target: boton("Lunares", "#c") }),
    ]));
    const [, , ver, lunares] = toProgram(d).steps;
    expect(ver!.target!.scope!.text).toBe("Ferretería {{cliente}}");
    expect(lunares!.target!.name).toBe("Lunares");
  });
  it("alternar y renombrar mantiene pasos y parámetros de acuerdo", () => {
    let d = compile(rec([ev(1, "fill", { target: cliente, value: "Luna" })]));
    d = renameParam(d, "cliente", "Nombre del cliente");
    expect([d.steps[1]!.param, d.params[0]!.name]).toEqual(["nombre_cliente", "nombre_cliente"]);
    d = setParam(d, "p2", false);
    expect(d.params).toEqual([]);
    expect(toProgram(d).steps[1]!.value).toBe("Luna");
  });
});

it("pide permiso en pasos con consecuencias", () => {
  const confirm = (name: string, say = "") => compile(rec([ev(100, "click", { target: boton(name) })], say ? [{ t0: 50, t1: 90, text: say }] : [])).steps[1]!.confirm;
  expect(confirm("Pagar ahora")).toBe(true);
  expect(confirm("Eliminar")).toBe(true);
  expect(confirm("Ver detalle")).toBeUndefined();
  expect(confirm("Ver detalle", "aquí pregúntame antes")).toBe(true);
});
