import { afterEach, beforeEach, expect, it, vi } from "vitest";
const rpc = vi.hoisted(() => ({
  pushKey: vi.fn(async () => "AQID"),
  savePush: vi.fn(async () => {}),
  dropPush: vi.fn(async () => {}),
}));
vi.mock("./db", () => rpc);
import { forget, pushState, resync, savedOff, turnOff, turnOn } from "./push";

const base = {
  key: "k", supported: true, ios: false, standalone: false,
  permission: "default" as NotificationPermission, subscribed: false,
};
it.each([
  ["belum dipasang di server", { key: null, ios: true }, "hidden"],
  ["iPhone di Safari", { ios: true, supported: false }, "install"],
  ["iPhone dari Home Screen", { ios: true, standalone: true }, "off"],
  ["iPhone lama dari Home Screen", { ios: true, standalone: true, supported: false }, "hidden"],
  ["browser tanpa dukungan", { supported: false }, "hidden"],
  ["ditolak", { permission: "denied" as const }, "blocked"],
  ["ditolak, langganan lama masih ada", { permission: "denied" as const, subscribed: true }, "blocked"],
  ["menyala", { permission: "granted" as const, subscribed: true }, "on"],
  ["diizinkan tetapi dimatikan", { permission: "granted" as const }, "off"],
])("%s", (_n, o, want) => {
  expect(pushState({ ...base, ...o })).toBe(want);
});

let log: string[];
let sub: { endpoint: string; unsubscribe: () => Promise<boolean>; toJSON: () => object } | null;
beforeEach(() => {
  log = [];
  sub = null;
  vi.clearAllMocks();
  rpc.dropPush.mockImplementation(async () => void log.push("drop"));
  const store = new Map<string, string>();
  const made = {
    endpoint: "https://push.test/1",
    toJSON: () => ({ endpoint: "https://push.test/1", keys: { p256dh: "p", auth: "a" } }),
    unsubscribe: async () => {
      log.push("unsubscribe");
      sub = null;
      return true;
    },
  };
  const reg = {
    getNotifications: async () => [{ close: () => log.push("close") }],
    pushManager: {
      getSubscription: async () => sub,
      subscribe: async (o: { userVisibleOnly: boolean; applicationServerKey: Uint8Array }) => {
        log.push(`subscribe ${o.userVisibleOnly} ${o.applicationServerKey}`);
        return (sub = made);
      },
    },
  };
  vi.stubGlobal("navigator", {
    clearAppBadge: async () => void log.push("badge"),
    serviceWorker: { register: async () => reg, ready: Promise.resolve(reg), getRegistration: async () => reg },
  });
  vi.stubGlobal("Notification", { permission: "granted", requestPermission: async () => "granted" });
  vi.stubGlobal("localStorage", {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
  });
});
afterEach(() => vi.unstubAllGlobals());

it("menyalakan: minta izin, berlangganan, simpan; pilihan diingat HP ini", async () => {
  await turnOn(["clubs"]);
  expect(log).toEqual(["subscribe true 1,2,3"]);
  expect(rpc.savePush).toHaveBeenCalledWith("https://push.test/1", "p", "a", ["clubs"]);
  expect(savedOff()).toEqual(["clubs"]);
  await turnOn(["clubs", "admin"]); // ganti pilihan: langganannya tetap
  expect(log).toHaveLength(1);
  await turnOn(); // tanpa pilihan baru: yang tersimpan
  expect(rpc.savePush).toHaveBeenLastCalledWith("https://push.test/1", "p", "a", ["clubs", "admin"]);
});

it("izin ditutup: tidak berlangganan", async () => {
  vi.stubGlobal("Notification", { permission: "default", requestPermission: async () => "default" });
  await turnOn();
  expect(log).toEqual([]);
  expect(rpc.savePush).not.toHaveBeenCalled();
});

it("gagal disimpan: HP tidak tampak menyala, pilihan lama tetap", async () => {
  rpc.savePush.mockRejectedValueOnce(new Error("offline"));
  await expect(turnOn(["clubs"])).rejects.toThrow("offline");
  expect(sub).toBeNull();
  expect(savedOff()).toEqual([]);
});

it("gagal mengganti pilihan: tetap menyala dengan pilihan lama", async () => {
  await turnOn(["clubs"]);
  rpc.savePush.mockRejectedValueOnce(new Error("offline"));
  await expect(turnOn([])).rejects.toThrow("offline");
  expect(sub).not.toBeNull();
  expect(savedOff()).toEqual(["clubs"]);
});

it("mematikan: di HP dulu, baru di server; server gagal tetap mati", async () => {
  await turnOn();
  rpc.dropPush.mockRejectedValueOnce(new Error("offline"));
  await expect(turnOff()).rejects.toThrow();
  expect(sub).toBeNull();
  await turnOn();
  log = [];
  await turnOff();
  expect(log).toEqual(["unsubscribe", "drop"]);
  await turnOff(); // sudah mati
  expect(log).toHaveLength(2);
});

it("masuk lagi: alamat terbaru disimpan, tetapi yang mati tidak dinyalakan", async () => {
  await resync();
  expect(rpc.savePush).not.toHaveBeenCalled();
  await turnOn(["admin"]);
  rpc.savePush.mockClear();
  await resync();
  expect(rpc.savePush).toHaveBeenCalledWith("https://push.test/1", "p", "a", ["admin"]);
});

it("keluar: kabar di layar kunci dan angka ikon hilang, juga tanpa langganan", async () => {
  await forget();
  expect(log).toEqual(["close", "badge"]);
});

it("sesi berakhir: langganan dilepas tanpa memanggil server", async () => {
  await turnOn();
  await forget();
  expect(sub).toBeNull();
  expect(rpc.dropPush).not.toHaveBeenCalled();
});
