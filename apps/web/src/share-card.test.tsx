import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ShareCardView, visibleRows } from "./share-card";
import type { CardRow, ShareCard } from "./share-data";
import { waitForImages } from "./share-image";
import { initialsOf } from "./ui";
import index from "../index.html?raw";

const row = (rank: number, name = `Player ${rank}`, photo?: string): CardRow => ({
  key: `${rank}-${name}`, rank, name, photo, value: `${100 - rank} pts`, note: "2-1-0",
});
const card = (kind: "podium" | "table", rows: CardRow[]): ShareCard => ({ kind, title: "Friday Night", lines: ["30 Dec 2026"], rows });
const html = (c: ShareCard, from = 0) =>
  renderToStaticMarkup(<ShareCardView card={c} shape="square" look="navy" from={from} />);
const text = (h: string) => h.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");

describe("ShareCardView", () => {
  const many = card("table", Array.from({ length: 23 }, (_, i) => row(i + 1)));
  it("paling banyak 10 baris, mulai dari yang dipilih", () => {
    expect(visibleRows(many, 0).map((r) => r.rank)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    expect(visibleRows(many, 20).map((r) => r.rank)).toEqual([21, 22, 23]);
    expect(text(html(many, 10))).toMatch(/Player 11 .*Player 20 /);
    expect(text(html(many, 10))).not.toMatch(/Player 10 |Player 21 /);
  });
  it("angka posisi, bukan emoji medali", () => {
    const h = html(card("podium", [row(1, "Andi"), row(2, "Budi"), row(3, "Cici")]));
    expect(h).not.toMatch(/\p{Emoji_Presentation}/u);
    expect(text(h)).toMatch(/Andi.* 1 .*Budi.* 2 .*Cici.* 3 /);
  });
  it("banyak yang seri di podium diringkas", () => {
    const h = text(html(card("podium", [row(1, "Andi"), ...["B", "C", "D", "E", "F"].map((n) => row(2, n))])));
    expect(h).toContain("+3 more");
  });
  it("foto, atau inisial bila tidak ada", () => {
    expect(html(card("table", [row(1, "Andi", "data:x")]))).toContain('src="data:x"');
    expect(text(html(card("table", [row(1, "Andi Putra")])))).toContain("AP");
  });
  it("kartu saya dan promosi", () => {
    const me: ShareCard = { kind: "me", title: "Friday Night", lines: [], name: "Budi", rank: 2, of: 8, points: 58, record: "2-1-0", partner: "Andi" };
    expect(text(html(me))).toMatch(/#2 .*of 8.*Budi.*58.*2-1-0.*Andi/);
    const moves: ShareCard = { kind: "moves", title: "Club", lines: [], up: [{ name: "Andi", to: "Upper" }], down: [] };
    expect(text(html(moves))).toMatch(/Going up.*Andi.*Upper/);
    expect(text(html(moves))).not.toContain("Going down");
  });
});

it("inisial aman untuk emoji, satu huruf, dan pasangan", () => {
  expect(initialsOf("Andi Putra")).toBe("AP");
  expect(initialsOf("Andi & Budi")).toBe("AB");
  expect(initialsOf("🔥 Andi")).toBe("AN");
  expect(initialsOf("A")).toBe("A");
  expect(initialsOf("🔥")).toBe("🔥");
  expect(initialsOf("Andi")).toBe("AN");
});

it("hasil saya: nama pasangan yang panjang tidak memotong angka", () => {
  const h = html({ kind: "me", title: "T", lines: [], name: "Budi", rank: 2, of: 8, points: 158, record: "12-10-2", partner: "Muhammad Alexander Wirasatya Kusumawardhana" });
  const box = (label: string) => h.match(new RegExp(`<div style="([^"]*)"><div[^>]*>${label}<`))![1];
  expect(box("Points")).toContain("flex:none");
  expect(box("W-L-T")).toContain("flex:none");
  expect(box("Best partner")).not.toContain("flex:none");
});

it("gambar yang sudah gagal dimuat tidak ditunggu selamanya", async () => {
  const img = { complete: true, naturalWidth: 0, decode: () => Promise.reject(new Error()) };
  await waitForImages({ querySelectorAll: () => [img] } as unknown as HTMLElement);
}, 500);

it("font situs boleh dibaca html-to-image, supaya PNG memakai font yang sama", () => {
  const links = index.match(/<link[^>]*fonts\.googleapis\.com\/css2[^>]*>/g)!;
  expect(links.length).toBeGreaterThan(0);
  for (const l of links) expect(l).toContain('crossorigin="anonymous"');
});
