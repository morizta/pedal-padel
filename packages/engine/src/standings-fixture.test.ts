/** Contoh yang sama dipakai tes SQL club_ranking(): urutan database = urutan di sini. */
import { expect, it } from "vitest";
import fixture from "../../../supabase/tests/club-ranking-fixture.json";
import { compareStandings, computeStandings } from "./standings.js";

it("contoh ranking club mengikuti rumus klasemen tanpa kompensasi", () => {
  const rows = computeStandings(
    (fixture.matches as number[][]).map(([a1, a2, b1, b2, scoreA, scoreB]) => ({
      match: { court: 1, teamA: [`${a1}`, `${a2}`] as [string, string], teamB: [`${b1}`, `${b2}`] as [string, string] },
      scoreA: scoreA!,
      scoreB: scoreB!,
    })),
    { compensate: false }
  );
  const cmp = compareStandings("points");
  // [nomor, poin, selisih, main, menang, kalah, seri]; seri total bernomor sama.
  const got = Object.fromEntries(
    rows.map((s) => [
      s.playerId,
      [1 + rows.filter((o) => cmp(o, s) < 0).length, s.points, s.gamesDiff, s.played, s.wins, s.losses, s.ties],
    ])
  );
  expect(got["7"]![0]).toBe(got["8"]![0]);
  expect(got).toEqual(fixture.standings);
});
