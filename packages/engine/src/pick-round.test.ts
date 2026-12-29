import { describe, expect, it } from "vitest";
import { generateAmericano } from "./americano";
import { pickRound } from "./pick-round";
import type { Round } from "./types";

const round = (a: string, b: string, resting = ""): Round => ({
  index: 0,
  matches: [
    { court: 1, teamA: [a[0]!, a[1]!], teamB: [b[0]!, b[1]!] },
  ],
  resting: [...resting],
});

describe("pickRound", () => {
  it("istirahat tetap merata saat ronde ditambah satu per satu", () => {
    const players = [..."ABCDE"];
    const history = generateAmericano(players, { courts: 1 });
    for (let i = 0; i < 5; i++) {
      const turned = [...players.slice(i), ...players.slice(0, i)];
      history.push(pickRound(generateAmericano(turned, { courts: 1 }), history));
      const rests = players.map(
        (p) => history.filter((r) => r.resting.includes(p)).length
      );
      expect(Math.max(...rests) - Math.min(...rests)).toBeLessThanOrEqual(1);
    }
  });

  it("mendahulukan kuartet yang belum bertemu", () => {
    const history = [round("AB", "CD", "EF"), round("AE", "BF", "CD")];
    const repeat = round("AC", "BD", "EF");
    const fresh = round("CE", "DF", "AB");
    const same = round("CD", "EF", "AB");
    // Istirahat ketiganya dibuat setara lewat history.
    expect(pickRound([repeat, fresh], [history[0]!])).toBe(fresh);
    expect(pickRound([same, fresh], history)).toBe(fresh);
  });

  it("4 pemain tetap bergiliran pasangan", () => {
    const history = [round("AB", "CD"), round("AC", "BD")];
    const next = round("AD", "BC");
    expect(pickRound([round("AB", "CD"), round("AC", "BD"), next], history)).toBe(next);
  });

  it("kuartet lebih menentukan daripada pasangan", () => {
    // 8 pemain 2 lapangan, tanpa istirahat.
    const two = (a: string, b: string, c: string, d: string): Round => ({
      index: 0,
      resting: [],
      matches: [...round(a, b).matches, { ...round(c, d).matches[0]!, court: 2 }],
    });
    const history = [two("AB", "CD", "EF", "GH")];
    const sameQuartet = two("AC", "BD", "EG", "FH");
    const samePairs = two("AB", "EF", "CD", "GH");
    expect(pickRound([sameQuartet, samePairs], history)).toBe(samePairs);
  });

  it("history kosong memakai kandidat pertama; tanpa kandidat = error", () => {
    const first = round("AB", "CD");
    expect(pickRound([first, round("AC", "BD")], [])).toBe(first);
    expect(() => pickRound([], [])).toThrow("No candidate rounds.");
  });
});
