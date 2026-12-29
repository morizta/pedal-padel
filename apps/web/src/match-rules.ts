/** Aturan pertandingan: bawaan, isian awal, dan syarat mulai (teruji di match-rules.test.ts). */
import type { DbEvent, Gender, League } from "./db";
import { duplicateName } from "./players";
import { isMixFormat, isTeamFormat, type Format, type ScoringConfig } from "./session";
import type { RankMode, SortBy } from "./session-result";

export interface MatchRules {
  format: Format;
  scoring: ScoringConfig;
  standingsSort: SortBy;
  tiebreak: RankMode;
  compensate: boolean;
}

export const DEFAULT_RULES: MatchRules = {
  format: "americano",
  scoring: { type: "point", points: 24 },
  standingsSort: "points",
  tiebreak: "unique",
  compensate: true,
};

export type InitialSettings = MatchRules & { courts: number; randomize: boolean };

/** Isian awal = sesi non-Matchday terakhir (Matchday memakai aturan liga). */
export function initialSettings(events: readonly DbEvent[]): InitialSettings {
  const last = events
    .filter((e) => e.stage == null && e.status !== "planned" && e.status !== "cancelled")
    .sort((a, b) => b.createdAt - a.createdAt)[0];
  if (!last) return { ...DEFAULT_RULES, courts: 1, randomize: true };
  return {
    format: last.format,
    scoring: last.scoring,
    standingsSort: last.standingsSort,
    tiebreak: last.tiebreak,
    compensate: last.compensate,
    courts: last.courts,
    randomize: last.randomizeStart,
  };
}

/** Alasan format tidak bisa dipakai dengan pemain ini, atau null. */
export function formatProblem(
  format: Format,
  players: readonly { gender: Gender | null }[]
): string | null {
  if (players.length < 4) return "Pick at least 4 players.";
  if (isTeamFormat(format) && players.length % 2)
    return "Team formats need an even number of players.";
  if (isMixFormat(format)) {
    if (players.some((p) => !p.gender)) return "Set everyone's gender first.";
    const men = players.filter((p) => p.gender === "male").length;
    if (men < 2 || players.length - men < 2)
      return "Mix formats need at least 2 men and 2 women.";
  }
  return null;
}

/** Lapangan terbanyak yang bisa terisi; Mix butuh 2 pria dan 2 wanita per lapangan. */
export function courtLimit(
  format: Format,
  players: readonly { gender: Gender | null }[]
): number {
  const men = players.filter((p) => p.gender === "male").length;
  const women = players.filter((p) => p.gender === "female").length;
  return Math.max(
    1,
    isMixFormat(format)
      ? Math.floor(Math.min(men, women) / 2)
      : Math.floor(players.length / 4)
  );
}

/** Yang berubah di liga sejak layar mulai Matchday dibuka, atau null. */
export function staleReason(
  opened: League,
  now: League | undefined,
  divisionId: string
): string | null {
  const members = (l: League | undefined) =>
    l?.divisions.find((d) => d.id === divisionId)?.memberIds.slice().sort().join();
  if (members(now) === undefined) return "This division no longer exists.";
  if (now!.currentStage !== opened.currentStage)
    return "This matchday was already confirmed. Go back to the club to start the next one.";
  if (members(now) !== members(opened))
    return "This division's players changed. Check who's playing, then start again.";
  if (JSON.stringify(now!.matchRules) !== JSON.stringify(opened.matchRules))
    return "The club's rules changed. Check them, then start again.";
  return null;
}

/** Alasan sesi belum bisa dimulai, atau null. */
export function startProblem(input: {
  players: readonly { playerId: string; name: string; gender: Gender | null }[];
  format: Format;
  teamsReady: boolean;
}): string | null {
  const twin = duplicateName(input.players.map((p) => p.name));
  if (twin) return `Two players are named "${twin}". Rename one or leave one out.`;
  return (
    formatProblem(input.format, input.players) ??
    (isTeamFormat(input.format) && !input.teamsReady
      ? "Pair all players into teams first."
      : null)
  );
}
