import { describe, expect, it } from "vitest";
import type { DbEvent, League } from "./db";
import { DEFAULT_RULES, formatProblem, initialSettings, staleReason, startProblem } from "./match-rules";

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
  it("sesi khusus divisi ikut menjadi sumber", () =>
    expect(initialSettings([ev(1, null, 1), { ...ev(2, null, 3), divisionId: "d" }]).courts).toBe(3));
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

describe("staleReason", () => {
  const lg = (stage: number, members: string[], points = 24) =>
    ({ currentStage: stage, matchRules: { ...DEFAULT_RULES, scoring: { type: "point", points } },
       divisions: [{ id: "d", memberIds: members }] }) as unknown as League;
  const opened = lg(1, ["a", "b"]);
  it("tidak berubah (urutan anggota diabaikan) → null", () =>
    expect(staleReason(opened, lg(1, ["b", "a"]), "d")).toBeNull());
  it("putaran sudah dikonfirmasi atau divisi hilang", () => {
    expect(staleReason(opened, lg(2, ["a", "b"]), "d")).toMatch(/already confirmed/);
    expect(staleReason(opened, undefined, "d")).toMatch(/no longer exists/);
    expect(staleReason(opened, lg(1, ["a"]), "x")).toMatch(/no longer exists/);
  });
  it("anggota divisi berubah", () =>
    expect(staleReason(opened, lg(1, ["a", "c"]), "d")).toMatch(/players changed/));
  it("aturan berubah", () =>
    expect(staleReason(opened, lg(1, ["a", "b"], 16), "d")).toMatch(/rules changed/));
});
