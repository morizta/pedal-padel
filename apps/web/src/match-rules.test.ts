import { describe, expect, it } from "vitest";
import type { DbEvent } from "./db";
import { DEFAULT_RULES, formatProblem, initialSettings, startProblem } from "./match-rules";

const g = (s: string) => [...s].map((c) => ({ gender: c === "m" ? "male" : c === "f" ? "female" : null } as const));
const ev = (createdAt: number, stage: number | null, courts: number) =>
  ({ createdAt, stage, courts, format: "mexicano", scoring: { type: "point", points: 16 },
     standingsSort: "wins", tiebreak: "skip", compensate: false, randomizeStart: false }) as unknown as DbEvent;

describe("initialSettings", () => {
  it("mengikuti sesi terbaru yang bukan Matchday", () => {
    const s = initialSettings([ev(1, null, 1), ev(3, 2, 4), ev(2, null, 3)]);
    expect(s).toEqual({ format: "mexicano", scoring: { type: "point", points: 16 }, standingsSort: "wins",
      tiebreak: "skip", compensate: false, courts: 3, randomize: false });
  });
  it("belum ada sesi → bawaan", () => {
    expect(initialSettings([ev(1, 1, 4)])).toEqual({ ...DEFAULT_RULES, courts: 1, randomize: true });
  });
});

describe("formatProblem", () => {
  it.each([
    ["americano", "mmm", /at least 4/],
    ["team_americano", "mmmmm", /even/],
    ["mix_americano", "mmff?", /gender/],
    ["mixicano", "mmmmf", /2 men and 2 women/],
  ] as const)("%s dengan %s ditolak", (f, who, msg) => expect(formatProblem(f, g(who))).toMatch(msg));
  it("cocok → null", () => {
    expect(formatProblem("americano", g("????"))).toBeNull();
    expect(formatProblem("team_mexicano", g("??????"))).toBeNull();
    expect(formatProblem("mixicano", g("mmfff"))).toBeNull();
  });
});

describe("startProblem", () => {
  const ok = {
    players: ["A", "B", "C", "D"].map((name) => ({ playerId: name, name, gender: null })),
    format: "americano" as const, teamsReady: true, startMode: "now" as const, startAt: "",
  };
  it("beres → null", () => expect(startProblem(ok)).toBeNull());
  it("nama kembar", () =>
    expect(startProblem({ ...ok, players: [...ok.players, { playerId: "x", name: " a", gender: null }] })).toMatch(/named "a"/i));
  it("jadwal tanpa tanggal", () => {
    expect(startProblem({ ...ok, startMode: "schedule" })).toBe("Pick a start date first.");
    expect(startProblem({ ...ok, startMode: "schedule", startAt: "2027-01-01T10:00" })).toBeNull();
  });
  it("pasangan belum lengkap", () =>
    expect(startProblem({ ...ok, format: "team_americano", teamsReady: false })).toMatch(/Pair/));
});
