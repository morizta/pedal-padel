import { describe, expect, it } from "vitest";
import { FULL, lengthText, targetOf } from "./round-length";
import { scheduledRounds, type Format, type RoundContext } from "./session";

const ctx = (format: Format, n: number, courts: number): RoundContext => {
  const active = Array.from({ length: n }, (_, i) => `p${i}`);
  return {
    format, courts, active, subs: [],
    teams: format.startsWith("team") ? active.flatMap((p, i) => (i % 2 ? [] : [[p, active[i + 1]!] as const])) : [],
    genders: Object.fromEntries(active.map((p, i) => [p, i % 2 ? "female" : "male"])),
  };
};

describe("targetOf", () => {
  it("penuh = tanpa target", () => expect(targetOf(FULL)).toBeNull());
  it("menurut jumlah ronde", () => expect(targetOf({ ...FULL, by: "rounds", rounds: 5 })).toBe(5));
  it("menurut waktu: ronde yang tidak muat tidak dihitung", () => {
    expect(targetOf({ ...FULL, by: "time", minutes: 90, perRound: 12 })).toBe(7);
    expect(targetOf({ ...FULL, by: "time", minutes: 30, perRound: 60 })).toBe(1);
  });
});

describe("scheduledRounds", () => {
  it.each(["americano", "team_americano", "mix_americano"] as const)("%s: tepat sebanyak target, tanpa target = penuh", (f) => {
    const c = ctx(f, 8, 2);
    const full = scheduledRounds(c, null).length;
    for (const t of [1, full - 1, full, full + 2]) expect(scheduledRounds(c, t)).toHaveLength(t);
  });
});

describe("lengthText", () => {
  it("penuh", () =>
    expect(lengthText(ctx("americano", 8, 2), null)).toEqual({
      title: "7 rounds, 14 matches", note: "Everyone plays 7 matches. Everyone partners everyone once." }));
  it("satu pasangan tidak kebagian → tidak menjanjikan semua", () =>
    expect(lengthText(ctx("americano", 6, 1), null).note).toContain("Almost everyone partners everyone once."));
  it("lebih pendek", () =>
    expect(lengthText(ctx("americano", 10, 2), 6)).toEqual({
      title: "6 rounds, 12 matches", note: "Players get 4 to 5 matches each. Some players may not partner each other." }));
  it("lebih panjang", () =>
    expect(lengthText(ctx("americano", 8, 2), 9).note).toBe(
      "Everyone plays 9 matches. The full schedule is 7 rounds, so some pairs play together again."));
  it("tim dan campuran", () => {
    expect(lengthText(ctx("team_americano", 8, 2), null).note).toContain("Every team meets every other team once.");
    expect(lengthText(ctx("team_americano", 8, 2), 2).note).toContain("Some teams may not meet.");
    expect(lengthText(ctx("mix_americano", 8, 2), null).note).toContain("Every man partners every woman once.");
  });
  it("satu ronde satu match", () => expect(lengthText(ctx("americano", 5, 1), 1).title).toBe("1 round, 1 match"));
  it("format dinamis tidak punya jadwal penuh", () => {
    expect(lengthText(ctx("mexicano", 8, 2), null)).toEqual({
      title: "No limit", note: "Each round is made from the last results. Finish whenever you like." });
    expect(lengthText(ctx("mexicano", 8, 2), 5)).toEqual({
      title: "5 rounds, 10 matches", note: "Each round is made from the last results. You can still play more." });
  });
});
