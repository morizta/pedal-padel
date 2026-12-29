import { describe, expect, it } from "vitest";
import { playerMatch, playerStats, searchRanking, type Ranked, type ResultRow } from "./ranking";

const r = (name: string, rank: number): Ranked => ({
  rank, total: 4, id: name, name, rating: 1000, matches: 10, wins: 4, losses: 5, ties: 1,
});

it("mencari di semua pemain dengan peringkat asli", () => {
  const rows = [r("Andi", 1), r("Budi", 2), r("Citra", 3), r("Dodi", 4)];
  expect(searchRanking(rows, "ANDI")).toEqual([rows[0]]);
  expect(searchRanking(rows, " dodi ")).toEqual([rows[3]]);
  expect(searchRanking(rows, "zzz")).toEqual([]);
});

describe("playerMatch", () => {
  const p = (id: string) => ({ id, display_name: id.toUpperCase() });
  const row: ResultRow = {
    event_id: "e", round: 0, score_a: 15, score_b: 9,
    a1: p("a"), a2: p("b"), b1: p("c"), b2: p("d"),
    events: { name: "S", format: "americano", created_at: "2026-01-01T00:00:00Z" },
  };
  it("dari sisi masing-masing tim", () => {
    expect(playerMatch(row, "b")).toMatchObject({
      partner: "A", opponents: ["C", "D"], scoreFor: 15, scoreAgainst: 9, result: "win",
      eventId: "e", eventName: "S", date: Date.UTC(2026, 0, 1),
    });
    expect(playerMatch(row, "c")).toMatchObject({
      partner: "D", opponents: ["A", "B"], scoreFor: 9, scoreAgainst: 15, result: "loss",
    });
    expect(playerMatch({ ...row, score_b: 15 }, "c").result).toBe("tie");
  });
  it("pemain yang sudah dihapus tidak ditebak namanya", () =>
    expect(playerMatch({ ...row, a1: null, b2: null } as ResultRow, "b")).toMatchObject({
      partner: "Unknown player", opponents: ["C", "Unknown player"],
    }));
});

it("playerStats: dari ranking atau riwayat; belum dimuat = tidak tahu, bukan nol", () => {
  expect(playerStats(r("Andi", 1), undefined)).toEqual({ played: 10, wins: 4, winPct: 40 });
  // tamu tidak punya ranking
  expect(playerStats(null, [{ result: "win" }, { result: "tie" }, { result: "win" }])).toEqual({ played: 3, wins: 2, winPct: 67 });
  expect(playerStats(null, [])).toEqual({ played: 0, wins: 0, winPct: 0 });
  expect(playerStats(undefined, undefined)).toBeNull();
  expect(playerStats(null, undefined)).toBeNull();
});
