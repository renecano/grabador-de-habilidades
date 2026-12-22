import type { RecordedEvent, Recording } from "../src/core/types";
import type { RawEvent } from "../src/recorder/recorder";

/** Estado de la grabación. Vive en storage.session para sobrevivir al reinicio del service worker. */
export interface Session {
  active: boolean;
  startedAt: number;
  title: string;
  /** Pestañas grabadas, en orden de aparición. */
  tabs: number[];
  events: RecordedEvent[];
  narration: Recording["narration"];
  picking: boolean;
}

export type Message =
  | { type: "start"; tabId: number; title: string }
  | { type: "stop" }
  | { type: "event"; event: RawEvent }
  | { type: "say"; t0: number; t1: number; text: string }
  | { type: "pick"; on: boolean }
  | { type: "picked" }
  | { type: "hello" };

export const ORIGINS = ["http://*/*", "https://*/*"];
