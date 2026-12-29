import { describe, it, expect } from "vitest";
import type { DivisionPlan } from "@pedal/engine";
import type { DbEvent, League } from "./db";
import { divisionResults, initialPicks, movesFrom, reviewProblem, stageKey, stageReady, swapOrder, tierLabel } from "./stage";

const league = {
  currentStage: 2,
  divisions: [
    { id: "U", name: "Liga 1", level: 1, swapDown: 1, memberIds: ["a", "b"] },
    { id: "L", name: "Liga 2", level: 2, swapDown: 3, memberIds: ["c", "d"] },
  ],
} as League;

const event = (divisionId: string, patch: Partial<DbEvent> = {}) =>
  ({
    id: "e" + divisionId,
    divisionId,
    stage: 2,
    status: "finished",
    format: "americano",
    standingsSort: "wins",
    compensate: true,
    players: ["A", "B", "X", "Y"],
    playerIds: ["a", "b", "x", "y"],
    inactiveIds: [],
    rounds: [
      { index: 0, resting: [], matches: [{ court: 1, teamA: ["A", "X"], teamB: ["B", "Y"] }] },
    ],
    scores: { "0-1": { a: 10, b: 4 } },
    ...patch,
  }) as DbEvent;
const events = [event("U"), event("L"), event("U", { id: "lama", stage: 1 })];

describe("stageReady", () => {
  it("butuh dua divisi dan semua event putaran ini selesai", () => {
    expect(stageReady(league, events)).toBe(true);
    expect(stageReady(league, [events[0]!, event("L", { status: "live" })])).toBe(false);
    expect(stageReady(league, [events[0]!, event("L", { stage: 1 })])).toBe(false);
    expect(stageReady({ ...league, divisions: league.divisions.slice(0, 1) }, events)).toBe(false);
  });
});

describe("divisionResults", () => {
  it("memakai hasil ber-ID dan pengaturan event putaran ini", () => {
    const [u] = divisionResults(league, events);
    expect(u).toMatchObject({ id: "U", swapDown: 1, members: ["a", "b"], sortBy: "wins", compensate: true });
    expect(u!.results).toHaveLength(1);
    expect(u!.results[0]!.match.teamA).toEqual(["a", "x"]);
  });
  it("menandai yang main sebagian", () => {
    const rounds = [
      event("U").rounds[0]!,
      { index: 1, resting: [], matches: [{ court: 1, teamA: ["B", "X"], teamB: ["Y", "Z"] }] },
    ] as DbEvent["rounds"];
    const swapped = event("U", {
      players: ["A", "B", "X", "Y", "Z"], playerIds: ["a", "b", "x", "y", "z"], inactiveIds: ["a"],
      rounds, scores: { "0-1": { a: 10, b: 4 }, "1-1": { a: 10, b: 4 } },
    });
    const [u, l] = divisionResults(league, [swapped, events[1]!]);
    expect(u!.partial).toEqual(["a", "z"]);
    expect(l!.partial).toEqual([]);
  });
  it("format tim tanpa kompensasi, seperti klasemen yang tampil", () => {
    const [u] = divisionResults(league, [event("U", { format: "team_americano" }), events[1]!]);
    expect(u!.compensate).toBe(false);
  });
});

describe("stageKey", () => {
  it("berubah bila skor, anggota, atau jumlah naik/turun berubah", () => {
    const key = stageKey(league, events);
    expect(stageKey(league, [...events].reverse())).toBe(key);
    expect(stageKey(league, [event("U", { scores: { "0-1": { a: 4, b: 10 } } }), events[1]!])).not.toBe(key);
    expect(stageKey(league, [event("U", { inactiveIds: ["a"] }), events[1]!])).not.toBe(key);
    const [u, l] = league.divisions;
    expect(stageKey({ ...league, divisions: [{ ...u!, swapDown: 2 }, l!] }, events)).not.toBe(key);
    expect(stageKey({ ...league, divisions: [{ ...u!, memberIds: ["a"] }, l!] }, events)).not.toBe(key);
  });
  it("tidak terpengaruh event putaran lain", () => {
    expect(stageKey(league, events.slice(0, 2))).toBe(stageKey(league, events));
  });
});

describe("reviewProblem & movesFrom", () => {
  const plan: DivisionPlan = {
    boundaries: [
      { upperId: "U", lowerId: "M", swap: 1, down: ["a"], up: ["c"], openDown: [], openUp: ["c", "d"] },
      { upperId: "M", lowerId: "L", swap: 1, down: ["d"], up: ["e"], openDown: ["c", "d"], openUp: [] },
    ],
    shortDivisionIds: [],
  };
  const picks = plan.boundaries.map((b) => ({ down: b.down, up: b.up }));

  it("pemain yang seri tidak dipilihkan sistem", () => {
    expect(initialPicks(plan)).toEqual([
      { down: ["a"], up: [] },
      { down: [], up: ["e"] },
    ]);
  });
  it("usulan lengkap bisa dikonfirmasi", () => {
    expect(reviewProblem(plan, picks)).toBeNull();
    expect(movesFrom(plan, picks)).toEqual([
      { playerId: "a", toDivisionId: "M" },
      { playerId: "c", toDivisionId: "U" },
      { playerId: "d", toDivisionId: "L" },
      { playerId: "e", toDivisionId: "M" },
    ]);
  });
  it("menolak jumlah kurang", () => {
    expect(reviewProblem(plan, [{ down: ["a"], up: [] }, picks[1]!])).toMatch(/Pick 1/);
  });
  it("menolak pemain yang naik sekaligus turun", () => {
    expect(reviewProblem(plan, [picks[0]!, { down: ["c"], up: ["e"] }])).toMatch(/both up and down/);
  });
  it("menolak divisi yang pemainnya kurang", () => {
    expect(reviewProblem({ ...plan, shortDivisionIds: ["M"] }, picks)).toMatch(/Not enough/);
  });
});

describe("urutan divisi", () => {
  const ds = [
    { id: "A", name: "A", level: 1, swapDown: 1, memberIds: ["x"] },
    { id: "B", name: "B", level: 2, swapDown: 3, memberIds: [] },
    { id: "C", name: "C", level: 5, swapDown: 2, memberIds: [] },
  ];
  it("label mengikuti posisi, bukan nama", () => {
    expect(ds.map((_, i) => tierLabel(i, 3))).toEqual(["Upper", "Middle", "Lower"]);
    expect(tierLabel(0, 1)).toBe("Upper");
  });
  it("menukar level; jumlah naik/turun tetap milik batasnya", () => {
    expect(swapOrder(ds, 1)).toEqual([
      { id: "B", name: "B", level: 5, swapDown: 2 },
      { id: "C", name: "C", level: 2, swapDown: 3 },
    ]);
  });
});
