import { z } from "zod";
import type { Recording } from "./types";

const target = z.object({
  tag: z.string(), role: z.string().optional(), name: z.string().optional(), label: z.string().optional(),
  placeholder: z.string().optional(), inputType: z.string().optional(), css: z.string(),
  testId: z.object({ attr: z.string().regex(/^data-[a-z-]+$/), value: z.string() }).optional(),
  scope: z.object({ css: z.string(), text: z.string() }).optional(),
});

const recording = z.object({
  version: z.literal(1),
  title: z.string(),
  createdAt: z.string(),
  events: z.array(z.object({
    t: z.number(), tab: z.number().int().min(0),
    type: z.enum(["navigate", "click", "fill", "select", "check", "press", "upload", "extract"]),
    url: z.string().regex(/^https?:\/\//), target: target.optional(), value: z.string().optional(),
    checked: z.boolean().optional(), options: z.array(z.string()).optional(),
    secret: z.boolean().optional(), spa: z.boolean().optional(),
  }).refine((e) => e.type === "navigate" || e.target, "falta el elemento")).max(2000),
  narration: z.array(z.object({ t0: z.number(), t1: z.number(), text: z.string() })).max(2000),
});

export function parseRecording(json: string): Recording {
  let raw: unknown;
  try { raw = JSON.parse(json); } catch { throw new Error("El archivo no es un JSON válido."); }
  const r = recording.safeParse(raw);
  if (!r.success) {
    const i = r.error.issues[0]!;
    throw new Error(`El archivo no es una grabación válida (${i.path.join(".") || "raíz"}: ${i.message}).`);
  }
  return r.data as Recording;
}
