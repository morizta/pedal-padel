import { describe, it, expect } from "vitest";
import { planDivisionMoves, rankDivision, type DivisionResult } from "./divisions.js";
import type { MatchResult } from "./types.js";

/** a & b yang diuji; pasangannya ("ax", "bx") berperan sebagai pengganti. */
const duel = (a: string, b: string, scoreA: number, scoreB: number): MatchResult => ({
  match: { court: 1, teamA: [a, a + "x"], teamB: [b, b + "x"] },
  scoreA,
  scoreB,
});

const div = (
  id: string,
  members: string[],
  results: MatchResult[],
  swapDown = 1
): DivisionResult => ({
  id,
  swapDown,
  members,
  results,
  sortBy: "points",
  compensate: false,
});

const lower = div("L", ["y", "z"], [duel("y", "z", 18, 6)]);

describe("planDivisionMoves", () => {
  it("2 divisi: terbawah turun, teratas naik", () => {
    const plan = planDivisionMoves([
      div("U", ["a", "b"], [duel("a", "b", 20, 4)]),
      div("L", ["c", "d"], [duel("c", "d", 18, 6)]),
    ]);
    expect(plan).toEqual({
      boundaries: [
        { upperId: "U", lowerId: "L", swap: 1, down: ["b"], up: ["c"], tiedDown: [], tiedUp: [] },
      ],
      shortDivisionIds: [],
    });
  });

  it("3 divisi: tengah naik dan turun dari posisi awal", () => {
    const { boundaries } = planDivisionMoves([
      div("U", ["a", "b"], [duel("a", "b", 20, 4)]),
      div("M", ["c", "d"], [duel("c", "d", 20, 4)]),
      lower,
    ]);
    expect(boundaries.map((b) => [b.down, b.up])).toEqual([
      [["b"], ["c"]],
      [["d"], ["y"]],
    ]);
  });

  const tied = [duel("a", "b", 20, 4), duel("a", "c", 20, 4)];

  it("seri di garis batas ditandai", () => {
    const [b] = planDivisionMoves([div("U", ["a", "b", "c"], tied), lower]).boundaries;
    expect([...b!.tiedDown].sort()).toEqual(["b", "c"]);
    expect(b!.down).toHaveLength(1);
  });

  it("seri di garis batas atas ditandai untuk yang naik", () => {
    const [b] = planDivisionMoves([
      div("U", ["y", "z"], [duel("y", "z", 18, 6)]),
      div("L", ["a", "b", "c"], [duel("a", "c", 20, 4), duel("b", "c", 20, 4)]),
    ]).boundaries;
    expect([...b!.tiedUp].sort()).toEqual(["a", "b"]);
  });

  it("seri di luar garis batas tidak ditandai", () => {
    const [b] = planDivisionMoves([div("U", ["a", "b", "c"], tied, 2), lower]).boundaries;
    expect(b!.tiedDown).toEqual([]);
    expect([...b!.down].sort()).toEqual(["b", "c"]);
  });

  it("poin sama, selisih beda bukan seri", () => {
    const [b] = planDivisionMoves([
      div("U", ["a", "b", "c"], [duel("a", "b", 12, 10), duel("a", "c", 15, 10)]),
      lower,
    ]).boundaries;
    expect(b!.down).toEqual(["c"]);
    expect(b!.tiedDown).toEqual([]);
  });

  it("urutan wins memakai jumlah menang, bukan poin", () => {
    // b: 1 menang, 5 poin. a: 0 menang, 23 poin.
    const upper = div("U", ["a", "b"], [duel("a", "q", 23, 24), duel("b", "r", 5, 1)]);
    const downOf = (d: DivisionResult) => planDivisionMoves([d, lower]).boundaries[0]!.down;
    expect(downOf({ ...upper, sortBy: "wins" })).toEqual(["a"]);
    expect(downOf(upper)).toEqual(["b"]);
  });

  it("absen dan pengganti tidak pindah", () => {
    const [b] = planDivisionMoves([
      div("U", ["a", "b", "absen"], [duel("a", "b", 20, 4)]),
      lower,
    ]).boundaries;
    expect(b!.down).toEqual(["b"]);
    expect(b!.up).toEqual(["y"]);
  });

  it("pemain kurang", () => {
    const plan = planDivisionMoves([
      div("U", ["a", "b"], [duel("a", "b", 20, 4)]),
      div("M", ["c"], [duel("c", "q", 20, 4)]),
      lower,
    ]);
    expect(plan.shortDivisionIds).toEqual(["M"]);
  });

  it("swap 0", () => {
    const [b] = planDivisionMoves([div("U", ["a", "b", "c"], tied, 0), lower]).boundaries;
    expect(b).toMatchObject({ down: [], up: [], tiedDown: [], tiedUp: [] });
  });
});

describe("rankDivision", () => {
  it("urutannya sama dengan usulan naik/turun, tanpa pengganti dari luar", () => {
    const d = div("U", ["a", "b"], [duel("a", "b", 4, 20)]);
    const rows = rankDivision(d).map((s) => s.playerId);
    expect(rows).toEqual(["b", "a"]);
    expect(planDivisionMoves([d, lower]).boundaries[0]!.down).toEqual(["a"]);
  });
});
