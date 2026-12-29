import { describe, expect, it } from "vitest";
import type { Round } from "@pedal/engine";
import type { DbEvent } from "./db";
import {
  blockedReason,
  bySlot,
  midway,
  partialIds,
  previewLines,
  resultText,
  roundList,
  roundsFor,
  subsOf,
} from "./replace";
import { dynamicRound, extraRound, type RoundContext } from "./session";

const rd = (index: number, names: string, resting = ""): Round => {
  const p = [...names];
  const matches = [];
  for (let i = 0; i < p.length; i += 4)
    matches.push({ court: i / 4 + 1, teamA: [p[i]!, p[i + 1]!] as const, teamB: [p[i + 2]!, p[i + 3]!] as const });
  return { index, matches, resting: [...resting] };
};
const win = { a: 14, b: 10 };
// A diganti X setelah ronde 0, lalu X diganti Y setelah ronde 1.
const chain = {
  players: ["A", "B", "C", "D", "E", "X", "Y"],
  playerIds: ["a", "b", "c", "d", "e", "x", "y"],
  inactiveIds: ["a", "x"],
  rounds: [rd(0, "ABCD", "E"), rd(1, "XBCE", "D"), rd(2, "YBDE", "C")],
  scores: { "0-1": win, "1-1": win },
} as unknown as DbEvent;

it("subsOf memasangkan berurutan, juga yang berantai", () => {
  expect(subsOf(chain)).toEqual([["A", "X"], ["X", "Y"]]);
  expect(subsOf({ ...chain, inactiveIds: [] })).toEqual([]);
});

it("bySlot: riwayat tempat itu menjadi milik pengganti terakhir", () => {
  expect(bySlot(chain.rounds, subsOf(chain))).toEqual([
    rd(0, "YBCD", "E"), rd(1, "YBCE", "D"), rd(2, "YBDE", "C"),
  ]);
});

describe("roundsFor", () => {
  it("ronde berskor tetap; 0-0 dianggap kosong; nomor = posisi", () => {
    const rounds = [rd(0, "ABCD", "E"), rd(1, "BCDE", "A"), rd(5, "ABCE", "D"), rd(6, "BCDE")];
    expect(roundsFor(rounds, { "0-1": win, "1-1": { a: 0, b: 0 } }, "A")).toEqual({
      changes: [2, 3], keeps: [1], unfinished: [],
    });
  });
  it("ronde yang baru sebagian berskor disebut hanya bila match-nya belum berskor", () => {
    const rounds = [rd(0, "ABCDEFGH")];
    expect(roundsFor(rounds, { "0-2": win }, "A")).toEqual({ changes: [], keeps: [1], unfinished: [1] });
    expect(roundsFor(rounds, { "0-1": win }, "A").unfinished).toEqual([]);
  });
});

it("roundList", () => {
  expect([[4], [4, 5], [1, 2, 3], [1, 3, 4, 5, 8]].map(roundList)).toEqual([
    "round 4", "rounds 4 and 5", "rounds 1 to 3", "rounds 1, 3 to 5 and 8",
  ]);
});

describe("partialIds", () => {
  it("keluar atau masuk di antara ronde berskor", () => {
    expect(partialIds(chain).sort()).toEqual(["a", "x"]); // Y belum punya hasil
    expect(midway(chain, "a")).toBe("left midway");
    expect(midway({ ...chain, inactiveIds: ["a"] }, "x")).toBe("joined midway");
    expect(midway(chain, "b")).toBeNull();
  });
  it("diganti sebelum ada skor → pengganti main penuh", () => {
    const e = { ...chain, players: ["A", "B", "C", "D", "X"], playerIds: ["a", "b", "c", "d", "x"],
      inactiveIds: ["a"], rounds: [rd(0, "XBCD")], scores: { "0-1": win } } as DbEvent;
    expect(partialIds(e)).toEqual([]);
  });
  it("keluar setelah ronde berskor terakhir → main penuh", () => {
    const e = { ...chain, inactiveIds: ["a"], rounds: [rd(0, "ABCD", "E"), rd(1, "XBCE", "D")], scores: { "0-1": win } } as DbEvent;
    expect(partialIds(e)).toEqual([]);
  });
  it("ronde lama tanpa data istirahat dianggap lengkap", () => {
    const old = { ...rd(1, "BCDE"), resting: undefined } as unknown as Round;
    const e = { ...chain, inactiveIds: [], rounds: [rd(0, "ABCD", "E"), old] } as DbEvent;
    expect(partialIds(e)).toEqual([]);
  });
});

