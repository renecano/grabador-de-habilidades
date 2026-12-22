// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { narrate } from "../src/recorder/narrator";

class FakeSR { static last: FakeSR; starts = 0; onresult!: (e: unknown) => void; onend!: () => void; onerror!: (e: unknown) => void;
  constructor() { FakeSR.last = this; } start() { this.starts++; } stop() {} }
const result = (text: string, isFinal: boolean) => ({ resultIndex: 0, results: [Object.assign([{ transcript: text }], { isFinal })] });

beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(10_000); (window as any).webkitSpeechRecognition = FakeSR; });
afterEach(() => { vi.useRealTimers(); delete (window as any).webkitSpeechRecognition; });

it("fecha la frase cuando empieza, no cuando termina", () => {
  const said: unknown[] = [];
  narrate({ startedAt: 10_000, onUtterance: (u) => said.push(u), onError: () => {} });
  vi.advanceTimersByTime(1000); FakeSR.last.onresult(result("elijo", false));
  vi.advanceTimersByTime(2000); FakeSR.last.onresult(result("elijo el cliente", true));
  expect(said).toEqual([{ t0: 1000, t1: 3000, text: "elijo el cliente" }]);
});

it("se reinicia tras un silencio y no después de parar", () => {
  const n = narrate({ startedAt: 0, onUtterance: () => {}, onError: () => {} });
  FakeSR.last.onend(); vi.advanceTimersByTime(300);
  expect(FakeSR.last.starts).toBe(2);
  n.stop(); FakeSR.last.onend(); vi.advanceTimersByTime(300);
  expect(FakeSR.last.starts).toBe(2);
});

it("avisa si no hay permiso y no insiste", () => {
  const onError = vi.fn();
  narrate({ startedAt: 0, onUtterance: () => {}, onError });
  FakeSR.last.onerror({ error: "not-allowed" }); FakeSR.last.onend(); vi.advanceTimersByTime(300);
  expect(onError).toHaveBeenCalledWith("sin-permiso");
  expect(FakeSR.last.starts).toBe(1);
});
