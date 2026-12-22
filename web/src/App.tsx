import { useEffect, useRef, useState } from "react";
import { compile } from "../../src/core/compile";
import { parseRecording } from "../../src/core/schema";
import type { Draft, RecordedEvent, Recording, Utterance } from "../../src/core/types";
import { narrate, speechSupported, type Narrator, type NarratorError } from "../../src/recorder/narrator";
import { record, type Recorder } from "../../src/recorder/recorder";
import { Result } from "./Result";
import { sampleRecording } from "./sample";

const PORTAL = "/practica/index.html";
const VOICE_ERRORS: Record<NarratorError, string> = {
  "sin-soporte": "Este navegador no transcribe voz. Escribe lo que haces en el cuadro de abajo, o usa Chrome o Edge.",
  "sin-permiso": "No hay permiso para usar el micrófono. Puedes darlo desde la barra de direcciones o escribir lo que haces.",
  "sin-red": "La transcripción necesita conexión y falló. Puedes seguir por escrito.",
};
const clock = (ms: number) => `${Math.floor(ms / 60000)}:${String(Math.floor(ms / 1000) % 60).padStart(2, "0")}`;

interface Live { startedAt: number; events: RecordedEvent[]; narration: Utterance[] }

export function App() {
  const frame = useRef<HTMLIFrameElement>(null);
  const live = useRef<Live | null>(null);
  const recorder = useRef<Recorder | null>(null);
  const narrator = useRef<Narrator | null>(null);
  const noteStart = useRef<number | null>(null);
  const [recording, setRecording] = useState(false);
  const [, tick] = useState(0);
  const [interim, setInterim] = useState("");
  const [note, setNote] = useState("");
  const [picking, setPicking] = useState(false);
  const [voice, setVoice] = useState<NarratorError | null>(speechSupported() ? null : "sin-soporte");
  const [draft, setDraft] = useState<Draft | null>(null);
  const [source, setSource] = useState<Recording | null>(null);
  const [error, setError] = useState("");
  const [round, setRound] = useState(0);
  const result = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!recording) return;
    const id = setInterval(() => tick((n) => n + 1), 500);
    return () => clearInterval(id);
  }, [recording]);

  useEffect(() => () => { recorder.current?.stop(); narrator.current?.stop(); }, []);

  function show(rec: Recording) {
    setSource(rec);
    setDraft(compile(rec));
    setRound((n) => n + 1);
    requestAnimationFrame(() => result.current?.scrollIntoView({ behavior: "smooth", block: "start" }));
  }

  function start(withVoice: boolean) {
    const win = frame.current!.contentWindow!;
    win.location.hash = "#/";
    const session: Live = { startedAt: Date.now(), events: [], narration: [] };
    session.events.push({ t: 0, type: "navigate", url: `${location.origin}${PORTAL}#/`, tab: 0 });
    live.current = session;
    setError(""); setRecording(true); setDraft(null);
    // Espera a que el portal vuelva a su portada para no grabar ese cambio.
    setTimeout(() => {
      if (live.current !== session) return;
      recorder.current = record(win.document, ({ at, ...e }) => {
        session.events.push({ ...e, t: at - session.startedAt, tab: 0 });
        tick((n) => n + 1);
      }, () => setPicking(false));
    }, 50);
    if (withVoice) narrator.current = narrate({
      startedAt: session.startedAt,
      onUtterance: (u) => { session.narration.push(u); setInterim(""); },
      onInterim: setInterim,
      onError: setVoice,
    });
  }

  function addNote() {
    if (!note.trim() || !live.current) return;
    const now = Date.now() - live.current.startedAt;
    live.current.narration.push({ t0: noteStart.current ?? now, t1: now, text: note.trim() });
    noteStart.current = null;
    setNote("");
  }

  function stop() {
    const session = live.current!;
    addNote();
    recorder.current?.stop();
    narrator.current?.stop();
    recorder.current = narrator.current = null;
    setRecording(false); setPicking(false); setInterim("");
    // El reconocedor entrega la última frase un momento después de detenerse.
    setTimeout(() => {
      live.current = null;
      if (!session.events.some((e) => e.type !== "navigate")) { setError("No hubo ninguna acción en el portal, así que no hay nada que convertir. Graba otra vez y haz clic dentro del portal."); return; }
      show({ version: 1, title: "Registrar un pedido en el portal", createdAt: new Date(session.startedAt).toISOString(), events: session.events, narration: session.narration });
    }, session.narration.length || interim ? 900 : 100);
  }

  async function open(file: File | undefined) {
    if (!file) return;
    try { setError(""); show(parseRecording(await file.text())); }
    catch (e) { setError((e as Error).message); }
  }

  const s = live.current;
  const actions = s?.events.filter((e) => e.type !== "navigate").length ?? 0;
  const lastSaid = interim || s?.narration.at(-1)?.text;

  return (
    <>
      <header className="top">
        <span className="brand"><img src="/icono.svg" alt="" width="26" height="26" />Grabador de habilidades</span>
        <nav><a href="#probar">Probar</a><a href="#extension">Extensión</a></nav>
      </header>
      <main>
        <section className="intro">
          <h1>Haz la tarea una vez y explícala. Tu agente la repite.</h1>
          <p>Graba lo que haces y lo que dices en el navegador. Al terminar tienes una habilidad con instrucciones, parámetros y un script, lista para Claude, OpenClaw o cualquier agente que lea <code>SKILL.md</code>.</p>
        </section>

        <section id="probar" className="bench" aria-label="Probar el grabador">
          <div className="portal">
            <iframe ref={frame} src={PORTAL} title="Portal de práctica" />
          </div>
          <div className="deck" data-on={recording}>
            {!recording ? (
              <>
                <h2>Registra un pedido</h2>
                <p>El portal es de práctica. Abre un pedido nuevo, llénalo y confírmalo mientras cuentas qué haces y qué cambia cada vez.</p>
                <button className="rec" onClick={() => start(!voice)}><i />{voice ? "Grabar con notas escritas" : "Grabar con voz"}</button>
                {!voice && <button className="quiet" onClick={() => start(false)}>Prefiero escribir</button>}
                {voice && <p className="hint">{VOICE_ERRORS[voice]}</p>}
                {!voice && <p className="hint">Tu navegador transcribe la voz y puede usar el servicio de su fabricante. Esta página no guarda audio.</p>}
                <hr />
                <button className="quiet" onClick={() => show(sampleRecording(location.origin))}>Ver un ejemplo ya grabado</button>
                <label className="quiet file">Abrir una grabación<input type="file" accept="application/json,.json" onChange={(e) => { void open(e.target.files?.[0]); e.target.value = ""; }} /></label>
              </>
            ) : (
              <>
                <div className="status" role="status"><i />Grabando<b>{clock(Date.now() - (s?.startedAt ?? Date.now()))}</b></div>
                <p className="count">{actions === 1 ? "1 acción" : `${actions} acciones`}</p>
                <p className="heard">{lastSaid ?? (narrator.current ? "Habla cuando quieras." : "Escribe abajo lo que vas haciendo.")}</p>
                {voice && voice !== "sin-soporte" && <p className="hint">{VOICE_ERRORS[voice]}</p>}
                <form onSubmit={(e) => { e.preventDefault(); addNote(); }}>
                  <label htmlFor="nota">Nota</label>
                  <div className="row"><input id="nota" value={note} placeholder="El cliente cambia cada vez" onChange={(e) => { noteStart.current ??= Date.now() - s!.startedAt; setNote(e.target.value); }} /><button className="quiet">Agregar</button></div>
                </form>
                <button className="quiet" aria-pressed={picking} onClick={() => { recorder.current?.pickResult(!picking); setPicking(!picking); }}>{picking ? "Haz clic en el dato del portal" : "Marcar un dato como resultado"}</button>
                <button className="rec" onClick={stop}><b className="square" />Terminar</button>
              </>
            )}
            {error && <p className="error" role="alert">{error}</p>}
          </div>
        </section>

        <div ref={result}>{draft && source && <Result key={round} initial={draft} recording={source} frame={frame} />}</div>

        <section id="extension" className="ext">
          <div>
            <h2>Graba en cualquier sitio</h2>
            <p>Una página web no puede ver lo que haces en otras, así que para tus propias tareas hace falta la extensión de Chrome. Pide acceso a los sitios al empezar a grabar y solo escucha la pestaña que elijas y las que se abran desde ella.</p>
            <a className="solid" href="/extension.zip" download>Descargar la extensión</a>
          </div>
          <ol>
            <li>Descomprime el archivo.</li>
            <li>Abre <code>chrome://extensions</code> y activa el modo de desarrollador.</li>
            <li>Elige «Cargar descomprimida» y señala la carpeta.</li>
            <li>Haz clic en el icono del grabador para abrir el panel.</li>
          </ol>
          <p className="note">Las contraseñas, códigos y datos de tarjeta no se guardan: quedan como parámetros secretos. Evita decirlos en voz alta, porque la narración sí se conserva.</p>
        </section>
      </main>
    </>
  );
}
