import { describe, expect, it } from "vitest";
import type { ClubRank } from "./club-ranking";
import type { DbEvent, LeagueMove } from "./db";
import type { ResultRow } from "./session-result";
import { clubCard, globalCard, movesCard, sessionCards, shareText } from "./share-data";

const row = (rank: number, name: string, more: Partial<ResultRow> = {}): ResultRow => ({
  key: name, name, players: name.split(" & "), rank, played: 3,
  wins: 2, losses: 1, ties: 0, diff: 5, plusM: 0, points: 60 - rank, ...more,
});
const event = {
  name: "Friday Night", status: "finished", place: "Padel Hub", startAt: new Date(2026, 11, 30).getTime(), createdAt: 0,
} as DbEvent;
const rows = [row(1, "Andi"), row(2, "Budi"), row(3, "Cici"), row(4, "Dedi"), row(5, "Eka", { played: 0 })];
const base = { event, club: "Senayan Club", rows, me: null, avatars: { Andi: "a.jpg" } };

describe("sessionCards", () => {
  it("menulis club, tempat, dan tanggal; yang kosong dilewati", () => {
    expect(sessionCards(base)[0]).toMatchObject({
      kind: "podium", title: "Friday Night", lines: ["Senayan Club", "Padel Hub", "30 Dec 2026"],
    });
    const plain = sessionCards({ ...base, club: null, event: { ...event, place: null } });
    expect(plain[0]!.lines).toEqual(["30 Dec 2026"]);
  });
  it("podium lalu ranking tanpa yang belum main", () => {
    const cards = sessionCards(base);
    expect(cards.map((c) => c.kind)).toEqual(["podium", "table"]);
    expect(cards[1]).toMatchObject({ rows: [
      { rank: 1, name: "Andi", photo: "a.jpg", value: "59 pts", note: "2-1-0" }, { name: "Budi" }, { name: "Cici" }, { name: "Dedi" },
    ] });
  });
  it("kartu saya hanya bila ikut main dan ada juaranya", () => {
    const me = { row: rows[1]!, of: 4, partner: "Andi" };
    expect(sessionCards({ ...base, me })[2]).toMatchObject({ kind: "me", name: "Budi", rank: 2, of: 4, points: 58, record: "2-1-0", partner: "Andi" });
    const level = [row(1, "Andi"), row(1, "Budi")];
    expect(sessionCards({ ...base, rows: level, me: { ...me, row: level[0]! } }).map((c) => c.kind)).toEqual(["table"]);
  });
  it("belum selesai: hanya ranking, dengan keterangan So far", () => {
    const cards = sessionCards({ ...base, event: { ...event, status: "live" }, me: { row: rows[0]!, of: 4, partner: null } });
    expect(cards.map((c) => c.kind)).toEqual(["table"]);
    expect(cards[0]!.lines[0]).toBe("So far");
  });
  it("tanpa skor tidak ada yang bisa dibagikan", () => {
    expect(sessionCards({ ...base, rows: [row(1, "Andi", { played: 0 })] })).toEqual([]);
  });
});

it("clubCard: seri total tetap baris berbeda, yang belum main tidak ikut", () => {
  const r = (id: string, more: Partial<ClubRank> = {}): ClubRank => ({
    divisionId: null, rank: 1, prevRank: null, id, name: "Andi", points: 10, diff: 0, played: 1, wins: 1, losses: 0, ties: 0, ...more,
  });
  const card = clubCard("Senayan Club", ["Upper", "All time"], [r("a"), r("b"), r("c", { played: 0 })], { b: "b.jpg" });
  expect(card).toMatchObject({ kind: "table", title: "Senayan Club", lines: ["Upper", "All time"] });
  expect(card.kind === "table" && card.rows.map((x) => [x.key, x.rank, x.photo])).toEqual([["a", 1, undefined], ["b", 1, "b.jpg"]]);
});

it("globalCard memakai rating yang dibulatkan", () => {
  const card = globalCard([{ rank: 1, total: 1, id: "a", name: "Andi", rating: 1012.6, matches: 4, wins: 3, losses: 1, ties: 0 }], {});
  expect(card).toMatchObject({ kind: "table", title: "Global ranking", rows: [{ value: "1013", note: "3-1-0" }] });
});

it("movesCard memakai nama terbaru, atau salinannya bila pemainnya dihapus", () => {
  const m = (playerId: string | null, playerName: string, direction: "up" | "down"): LeagueMove => ({
    stage: 2, playerId, playerName, fromId: "1", toId: "2", fromName: "Lower", toName: "Upper", direction,
  });
  expect(movesCard("Senayan Club", 2, [m("a", "Lama", "up"), m(null, "Hapus", "down")], { a: "Baru" })).toMatchObject({
    kind: "moves", title: "Senayan Club", lines: ["Matchday 2"],
    up: [{ name: "Baru", to: "Upper" }], down: [{ name: "Hapus", to: "Upper" }],
  });
});

it("shareText berisi nama dan link", () =>
  expect(shareText("Friday Night", "https://x.test/session/1")).toBe("Friday Night\nhttps://x.test/session/1"));
