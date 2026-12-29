import { expect, it } from "vitest";
import type { Notice } from "./db";
import { badge, noticeText, noticeView } from "./notices";

const now = new Date(2026, 11, 30, 12, 0).getTime();
const at = (day: number, h: number) => new Date(2026, 11, day, h, 0).toISOString();
const n = (kind: string, data: Record<string, unknown> = {}): Notice => ({
  id: "n", kind, eventId: "S", leagueId: "L", data, at: now, read: false,
});
const s = { name: "Friday Night", start_at: at(31, 19), place: "GOR", club: "Senayan" };

it.each([
  ["spot", s, "You're in: Friday Night", "Tomorrow, 19:00 · GOR"],
  ["changed", { ...s, time: true }, "Friday Night moved to tomorrow, 19:00", "GOR"],
  ["changed", { ...s, time: false }, "Friday Night is now at GOR", "Tomorrow, 19:00"],
  ["changed", { ...s, place: null, time: false }, "Friday Night has no place yet", "Tomorrow, 19:00"],
  ["removed", s, "You were removed from Friday Night", "Tomorrow, 19:00 · GOR"],
  ["cancelled", s, "Friday Night was cancelled", "Tomorrow, 19:00 · GOR"],
  ["new_session", s, "New session in Senayan: tomorrow, 19:00", "Friday Night · GOR"],
  ["finished", s, "Friday Night is finished", "See the result"],
  ["join_request", { club: "Senayan", who: "Maya" }, "Maya asked to join Senayan", null],
  ["accepted", { club: "Senayan" }, "You're now a member of Senayan", null],
  ["claim", { club: "Senayan", guest: "Budi" }, 'Is "Budi" you?', "Senayan"],
  ["moved", { club: "Senayan", direction: "up", to: "Upper" }, "You moved up to Upper", "Senayan"],
  ["moved", { club: "Senayan", direction: "down", to: "Lower" }, "You moved down to Lower", "Senayan"],
  ["reminder", { ...s, start_at: at(30, 19) }, "Friday Night starts at 19:00", "GOR"],
  ["test", {}, "Phone notifications work", null],
  ["baru", {}, "Something changed", null],
])("%s", (kind, data, title, note) => {
  expect(noticeText(n(kind, data), now)).toMatchObject({ title, note });
});

it("data tidak lengkap tetap berupa kalimat", () => {
  for (const kind of ["spot", "changed", "removed", "cancelled", "new_session", "finished",
    "join_request", "accepted", "claim", "moved", "reminder"]) {
    const { title, note } = noticeText(n(kind, { start_at: "ngawur", name: null }), now);
    expect(`${title} ${note ?? ""}`).not.toMatch(/undefined|null|NaN|Invalid/);
  }
});

it("membuka halaman yang tepat", () => {
  for (const k of ["spot", "changed", "removed", "cancelled", "new_session", "finished", "reminder"])
    expect(noticeView(n(k))).toEqual({ t: "session", id: "S" });
  expect(noticeView(n("join_request"))).toEqual({ t: "league", id: "L", tab: "people" });
  expect(noticeView(n("accepted"))).toEqual({ t: "league", id: "L" });
  expect(noticeView(n("moved"))).toEqual({ t: "league", id: "L", tab: "divisions" });
  expect(noticeView(n("claim"))).toEqual({ t: "home" });
  expect(noticeView(n("baru"))).toBeNull();
  expect(noticeView({ ...n("spot"), eventId: null })).toBeNull();
});

it("angka lonceng", () => {
  expect([0, 9, 10].map(badge)).toEqual(["", "9", "9+"]);
});
