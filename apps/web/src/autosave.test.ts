import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { createAutosave, saveBeforeLeaving, type SaveStatus } from "./autosave";

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

it("menggabungkan perubahan beruntun jadi satu simpanan", async () => {
  const save = vi.fn(async (_: number) => {});
  const a = createAutosave(save, () => {}, 600);
  a.push(1);
  a.push(2);
  await vi.advanceTimersByTimeAsync(600);
  expect(save.mock.calls).toEqual([[2]]);
});

it("flush menyimpan segera, sebelum jeda habis", async () => {
  const save = vi.fn(async (_: number) => {});
  const a = createAutosave(save, () => {}, 600);
  a.push(1);
  expect(await a.flush()).toBe(true);
  expect(save).toHaveBeenCalledWith(1);
  await vi.advanceTimersByTimeAsync(600);
  expect(save).toHaveBeenCalledTimes(1);
});

it("gagal: status error, nilainya tetap ada dan bisa dicoba lagi", async () => {
  const seen: SaveStatus[] = [];
  let down = true;
  const save = vi.fn(async (_: number) => {
    if (down) throw new Error("offline");
  });
  const a = createAutosave(save, (s) => seen.push(s), 600);
  a.push(7);
  expect(await a.flush()).toBe(false);
  expect(seen.at(-1)).toBe("error");
  down = false;
  expect(await a.flush()).toBe(true);
  expect(save).toHaveBeenLastCalledWith(7);
  expect(seen.at(-1)).toBe("saved");
});

it("tidak pernah menyimpan bersamaan; yang terbaru selalu terakhir", async () => {
  const order: string[] = [];
  let release!: () => void;
  const save = async (v: number) => {
    order.push("mulai" + v);
    if (v === 1) await new Promise<void>((r) => (release = r));
    order.push("selesai" + v);
  };
  const a = createAutosave(save, () => {}, 600);
  a.push(1);
  const first = a.flush();
  a.push(2);
  const second = a.flush();
  release();
  await Promise.all([first, second]);
  expect(order).toEqual(["mulai1", "selesai1", "mulai2", "selesai2"]);
});

it("gagal saat ada nilai lebih baru: nilai baru tidak tertimpa yang lama", async () => {
  let reject!: (e: Error) => void;
  const save = vi.fn((v: number) =>
    v === 1 ? new Promise<void>((_, r) => (reject = r)) : Promise.resolve()
  );
  const a = createAutosave(save, () => {}, 600);
  a.push(1);
  const f = a.flush();
  a.push(2);
  reject(new Error("offline"));
  await f;
  await a.flush();
  expect(save).toHaveBeenLastCalledWith(2);
});

it("saveBeforeLeaving: tersimpan = boleh pergi tanpa bertanya; gagal = tanya dulu", async () => {
  const ok = createAutosave(async () => {}, () => {});
  ok.push(1);
  const ask = vi.fn(async (_: "failed" | "slow") => false);
  expect(await saveBeforeLeaving(ok, ask)).toBe(true);
  expect(ask).not.toHaveBeenCalled();

  const offline = createAutosave(async () => { throw new Error("offline"); }, () => {});
  offline.push(1);
  expect(await saveBeforeLeaving(offline, ask)).toBe(false);
  expect(ask).toHaveBeenCalledWith("failed");
  expect(offline.unsaved()).toBe(true); // tetap di sini: skornya masih ada

  ask.mockResolvedValue(true);
  expect(await saveBeforeLeaving(offline, ask)).toBe(true);
  expect(offline.unsaved()).toBe(false); // pergi: dibuang, tak dicoba simpan lagi
});

it("saveBeforeLeaving: simpanan yang lambat bertanya setelah 3 detik dan tidak dibuang", async () => {
  let finish = () => {};
  const save = vi.fn((_: number) => new Promise<void>((r) => (finish = r)));
  const a = createAutosave(save, () => {});
  a.push(1);
  const ask = vi.fn(async (_: "failed" | "slow") => true);
  const leaving = saveBeforeLeaving(a, ask);
  await vi.advanceTimersByTimeAsync(2900);
  expect(ask).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(200);
  expect(ask).toHaveBeenCalledWith("slow");
  expect(await leaving).toBe(true);
  expect(a.unsaved()).toBe(true); // masih dikirim di belakang
  finish();
  expect(await a.flush()).toBe(true);
});
