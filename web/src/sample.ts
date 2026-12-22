import type { Recording, RecordedEvent, Target } from "../../src/core/types";

const field = (tag: string, role: string, name: string, css: string): Target => ({ tag, role, name, label: name, css });

/** La misma tarea que se propone grabar, para ver el resultado sin hacerla. */
export function sampleRecording(origin: string): Recording {
  const base = `${origin}/practica/index.html`;
  const e = (t: number, type: RecordedEvent["type"], hash: string, rest: Partial<RecordedEvent> = {}): RecordedEvent => ({ t, type, url: base + hash, tab: 0, ...rest });
  const f = "#vista > form >";
  return {
    version: 1,
    title: "Registrar un pedido en el portal",
    createdAt: "2026-12-21T18:00:00.000Z",
    events: [
      e(0, "navigate", "#/"),
      e(6200, "click", "#/", { target: { tag: "a", role: "link", name: "Nuevo pedido", css: "#vista > div > a" } }),
      e(6250, "navigate", "#/nuevo", { spa: true }),
      e(11800, "select", "#/nuevo", { target: field("select", "combobox", "Cliente", `${f} label:nth-of-type(1) > select`), value: "Ferretería Luna", options: ["Ferretería Luna", "Escuela Benito Juárez", "Café Tres Ríos", "Taller Mendoza"] }),
      e(17500, "select", "#/nuevo", { target: field("select", "combobox", "Producto", `${f} label:nth-of-type(2) > select`), value: "Tóner negro", options: ["Caja de hojas carta", "Tóner negro", "Paquete de plumas", "Libreta profesional"] }),
      e(22400, "fill", "#/nuevo", { target: { ...field("input", "spinbutton", "Cantidad", `${f} label:nth-of-type(3) > input`), inputType: "number" }, value: "3" }),
      e(28600, "fill", "#/nuevo", { target: { ...field("input", "textbox", "Referencia del cliente", `${f} label:nth-of-type(4) > input`), inputType: "text" }, value: "Pedido por agente" }),
      e(36000, "click", "#/nuevo", { target: { tag: "button", role: "button", name: "Confirmar pedido", css: `${f} div > button` } }),
      e(36050, "navigate", "#/pedido/P-1043", { spa: true }),
      e(41000, "extract", "#/pedido/P-1043", { target: { tag: "dd", label: "Folio", css: "#vista > dl > dd:nth-of-type(1)" } }),
    ],
    narration: [
      { t0: 900, t1: 4300, text: "Voy a registrar un pedido que llegó por correo." },
      { t0: 5000, t1: 6000, text: "Primero abro un pedido nuevo." },
      { t0: 8200, t1: 11400, text: "Elijo al cliente que hizo el pedido, ese cambia cada vez." },
      { t0: 14000, t1: 17000, text: "Aquí va el producto que pidió." },
      { t0: 19600, t1: 22000, text: "La cantidad viene en el correo." },
      { t0: 24500, t1: 28300, text: "En la referencia siempre pongo lo mismo, para saber que lo capturó un agente." },
      { t0: 31500, t1: 35400, text: "Reviso que todo esté bien y confirmo." },
      { t0: 38000, t1: 40600, text: "Y me quedo con el folio, que es lo que le mando al cliente." },
    ],
  };
}
