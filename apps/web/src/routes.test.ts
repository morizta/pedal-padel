import { expect, it } from "vitest";
import { addLeaveGuard, leagueTab, mayLeave, pathToView, viewToPath, type View } from "./routes";

const open = (url: string) => {
  const u = new URL(url, "http://x");
  return pathToView(u.pathname, u.search);
};

it.each<View>([
  { t: "home" },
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
  { t: "player", id: "a b/c" },
])("bolak-balik $t", (v) => expect(open(viewToPath(v))).toEqual(v));

it("tautan lama dan alamat ngawur", () => {
  expect(open("/main/baru?liga=L&divisi=D")).toEqual({
    t: "create", leagueId: "L", divisionId: "D", kind: "matchday",
  });
  expect(open("/main/baru?liga=L&jenis=xx")).toEqual({ t: "create", leagueId: "L" });
  expect(open("/liga/L?tab=xx")).toEqual({ t: "league", id: "L" });
  expect(open("/liga/L/divisi")).toEqual({ t: "league", id: "L" });
});

it("tab yang tidak ada di jenis liga itu jatuh ke tab pertama", () => {
  expect(leagueTab("divisions", true)).toBe("divisions");
  expect(leagueTab("divisions", false)).toBe("standings");
  expect(leagueTab("standings", true)).toBe("matchday");
  expect(leagueTab(undefined, false)).toBe("standings");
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
