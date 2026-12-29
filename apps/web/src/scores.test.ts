import { describe, expect, it } from "vitest";
import type { Round } from "@pedal/engine";
import type { ScoringConfig } from "./session";
import {
  ackScores,
  carryOver,
  enterScore,
  firstOpenRound,
  isScored,
  scorePatch,
  scoreProblem,
  setScore,
  unscoredCount,
  viewScores,
  type ScoreDraft,
} from "./scores";

const p24: ScoringConfig = { type: "point", points: 24 };
const free: ScoringConfig = { type: "point", points: 0 };
const first5: ScoringConfig = { type: "normal", mode: "first", target: 5 };
const total5: ScoringConfig = { type: "normal", mode: "total", target: 5 };

describe("enterScore & scoreProblem", () => {
  it("total tetap: sisi lain terisi sendiri", () => {
    expect(enterScore(p24, {}, "a", 15)).toEqual({ a: 15, b: 9 });
    expect(enterScore(total5, {}, "b", 2)).toEqual({ a: 3, b: 2 });
    expect(scoreProblem(p24, { a: 15, b: 9 })).toBeNull();
    expect(scoreProblem(p24, { a: 15, b: 8 })).not.toBeNull();
  });

  it("first to: tepat satu sisi mencapai target", () => {
    expect(enterScore(first5, {}, "a", 3)).toEqual({ a: 3, b: 5 });
    const won = enterScore(first5, {}, "a", 5);
    expect(won).toEqual({ a: 5 });
    expect(scoreProblem(first5, won)).not.toBeNull();
    const done = enterScore(first5, won, "b", 4);
    expect(done).toEqual({ a: 5, b: 4 });
    expect(scoreProblem(first5, done)).toBeNull();
    expect(enterScore(first5, done, "b", 5)).toEqual({ b: 5 });
    expect(scoreProblem(first5, { a: 5, b: 5 })).not.toBeNull();
    expect(scoreProblem(first5, { a: 3, b: 2 })).not.toBeNull();
  });

  it("first to: skor lama 5-5 bisa dibetulkan", () => {
    expect(enterScore(first5, { a: 5, b: 5 }, "b", 2)).toEqual({ a: 5, b: 2 });
  });

  it("bebas: kedua sisi harus diisi", () => {
    const one = enterScore(free, {}, "a", 21);
    expect(one).toEqual({ a: 21 });
    expect(scoreProblem(free, one)).not.toBeNull();
    expect(scoreProblem(free, enterScore(free, one, "b", 0))).toBeNull();
    expect(scoreProblem(free, { a: 0, b: 0 })).not.toBeNull();
  });
});

describe("draf skor", () => {
  const start: ScoreDraft = {
    remote: { "0-1": { a: 15, b: 9 }, "0-2": { a: 1, b: 23 } },
    dirty: {},
  };

  it("menampilkan perubahan lokal di atas skor server", () => {
    const d = setScore(setScore(start, "0-1", null), "1-1", { a: 10, b: 14 });
    expect(viewScores(d)).toEqual({
      "0-2": { a: 1, b: 23 },
      "1-1": { a: 10, b: 14 },
    });
    expect(viewScores(start)).toEqual(start.remote);
  });

  it("ack memunculkan skor pencatat lain", () => {
    const d = setScore(start, "1-1", { a: 10, b: 14 });
    const remote = {
      ...start.remote,
      "1-1": { a: 10, b: 14 },
      "1-2": { a: 20, b: 4 },
    };
    expect(ackScores(d, d.dirty, remote)).toEqual({ remote, dirty: {} });
  });

  it("yang diubah lagi setelah dikirim tidak tertimpa", () => {
    const sent = setScore(start, "1-1", { a: 10, b: 14 });
    const later = setScore(sent, "1-1", { a: 11, b: 13 });
    const acked = ackScores(later, sent.dirty, { "1-1": { a: 10, b: 14 } });
    expect(viewScores(acked)["1-1"]).toEqual({ a: 11, b: 13 });
    expect(Object.keys(acked.dirty)).toEqual(["1-1"]);
  });
});

describe("ronde", () => {
  const rounds: Round[] = [0, 1, 2].map((index) => ({
    index,
    resting: [],
    matches: [1, 2].map((court) => ({
      court,
      teamA: ["A", "B"] as const,
      teamB: ["C", "D"] as const,
    })),
  }));
  const full = (i: number) => ({
    [`${i}-1`]: { a: 1, b: 2 },
    [`${i}-2`]: { a: 1, b: 2 },
  });

  it("membuka ronde pertama yang belum lengkap", () => {
    expect(firstOpenRound(rounds, {})).toBe(0);
    expect(firstOpenRound(rounds, { ...full(0), "1-1": { a: 1, b: 2 } })).toBe(1);
    expect(firstOpenRound(rounds, { ...full(0), ...full(1), ...full(2) })).toBe(2);
    expect(firstOpenRound([], {})).toBe(0);
  });

  it("0-0 dihitung belum ada skor", () => {
    expect(isScored({ "0-1": { a: 0, b: 0 } }, "0-1")).toBe(false);
    expect(unscoredCount(rounds, { ...full(0), "1-1": { a: 0, b: 0 } })).toBe(4);
  });
});

describe("scorePatch", () => {
  it("setiap kunci yang disentuh ikut dibuang dulu di server", () => {
    // Ronde dihapus lalu dibuat lagi memakai kunci yang sama: skor lama harus hilang.
    expect(scorePatch({ "2-1": { a: 15, b: 9 }, "1-1": null })).toEqual({
      changed: { "2-1": { a: 15, b: 9 } },
      removed: ["2-1", "1-1"],
    });
  });
});

describe("carryOver", () => {
  const r = (index: number, a: string, b: string): Round => ({
    index,
    resting: [],
    matches: [{ court: 1, teamA: [a, b], teamB: ["C", "D"] }],
  });
  const dirty = { "0-1": { a: 15, b: 9 }, "1-1": { a: 10, b: 14 }, "2-1": null };

  it("mempertahankan skor yang rondenya sama persis", () => {
    const before = [r(0, "A", "B"), r(1, "A", "B"), r(2, "A", "B")];
    const now = [r(0, "A", "B"), r(1, "X", "B")];
    expect(carryOver(dirty, before, now)).toEqual({
      dirty: { "0-1": { a: 15, b: 9 } },
      lost: ["Round 2, court 1 (10-14)"],
    });
  });

  it("urutan properti dari server tidak dianggap beda", () => {
    const now = [
      { resting: [], matches: [{ teamB: ["C", "D"], teamA: ["A", "B"], court: 1 }], index: 0 },
    ] as unknown as Round[];
    expect(carryOver({ "0-1": { a: 1, b: 2 } }, [r(0, "A", "B")], now).lost).toEqual([]);
  });
});
