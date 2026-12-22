export const plain = (s: string) =>
  s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

const STOP = new Set(["el", "la", "los", "las", "un", "una", "de", "del", "al", "a", "en", "y", "para", "por", "con", "the", "of"]);

export function slug(text: string, sep: "-" | "_" = "-", max = 48): string {
  const words = plain(text).replace(/[^a-z0-9]+/g, " ").trim().split(" ").filter(Boolean);
  const kept = words.filter((w) => !STOP.has(w));
  let out = "";
  for (const w of kept.length ? kept : words) {
    const next = out ? out + sep + w : w;
    if (next.length > max) break;
    out = next;
  }
  return out || (words[0] ?? "").slice(0, max);
}

export function unique(base: string, taken: Iterable<string>, sep = "_"): string {
  const set = new Set(taken);
  if (!set.has(base)) return base;
  let i = 2;
  while (set.has(`${base}${sep}${i}`)) i++;
  return `${base}${sep}${i}`;
}

export const clip = (s: string, max: number) => {
  const one = s.replace(/\s+/g, " ").trim();
  return one.length <= max ? one : one.slice(0, max - 1).trimEnd() + "…";
};
