import type { RecordedEvent, Recording, Target } from "../src/core/types";
export const target = (t: Partial<Target> = {}): Target => ({ tag: "input", css: "#x", ...t });
export const ev = (t: number, type: RecordedEvent["type"], rest: Partial<RecordedEvent> = {}): RecordedEvent =>
  ({ t, type, tab: 0, url: "https://ejemplo.mx/pedidos", ...rest });
export const rec = (events: RecordedEvent[], narration: Recording["narration"] = [], title = "Registrar un pedido"): Recording =>
  ({ version: 1, title, createdAt: "2026-01-01T00:00:00.000Z", events: [ev(0, "navigate"), ...events], narration });
