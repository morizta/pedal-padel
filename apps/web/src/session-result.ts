/** Hasil satu sesi: urutan dan nomor yang sama untuk tabel, podium, dan gambar berbagi. */
import {
  compareStandings,
  computeStandings,
  computeTeamStandings,
  teamKey,
  type MatchResult,
  type Pair,
  type Standing,
  type TeamStanding,
} from "@pedal/engine";
import { isTeamFormat, type Session } from "./session";
import { zeroStanding } from "./standings";

/* Urutan klasemen: by poin (default) atau by jumlah menang. */
export type SortBy = "points" | "wins";

/** Yang belum main tidak boleh mengambil nomor dari yang sudah main. */
const unplayedLast = (a: { played: number }, b: { played: number }) =>
  +!a.played - +!b.played;

function sortStandings(by: SortBy) {
  return (a: Standing, b: Standing): number =>
    unplayedLast(a, b) || compareStandings(by)(a, b) || a.playerId.localeCompare(b.playerId);
}

/* Aturan tie-break (cara menomori peringkat saat statistik sama) — FR-LB-7. */
export type RankMode = "unique" | "allow" | "skip";

function tieKey(s: Standing): string {
  return `${s.adjustedPoints}|${s.wins}|${s.losses}|${s.ties}|${s.gamesDiff}`;
}

function teamTieKey(s: TeamStanding): string {
  return `${s.points}|${s.wins}|${s.losses}|${s.ties}|${s.gamesDiff}`;
}

/** Urutan klasemen TIM: by poin atau by menang. */
function sortTeamStandings(by: SortBy) {
  return (a: TeamStanding, b: TeamStanding): number =>
    unplayedLast(a, b) ||
    (by === "wins"
      ? b.wins - a.wins ||
        b.wins - b.losses - (a.wins - a.losses) ||
        b.points - a.points ||
        teamKey(a.team).localeCompare(teamKey(b.team))
      : b.points - a.points ||
        b.gamesDiff - a.gamesDiff ||
        b.wins - a.wins ||
        teamKey(a.team).localeCompare(teamKey(b.team)));
}

/** Nomor peringkat per baris sesuai mode. rows sudah terurut. */
function computeRanks<T>(
  rows: T[],
  mode: RankMode,
  keyFn: (r: T) => string
): number[] {
  if (mode === "unique") return rows.map((_, i) => i + 1); // 1,2,3,4
  const ranks: number[] = [];
  let lastKey: string | null = null;
  let lastRank = 0;
  let dense = 0;
  rows.forEach((r, i) => {
    const key = keyFn(r);
    if (key === lastKey) {
      ranks.push(lastRank); // seri → bagi peringkat
    } else {
      const rank = mode === "skip" ? i + 1 : dense + 1; // 1,2,2,4 vs 1,2,2,3
      ranks.push(rank);
      lastRank = rank;
      lastKey = key;
      dense += 1;
    }
  });
  return ranks;
}

function zeroTeamStanding(team: Pair): TeamStanding {
  return {
    team,
    points: 0,
    gamesDiff: 0,
    wins: 0,
    losses: 0,
    ties: 0,
    played: 0,
    winRate: 0,
  };
}

export interface ResultRow {
  key: string;
  /** Tim: "Andi & Budi". */
  name: string;
  /** Satu nama, atau dua untuk tim. */
  players: string[];
  rank: number;
  played: number;
  wins: number;
  losses: number;
  ties: number;
  diff: number;
  plusM: number;
  /** Sudah termasuk plusM. */
  points: number;
}

/** Semua peserta, termasuk yang belum main; yang diganti hanya bila punya hasil. */
export function sessionResult(
  s: Pick<Session, "config" | "players" | "active" | "teams" | "results">,
  o: { sortBy: SortBy; rankMode: RankMode; compensate: boolean }
): ResultRow[] {
  if (isTeamFormat(s.config.format)) {
    const byKey = new Map(
      computeTeamStandings(s.results).map((t) => [teamKey(t.team), t])
    );
    const teams = s.teams
      .map((t) => byKey.get(teamKey(t)) ?? zeroTeamStanding(t))
      .sort(sortTeamStandings(o.sortBy));
    const ranks = computeRanks(teams, o.rankMode, teamTieKey);
    return teams.map((t, i) => ({
      key: teamKey(t.team),
      name: t.team.join(" & "),
      players: [...t.team],
      rank: ranks[i]!,
      played: t.played,
      wins: t.wins,
      losses: t.losses,
      ties: t.ties,
      diff: t.gamesDiff,
      plusM: 0,
      points: t.points,
    }));
  }
  const byId = new Map(
    computeStandings(s.results, { compensate: o.compensate }).map((p) => [p.playerId, p])
  );
  const standings = s.players
    .filter((p) => byId.has(p) || s.active.includes(p))
    .map((p) => byId.get(p) ?? zeroStanding(p))
    .sort(sortStandings(o.sortBy));
  const ranks = computeRanks(standings, o.rankMode, tieKey);
  return standings.map((p, i) => ({
    key: p.playerId,
    name: p.playerId,
    players: [p.playerId],
    rank: ranks[i]!,
    played: p.played,
    wins: p.wins,
    losses: p.losses,
    ties: p.ties,
    diff: p.gamesDiff,
    plusM: p.compensation,
    points: p.adjustedPoints,
  }));
}

/** Yang bermain saja, posisi 1 sampai 3. Kosong bila belum ada skor atau semuanya seri. */
export function podium(rows: ResultRow[]): ResultRow[] {
  const played = rows.filter((r) => r.played > 0);
  // Bukan dari nomornya: aturan "unique" menomori seri 1, 2, 3 menurut abjad.
  const stats = (r: ResultRow) => [r.points, r.wins, r.losses, r.ties, r.diff].join();
  if (played.every((r) => stats(r) === stats(played[0]!))) return [];
  return played.filter((r) => r.rank <= 3);
}

/** Null = tidak ikut main. Pasangan terbaik: menang terbanyak, lalu poin terbanyak. */
export function myResult(
  rows: ResultRow[],
  results: readonly MatchResult[],
  name: string | null
): { row: ResultRow; of: number; partner: string | null } | null {
  const row = name && rows.find((r) => r.players.includes(name));
  if (!row || !row.played) return null;
  const of = rows.filter((r) => r.played > 0).length;
  if (row.players.length > 1) return { row, of, partner: null };

  const with_ = new Map<string, { wins: number; points: number }>();
  for (const { match, scoreA, scoreB } of results) {
    const inA = match.teamA.includes(name);
    if (!inA && !match.teamB.includes(name)) continue;
    const partner = (inA ? match.teamA : match.teamB).find((p) => p !== name)!;
    const [mine, theirs] = inA ? [scoreA, scoreB] : [scoreB, scoreA];
    const t = with_.get(partner) ?? { wins: 0, points: 0 };
    with_.set(partner, {
      wins: t.wins + (mine > theirs ? 1 : 0),
      points: t.points + mine,
    });
  }
  const best = [...with_]
    .filter(([, t]) => t.wins > 0)
    .sort(([, a], [, b]) => b.wins - a.wins || b.points - a.points)[0];
  return { row, of, partner: best?.[0] ?? null };
}
