/** Aturan skor, draf skor yang belum tersimpan, dan status ronde. Murni. */
import type { Round } from "@pedal/engine";
import type { Scores, ScoringConfig } from "./session";

export type Score = { a: number; b: number };
export type PartialScore = { a?: number; b?: number };

/** Total kedua sisi bila tetap; null = tidak tetap. */
const fixedTotal = (c: ScoringConfig): number | null =>
  c.type === "point"
    ? c.points || null
    : c.mode === "total"
      ? c.target
      : null;

/** Pilih angka n untuk satu sisi; isi sisi lain bila sudah pasti. */
export function enterScore(
  c: ScoringConfig,
  cur: PartialScore,
  side: "a" | "b",
  n: number
): PartialScore {
  const other = side === "a" ? "b" : "a";
  const total = fixedTotal(c);
  if (total !== null) return { [side]: n, [other]: total - n };
  if (c.type === "normal") {
    if (n < c.target) return { [side]: n, [other]: c.target };
    // Menang: lawan harus di bawah target, jadi nilai lawan = target dibuang.
    return cur[other] === undefined || cur[other]! >= c.target
      ? { [side]: n }
      : { [side]: n, [other]: cur[other] };
  }
  return { ...cur, [side]: n };
}

/** null = sah dan boleh disimpan. */
export function scoreProblem(c: ScoringConfig, s: PartialScore): string | null {
  const { a, b } = s;
  if (a === undefined || b === undefined) return "Pick the other team's score.";
  const total = fixedTotal(c);
  if (total !== null)
    return a + b === total ? null : `Scores must add up to ${total}.`;
  if (c.type === "normal")
    return Math.max(a, b) === c.target && a !== b
      ? null
      : `One team must reach ${c.target}.`;
  return a + b > 0 ? null : "At least one team must score.";
}

/** Skor server + perubahan lokal yang belum diakui server. null = dihapus. */
export interface ScoreDraft {
  remote: Scores;
  dirty: Record<string, Score | null>;
}

export function viewScores(d: ScoreDraft): Scores {
  const out = { ...d.remote };
  for (const [key, s] of Object.entries(d.dirty)) {
    if (s) out[key] = s;
    else delete out[key];
  }
  return out;
}

export function setScore(
  d: ScoreDraft,
  key: string,
  s: Score | null
): ScoreDraft {
  return { ...d, dirty: { ...d.dirty, [key]: s } };
}

/** Server mengakui `sent`; yang diubah lagi sejak itu tetap menunggu dikirim. */
export function ackScores(
  d: ScoreDraft,
  sent: ScoreDraft["dirty"],
  remote: Scores
): ScoreDraft {
  return {
    remote,
    dirty: Object.fromEntries(
      Object.entries(d.dirty).filter(([key, s]) => sent[key] !== s)
    ),
  };
}

/**
 * Isi simpanan. Server membuang `removed` dulu lalu memasang `changed`, jadi
 * semua kunci ikut dibuang: ronde bisa dihapus lalu dibuat lagi di nomor sama.
 */
export function scorePatch(dirty: ScoreDraft["dirty"]): {
  changed: Scores;
  removed: string[];
} {
  const changed: Scores = {};
  for (const [key, s] of Object.entries(dirty)) if (s) changed[key] = s;
  return { changed, removed: Object.keys(dirty) };
}

const sameRound = (x: Round, y: Round): boolean => {
  const id = (r: Round) =>
    JSON.stringify([r.index, r.matches.map((m) => [m.court, m.teamA, m.teamB])]);
  return id(x) === id(y);
};

/** Setelah jadwal dimuat ulang: skor lokal mana yang masih berlaku. */
export function carryOver(
  dirty: ScoreDraft["dirty"],
  before: readonly Round[],
  now: readonly Round[]
): { dirty: ScoreDraft["dirty"]; lost: string[] } {
  const keep: ScoreDraft["dirty"] = {};
  const lost: string[] = [];
  for (const [key, s] of Object.entries(dirty)) {
    const [index, court] = key.split("-").map(Number);
    const old = before.find((r) => r.index === index);
    if (old && now.some((r) => sameRound(r, old))) keep[key] = s;
    else if (s) lost.push(`Round ${index! + 1}, court ${court} (${s.a}-${s.b})`);
  }
  return { dirty: keep, lost };
}

export function isScored(scores: Scores, key: string): boolean {
  const s = scores[key];
  return !!s && s.a + s.b > 0;
}

export const roundDone = (r: Round, scores: Scores): boolean =>
  r.matches.every((m) => isScored(scores, `${r.index}-${m.court}`));

/** Posisi ronde pertama yang belum lengkap; semua lengkap → ronde terakhir. */
export function firstOpenRound(
  rounds: readonly Round[],
  scores: Scores
): number {
  const i = rounds.findIndex((r) => !roundDone(r, scores));
  return i >= 0 ? i : Math.max(0, rounds.length - 1);
}

export function unscoredCount(
  rounds: readonly Round[],
  scores: Scores
): number {
  return rounds
    .flatMap((r) => r.matches.map((m) => `${r.index}-${m.court}`))
    .filter((key) => !isScored(scores, key)).length;
}
