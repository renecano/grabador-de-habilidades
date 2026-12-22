import type { Utterance } from "../core/types";

/** Voz a texto con la API del navegador. Se reinicia sola: Chrome la corta en cada silencio largo. */
export interface Narrator { stop(): void }
export type NarratorError = "sin-soporte" | "sin-permiso" | "sin-red";

export const speechSupported = () => typeof window !== "undefined" && !!((window as any).SpeechRecognition ?? (window as any).webkitSpeechRecognition);

export function narrate(opts: {
  startedAt: number;
  lang?: string;
  onUtterance(u: Utterance): void;
  onInterim?(text: string): void;
  onError(e: NarratorError): void;
}): Narrator {
  const SR = (window as any).SpeechRecognition ?? (window as any).webkitSpeechRecognition;
  if (!SR) { opts.onError("sin-soporte"); return { stop() {} }; }
  const now = () => Date.now() - opts.startedAt;
  const rec = new SR();
  rec.lang = opts.lang ?? "es-MX";
  rec.continuous = true;
  rec.interimResults = true;
  let live = true;
  let since: number | null = null;

  rec.onresult = (e: any) => {
    let interim = "";
    for (let i = e.resultIndex; i < e.results.length; i++) {
      const r = e.results[i];
      since ??= now();
      if (r.isFinal) {
        const text = r[0].transcript.trim();
        if (text) opts.onUtterance({ t0: since, t1: now(), text });
        since = null;
      } else interim += r[0].transcript;
    }
    opts.onInterim?.(interim.trim());
  };
  rec.onerror = (e: any) => {
    if (e.error === "not-allowed" || e.error === "service-not-allowed" || e.error === "audio-capture") { live = false; opts.onError("sin-permiso"); }
    else if (e.error === "network") { live = false; opts.onError("sin-red"); }
  };
  rec.onend = () => { since = null; if (live) setTimeout(() => { if (live) try { rec.start(); } catch { /* ya estaba activa */ } }, 200); };
  rec.start();
  // stop() entrega la última frase; abort() la perdería.
  return { stop() { live = false; rec.stop(); } };
}
