import { strToU8, zipSync } from "fflate";
import { toProgram } from "./compile";
import { renderSkill } from "./markdown";
import type { Draft } from "./types";

export function skillFiles(draft: Draft, runner: string): Record<string, string> {
  const pkg = {
    name: `${draft.name}-scripts`, private: true, type: "module",
    dependencies: { playwright: "^1.60.0" },
  };
  return {
    "SKILL.md": renderSkill(draft),
    "scripts/run.mjs": runner,
    "scripts/steps.json": JSON.stringify(toProgram(draft), null, 2) + "\n",
    "scripts/package.json": JSON.stringify(pkg, null, 2) + "\n",
  };
}

export function zipSkill(draft: Draft, runner: string): Uint8Array {
  const files = skillFiles(draft, runner);
  return zipSync(Object.fromEntries(
    Object.entries(files).map(([path, text]) => [`${draft.name}/${path}`, strToU8(text)]),
  ));
}
