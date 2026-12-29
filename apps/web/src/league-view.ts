/** Yang ditampilkan halaman liga & divisi (teruji di league-view.test.ts). */
import {
  computeStandings,
  planDivisionMoves,
  rankDivision,
  type Standing,
} from "@pedal/engine";
import { eventResultsById, type DbEvent, type League, type LeagueMove } from "./db";
import { divisionResult, divisionResults } from "./stage";

/** matchday = menentukan naik/turun; division = hanya poin divisi itu. */
export type SessionKind = "matchday" | "division" | "mixed";

export function sessionKind(e: Pick<DbEvent, "divisionId" | "stage">): SessionKind {
  return e.stage != null ? "matchday" : e.divisionId ? "division" : "mixed";
}

/** Kosong di liga biasa. */
export function sessionLabel(e: DbEvent, league: Pick<League, "divisions">): string {
  const name = league.divisions.find((d) => d.id === e.divisionId)?.name;
  switch (sessionKind(e)) {
    case "matchday":
      return [`Matchday ${e.stage}`, name].filter(Boolean).join(" · ");
    case "division":
      return ["Extra session", name].filter(Boolean).join(" · ");
    case "mixed":
      return league.divisions.length ? "Everyone together" : "";
  }
}

export interface DivisionTable {
  stage: number;
  event: DbEvent;
  standings: Standing[];
  /** Banyaknya baris teratas yang naik dan terbawah yang turun. */
  up: number;
  down: number;
  /** Seri di garisnya atau ada yang main sebagian: admin yang memilih. */
  undecidedUp: boolean;
  undecidedDown: boolean;
  /** Peserta dari luar divisi: tidak ada di standings, tidak bisa naik/turun. */
  substitutes: number;
}

/** Matchday berjalan bila sudah ada sesinya, kalau tidak yang terakhir. */
export function divisionTable(
  league: League,
  events: readonly DbEvent[],
  divisionId: string
): DivisionTable | null {
  const i = league.divisions.findIndex((d) => d.id === divisionId);
  const event = events
    .filter((e) => e.divisionId === divisionId && e.stage != null)
    .sort((a, b) => b.stage! - a.stage!)[0];
  if (i < 0 || !event) return null;
  const division = league.divisions[i]!;
  const stage = event.stage!;
  const running = stage === league.currentStage;
  // Anggota bisa sudah berubah sejak Matchday lama: tampilkan semua pesertanya.
  const memberIds = running ? division.memberIds : event.playerIds;
  const { boundaries } = planDivisionMoves(
    running ? divisionResults(league, [event]) : []
  );
  return {
    stage,
    event,
    standings: rankDivision(divisionResult({ ...division, memberIds }, event)),
    up: running && i > 0 ? league.divisions[i - 1]!.swapDown : 0,
    down: running && i < league.divisions.length - 1 ? division.swapDown : 0,
    undecidedUp: !!boundaries[i - 1]?.openUp.length,
    undecidedDown: !!boundaries[i]?.openDown.length,
    substitutes: event.playerIds.filter((id) => !memberIds.includes(id)).length,
  };
}

/** Siapa yang ada di posisi naik/turun; teks = admin yang memilih. Kosong bila pemainnya kurang. */
export function expectedMoves(
  league: League,
  event: DbEvent,
  nameOf: (id: string) => string
): { up: string[] | string; down: string[] | string } {
  const t = event.divisionId && divisionTable(league, [event], event.divisionId);
  if (!t || t.up + t.down > t.standings.length) return { up: [], down: [] };
  const names = t.standings.map((s) => nameOf(s.playerId));
  const open = (n: number) => `${n} ${n === 1 ? "player" : "players"}, admin decides`;
  return {
    up: t.undecidedUp ? open(t.up) : names.slice(0, t.up),
    down: t.undecidedDown ? open(t.down) : names.slice(names.length - t.down),
  };
}

/** Poin mentah dari semua sesi divisi itu, termasuk pemain yang sudah pindah. */
export function divisionPoints(
  events: readonly DbEvent[],
  divisionId: string
): Standing[] {
  return computeStandings(
    events.filter((e) => e.divisionId === divisionId).flatMap(eventResultsById),
    { compensate: false }
  );
}

export interface MatchdayMoves {
  stage: number;
  moves: LeagueMove[];
}

/** Riwayat per Matchday, terbaru dulu; divisionId = yang masuk atau keluar. */
export function groupMoves(
  moves: readonly LeagueMove[],
  divisionId?: string
): MatchdayMoves[] {
  const mine = moves.filter(
    (m) => !divisionId || m.fromId === divisionId || m.toId === divisionId
  );
  return [...new Set(mine.map((m) => m.stage))]
    .sort((a, b) => b - a)
    .map((stage) => ({ stage, moves: mine.filter((m) => m.stage === stage) }));
}
