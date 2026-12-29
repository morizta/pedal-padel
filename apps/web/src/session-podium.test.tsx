import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { MatchdayMoves, SessionPodium } from "./session-podium";
import type { ResultRow } from "./session-result";

const row = (rank: number, name: string, more: Partial<ResultRow> = {}): ResultRow => ({
  key: name, name, players: name.split(" & "), rank, played: 3,
  wins: 2, losses: 1, ties: 0, diff: 5, plusM: 0, points: 60 - rank, ...more,
});
const html = (el: JSX.Element) => renderToStaticMarkup(el);
const text = (el: JSX.Element) => html(el).replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
const podiumOf = (rows: ResultRow[], more = {}) => (
  <SessionPodium rows={rows} me={null} avatars={{}} rise={false} {...more} />
);

describe("SessionPodium", () => {
  it("urutan DOM 1, 2, 3 supaya pembaca layar mendengar juara lebih dulu", () => {
    const t = text(podiumOf([row(1, "Andi"), row(2, "Budi"), row(3, "Cici"), row(4, "Dedi")]));
    expect(t.indexOf("Andi")).toBeLessThan(t.indexOf("Budi"));
    expect(t.indexOf("Budi")).toBeLessThan(t.indexOf("Cici"));
    expect(t).not.toContain("Dedi");
  });
  it("yang seri berbagi satu anak tangga dengan nomor yang sama", () => {
    const h = html(podiumOf([row(1, "Andi"), row(1, "Budi"), row(3, "Cici")]));
    expect(h.match(/<li[^>]*data-rank/g)).toHaveLength(2);
    expect(h).toMatch(/data-rank="1".*Andi.*Budi.*data-rank="3".*Cici/s);
  });
  it("tim menulis dua nama", () => {
    const t = text(podiumOf([row(1, "Andi & Budi"), row(2, "Cici & Dedi")]));
    expect(t).toMatch(/Andi &amp; Budi/);
  });
  it("animasi hanya saat rise", () => {
    const rows = [row(1, "Andi"), row(2, "Budi")];
    expect(html(podiumOf(rows))).not.toContain("podium-rise");
    expect(html(podiumOf(rows, { rise: true }))).toContain("podium-rise");
  });
  it("tanpa juara: alasannya, bukan podium", () => {
    const none = podiumOf([row(1, "Andi", { played: 0 }), row(2, "Budi", { played: 0 })]);
    expect(text(none)).toContain("No scores were entered.");
    const level = podiumOf([row(1, "Andi"), row(1, "Budi")]);
    expect(text(level)).toContain("Everyone finished level.");
    expect(html(level)).not.toContain("data-rank");
  });
  it("hasil saya, dan jumlah tim di format tim", () => {
    const a = row(2, "Andi");
    expect(text(podiumOf([row(1, "Budi"), a], { me: { row: a, of: 8 } }))).toContain("You finished #2 of 8");
    const t = row(2, "Andi & Budi");
    expect(text(podiumOf([row(1, "Cici & Dedi"), t], { me: { row: t, of: 4 } }))).toContain("You finished #2 of 4 teams");
  });
});

describe("MatchdayMoves", () => {
  it("menyebut siapa yang naik dan turun, belum pasti sampai dikonfirmasi", () => {
    const t = text(<MatchdayMoves up={["Andi"]} down="2 players, admin decides" final={false} />);
    expect(t).toMatch(/Going up Andi/);
    expect(t).toMatch(/Going down 2 players, admin decides/);
    expect(t).toContain("Final once an admin confirms.");
  });
  it("sisi yang kosong tidak ditulis; tanpa keduanya tidak ada kartu", () => {
    const t = text(<MatchdayMoves up={["Andi"]} down={[]} final />);
    expect(t).not.toContain("Going down");
    expect(t).not.toContain("Final once");
    expect(html(<MatchdayMoves up={[]} down={[]} final />)).toBe("");
  });
});
