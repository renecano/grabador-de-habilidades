import { record, type Recorder } from "../src/recorder/recorder";
import type { Message } from "./shared";

declare global { interface Window { __grabador?: Recorder | null } }

const send = (m: Message) => chrome.runtime.sendMessage(m).catch(() => undefined);

function begin(picking: boolean, arriving: boolean) {
  window.__grabador?.stop();
  if (arriving) void send({ type: "event", event: { type: "navigate", url: location.href, at: Date.now() } });
  window.__grabador = record(document, (event) => void send({ type: "event", event }), () => void send({ type: "picked" }));
  if (picking) window.__grabador.pickResult(true);
}

// Al empezar, la página ya está cargada y su dirección ya quedó anotada.
const arriving = document.readyState === "loading";
void send({ type: "hello" }).then((r) => { if (r?.value?.record) begin(r.value.picking, arriving); });

chrome.runtime.onMessage.addListener((m: Message) => {
  if (m.type === "pick") window.__grabador?.pickResult(m.on);
  if (m.type === "stop") { window.__grabador?.stop(); window.__grabador = null; }
});
