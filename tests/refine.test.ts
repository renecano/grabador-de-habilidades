import { expect, it } from "vitest";
import { compile } from "../src/core/compile";
import { applyRefinement, refineInput } from "../web/src/refine";
import { ev, rec, target } from "./fixtures";

const draft = () => compile(rec([
  ev(1, "fill", { target: target({ label: "NIP", css: "#n" }), secret: true }),
  ev(2, "fill", { target: target({ label: "Mes", css: "#m" }), value: "Enero" }),
  ev(3, "click", { target: target({ tag: "button", role: "button", name: "Pagar", css: "#b" }) }),
]));
const reply = (steps: unknown[]) => ({ name: "Pagar Recibo", title: "Pagar el recibo", description: "d".repeat(300), goal: "g", params: [], steps }) as never;

it("el modelo no puede quitar permisos ni volver fijo un secreto", () => {
  const d = applyRefinement(draft(), reply([
    { id: "p2", title: "NIP", varies: false, needs_permission: false },
    { id: "p3", title: "Mes", varies: false, needs_permission: false },
    { id: "p4", title: "Pagar", varies: false, needs_permission: false },
    { id: "p99", title: "Inventado", varies: true, needs_permission: false },
  ]));
  expect(d.steps).toHaveLength(4);
  expect(d.steps[3]!.confirm).toBe(true);
  expect(d.params.map((p) => p.name)).toEqual(["nip"]);
  expect(d.name).toBe("pagar-recibo");
  expect(d.description.length).toBeLessThanOrEqual(160);
});

it("lo que se envía no lleva rutas CSS", () => {
  expect(JSON.stringify(refineInput(draft()))).not.toContain("#n");
});
