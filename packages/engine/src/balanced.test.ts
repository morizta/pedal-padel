import { describe, expect, it } from "vitest";
import { addBalancedRounds, generateAmericano, generateMixAmericano, generateTeamAmericano, pairUp } from "./index.js";
import type { Round } from "./index.js";

const names = (n: number, p = "p") => Array.from({ length: n }, (_, i) => `${p}${i}`);
const key = (ids: readonly string[]) => [...ids].sort().join("|");
function count(keys: string[]) {
  const m = new Map<string, number>();
  for (const k of keys) m.set(k, (m.get(k) ?? 0) + 1);
  return m;
}
const matches = (rs: Round[]) => rs.flatMap((r) => r.matches);
const games = (rs: Round[], ids: string[]) => {
  const c = count(matches(rs).flatMap((m) => [...m.teamA, ...m.teamB]));
  return ids.map((p) => c.get(p) ?? 0);
};
const spread = (v: number[]) => Math.max(...v) - Math.min(...v);
const most = (m: Map<string, number>) => Math.max(...m.values());
const partners = (rs: Round[]) => most(count(matches(rs).flatMap((m) => [key(m.teamA), key(m.teamB)])));
const quartets = (rs: Round[]) => most(count(matches(rs).map((m) => key([...m.teamA, ...m.teamB]))));

describe("jadwal lebih pendek dari penuh", () => {
  it("Americano: di ronde mana pun selisih main ≤ 1, pasangan dan kuartet tidak berulang", () => {
    for (let n = 5; n <= 20; n++)
      for (let courts = 1; courts <= Math.floor(n / 4); courts++) {
        const ids = names(n);
        const half = Math.ceil(generateAmericano(ids, { courts }).length / 2);
        const rs = addBalancedRounds({ kind: "players", players: ids }, [], half, courts);
        expect(rs.map((r) => r.index)).toEqual(rs.map((_, i) => i));
        for (let t = 1; t <= half; t++) {
          const seat = matches([rs[t - 1]!]).flatMap((m) => [...m.teamA, ...m.teamB]);
          expect(new Set([...seat, ...rs[t - 1]!.resting]).size).toBe(n);
          expect(seat).toHaveLength(courts * 4);
          expect(spread(games(rs.slice(0, t), ids)), `${n}/${courts}@${t}`).toBeLessThanOrEqual(1);
        }
        expect(partners(rs), `pasangan ${n}/${courts}`).toBe(1);
        expect(quartets(rs), `kuartet ${n}/${courts}`).toBe(1);
      }
  });

  it("Mix: tiap tim satu pria satu wanita, main merata per gender", () => {
    const [men, women] = [names(7, "m"), names(5, "w")];
    const rs = addBalancedRounds({ kind: "mix", males: men, females: women }, [], 6, 2);
    for (const m of matches(rs))
      for (const t of [m.teamA, m.teamB]) expect(key(t)).toMatch(/^m\d\|w\d$/);
    expect(spread(games(rs, men))).toBeLessThanOrEqual(1);
    expect(spread(games(rs, women))).toBeLessThanOrEqual(1);
    expect(partners(rs)).toBe(1);
  });

  it("Tim: pasangan tetap, lawan tidak berulang", () => {
    const teams = pairUp(names(14));
    const rs = addBalancedRounds({ kind: "teams", teams }, [], 6, 2);
    const fixed = new Set(teams.map(key));
    for (const m of matches(rs)) expect(fixed.has(key(m.teamA)) && fixed.has(key(m.teamB))).toBe(true);
    expect(spread(games(rs, names(14)))).toBeLessThanOrEqual(1);
    expect(quartets(rs)).toBe(1);
  });
});

it("lebih panjang dari penuh: jadwal penuhnya utuh, tambahannya tetap merata", () => {
  const ids = names(10);
  const full = generateAmericano(ids, { courts: 2 });
  const rs = addBalancedRounds({ kind: "players", players: ids }, full, 5, 2);
  expect(rs.slice(0, full.length)).toEqual(full);
  expect(rs).toHaveLength(full.length + 5);
  expect(spread(games(rs, ids))).toBeLessThanOrEqual(1);
  expect(partners(rs)).toBeLessThanOrEqual(2);
  const [m, w] = [names(4, "m"), names(4, "w")];
  expect(addBalancedRounds({ kind: "mix", males: m, females: w }, generateMixAmericano(m, w, { courts: 2 }), 2, 2)).toHaveLength(6);
  const t = pairUp(names(8));
  expect(addBalancedRounds({ kind: "teams", teams: t }, generateTeamAmericano(t, { courts: 2 }), 2, 2)).toHaveLength(5);
});
