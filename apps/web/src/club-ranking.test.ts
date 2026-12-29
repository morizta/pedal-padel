import { expect, it } from "vitest";
import { monthStart, movement, clubPlace, playedAny, rankGroups, shareRows, type ClubRank } from "./club-ranking";

const row = (id: string, over: Partial<ClubRank> = {}): ClubRank => ({
  id, name: id, divisionId: null, rank: 1, prevRank: null,
  points: 0, diff: 0, played: 1, wins: 0, losses: 0, ties: 0, ...over,
});
const divisions = [{ id: "u", name: "Upper" }, { id: "l", name: "Lower" }];

it("awal bulan menurut jam HP", () => {
  for (const d of [new Date(2026, 11, 1, 0, 0), new Date(2026, 11, 31, 23, 59)])
    expect(new Date(monthStart(d.getTime())).getTime()).toBe(new Date(2026, 11, 1).getTime());
});

it("tanpa divisi: satu grup tanpa nama", () =>
  expect(rankGroups([row("a"), row("b")], [])).toEqual([{ name: null, rows: [row("a"), row("b")] }]));

it("divisi menurut level, yang kosong tetap tampil, sisanya di No division", () => {
  const groups = rankGroups([row("x"), row("a", { divisionId: "l" })], divisions);
  expect(groups.map((g) => [g.name, g.rows.map((r) => r.id)])).toEqual([
    ["Upper", []], ["Lower", ["a"]], ["No division", ["x"]],
  ]);
  expect(rankGroups([], divisions).map((g) => g.name)).toEqual(["Upper", "Lower"]);
});

it("posisiku: nomor dan divisi; belum main berarti belum punya posisi", () => {
  expect(clubPlace([row("me", { rank: 3, divisionId: "l" })], "me", divisions)).toEqual({ rank: 3, division: "Lower" });
  expect(clubPlace([row("me", { rank: 2 })], "me", [])).toEqual({ rank: 2, division: null });
  expect(clubPlace([row("me", { played: 0 })], "me", [])).toBeNull();
  expect(clubPlace([row("a")], "me", [])).toBeNull();
  expect(clubPlace([row("a")], null, [])).toBeNull();
});

it("naik positif, turun negatif, pemain baru tidak bergerak", () => {
  expect(movement(row("a", { rank: 1, prevRank: 3 }))).toBe(2);
  expect(movement(row("a", { rank: 4, prevRank: 3 }))).toBe(-1);
  expect(movement(row("a"))).toBe(0);
});

it("bulan tanpa match: anggota divisi bernilai 0 tidak dihitung", () => {
  expect(playedAny([row("a", { played: 0 })])).toBe(false);
  expect(playedAny([row("a")])).toBe(true);
});

it("gambar: yang belum main tidak ikut, seri tetap bernomor sama", () => {
  const got = shareRows([row("a"), row("b"), row("z", { played: 0 })]);
  expect(got.map((r) => [r.name, r.rank])).toEqual([["a", 1], ["b", 1]]);
});
