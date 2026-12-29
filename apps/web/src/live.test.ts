import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { throttle } from "./live";

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

it("tanda pertama langsung, tanda beruntun menjadi satu di akhir", () => {
  const cb = vi.fn();
  const t = throttle(cb, 1000);
  t();
  expect(cb).toHaveBeenCalledTimes(1);
  t(); t(); t();
  vi.advanceTimersByTime(999);
  expect(cb).toHaveBeenCalledTimes(1);
  vi.advanceTimersByTime(1);
  expect(cb).toHaveBeenCalledTimes(2);
  t(); // masih dalam jeda setelah yang di akhir
  expect(cb).toHaveBeenCalledTimes(2);
  vi.advanceTimersByTime(1000);
  expect(cb).toHaveBeenCalledTimes(3);
  vi.advanceTimersByTime(5000);
  t();
  expect(cb).toHaveBeenCalledTimes(4);
});

it("cancel menghentikan yang tertunda", () => {
  const cb = vi.fn();
  const t = throttle(cb, 1000);
  t(); t();
  t.cancel();
  vi.advanceTimersByTime(5000);
  expect(cb).toHaveBeenCalledTimes(1);
});
