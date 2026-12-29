import { afterEach, expect, it, vi } from "vitest";
import { noticeText } from "./notices";
import { toNotification } from "./sw";

const now = new Date(2026, 11, 30, 12, 0).getTime();
const start_at = new Date(2026, 11, 30, 19, 0).toISOString();
const spot = {
  id: "n", kind: "spot", ref: "S", eventId: "S", leagueId: null,
  data: { name: "Friday Night", start_at, place: "GOR" },
};

it("kalimatnya sama dengan di halaman Notifications", () => {
  const { title, note } = noticeText(spot, now);
  expect(toNotification(spot, now)).toEqual({ title, body: note, tag: "session:S", path: "/session/S" });
});

it("kabar satu sesi saling menggantikan, tidak bertumpuk berlawanan", () => {
  const tag = (kind: string) => toNotification({ ...spot, kind }, now).tag;
  for (const k of ["spot", "changed", "reminder", "removed", "cancelled", "finished"]) expect(tag(k)).toBe("session:S");
  expect(toNotification({ ...spot, kind: "claim", eventId: null }, now).tag).toBe("claim:S");
});

it.each([null, undefined, "ngawur", {}, { kind: "spot" }, { kind: 3, data: [] }])(
  "payload rusak %j tetap berupa notifikasi",
  (p) => {
    const n = toNotification(p, now);
    expect(n.title).toBeTruthy();
    expect(n.path).toBe("/notifications");
    expect(JSON.stringify(n)).not.toMatch(/undefined|null|NaN/);
  }
);
it("payload kosong", () => {
  expect(toNotification(null, now).title).toBe("Something changed");
});

afterEach(() => vi.unstubAllGlobals());
async function worker(windows: { visibilityState: string; focus: () => Promise<void>; postMessage: (m: unknown) => void }[]) {
  const on: Record<string, (e: never) => void> = {};
  const show = vi.fn(async () => {});
  const openWindow = vi.fn(async () => {});
  vi.resetModules();
  vi.stubGlobal("clients", { matchAll: async () => windows, openWindow, claim: async () => {} });
  vi.stubGlobal("registration", { showNotification: show });
  vi.stubGlobal("skipWaiting", async () => {});
  vi.stubGlobal("addEventListener", (t: string, f: never) => void (on[t] = f));
  await import("./sw");
  const fire = async (type: string, e: object) => {
    let wait: unknown;
    on[type]!({ ...e, waitUntil: (p: unknown) => void (wait = p) } as never);
    await wait;
  };
  return { on, show, openWindow, fire };
}

it("push selalu tampil, juga bila isinya rusak; pembaruan berbunyi lagi", async () => {
  const w = await worker([]);
  await w.fire("push", { data: { json: () => spot } });
  await w.fire("push", { data: { json: () => { throw new Error("bukan json"); } } });
  await w.fire("push", { data: null });
  expect(w.show).toHaveBeenCalledTimes(3);
  expect(w.show).toHaveBeenNthCalledWith(1, expect.stringContaining("Friday Night"),
    expect.objectContaining({ tag: "session:S", renotify: true, data: "/session/S" }));
  expect(w.on.fetch).toBeUndefined(); // tidak pernah menyajikan halaman lama
});

it("ketukan memakai jendela yang ada, atau membuka yang baru", async () => {
  const said: unknown[] = [];
  const win = (visibilityState: string) => ({
    visibilityState,
    focus: async () => void said.push(`focus ${visibilityState}`),
    postMessage: (m: unknown) => void said.push(m),
  });
  const notification = { data: "/session/S", close: () => {} };
  let w = await worker([win("hidden"), win("visible")]);
  await w.fire("notificationclick", { notification });
  expect(said).toEqual([{ type: "open", path: "/session/S" }, "focus visible"]);
  expect(w.openWindow).not.toHaveBeenCalled();
  w = await worker([]);
  await w.fire("notificationclick", { notification });
  expect(w.openWindow).toHaveBeenCalledWith("/session/S");
});
