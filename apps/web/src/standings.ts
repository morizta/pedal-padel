import type { Standing } from "@pedal/engine";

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
