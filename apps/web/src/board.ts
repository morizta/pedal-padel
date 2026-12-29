/** Isi papan skor dari satu sesi. Murni (teruji di board.test.ts). */
import { eventResultsById, type DbEvent } from "./db";
import { firstOpenRound, isScored } from "./scores";
import { sessionResult, type ResultRow } from "./session-result";

/** Semua peserta sesi, terurut menurut aturan sesinya. Kunci = nama. */
export const boardRows = (e: DbEvent): ResultRow[] =>
  sessionResult(
    {
      config: { format: e.format } as Parameters<typeof sessionResult>[0]["config"],
      players: e.players,
      active: e.players.filter((_, i) => !e.inactiveIds.includes(e.playerIds[i] ?? "")),
      teams: e.teams,
      results: eventResultsById({ ...e, playerIds: [] }), // tanpa ID: memakai nama
    },
    { sortBy: e.standingsSort, rankMode: e.tiebreak, compensate: e.compensate }
  );

export function boardState(e: DbEvent): {
  /** Mulai dari 1; 0 = belum ada ronde. */
  round: number;
  rounds: number;
  matches: { court: number; a: string; b: string; score: { a: number; b: number } | null }[];
  resting: string[];
  /** 5 teratas yang sudah main. */
  top: ResultRow[];
} {
  const at = firstOpenRound(e.rounds, e.scores);
  const r = e.rounds[at];
  return {
    round: r ? at + 1 : 0,
    rounds: e.rounds.length,
    matches: (r?.matches ?? []).map((m) => {
      const key = `${r!.index}-${m.court}`;
      return {
        court: m.court,
        a: m.teamA.join(" & "),
        b: m.teamB.join(" & "),
        score: isScored(e.scores, key) ? { a: e.scores[key]!.a, b: e.scores[key]!.b } : null,
      };
    }),
    resting: r?.resting ?? [],
    top: boardRows(e).filter((x) => x.played > 0).slice(0, 5),
  };
}
