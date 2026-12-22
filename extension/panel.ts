import { zipSkill } from "../src/core/bundle";
import { compile } from "../src/core/compile";
import { validateSkill } from "../src/core/markdown";
import type { Recording } from "../src/core/types";
import { narrate, type Narrator, type NarratorError } from "../src/recorder/narrator";
import runner from "../src/runner/run.mjs";
import { ORIGINS, type Message, type Session } from "./shared";

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const input = (id: string) => $<HTMLInputElement>(id);
let session: Session | undefined;
let narrator: Narrator | null = null;
let interim = "";
let noteStart: number | null = null;
let starting = false;

const VOICE: Record<NarratorError, string> = {
  "sin-soporte": "Este navegador no transcribe voz. Usa las notas.",
  "sin-permiso": "Falta el permiso del micrófono. Se abrió una pestaña para darlo; mientras tanto puedes usar las notas.",
  "sin-red": "No hay conexión con el servicio de voz. Puedes seguir con las notas.",
};

async function send(m: Message) {
  const r = await chrome.runtime.sendMessage(m);
  if (!r?.ok) throw new Error(r?.error ?? "La extensión no respondió. Ciérrala y vuelve a abrirla.");
  return r.value;
}
const fail = (e: unknown) => { $("error").textContent = e ? (e as Error).message ?? String(e) : ""; };
const run = (f: () => Promise<unknown>) => () => { fail(null); f().catch(fail); };
const now = () => Date.now() - session!.startedAt;

function toRecording(s: Session): Recording {
  return { version: 1, title: s.title, createdAt: new Date(s.startedAt).toISOString(), events: s.events, narration: s.narration };
}

function render() {
  const s = session;
  $("inicio").hidden = !!s;
  $("grabando").hidden = !s?.active;
  $("listo").hidden = !s || s.active;
  if (!s) return;
  if (s.active) {
    const t = Math.floor(now() / 1000);
    $("reloj").textContent = `${Math.floor(t / 60)}:${String(t % 60).padStart(2, "0")}`;
    const n = s.events.filter((e) => e.type !== "navigate").length;
    $("cuenta").textContent = n === 1 ? "1 acción" : `${n} acciones`;
    $("oido").textContent = interim || s.narration.at(-1)?.text || (narrator ? "Habla cuando quieras." : "Escribe una nota para explicar lo que haces.");
    $("marcar").setAttribute("aria-pressed", String(s.picking));
    $("marcar").textContent = s.picking ? "Haz clic en el dato de la página" : "Marcar un dato como resultado";
    return;
  }
  const d = compile(toRecording(s));
  const problems = validateSkill(d);
  $("resumen").textContent = problems[0] ?? `«${d.title}» tiene ${d.steps.length} pasos y ${d.params.length === 1 ? "1 parámetro" : `${d.params.length} parámetros`}.`;
  $("parametros").replaceChildren(...d.params.map((p) => {
    const li = document.createElement("li");
    li.textContent = p.secret ? `${p.description} (secreto, no se guardó)` : p.description;
    return li;
  }));
  $<HTMLButtonElement>("descargar").disabled = problems.length > 0;
}

function save(name: string, data: BlobPart, type: string) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([data], { type }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

function listen() {
  narrator = narrate({
    startedAt: session!.startedAt,
    onUtterance: (u) => { interim = ""; void send({ type: "say", ...u }).catch(fail); },
    onInterim: (t) => { interim = t; render(); },
    onError: (e) => {
      narrator = null;
      fail(new Error(VOICE[e]));
      // El panel lateral no puede mostrar el aviso de permiso: lo pide una pestaña normal.
      if (e === "sin-permiso") void chrome.tabs.create({ url: chrome.runtime.getURL("microfono.html") });
    },
  });
}

$("grabar").addEventListener("click", run(async () => {
  if (starting) return;
  starting = true;
  try {
    const title = input("titulo").value.trim();
    if (!title) { input("titulo").focus(); throw new Error("Ponle nombre a la tarea."); }
    if (!(await chrome.permissions.request({ origins: ORIGINS }))) throw new Error("Sin acceso a los sitios no se puede grabar lo que haces en ellos.");
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab?.id) throw new Error("No hay ninguna pestaña abierta.");
    await send({ type: "start", tabId: tab.id, title });
    session = (await chrome.storage.session.get("session")).session as Session;
    if (input("voz").checked) listen();
    render();
  } finally { starting = false; }
}));

async function addNote() {
  const text = input("nota").value.trim();
  if (!text || !session) return;
  const t1 = now();
  input("nota").value = "";
  const t0 = noteStart ?? t1;
  noteStart = null;
  await send({ type: "say", t0, t1, text });
}
$("nota").addEventListener("input", () => { noteStart ??= now(); });
$("notas").addEventListener("submit", (e) => { e.preventDefault(); run(addNote)(); });
$("marcar").addEventListener("click", run(() => send({ type: "pick", on: !session?.picking })));
$("terminar").addEventListener("click", run(async () => {
  await addNote();
  narrator?.stop();
  // La última frase llega después de detener el reconocimiento.
  if (narrator) await new Promise((r) => setTimeout(r, 900));
  narrator = null; interim = "";
  await send({ type: "stop" });
}));
$("descargar").addEventListener("click", () => {
  const d = compile(toRecording(session!));
  save(`${d.name}.zip`, zipSkill(d, runner) as BlobPart, "application/zip");
});
$("grabacion").addEventListener("click", () => {
  const r = toRecording(session!);
  save(`${compile(r).name}.grabacion.json`, JSON.stringify(r, null, 2), "application/json");
});
$("otra").addEventListener("click", run(async () => { await chrome.storage.session.remove("session"); input("titulo").value = ""; }));

chrome.storage.session.onChanged.addListener((c) => { if (c.session) { session = c.session.newValue as Session | undefined; render(); } });
setInterval(() => { if (session?.active) render(); }, 500);
void chrome.storage.session.get("session").then((r) => { session = r.session as Session | undefined; render(); });
