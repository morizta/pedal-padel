/** Ganti pemain di tengah sesi: pratinjau, riwayat, dan siapa yang main sebagian (teruji di replace.test.ts). */
import type { Round } from "@pedal/engine";
import type { DbEvent } from "./db";
import { isScored, roundDone } from "./scores";
import type { Scores } from "./session";

/** [yang keluar, penggantinya], berisi nama. */
export type Sub = [string, string];

type Lineup = Pick<DbEvent, "players" | "playerIds" | "inactiveIds">;

/** replace_player menambah pengganti di akhir, seurut dengan inactiveIds. */
export function subsOf(e: Lineup): Sub[] {
  const start = e.players.length - e.inactiveIds.length;
  return e.inactiveIds.map((id, k) => [
    e.players[e.playerIds.indexOf(id)]!,
    e.players[start + k]!,
  ]);
}

/** Riwayat seolah pengganti mengisi tempat itu sejak awal (giliran istirahat adil). */
export function bySlot(rounds: readonly Round[], subs: readonly Sub[]): Round[] {
  const now = (n: string) => subs.reduce((cur, [out, sub]) => (cur === out ? sub : cur), n);
  return rounds.map((r) => ({
    ...r,
    resting: (r.resting ?? []).map(now),
    matches: r.matches.map((m) => ({
      ...m,
      teamA: [now(m.teamA[0]), now(m.teamA[1])] as const,
      teamB: [now(m.teamB[0]), now(m.teamB[1])] as const,
    })),
  }));
}

const plays = (r: Round, name: string) =>
  r.matches.some((m) => [...m.teamA, ...m.teamB].includes(name));
const hasScore = (r: Round, scores: Scores) =>
  r.matches.some((m) => isScored(scores, `${r.index}-${m.court}`));

/** Nomor ronde (mulai 1) yang memuat nama itu; aturannya sama dengan replace_player. */
export function roundsFor(
  rounds: readonly Round[],
  scores: Scores,
  name: string
): { changes: number[]; keeps: number[]; unfinished: number[] } {
  const out = { changes: [] as number[], keeps: [] as number[], unfinished: [] as number[] };
  rounds.forEach((r, i) => {
    if (!plays(r, name) && !r.resting?.includes(name)) return;
    if (!hasScore(r, scores)) return out.changes.push(i + 1);
    out.keeps.push(i + 1);
    const mine = { ...r, matches: r.matches.filter((m) => plays({ ...r, matches: [m] }, name)) };
    if (!roundDone(mine, scores)) out.unfinished.push(i + 1);
  });
  return out;
}

/** [1,3,4,5,8] → "rounds 1, 3 to 5 and 8". */
export function roundList(numbers: readonly number[]): string {
  const parts: string[] = [];
  for (let i = 0; i < numbers.length; i++) {
    const from = numbers[i]!;
    let j = i;
    while (numbers[j + 1] === numbers[j]! + 1) j++;
    if (j - i >= 2) {
      parts.push(`${from} to ${numbers[j]}`);
      i = j;
    } else parts.push(String(from));
  }
  const last = parts.pop()!;
  return `round${numbers.length === 1 ? "" : "s"} ${
    parts.length ? `${parts.join(", ")} and ${last}` : last
  }`;
}

/** Punya hasil, tetapi tidak ikut (main atau istirahat) di semua ronde berskor. */
export function partialIds(e: DbEvent): string[] {
  const scored = e.rounds.filter((r) => hasScore(r, e.scores));
  return e.playerIds.filter((id, i) => {
    const name = e.players[i]!;
    return (
      !!id &&
      scored.some((r) =>
        r.matches.some(
          (m) =>
            isScored(e.scores, `${r.index}-${m.court}`) &&
            [...m.teamA, ...m.teamB].includes(name)
        )
      ) &&
      // Ronde lama tanpa data istirahat dianggap lengkap.
      scored.some((r) => r.resting && !r.resting.includes(name) && !plays(r, name))
    );
  });
}

export function midway(e: DbEvent, id: string): "left midway" | "joined midway" | null {
  if (!partialIds(e).includes(id)) return null;
  return e.inactiveIds.includes(id) ? "left midway" : "joined midway";
}
