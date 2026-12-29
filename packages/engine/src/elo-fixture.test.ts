/** Contoh yang sama dipakai tes SQL global_ranking(): rumus database = rumus ini. */
import { expect, it } from "vitest";
import fixture from "../../../supabase/tests/ranking-fixture.json";
import { DEFAULT_RATING, rateMatch } from "./elo.js";
import type { RatedPlayer } from "./types.js";

it("contoh ranking bersama mengikuti rumus rating", () => {
  const players: Record<string, RatedPlayer> = {};
  for (const id of Object.keys(fixture.ratings))
    players[id] = { id, rating: DEFAULT_RATING, matchesPlayed: 0 };
  for (const [a1, a2, b1, b2, scoreA, scoreB] of fixture.matches as number[][]) {
    const teams = { teamA: [`${a1}`, `${a2}`] as [string, string], teamB: [`${b1}`, `${b2}`] as [string, string] };
    const changes = rateMatch({ match: { court: 1, ...teams }, scoreA: scoreA!, scoreB: scoreB! }, players);
    for (const [id, c] of Object.entries(changes)) {
      players[id]!.rating = c.after;
      players[id]!.matchesPlayed += 1;
    }
  }
  expect(Math.max(...Object.values(players).map((p) => p.matchesPlayed))).toBeGreaterThan(20); // K berganti
  for (const [id, rating] of Object.entries(fixture.ratings))
    expect(players[id]!.rating).toBeCloseTo(rating, 6);
});
