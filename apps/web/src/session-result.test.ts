import { describe, expect, it } from "vitest";
import type { MatchResult, Pair } from "@pedal/engine";
import { myResult, podium, sessionResult, type RankMode } from "./session-result";
import type { Session, SessionConfig } from "./session";

const m = (a: Pair, b: Pair, scoreA: number, scoreB: number): MatchResult => ({
  match: { court: 1, teamA: a, teamB: b },
  scoreA,
  scoreB,
});
const session = (
  players: string[],
  results: MatchResult[],
  more: Partial<Pick<Session, "active" | "teams">> & { format?: SessionConfig["format"] } = {}
) => ({
  config: { format: more.format ?? "americano" } as SessionConfig,
  players,
  active: more.active ?? players,
  teams: more.teams ?? [],
  results,
});
const opts = (rankMode: RankMode = "skip", sortBy: "points" | "wins" = "points", compensate = false) => ({
  sortBy,
  rankMode,
  compensate,
});
const line = (rows: ReturnType<typeof sessionResult>) => rows.map((r) => `${r.rank} ${r.name} ${r.points}`);

const four = ["Andi", "Budi", "Cici", "Dedi"];
const one = [m(["Andi", "Budi"], ["Cici", "Dedi"], 15, 9)];

describe("sessionResult", () => {
  it("menomori seri sesuai rankMode", () => {
    const ranks = (r: RankMode) => sessionResult(session(four, one), opts(r)).map((x) => x.rank);
    expect(ranks("unique")).toEqual([1, 2, 3, 4]);
    expect(ranks("skip")).toEqual([1, 1, 3, 3]);
    expect(ranks("allow")).toEqual([1, 1, 2, 2]);
  });

  it("mengurutkan menurut poin atau menang", () => {
    // Andi menang tipis dua kali; Cici kalah tipis lalu menang telak.
    const results = [
      m(["Andi", "Budi"], ["Cici", "Dedi"], 13, 11),
      m(["Andi", "Dedi"], ["Eka", "Feri"], 13, 11),
      m(["Cici", "Eka"], ["Budi", "Feri"], 24, 0),
    ];
    const s = session([...four, "Eka", "Feri"], results);
    expect(sessionResult(s, opts("skip", "points"))[0]).toMatchObject({ name: "Cici", points: 35 });
    expect(sessionResult(s, opts("skip", "wins"))[0]).toMatchObject({ name: "Andi", wins: 2, points: 26 });
  });

  it("menghitung +M hanya bila kompensasi menyala", () => {
    const results = [...one, m(["Andi", "Cici"], ["Budi", "Eka"], 14, 10)];
    const s = session([...four, "Eka"], results);
    const dedi = (c: boolean) => sessionResult(s, opts("skip", "points", c)).find((r) => r.name === "Dedi");
    expect(dedi(true)).toMatchObject({ points: 18, plusM: 9, played: 1 });
    expect(dedi(false)).toMatchObject({ points: 9, plusM: 0, played: 1 });
  });

  it("tim memakai dua nama", () => {
    const teams: Pair[] = [["Cici", "Dedi"], ["Andi", "Budi"]];
    const rows = sessionResult(session(four, one, { format: "team_americano", teams }), opts());
    expect(line(rows)).toEqual(["1 Andi & Budi 15", "2 Cici & Dedi 9"]);
    expect(rows[0]!.players).toEqual(["Andi", "Budi"]);
  });

  it("yang belum main selalu di bawah yang sudah main", () => {
    const five = session(["Aa", ...four], [m(["Andi", "Budi"], ["Cici", "Dedi"], 24, 0)]);
    for (const by of ["points", "wins"] as const) {
      const rows = sessionResult(five, opts("unique", by));
      expect(rows.at(-1)!.name).toBe("Aa");
      expect(myResult(rows, five.results, "Dedi")).toMatchObject({ of: 4, row: { rank: 4 } });
    }
  });
  it("yang diganti tetap ada bila punya hasil, yang belum main tetap di tabel", () => {
    const s = session([...four, "Eka", "Feri"], one, { active: ["Budi", "Cici", "Dedi", "Feri"] });
    const rows = sessionResult(s, opts());
    expect(rows.map((r) => r.name)).toEqual(["Andi", "Budi", "Cici", "Dedi", "Feri"]);
    expect(rows.at(-1)).toMatchObject({ played: 0, points: 0 });
  });
});

describe("podium", () => {
  const rows = (...ranks: [number, number?][]) =>
    ranks.map(([rank, played = 1], i) => ({
      key: `${i}`, name: `P${i}`, players: [`P${i}`], rank, played,
      wins: 0, losses: 0, ties: 0, diff: 0, plusM: 0, points: 50 - rank,
    }));
  const names = (...r: [number, number?][]) => podium(rows(...r)).map((x) => x.rank);

  it("mengambil posisi 1 sampai 3, termasuk yang seri", () => {
    expect(names([1], [2])).toEqual([1, 2]);
    expect(names([1], [1], [3], [4])).toEqual([1, 1, 3]);
    expect(names([1], [2], [2], [2], [5])).toEqual([1, 2, 2, 2]);
  });
  it("semua seri tidak punya juara, juga saat aturan seri memberi nomor berbeda", () => {
    const level = [m(["Andi", "Budi"], ["Cici", "Dedi"], 12, 12)];
    expect(podium(sessionResult(session(four, level), opts("unique")))).toEqual([]);
  });
  it("tidak punya juara bila semua seri, belum ada skor, atau belum main", () => {
    expect(names([1], [1], [1], [1])).toEqual([]);
    expect(podium(sessionResult(session(four, []), opts("unique")))).toEqual([]);
    expect(names([1], [2], [3, 0])).toEqual([1, 2]);
    expect(names([1], [1], [3, 0])).toEqual([]);
  });
});

describe("myResult", () => {
  const results = [
    m(["Andi", "Budi"], ["Cici", "Dedi"], 13, 11),
    m(["Andi", "Cici"], ["Budi", "Dedi"], 20, 4),
    m(["Andi", "Dedi"], ["Budi", "Cici"], 4, 20),
  ];
  const s = session([...four, "Eka"], results);
  const rows = sessionResult(s, opts());

  it("memberi posisi di antara yang bermain dan pasangan terbaik", () => {
    expect(myResult(rows, results, "Andi")).toMatchObject({ of: 4, partner: "Cici", row: { name: "Andi" } });
  });
  it("tanpa pasangan terbaik bila tidak pernah menang", () => {
    expect(myResult(sessionResult(session(four, one), opts()), one, "Cici")!.partner).toBeNull();
  });
  it("kosong bila tidak ikut atau belum main", () => {
    expect(myResult(rows, results, "Eka")).toBeNull();
    expect(myResult(rows, results, "Zaki")).toBeNull();
    expect(myResult(rows, results, null)).toBeNull();
  });
  it("menemukan saya di dalam tim, tanpa pasangan terbaik", () => {
    const teams: Pair[] = [["Andi", "Budi"], ["Cici", "Dedi"]];
    const t = sessionResult(session(four, one, { format: "team_americano", teams }), opts());
    expect(myResult(t, one, "Dedi")).toMatchObject({ of: 2, partner: null, row: { name: "Cici & Dedi", rank: 2 } });
  });
});
