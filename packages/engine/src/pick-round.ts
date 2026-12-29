/**
 * Pilih SATU ronde tambahan dari beberapa kandidat (format terjadwal).
 *
 * Prioritas: istirahat merata → kuartet jarang bertemu → pasangan jarang
 * terjadi. Memakai jumlah kejadian, jadi 4 pemain pun tetap bergiliran.
 */

import type { Match, PlayerId, Round } from "./types.js";

const quartet = (m: Match) => [...m.teamA, ...m.teamB].sort().join("|");
const pairs = (m: Match) => [m.teamA, m.teamB].map((t) => [...t].sort().join("|"));

function tally(keys: readonly string[]): Map<string, number> {
  const out = new Map<string, number>();
  for (const k of keys) out.set(k, (out.get(k) ?? 0) + 1);
  return out;
}

export function pickRound(
  candidates: readonly Round[],
  history: readonly Round[]
): Round {
  const played = history.flatMap((r) => r.matches);
  const rests = tally(history.flatMap((r) => r.resting));
  const quartets = tally(played.map(quartet));
  const partners = tally(played.flatMap(pairs));

  const seen = (counts: Map<string, number>, keys: readonly string[]) =>
    keys.reduce((sum, k) => sum + (counts.get(k) ?? 0), 0);

  const cost = (r: Round): number[] => {
    const players: PlayerId[] = [
      ...r.matches.flatMap((m) => [...m.teamA, ...m.teamB]),
      ...r.resting,
    ];
    const after = players.map(
      (p) => (rests.get(p) ?? 0) + (r.resting.includes(p) ? 1 : 0)
    );
    return [
      Math.max(...after) - Math.min(...after),
      seen(quartets, r.matches.map(quartet)),
      seen(partners, r.matches.flatMap(pairs)),
    ];
  };

  let best: { round: Round; cost: number[] } | undefined;
  for (const round of candidates) {
    const c = cost(round);
    const i = best ? c.findIndex((v, k) => v !== best!.cost[k]) : 0;
    if (!best || (i >= 0 && c[i]! < best.cost[i]!)) best = { round, cost: c };
  }
  if (!best) throw new Error("No candidate rounds.");
  return best.round;
}
