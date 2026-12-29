import { describe, expect, it } from "vitest";
import { homeSessions, homeTitle, mySessions, whenLabel, type HomeEvent } from "./home";

const now = new Date(2026, 11, 29, 22).getTime(); // Selasa malam
const h = 3600_000;
const ev = (id: string, o: { status?: HomeEvent["status"]; startAt?: number; touched?: number } = {}): HomeEvent => ({
  id,
  name: id,
  status: o.status ?? "live",
  startAt: o.startAt ?? null,
  createdAt: now - 200 * h,
  updatedAt: new Date(o.touched ?? now).toISOString(),
});
const pick = (...e: HomeEvent[]) => {
  const r = homeSessions(e, now);
  return [r.state, r.next?.id ?? null, r.later.map((x) => x.id)];
};

describe("homeSessions", () => {
  it("sesi berjalan yang lama tidak disentuh tidak menempel di Home", () => {
    expect(pick(ev("a", { touched: now - 23 * h }))).toEqual(["live", "a", []]);
    expect(pick(ev("a", { touched: now - 25 * h }))).toEqual(["none", null, []]);
  });
  it("jadwal yang baru lewat = berjalan, walau dibuat lama", () =>
    expect(pick(ev("a", { startAt: now - h, touched: now - 170 * h }))).toEqual(["live", "a", []]));
  it("berjalan menang atas jadwal; jadwal urut waktu; selesai diabaikan", () => {
    const far = ev("far", { startAt: now + 90 * h });
    const near = ev("near", { startAt: now + 9 * h });
    const done = ev("done", { status: "finished", startAt: now + h });
    expect(pick(far, done, near)).toEqual(["upcoming", "near", ["far"]]);
    expect(pick(far, near, ev("live"))).toEqual(["live", "live", ["near", "far"]]);
  });
  it("rencana tampil sampai 24 jam setelah jamnya; dibatalkan hilang", () => {
    const plan = (id: string, d: number, status: HomeEvent["status"] = "planned") =>
      ev(id, { status, startAt: now + d * h });
    expect(pick(plan("a", 9), plan("b", 3), plan("c", 1, "cancelled"))).toEqual(["upcoming", "b", ["a"]]);
    expect(pick(plan("a", -2))).toEqual(["upcoming", "a", []]);
    expect(pick(plan("a", -25))).toEqual(["none", null, []]);
  });
  it("dua sesi berjalan: yang terakhir disentuh dulu", () =>
    expect(pick(ev("old", { touched: now - 5 * h }), ev("new"))).toEqual(["live", "new", ["old"]]));
});

describe("homeTitle", () => {
  const at = (d: number, hour: number) => new Date(2026, 11, d, hour).getTime();
  it.each([
    [at(29, 23), "You play today"],
    [at(30, 1), "You play tomorrow"],
    [at(31, 19), "You play on Thursday"],
    [at(35, 8), "You play on Monday"],
    [at(36, 8), "You play on 5 Jan"],
  ])("%s → %s", (t, title) => expect(homeTitle("upcoming", t, now)).toBe(title));
  it("jamnya sudah tiba tetapi belum dimulai", () => {
    expect(homeTitle("upcoming", now - h, now)).toBe("Time to play");
    expect(homeTitle("upcoming", now - h, now, false)).toBe("Your session can start");
  });
  it("keadaan lain", () => {
    expect(homeTitle("live", null, now)).toBe("You're playing now");
    expect(homeTitle("none", null, now)).toBe("Ready for a game?");
    expect(homeTitle("signedOut", null, now)).toBe("Play padel, keep score, see who's on top");
  });
  it("pembuat yang tidak ikut main tidak disebut bermain", () => {
    expect(homeTitle("live", null, now, false)).toBe("Your session is on now");
    expect(homeTitle("upcoming", at(30, 19), now, false)).toBe("Your session is tomorrow");
  });
});

it("whenLabel memakai hari dan jam lokal", () => {
  expect(whenLabel(new Date(2026, 11, 30, 19).getTime(), now)).toBe("Tomorrow, 19:00");
  expect(whenLabel(new Date(2027, 0, 20, 8, 30).getTime(), now)).toBe("20 Jan, 08:30");
  expect(whenLabel(new Date(2026, 11, 1, 8).getTime(), now)).toBe("1 Dec, 08:00");
});

it("mySessions: yang sudah diganti tidak lagi melihat sesi orang lain; pembuatnya tetap", () => {
  const e = { ownerId: "owner", players: ["Ani", "Budi"], playerIds: ["ani", "budi"], inactiveIds: ["ani"] };
  expect(mySessions([e], "u-ani", "ani")).toEqual([]);
  expect(mySessions([e], "u-budi", "budi")).toEqual([e]);
  expect(mySessions([e], "owner", null)).toEqual([e]);
});
