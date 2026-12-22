import type { Message, Session } from "./shared";
import { ORIGINS } from "./shared";

const SCRIPT = "grabador";
chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true }).catch(() => {});

const load = async () => (await chrome.storage.session.get("session")).session as Session | undefined;

// Los mensajes llegan en paralelo: sin cola, dos escrituras seguidas perderían una acción.
let queue: Promise<unknown> = Promise.resolve();
function update<T>(f: (s: Session | undefined) => Promise<[Session | undefined, T]> | [Session | undefined, T]): Promise<T> {
  const run = queue.then(async () => {
    const [next, out] = await f(await load());
    if (next) await chrome.storage.session.set({ session: next });
    return out;
  });
  queue = run.catch(() => {});
  return run;
}

async function unregister() {
  await chrome.scripting.unregisterContentScripts({ ids: [SCRIPT] }).catch(() => {});
}

async function start(tabId: number, title: string) {
  const tab = await chrome.tabs.get(tabId);
  if (!/^https?:/.test(tab.url ?? "")) throw new Error("Abre primero la página donde haces la tarea. Las páginas internas de Chrome no se pueden grabar.");
  await unregister();
  await update(() => [{
    active: true, startedAt: Date.now(), title, tabs: [tabId], picking: false, narration: [],
    events: [{ t: 0, tab: 0, type: "navigate", url: tab.url! }],
  }, null]);
  await chrome.scripting.registerContentScripts([{ id: SCRIPT, js: ["content.js"], matches: ORIGINS, runAt: "document_start", persistAcrossSessions: false }]);
  await chrome.scripting.executeScript({ target: { tabId }, files: ["content.js"] });
}

async function stop() {
  const s = await load();
  await Promise.all((s?.tabs ?? []).map((id) => chrome.tabs.sendMessage(id, { type: "stop" }).catch(() => {})));
  // El aviso anterior hace que cada página entregue lo que quedaba a medio escribir.
  await new Promise((r) => setTimeout(r, 150));
  await unregister();
  await update((x) => [x && { ...x, active: false, picking: false }, null]);
}

chrome.tabs.onCreated.addListener((tab) => {
  void update((s) => s?.active && tab.id && tab.openerTabId && s.tabs.includes(tab.openerTabId)
    ? [{ ...s, tabs: [...s.tabs, tab.id] }, null] : [undefined, null]);
});

chrome.runtime.onMessage.addListener((m: Message, sender, reply) => {
  const tabId = sender.tab?.id;
  const work = (async () => {
    switch (m.type) {
      case "start": return start(m.tabId, m.title);
      case "stop": return stop();
      case "hello": return update((s) => [undefined, { record: !!s?.active && tabId !== undefined && s.tabs.includes(tabId), picking: !!s?.picking }]);
      case "event": return update((s) => {
        const tab = s && tabId !== undefined ? s.tabs.indexOf(tabId) : -1;
        if (!s?.active || tab < 0) return [undefined, null];
        const { at, ...e } = m.event;
        return [{ ...s, events: [...s.events, { ...e, tab, t: Math.max(0, at - s.startedAt) }] }, null];
      });
      case "say": return update((s) => s ? [{ ...s, narration: [...s.narration, { t0: m.t0, t1: m.t1, text: m.text }] }, null] : [undefined, null]);
      case "pick": {
        const tabs = await update<number[]>((s) => s ? [{ ...s, picking: m.on }, s.tabs] : [undefined, []]);
        await Promise.all(tabs.map((id) => chrome.tabs.sendMessage(id, m).catch(() => {})));
        return;
      }
      case "picked": return update((s) => s ? [{ ...s, picking: false }, null] : [undefined, null]);
    }
  })();
  work.then((v) => reply({ ok: true, value: v }), (e: Error) => reply({ ok: false, error: e.message }));
  return true;
});
