import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { Board } from "./board-screen";
import type { DbEvent } from "./db";

const base = {
  id: "S", name: "Friday", format: "americano", status: "live",
  players: ["A", "B", "C", "D"], playerIds: ["1", "2", "3", "4"], inactiveIds: [], teams: [],
  standingsSort: "points", tiebreak: "unique", compensate: false,
  rounds: [{ index: 0, resting: [], matches: [{ court: 1, teamA: ["A", "B"], teamB: ["C", "D"] }] }],
  scores: { "0-1": { a: 11, b: 5 } },
};
const show = (more: object | null, failed = false) =>
  renderToStaticMarkup(
    <Board event={more && ({ ...base, ...more } as unknown as DbEvent)} failed={failed} avatars={{}} onClose={() => {}} />
  );

it("berjalan: ronde, skor, dan urutan", () => {
  const h = show({});
  expect(h).toContain("Round 1 of 1");
  expect(h).toContain("Court 1: A &amp; B 11, C &amp; D 5");
  expect(h).not.toContain("Reconnecting");
});
it("putus: skor terakhir tetap tampil", () => {
  const h = show({}, true);
  expect(h).toContain("Reconnecting…");
  expect(h).toContain("Round 1 of 1");
});
it("keadaan lain", () => {
  expect(show({ status: "planned", rounds: [] })).toContain("This session hasn&#x27;t started yet.");
  expect(show({ status: "live", rounds: [] })).toContain("The first round isn&#x27;t ready yet.");
  expect(show({ status: "cancelled" })).toContain("This session was cancelled.");
  expect(show({ status: "finished" })).toContain("Final result");
  expect(show(null)).toContain("We can&#x27;t find this session.");
});
