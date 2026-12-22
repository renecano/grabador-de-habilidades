import { useMemo, useState, type RefObject } from "react";
import { skillFiles, zipSkill } from "../../src/core/bundle";
import { canBeParam, mustBeParam, renameParam, setParam, toProgram } from "../../src/core/compile";
import { validateSkill } from "../../src/core/markdown";
import type { Draft, Recording } from "../../src/core/types";
import runner from "../../src/runner/run.mjs?raw";
import { play, type PlayResult } from "./player";
import { refine } from "./refine";

function save(name: string, data: BlobPart, type: string) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([data], { type }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

export function Result({ initial, recording, frame }: { initial: Draft; recording: Recording; frame: RefObject<HTMLIFrameElement | null> }) {
  const [draft, setDraft] = useState(initial);
  const [file, setFile] = useState("SKILL.md");
  const files = useMemo(() => skillFiles(draft, runner), [draft]);
  const problems = validateSkill(draft);
  const patch = (p: Partial<Draft>) => setDraft((d) => ({ ...d, ...p }));
  const patchStep = (id: string, p: Partial<Draft["steps"][number]>) =>
    setDraft((d) => ({ ...d, steps: d.steps.map((s) => (s.id === id ? { ...s, ...p } : s)) }));

  const [values, setValues] = useState<Record<string, string>>({});
  const [run, setRun] = useState<{ busy: boolean; at?: string; result?: PlayResult }>({ busy: false });
  const local = draft.steps.every((s) => s.url.startsWith(`${location.origin}/practica/`));

  async function execute(confirmed: boolean) {
    setRun({ busy: true });
    frame.current?.scrollIntoView({ behavior: "smooth", block: "center" });
    const params = Object.fromEntries(draft.params.map((p) => [p.name, values[p.name] ?? p.default ?? ""]));
    const result = await play(frame.current!, toProgram(draft), params, { pace: 380, confirmed, onStep: (at) => setRun({ busy: true, at }) });
    setRun({ busy: false, result });
  }

  const [key, setKey] = useState("");
  const [ai, setAi] = useState<{ busy?: boolean; error?: string; done?: boolean }>({});
  async function improve() {
    setAi({ busy: true });
    try { setDraft(await refine(draft, key.trim())); setAi({ done: true }); }
    catch (e) { setAi({ error: (e as Error).message }); }
  }

  return (
    <section className="result" aria-label="Habilidad generada">
      <div className="head">
        <div>
          <h2>{draft.title}</h2>
          <p>Revisa qué valores cambian y qué pasos necesitan tu permiso. Después descárgala.</p>
        </div>
        <button className="solid" disabled={problems.length > 0} onClick={() => save(`${draft.name}.zip`, zipSkill(draft, runner) as BlobPart, "application/zip")}>Descargar habilidad</button>
      </div>
      {problems.map((p) => <p key={p} className="error" role="alert">{p}</p>)}

      <div className="fields">
        <label>Título<input value={draft.title} onChange={(e) => patch({ title: e.target.value })} /></label>
        <label>Identificador<input className="mono" value={draft.name} onChange={(e) => patch({ name: e.target.value })} /></label>
        <label className="wide">Cuándo usarla<input value={draft.description} onChange={(e) => patch({ description: e.target.value })} /></label>
      </div>

      <div className="tape">
        <div className="lanes" aria-hidden="true"><span>Lo que dijiste</span><span>Lo que hiciste</span></div>
        <ol>
          {draft.steps.map((s) => (
            <li key={s.id} data-now={run.at === s.id && run.busy}>
              <textarea aria-label={`Narración del paso ${s.id.slice(1)}`} value={s.say} placeholder="Sin narración" rows={Math.max(1, Math.ceil(s.say.length / 38))} onChange={(e) => patchStep(s.id, { say: e.target.value })} />
              <div className="act">
                <p>{s.title}</p>
                {canBeParam(s) && (
                  <div className="value">
                    {s.param
                      ? <input className="mono" aria-label={`Nombre del parámetro del paso ${s.id.slice(1)}`} key={s.param} defaultValue={s.param} onBlur={(e) => { setDraft((d) => renameParam(d, s.param!, e.target.value)); }} />
                      : <span className="const">{s.value || "(vacío)"}</span>}
                    {s.param && !s.secret && s.value && <span className="ej">en la grabación: {s.value}</span>}
                    {s.secret && <span className="ej">secreto, no se guardó</span>}
                    <label className="tog"><input type="checkbox" checked={!!s.param} disabled={mustBeParam(s)} onChange={(e) => setDraft((d) => setParam(d, s.id, e.target.checked))} />Cambia cada vez</label>
                  </div>
                )}
                {s.action === "extract" && <div className="value"><span className="ej">se entrega como <code>{s.output}</code></span></div>}
                {["click", "press"].includes(s.action) && <label className="tog"><input type="checkbox" checked={!!s.confirm} onChange={(e) => patchStep(s.id, { confirm: e.target.checked || undefined })} />Pedir permiso antes</label>}
              </div>
            </li>
          ))}
        </ol>
      </div>

      <div className="pair">
        <div className="card">
          <h3>Probarla aquí</h3>
          {local ? (
            <>
              <p>Cambia los valores y mira cómo se repite en el portal.</p>
              {draft.params.map((p) => (
                <label key={p.name}>{p.description}
                  {p.options
                    ? <select value={values[p.name] ?? p.default} onChange={(e) => setValues({ ...values, [p.name]: e.target.value })}>{p.options.map((o) => <option key={o}>{o}</option>)}</select>
                    : <input value={values[p.name] ?? p.default ?? ""} onChange={(e) => setValues({ ...values, [p.name]: e.target.value })} />}
                </label>
              ))}
              <button className="solid" disabled={run.busy} onClick={() => void execute(false)}>{run.busy ? "Ejecutando" : "Ejecutar"}</button>
              <div role="status">
                {run.result?.status === "ok" && <p className="ok">Terminó.{Object.entries(run.result.outputs).map(([k, v]) => <span key={k}> <code>{k}</code>: <b>{v}</b></span>)}</p>}
                {run.result?.status === "failed" && <p className="error">Falló en «{run.result.step!.title}». {run.result.error}</p>}
                {run.result?.status === "needs_confirmation" && <div className="ask"><p>Se detuvo antes de «{run.result.step!.title}» porque ese paso necesita tu permiso.</p><button className="solid" onClick={() => void execute(true)}>Permitir y ejecutar</button></div>}
              </div>
            </>
          ) : <p>Esta grabación es de otro sitio. Descarga la habilidad y ejecútala con el script que incluye.</p>}
        </div>
        <div className="card">
          <h3>Pulirla con Claude</h3>
          <p>Opcional. Claude reescribe los textos y decide mejor qué cambia, según lo que dijiste. No toca los elementos de la página ni quita permisos.</p>
          <form onSubmit={(e) => { e.preventDefault(); void improve(); }}>
            <label>Tu clave de la API de Anthropic<input type="password" autoComplete="off" value={key} onChange={(e) => setKey(e.target.value)} placeholder="sk-ant-..." /></label>
            <button className="quiet" disabled={!key.trim() || ai.busy}>{ai.busy ? "Puliendo" : "Pulir los textos"}</button>
          </form>
          <p className="hint">La clave va directo a Anthropic, no se guarda y el uso se cobra en tu cuenta. Se envían los pasos, los valores grabados y la narración.</p>
          {ai.error && <p className="error" role="alert">{ai.error}</p>}
          {ai.done && <p className="ok" role="status">Listo. Revisa los cambios antes de descargar.</p>}
        </div>
      </div>

      <div className="files">
        <div className="tabs" role="tablist" aria-label="Archivos de la habilidad">
          {Object.keys(files).map((f) => <button key={f} role="tab" aria-selected={f === file} onClick={() => setFile(f)}>{f}</button>)}
        </div>
        <pre role="tabpanel" tabIndex={0}>{files[file]}</pre>
        <button className="quiet" onClick={() => save(`${draft.name}.grabacion.json`, JSON.stringify(recording, null, 2), "application/json")}>Guardar la grabación original</button>
      </div>
    </section>
  );
}
