import { unzipSync } from "fflate";
import { execFile } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";

/** Descomprime la habilidad como haría quien la descarga. Reutiliza el Playwright del repositorio. */
export function install(zipPath: string): string {
  const root = mkdtempSync(join(tmpdir(), "habilidad-"));
  const files = unzipSync(new Uint8Array(readFileSync(zipPath)));
  for (const [name, data] of Object.entries(files)) {
    mkdirSync(dirname(join(root, name)), { recursive: true });
    writeFileSync(join(root, name), data);
  }
  symlinkSync(resolve("node_modules"), join(root, "node_modules"));
  return join(root, Object.keys(files)[0]!.split("/")[0]!);
}

export function runSkill(dir: string, args: string[], env: Record<string, string> = {}): Promise<{ code: number; out: any }> {
  return new Promise((done) => {
    execFile(process.execPath, ["scripts/run.mjs", ...args], {
      cwd: dir, env: { ...process.env, SKILL_BROWSER_PATH: process.env.CHROMIUM_PATH ?? "", ...env },
    }, (err, stdout) => done({ code: err ? Number(err.code) : 0, out: JSON.parse(stdout) }));
  });
}
