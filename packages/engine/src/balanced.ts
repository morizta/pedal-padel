/**
 * Menambah ronde yang merata ke jadwal yang ada (atau mulai dari kosong).
 *
 * Dipakai saat sesi sengaja lebih pendek atau lebih panjang dari jadwal penuh:
 * memotong jadwal penuh membuat selisih main sampai 5 match. Di sini yang paling
 * sedikit main selalu dapat giliran, lalu susunannya diperbaiki dengan menukar
 * orang sampai pasangan, kuartet, dan lawan sejarang mungkin berulang.
 */
import type { Match, PlayerId, Round } from "./types.js";

export type Entrants =
  | { kind: "players"; players: readonly PlayerId[] }
  | { kind: "mix"; males: readonly PlayerId[]; females: readonly PlayerId[] }
  | { kind: "teams"; teams: readonly (readonly [PlayerId, PlayerId])[] };

/** Satu orang, atau satu tim tetap. */
type Unit = readonly PlayerId[];

const TRIES = 12;
const key = (ids: readonly PlayerId[]) => [...ids].sort().join("|");

export function addBalancedRounds(
  entrants: Entrants,
  history: readonly Round[],
  count: number,
  courts: number
): Round[] {
  // Ronde akhir bisa terjepit pilihan ronde awal: ulangi dari depan, ambil yang terbaik.
  // Setelah jadwal penuh pengulangan memang tak terhindarkan: sekali saja.
  const until = Date.now() + (history.length ? 0 : 300);
  let best = attempt(entrants, history, count, courts);
  while (best.repeats && Date.now() < until) {
    const next = attempt(entrants, history, count, courts);
    if (next.repeats < best.repeats) best = next;
  }
  return best.rounds;
}

function attempt(
  entrants: Entrants,
  history: readonly Round[],
  count: number,
  courts: number
): { rounds: Round[]; repeats: number } {
  // Tiap kelompok duduk di kursinya sendiri: pria dan wanita tidak bertukar kursi.
  const groups: Unit[][] =
    entrants.kind === "teams"
      ? [[...entrants.teams]]
      : (entrants.kind === "mix" ? [entrants.males, entrants.females] : [entrants.players]).map(
          (g) => g.map((p) => [p])
        );
  const seats = (entrants.kind === "teams" ? 2 : 4 / groups.length) * courts;
  if (groups.some((g) => g.length < seats)) throw new Error("Too many courts for these players.");

  const games = new Map<PlayerId, number>();
  const seen = new Map<string, number>();
  const bump = (m: Map<string, number>, k: string) => m.set(k, (m.get(k) ?? 0) + 1);
  const n = (k: string) => seen.get(k) ?? 0;
  const opponents = (m: Match) =>
    m.teamA.flatMap((a) => m.teamB.map((b) => `vs ${key([a, b])}`));
  const quartet = (m: Match) => `4 ${key([...m.teamA, ...m.teamB])}`;
  const record = (r: Round) => {
    for (const m of r.matches) {
      for (const p of [...m.teamA, ...m.teamB]) bump(games, p);
      for (const k of [key(m.teamA), key(m.teamB), quartet(m), ...opponents(m)]) bump(seen, k);
    }
  };
  /** Kuadrat: dua kali bertemu sekali lebih baik daripada sekali bertemu dua kali. */
  const partners = (m: Match) =>
    entrants.kind === "teams" ? 0 : n(key(m.teamA)) ** 2 + n(key(m.teamB)) ** 2;
  const repeat = (m: Match) => partners(m) + n(quartet(m)) ** 2;
  const cost = (m: Match) =>
    1000 * repeat(m) +
    opponents(m).reduce((s, k) => s + n(k) ** 2, 0);

  // Kursi satu lapangan → match.
  const matchAt = (rows: Unit[][], c: number): Match => {
    const at = (g: number, i: number) => rows[g]![i]!;
    const [a, b] =
      entrants.kind === "teams"
        ? [at(0, 2 * c), at(0, 2 * c + 1)]
        : entrants.kind === "mix"
          ? [[...at(0, 2 * c), ...at(1, 2 * c)], [...at(0, 2 * c + 1), ...at(1, 2 * c + 1)]]
          : [[...at(0, 4 * c), ...at(0, 4 * c + 1)], [...at(0, 4 * c + 2), ...at(0, 4 * c + 3)]];
    return { court: c + 1, teamA: [a[0]!, a[1]!], teamB: [b[0]!, b[1]!] };
  };
  const perCourt = seats / courts;
  const played = (u: Unit) => games.get(u[0]!) ?? 0;

  const draw = (): { cost: number; rows: Unit[][] } => {
    // Paling sedikit main duluan; yang sama diacak.
    const rows = groups.map((g) =>
      g
        .map((u) => ({ u, r: Math.random() }))
        .sort((x, y) => played(x.u) - played(y.u) || x.r - y.r)
        .map((x) => x.u)
    );
    for (const row of rows) {
      const seated = row.splice(0, seats);
      for (let i = seated.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [seated[i], seated[j]] = [seated[j]!, seated[i]!];
      }
      row.unshift(...seated);
    }
    const costs = Array.from({ length: courts }, (_, c) => cost(matchAt(rows, c)));
    for (let better = true; better; ) {
      better = false;
      for (const row of rows)
        for (let i = 0; i < seats; i++)
          for (let j = i + 1; j < row.length; j++) {
            // Dengan yang istirahat hanya boleh bertukar bila jumlah mainnya sama.
            if (j >= seats && played(row[i]!) !== played(row[j]!)) continue;
            const touched = [...new Set([i, j].filter((s) => s < seats).map((s) => Math.floor(s / perCourt)))];
            const before = touched.reduce((s, c) => s + costs[c]!, 0);
            if (!before) continue;
            [row[i], row[j]] = [row[j]!, row[i]!];
            const after = touched.map((c) => cost(matchAt(rows, c)));
            if (after.reduce((s, c) => s + c, 0) < before) {
              touched.forEach((c, k) => (costs[c] = after[k]!));
              better = true;
            } else [row[i], row[j]] = [row[j]!, row[i]!];
          }
    }
    return { cost: costs.reduce((s, c) => s + c, 0), rows };
  };

  const out = [...history];
  history.forEach(record);
  let index = Math.max(-1, ...history.map((r) => r.index));
  let repeats = 0;
  for (let t = 0; t < count; t++) {
    let best = draw();
    for (let i = 1; i < TRIES && best.cost; i++) {
      const next = draw();
      if (next.cost < best.cost) best = next;
    }
    const round: Round = {
      index: ++index,
      matches: Array.from({ length: courts }, (_, c) => matchAt(best.rows, c)),
      resting: best.rows.flatMap((row) => row.slice(seats)).flat(),
    };
    repeats += round.matches.reduce((sum, m) => sum + repeat(m), 0);
    record(round);
    out.push(round);
  }
  return { rounds: out, repeats };
}
