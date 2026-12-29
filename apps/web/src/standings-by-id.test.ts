import { computeStandings, type MatchResult } from "@pedal/engine";
import { expect, it } from "vitest";
import { resolveNames } from "./standings-by-id";

const m = (a: string, b: string, c: string, d: string): MatchResult => ({
  match: { court: 1, teamA: [a, b], teamB: [c, d] },
  scoreA: 10,
  scoreB: 5,
});
const known = [
  { id: "1", name: "Budi" }, // nama lama dari sesi
  { id: "1", name: "Budi S" }, // nama sekarang
  { id: "2", name: "Cici" },
  { id: "3", name: "Dodi" },
  { id: "4", name: "Dodi" },
];

it("nama tunggal menjadi ID, nama milik dua ID tetap nama, ID tidak diubah", () => {
  const [r] = resolveNames([m("Budi", "cici", "Dodi", "4")], known);
  expect(r!.match.teamA).toEqual(["1", "2"]);
  expect(r!.match.teamB).toEqual(["Dodi", "4"]);
});

it("hasil sesi lama dan baru satu orang menjadi satu baris", () => {
  const s = computeStandings(
    resolveNames([m("Budi", "Cici", "x", "y"), m("1", "2", "x", "y")], known)
  );
  expect(s.filter((r) => r.playerId === "1")).toMatchObject([{ played: 2 }]);
  expect(s).toHaveLength(4);
});
