/** Ranking global dan riwayat match, dihitung di database. Bagian murninya di sini (teruji). */
import type { Format } from "./session";

export interface Ranked {
  rank: number;
  total: number;
  id: string;
  name: string;
  rating: number;
  matches: number;
  wins: number;
  losses: number;
  ties: number;
}

type Named = { id: string; display_name: string } | null; // null = tak dikenal atau sudah dihapus

/** Satu baris match_results beserta nama pemain dan sesinya. */
export interface ResultRow {
  event_id: string;
  round: number;
  a1: Named;
  a2: Named;
  b1: Named;
  b2: Named;
  score_a: number;
  score_b: number;
  events: { name: string; format: string; created_at: string };
}

/** Satu pertandingan dari sudut pandang seorang pemain. */
export interface PlayerMatch {
  eventId: string;
  eventName: string;
  date: number;
  format: Format;
  partner: string;
  opponents: string[];
  scoreFor: number;
  scoreAgainst: number;
  result: "win" | "loss" | "tie";
}

export function playerMatch(r: ResultRow, playerId: string): PlayerMatch {
  const a = [r.a1, r.a2];
  const b = [r.b1, r.b2];
  const onA = a.some((p) => p?.id === playerId);
  const [mine, theirs] = onA ? [a, b] : [b, a];
  const [scoreFor, scoreAgainst] = onA ? [r.score_a, r.score_b] : [r.score_b, r.score_a];
  const nameOf = (p: Named | undefined) => p?.display_name ?? "Unknown player";
  return {
    eventId: r.event_id,
    eventName: r.events.name,
    date: Date.parse(r.events.created_at),
    format: r.events.format as Format,
    partner: nameOf(mine.find((p) => p?.id !== playerId)),
    opponents: theirs.map(nameOf),
    scoreFor,
    scoreAgainst,
    result: scoreFor > scoreAgainst ? "win" : scoreFor < scoreAgainst ? "loss" : "tie",
  };
}

export const winPct = (wins: number, played: number) =>
  played ? Math.round((wins / played) * 100) : 0;

/** Tamu tidak punya ranking, jadi dihitung dari riwayatnya. Null = belum tahu (memuat atau gagal). */
export function playerStats(
  ranked: Ranked | null | undefined,
  history: readonly Pick<PlayerMatch, "result">[] | undefined
): { played: number; wins: number; winPct: number } | null {
  if (!ranked && !history) return null;
  const played = ranked?.matches ?? history!.length;
  const wins = ranked?.wins ?? history!.filter((m) => m.result === "win").length;
  return { played, wins, winPct: winPct(wins, played) };
}

export function searchRanking(rows: readonly Ranked[], term: string): Ranked[] {
  const t = term.trim().toLowerCase();
  return rows.filter((r) => r.name.toLowerCase().includes(t));
}
