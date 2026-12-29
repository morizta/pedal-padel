import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { CourtPreview, courtSlots } from "./court";

const round = (index: number, ...m: [string, string, string, string][]) => ({
  index,
  resting: [],
  matches: m.map(([a, b, c, d], i) => ({
    court: i + 1,
    teamA: [a, b] as const,
    teamB: [c, d] as const,
  })),
});
const base = { status: "live" as const, capacity: null, rounds: [], scores: {}, players: ["a", "b", "c", "d", "e"], playerIds: ["1", "2", "3", "4", "5"], inactiveIds: [] };
const r1 = round(0, ["a", "b", "c", "d"]);
const r2 = round(1, ["a", "c", "b", "e"]);

it("ronde pertama yang belum lengkap; semua lengkap → ronde terakhir", () => {
  const s = { a: 10, b: 14 };
  const names = (scores: object) =>
    courtSlots({ ...base, rounds: [r1, r2], scores: scores as never })[0]!.names;
  expect(names({})).toEqual(["a", "b", "c", "d"]);
  expect(names({ "0-1": s })).toEqual(["a", "c", "b", "e"]);
  expect(names({ "0-1": s, "1-1": s })).toEqual(["a", "c", "b", "e"]);
});

it("tanpa ronde: pemain aktif dibagi berempat, juga sesi lama tanpa ID", () => {
  expect(courtSlots({ ...base, inactiveIds: ["2"] })).toEqual([
    { court: 1, names: ["a", "c", "d", "e"] },
  ]);
  expect(courtSlots({ ...base, playerIds: [] }).map((c) => c.names)).toEqual([
    ["a", "b", "c", "d"],
    ["e", null, null, null],
  ]);
  expect(courtSlots({ ...base, players: [], playerIds: [] })).toEqual([]);
});

it("rencana: slot kosong sebanyak sisa tempatnya", () => {
  const plan = { ...base, status: "planned" as const };
  expect(courtSlots({ ...plan, capacity: 8 }).map((c) => c.names)).toEqual([
    ["a", "b", "c", "d"],
    ["e", null, null, null],
  ]);
  expect(courtSlots({ ...plan, capacity: 6 })[1]!.names).toEqual(["e", null]);
});

it("slot kosong menjadi tombol hanya bila bisa Join", () => {
  const courts = [{ court: 1, names: ["Ani", null, null, null] }];
  const html = (p: object) => renderToStaticMarkup(<CourtPreview courts={courts} {...p} />);
  expect(html({ onJoin: () => {} }).match(/<button/g)).toHaveLength(3);
  expect(html({})).not.toContain("<button");
  expect(html({})).toContain("Court 1: Ani, 3 open");
});

it("lebih dari 4 lapangan diringkas; saya tampil sebagai You; ada teks baca-layar", () => {
  const courts = Array.from({ length: 6 }, (_, i) => ({ court: i + 1, names: ["Ani", "Budi", "Cici", null] }));
  const html = renderToStaticMarkup(<CourtPreview courts={courts} me="Budi" />);
  expect(html.match(/<svg/g)).toHaveLength(4);
  expect(html).toContain("+2 courts");
  expect(html).toContain("Court 1: Ani, You, Cici");
});
