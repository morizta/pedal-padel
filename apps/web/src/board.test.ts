import { describe, expect, it } from "vitest";
import { boardState } from "./board";
import type { DbEvent } from "./db";

const round = (index: number, ...m: [string, string, string, string][]) => ({
  index,
  matches: m.map(([a, b, c, d], i) => ({ court: i + 1, teamA: [a, b], teamB: [c, d] })),
  resting: index === 1 ? ["E"] : [],
});
const ev = (more: object = {}) =>
  ({
    format: "americano", players: ["A", "B", "C", "D", "E"], playerIds: ["1", "2", "3", "4", "5"],
    inactiveIds: [], teams: [], standingsSort: "points", tiebreak: "unique", compensate: false,
    rounds: [round(0, ["A", "B", "C", "D"]), round(1, ["A", "C", "B", "D"])], scores: {}, ...more,
  }) as unknown as DbEvent;

describe("boardState", () => {
  it("mulai di ronde 1 tanpa skor dan tanpa urutan", () => {
    expect(boardState(ev())).toEqual({
      round: 1, rounds: 2, resting: [], top: [],
      matches: [{ court: 1, a: "A & B", b: "C & D", score: null }],
    });
  });
  it("pindah ke ronde berikutnya setelah penuh", () => {
    const s = boardState(ev({ scores: { "0-1": { a: 11, b: 5 } } }));
    expect(s).toMatchObject({ round: 2, resting: ["E"], matches: [{ a: "A & C", score: null }] });
    expect(s.top.map((r) => [r.rank, r.name, r.points])).toEqual([
      [1, "A", 11], [2, "B", 11], [3, "C", 5], [4, "D", 5], // E belum main
    ]);
  });
  it("semua penuh: ronde terakhir beserta skornya", () => {
    const s = boardState(ev({ scores: { "0-1": { a: 11, b: 5 }, "1-1": { a: 9, b: 7 } } }));
    expect(s).toMatchObject({ round: 2, matches: [{ score: { a: 9, b: 7 } }] });
  });
  it("aturan urut dan seri sesi itu", () => {
    const scores = { "0-1": { a: 11, b: 5 } };
    expect(boardState(ev({ scores, tiebreak: "skip" })).top.map((r) => r.rank)).toEqual([1, 1, 3, 3]);
  });
  it("paling banyak lima", () => {
    const e = ev({
      players: [..."ABCDEFGH"], playerIds: [..."12345678"],
      rounds: [round(0, ["A", "B", "C", "D"], ["E", "F", "G", "H"])],
      scores: { "0-1": { a: 11, b: 5 }, "0-2": { a: 8, b: 3 } },
    });
    expect(boardState(e).top).toHaveLength(5);
  });
  it("tim, dan tanpa ronde", () => {
    const team = boardState(ev({
      format: "team_americano", players: ["A", "B", "C", "D"], playerIds: ["1", "2", "3", "4"],
      teams: [["A", "B"], ["C", "D"]], scores: { "0-1": { a: 11, b: 5 } },
    }));
    expect(team.top[0]).toMatchObject({ rank: 1, name: "A & B" });
    expect(boardState(ev({ rounds: [] }))).toEqual({
      round: 0, rounds: 0, matches: [], resting: [], top: [],
    });
  });
});
