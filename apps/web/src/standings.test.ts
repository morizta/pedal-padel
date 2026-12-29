import { describe, it, expect } from "vitest";
import { groupByDivision } from "./standings";

const win = (a: string, b: string, scoreA: number, scoreB: number) => ({
  match: {
    court: 1,
    teamA: [a, "s1"] as [string, string],
    teamB: [b, "s2"] as [string, string],
  },
  scoreA,
  scoreB,
});
const divisions = [
  { name: "Liga 1", memberIds: ["a", "b", "baru"] },
  { name: "Liga 2", memberIds: ["c"] },
];

describe("groupByDivision", () => {
  // c (Liga 2) punya poin terbanyak; a main dua kali, b sekali.
  const results = [win("a", "b", 10, 8), win("a", "c", 5, 40)];
  const groups = groupByDivision(results, divisions);
  const ids = (i: number) => groups[i]!.standings.map((s) => s.playerId);

  it("Liga 2 tidak pernah tampil di atas Liga 1", () => {
    expect(groups.map((g) => g.name)).toEqual(["Liga 1", "Liga 2", "No division"]);
    expect(ids(1)).toEqual(["c"]);
  });
  it("anggota yang belum bermain tetap tampil dengan nol", () => {
    expect(ids(0)).toEqual(["a", "b", "baru"]);
    expect(groups[0]!.standings[2]!.points).toBe(0);
  });
  it("tanpa poin kompensasi", () => {
    expect(groups[0]!.standings.map((s) => s.adjustedPoints)).toEqual([15, 8, 0]);
  });
  it("No division hanya muncul bila ada isinya", () => {
    expect(ids(2).sort()).toEqual(["s1", "s2"]);
    expect(groupByDivision([], divisions)).toHaveLength(2);
  });
});
