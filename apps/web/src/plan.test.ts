import { expect, it } from "vitest";
import {
  draftOf,
  mapUrl,
  myPlace,
  openPlans,
  planAction,
  planProblem,
  planTimes,
  spotsLabel,
  planTimeRange,
  syncPicked,
  waitNote,
} from "./plan";

const H = 3600_000;
const now = new Date(2026, 11, 30, 12).getTime();
const plan = (o: object = {}) => ({
  status: "planned" as const,
  startAt: now + 30 * H,
  capacity: 8,
  access: "anyone" as const,
  playerIds: ["a", "b", "c", "d", "e"],
  waitIds: [] as string[],
  ...o,
});
const full = plan({ capacity: 4, playerIds: ["a", "b", "c", "d"], waitIds: ["x", "y"] });

it("spotsLabel", () => {
  expect(spotsLabel(plan())).toBe("3 spots left");
  expect(spotsLabel(plan({ capacity: 6 }))).toBe("1 spot left");
  expect(spotsLabel(plan({ capacity: 5 }))).toBe("Full");
  expect(spotsLabel(full)).toBe("Full, 2 waiting");
});

it("tempat saya: main, antre nomor berapa, atau belum ikut", () => {
  expect(myPlace(full, "a")).toBe("in");
  expect(myPlace(full, "y")).toEqual({ waiting: 2 });
  expect(myPlace(full, "z")).toBe("out");
  expect(myPlace(full, null)).toBe("out");
  expect(waitNote(full, "y")).toBe("You're number 2 on the waitlist");
  expect(waitNote(full, "a")).toBeNull();
});

it("satu tombol utama", () => {
  const me = { id: "z", host: false, member: false };
  expect(planAction(plan(), me)).toBe("join");
  expect(planAction(full, me)).toBe("waitlist");
  expect(planAction(full, { ...me, id: "y" })).toBe("leave");
  expect(planAction(full, { ...me, id: "a" })).toBe("leave");
  expect(planAction(plan(), { ...me, host: true })).toBe("start");
  expect(planAction(plan({ access: "club" }), me)).toBe("members");
  expect(planAction(plan({ access: "club" }), { ...me, member: true })).toBe("join");
  expect(planAction(plan({ status: "cancelled" }), { ...me, host: true })).toBe("none");
});

it("openPlans: terdekat dulu; terlupakan 24 jam dan dibatalkan hilang", () => {
  const e = (id: string, h: number, status = "planned") => ({ ...plan({ startAt: now + h * H, status }), id });
  const list = [e("far", 50), e("near", 2), e("late", -23), e("old", -25), e("off", 3, "cancelled")];
  expect(openPlans(list, now).map((x) => x.id)).toEqual(["late", "near", "far"]);
});

const draft = {
  name: "Friday", day: "2026-12-31", start: "19:00", end: "", place: "", capacity: 8,
  access: "anyone" as const, format: "americano" as const, notes: "",
};
it("jam selesai lewat tengah malam jatuh di hari berikutnya", () => {
  expect(planTimes({ ...draft, start: "22:00", end: "00:30" })).toEqual({
    startAt: new Date(2026, 11, 31, 22).getTime(),
    endAt: new Date(2027, 0, 1, 0, 30).getTime(),
  });
  expect(planTimes(draft).endAt).toBeNull();
});

it("rencana yang belum lengkap atau sudah lewat ditolak", () => {
  expect(planProblem(draft, now)).toBeNull();
  expect(planProblem({ ...draft, day: "" }, now)).toBe("Pick a day and a start time.");
  expect(planProblem({ ...draft, day: "2026-12-29" }, now)).toBe("That time has already passed.");
  // Mengubah tempat saat orang sudah berkumpul tidak menuntut jam baru.
  expect(planProblem({ ...draft, day: "2026-12-29" }, now, new Date(2026, 11, 29, 19).getTime())).toBeNull();
  expect(planProblem({ ...draft, end: "19:00" }, now)).toBe("The end time is the same as the start time.");
});

it("draftOf mengembalikan isian yang sama", () => {
  const { startAt, endAt } = planTimes({ ...draft, end: "21:00" });
  const e = { name: "Friday", startAt, endAt, place: null, capacity: 8, access: "anyone" as const, format: "americano" as const, notes: null };
  expect(draftOf(e)).toEqual({ ...draft, end: "21:00" });
});

it("jam selesai menyusul jam mulai", () => {
  expect(planTimeRange({ endAt: null }, "Today, 19:00")).toBe("Today, 19:00");
  expect(planTimeRange({ endAt: new Date(2026, 11, 31, 21).getTime() }, "Today, 19:00")).toBe("Today, 19:00 to 21:00");
});

it("alamat peta aman dari karakter khusus", () => {
  expect(mapUrl("Padel & Co, Jl. A")).toBe("https://www.google.com/maps/search/?api=1&query=Padel%20%26%20Co%2C%20Jl.%20A");
});

it("peserta berubah saat diperiksa: yang baru tercentang, yang dilepas tetap lepas", () => {
  expect(syncPicked(["a", "c"], ["a", "b", "c"], ["b", "c", "d"])).toEqual({ picked: ["c", "d"], changed: true });
  expect(syncPicked(["a"], ["a", "b"], ["a", "b"])).toEqual({ picked: ["a"], changed: false });
});
