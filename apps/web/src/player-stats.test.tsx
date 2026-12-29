import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
vi.mock("./supabase", () => ({ supabase: null, supabaseEnabled: false }));
import { PlayerStats } from "./player-stats";

const q = (o: object) => ({ data: undefined, loading: false, error: null, reload: () => {}, ...o });
const text = (rank: object, history: object) =>
  renderToStaticMarkup(<PlayerStats rank={q(rank)} history={q(history)} />).replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");

it("gagal atau belum dimuat: tidak pernah menulis 0", () => {
  const t = text({ error: "boom" }, { error: "boom" });
  expect(t).toMatch(/Played – Wins – Win % –/);
  expect(t).toContain("Try again");
  expect(text({ loading: true }, { loading: true })).toMatch(/Played … Wins … Win % …/);
  expect(text({ data: null }, { data: [] })).toMatch(/Played 0 Wins 0 Win % 0%/);
});
