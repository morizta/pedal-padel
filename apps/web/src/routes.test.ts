import { expect, it, vi } from "vitest";
import { addLeaveGuard, leagueTab, leagueTabs, mayLeave, pathToView, viewToPath, withTransition, type View } from "./routes";

const open = (url: string) => {
  const u = new URL(url, "http://x");
  return pathToView(u.pathname, u.search);
};

it.each<View>([
  { t: "home" },
  { t: "leagues" },
  { t: "leagues", tab: "clubs" },
  { t: "myLeagues" },
  { t: "myEvents" },
  { t: "myMatches" },
  { t: "profile" },
  { t: "createLeague" },
  { t: "league", id: "L" },
  { t: "league", id: "L", tab: "people" },
  { t: "division", id: "L", divisionId: "D" },
  { t: "leagueSettings", id: "L" },
  { t: "create", leagueId: null },
  { t: "create", leagueId: "L" },
  { t: "create", leagueId: "L", kind: "mixed" },
  { t: "create", leagueId: "L", divisionId: "D" },
  { t: "create", leagueId: "L", divisionId: "D", kind: "division" },
  { t: "create", leagueId: "L", divisionId: "D", kind: "matchday" },
  { t: "session", id: "S" },
  { t: "board", id: "S" },
  { t: "plan", leagueId: null },
  { t: "plan", leagueId: "L" },
  { t: "player", id: "a b/c" },
  { t: "claim", code: "a1b2" },
  { t: "join", code: "AB12CD34" },
  { t: "leaderboard" },
  { t: "notifications" },
  { t: "privacy" },
  { t: "leaderboard", club: "L" },
])("bolak-balik $t", (v) => expect(open(viewToPath(v))).toEqual(v));

it("tautan lama dan alamat ngawur", () => {
  expect(open("/main/baru?liga=L&divisi=D")).toEqual({
    t: "create", leagueId: "L", divisionId: "D", kind: "matchday",
  });
  expect(open("/main/baru?liga=L&jenis=xx")).toEqual({ t: "create", leagueId: "L" });
  expect(open("/liga/L?tab=xx")).toEqual({ t: "league", id: "L" });
  expect(open("/liga/L/divisi")).toEqual({ t: "league", id: "L" });
});

it.each([
  ["/liga/L?tab=people", "/club/L?tab=people"],
  ["/liga/L?tab=matchday", "/club/L?tab=divisions"],
  ["/club/L?tab=standings", "/club/L?tab=ranking"],
  ["/join", "/clubs"],
  ["/liga/L/divisi/D", "/club/L/division/D"],
  ["/liga/L/pengaturan", "/club/L/settings"],
  ["/liga/baru", "/club/new"],
  ["/liga", "/clubs"],
  ["/liga-saya", "/clubs"],
  ["/jelajah", "/explore"],
  ["/temukan", "/explore?tab=clubs"],
  ["/main/S", "/session/S"],
  ["/main/baru?liga=L&divisi=D", "/session/new?club=L&division=D&kind=matchday"],
  ["/main/baru?liga=L&divisi=D&jenis=pilih", "/session/new?club=L&division=D&kind=choose"],
  ["/turnamen-saya", "/sessions"],
  ["/pertandingan-saya", "/matches"],
  ["/pemain/a%20b", "/player/a%20b"],
  ["/profil", "/profile"],
])("link lama %s", (old, now) => expect(viewToPath(open(old))).toBe(now));

it("tab club: Sessions pertama; tab yang tidak ada jatuh ke sana", () => {
  expect(leagueTabs(true)).toEqual(["sessions", "ranking", "divisions", "people"]);
  expect(leagueTabs(false)).toEqual(["sessions", "ranking", "people"]);
  expect(leagueTab("divisions", true)).toBe("divisions");
  expect(leagueTab("divisions", false)).toBe("sessions");
  expect(leagueTab(undefined, true)).toBe("sessions");
});

it("mayLeave: semua penjaga ditunggu; satu menolak = tetap; ketukan ganda diabaikan", async () => {
  const seen: string[] = [];
  let release = () => {};
  const offSave = addLeaveGuard(async () => {
    await new Promise<void>((r) => (release = r));
    seen.push("saved");
    return true;
  });
  const first = mayLeave();
  expect(await mayLeave()).toBe(false); // masih menunggu yang pertama
  release();
  expect(await first).toBe(true);
  expect(seen).toEqual(["saved"]);

  offSave();
  const off = addLeaveGuard(async () => false);
  expect(await mayLeave()).toBe(false);
  off();
  expect(await mayLeave()).toBe(true);
});

it("withTransition: dipakai bila ada dan gerak tidak dikurangi", () => {
  const start = vi.fn((f: () => void) => f());
  const update = vi.fn();
  vi.stubGlobal("matchMedia", () => ({ matches: false }));
  vi.stubGlobal("document", {});
  withTransition(update); // browser tanpa dukungan
  expect(update).toHaveBeenCalledTimes(1);

  vi.stubGlobal("document", { startViewTransition: start });
  withTransition(update);
  expect([start.mock.calls.length, update.mock.calls.length]).toEqual([1, 2]);

  vi.stubGlobal("matchMedia", () => ({ matches: true }));
  withTransition(update);
  expect([start.mock.calls.length, update.mock.calls.length]).toEqual([1, 3]);
  vi.unstubAllGlobals();
});
