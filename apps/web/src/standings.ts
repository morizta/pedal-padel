/** Klasemen total liga berdivisi (teruji di standings.test.ts). */
import {
  compareStandings,
  computeStandings,
  type MatchResult,
  type Standing,
} from "@pedal/engine";

export function zeroStanding(playerId: string): Standing {
  return {
    playerId,
    points: 0,
    compensation: 0,
    adjustedPoints: 0,
    gamesDiff: 0,
    wins: 0,
    losses: 0,
    ties: 0,
    played: 0,
    winRate: 0,
  };
}

/** Kelompokkan total poin mentah menurut divisi SAAT INI; sisanya "No division". */
export function groupByDivision(
  results: readonly MatchResult[],
  divisions: readonly { name: string; memberIds: string[] }[]
): { name: string; standings: Standing[] }[] {
  const byId = new Map(
    computeStandings(results, { compensate: false }).map((s) => [s.playerId, s])
  );
  const groups = divisions.map((d) => ({
    name: d.name,
    standings: d.memberIds
      .map((id) => byId.get(id) ?? zeroStanding(id))
      .sort(compareStandings("points")),
  }));
  const placed = new Set(divisions.flatMap((d) => d.memberIds));
  const rest = [...byId.values()].filter((s) => !placed.has(s.playerId));
  return rest.length
    ? [...groups, { name: "No division", standings: rest }]
    : groups;
}