describe("ronde berikutnya setelah penggantian", () => {
  // A sudah istirahat sekali lalu diganti X; yang lain belum.
  const rounds = [rd(0, "BCDE", "A")];
  const ctx = (format: RoundContext["format"]): RoundContext => ({
    format, courts: 1, active: ["B", "C", "D", "E", "X"], teams: [], genders: {}, subs: [["A", "X"]],
  });
  const names = (r: Round) => [...r.matches.flatMap((m) => [...m.teamA, ...m.teamB]), ...r.resting].sort();

  it("terjadwal & dinamis: tanpa yang keluar, pengganti tidak istirahat lagi", () => {
    for (let i = 0; i < 20; i++) {
      const s = extraRound(ctx("americano"), rounds);
      expect(names(s)).toEqual(["B", "C", "D", "E", "X"]);
      expect(s.resting).not.toContain("X");
      expect(s.index).toBe(1);
    }
    const d = dynamicRound(ctx("mexicano"), rounds, []);
    expect(names(d)).toEqual(["B", "C", "D", "E", "X"]);
    expect(d.resting).not.toContain("X");
  });
});

describe("teks jendela ganti pemain", () => {
  const rounds = [rd(0, "ABCD"), rd(1, "ABCD"), rd(2, "BCDE", "A")];

  it("menyebut ronde yang berubah dan yang tetap", () => {
    expect(previewLines(rounds, { "0-1": win, "1-1": win }, "A", "Z")).toEqual([
      "Changes round 3.",
      "A stays in rounds 1 and 2, which already have scores.",
    ]);
    expect(previewLines(rounds.slice(0, 1), { "0-1": win }, "A", "Z")).toEqual([
      "No open rounds to change. Z joins from the next round you add.",
      "A stays in round 1, which already has a score.",
    ]);
  });

  it("ronde yang baru sebagian berskor dijelaskan tersendiri", () => {
    const two = {
      ...rounds[0]!,
      matches: [rounds[0]!.matches[0]!, { ...rd(0, "EFGH").matches[0]!, court: 2 }],
    };
    expect(previewLines([two], { "0-2": win }, "A", "Z")).toEqual([
      "No open rounds to change. Z joins from the next round you add.",
      "Round 1 already has a score, so A stays in it. Clear that score first if Z should play it.",
    ]);
  });

  it("hasil memakai index dari server, ditampilkan sebagai nomor urut", () => {
    const gap = [rd(0, "ABCD"), rd(4, "ABCD"), rd(5, "ABCD")];
    expect(resultText(gap, [4, 5], "A", "Z")).toBe("Z replaced A in rounds 2 and 3.");
    expect(resultText(gap, [], "A", "Z")).toBe("Z replaces A from the next round you add.");
  });

  it("alasan tidak bisa dipilih", () => {
    const e = { players: ["A", "B", "X"], playerIds: ["a", "b", "x"] };
    const p = (playerId: string, name: string, gender: "male" | "female" | null = null) => ({ playerId, name, gender });
    expect(blockedReason(p("a", "A"), e)).toBe("Already played in this session");
    expect(blockedReason(p("z", " b "), e)).toBe("Same name as another player");
    expect(blockedReason(p("z", "Z", "male"), e, "female")).toBe("This format needs a woman here");
    expect(blockedReason(p("z", "Z", "female"), e, "male")).toBe("This format needs a man here");
    expect(blockedReason(p("z", "Z"), e, "male")).toBe("Set their gender first");
    expect(blockedReason(p("z", "Z"), e)).toBeNull();
  });
});
