import { describe, expect, it } from "vitest";
import type { DbEvent, League, LeagueMove } from "./db";
import { divisionPoints, divisionTable, expectedMoves, groupMoves, sessionKind, sessionLabel } from "./league-view";

const league = {
  currentStage: 2,
  divisions: [
    { id: "U", name: "Liga 1", level: 1, swapDown: 1, memberIds: ["a", "b"] },
    { id: "M", name: "Liga 2", level: 2, swapDown: 3, memberIds: ["c", "d"] },
    { id: "L", name: "Liga 3", level: 3, swapDown: 5, memberIds: [] },
  ],
} as unknown as League;
const ev = (divisionId: string | null, stage: number | null, patch: Partial<DbEvent> = {}) =>
  ({
    id: `${divisionId}${stage}`, divisionId, stage, status: "finished", format: "americano",
    standingsSort: "points", compensate: true,
    players: ["A", "B", "X", "Y"], playerIds: ["a", "b", "x", "y"], inactiveIds: [],
    rounds: [{ index: 0, resting: [], matches: [{ court: 1, teamA: ["A", "X"], teamB: ["B", "Y"] }] }],
    scores: { "0-1": { a: 10, b: 4 } }, ...patch,
  }) as DbEvent;

it("sessionKind & sessionLabel", () => {
  const t = (e: DbEvent, l = league) => [sessionKind(e), sessionLabel(e, l)];
  expect(t(ev("U", 2))).toEqual(["matchday", "Matchday 2 · Liga 1"]);
  expect(t(ev("U", null))).toEqual(["division", "Extra session · Liga 1"]);
  expect(t(ev(null, null))).toEqual(["mixed", "Everyone together"]);
  expect(t(ev(null, 1))).toEqual(["matchday", "Matchday 1"]); // divisi sudah dihapus
  expect(t(ev(null, null), { ...league, divisions: [] })).toEqual(["mixed", ""]);
});

describe("divisionTable", () => {
  it("Matchday berjalan didahulukan, dengan garis naik/turun; pengganti tidak ikut", () => {
    const t = divisionTable(league, [ev("U", 1), ev("U", 2, { status: "live" })], "U")!;
    expect(t).toMatchObject({ stage: 2, up: 0, down: 1, substitutes: 2 });
    expect(t.standings.map((s) => s.playerId)).toEqual(["a", "b"]);
  });
  it("divisi tengah punya dua garis, terbawah hanya naik", () => {
    expect(divisionTable(league, [ev("M", 2)], "M")).toMatchObject({ up: 1, down: 3 });
    expect(divisionTable(league, [ev("L", 2)], "L")).toMatchObject({ up: 3, down: 0 });
  });
  it("seri di garis = admin yang menentukan", () => {
    const tie = { scores: { "0-1": { a: 7, b: 7 } } };
    expect(divisionTable(league, [ev("U", 2)], "U")).toMatchObject({ undecidedUp: false, undecidedDown: false });
    expect(divisionTable(league, [ev("U", 2, tie)], "U")).toMatchObject({ undecidedUp: false, undecidedDown: true });
    const lower = { ...league, currentStage: 2, divisions: [league.divisions[0]!, { ...league.divisions[1]!, memberIds: ["a", "b"] }] } as League;
    expect(divisionTable(lower, [ev("M", 2, tie)], "M")).toMatchObject({ undecidedUp: true, undecidedDown: false });
  });
  it("belum mulai → Matchday terakhir, semua peserta, tanpa garis", () => {
    const t = divisionTable(league, [ev("U", null), ev("U", 1)], "U")!;
    expect(t).toMatchObject({ stage: 1, up: 0, down: 0, substitutes: 0 });
    expect(t.standings).toHaveLength(4);
  });
  it("belum pernah Matchday → null", () =>
    expect(divisionTable(league, [ev("U", null), ev("M", 2)], "U")).toBeNull());
});

describe("expectedMoves", () => {
  const nameOf = (id: string) => id.toUpperCase();
  it("menyebut nama, atau jumlahnya bila admin yang memilih", () => {
    expect(expectedMoves(league, ev("U", 2), nameOf)).toEqual({ up: [], down: ["B"] });
    const tie = ev("U", 2, { scores: { "0-1": { a: 7, b: 7 } } });
    expect(expectedMoves(league, tie, nameOf)).toEqual({ up: [], down: "1 player, admin decides" });
  });
  it("pemain kurang dari yang harus pindah: tidak menyebut siapa pun", () => {
    const mid = { ...league, divisions: [league.divisions[0]!, { ...league.divisions[1]!, memberIds: ["a", "b", "x"] }, league.divisions[2]!] } as League;
    expect(expectedMoves(mid, ev("M", 2), nameOf)).toEqual({ up: [], down: [] });
  });
});

it("divisionPoints: Matchday + sesi divisi itu saja, poin mentah", () => {
  const rows = divisionPoints([ev("U", 1), ev("U", null), ev("M", 1), ev(null, null)], "U");
  expect(rows.find((r) => r.playerId === "a")).toMatchObject({ points: 20, played: 2 });
  expect(rows.map((r) => r.playerId)).toContain("x"); // bukan anggota sekarang
});

it("groupMoves: terbaru dulu, filter divisi memuat yang masuk dan keluar", () => {
  const mv = (stage: number, fromId: string | null, toId: string) =>
    ({ stage, fromId, toId, playerName: `${stage}${toId}`, direction: "up" }) as LeagueMove;
  const all = [mv(1, "U", "M"), mv(3, "M", "U"), mv(1, "M", "U"), mv(1, "L", "M")];
  expect(groupMoves(all).map((g) => [g.stage, g.moves.length])).toEqual([[3, 1], [1, 3]]);
  expect(groupMoves(all, "U").map((g) => [g.stage, g.moves.length])).toEqual([[3, 1], [1, 2]]);
  expect(groupMoves(all, "L")).toHaveLength(1);
  expect(groupMoves([])).toEqual([]);
});
