import { beforeEach, expect, it, vi } from "vitest";
import { claimUrl, keepReturn, mergeSummary, takeReturn } from "./claims";
import { pathToView } from "./routes";

const HOUR = 3_600_000;
let store: Record<string, string>;
beforeEach(() => {
  store = {};
  vi.stubGlobal("localStorage", {
    getItem: (k: string) => store[k] ?? null,
    setItem: (k: string, v: string) => void (store[k] = v),
    removeItem: (k: string) => void delete store[k],
  });
});

it("alamat bertahan melewati login, sekali ambil", () => {
  keepReturn("/claim/abc", 0);
  expect(takeReturn(23 * HOUR)).toBe("/claim/abc");
  expect(takeReturn(23 * HOUR)).toBeNull();
});

it("alamat basi atau rusak diabaikan", () => {
  keepReturn("/claim/abc", 0);
  expect(takeReturn(25 * HOUR)).toBeNull();
  store["sicopa-return"] = "{";
  expect(takeReturn(0)).toBeNull();
});

it("alamat ke situs lain ditolak", () => {
  for (const path of ["//evil.com", "https://evil.com", "/\\evil.com", ""]) {
    keepReturn(path, 0);
    expect(takeReturn(0)).toBeNull();
  }
});

it("localStorage ditolak browser: tidak menggagalkan halaman", () => {
  const no = () => {
    throw new Error("denied");
  };
  vi.stubGlobal("localStorage", { getItem: no, setItem: no, removeItem: no });
  expect(() => keepReturn("/claim/abc", 0)).not.toThrow();
  expect(takeReturn(0)).toBeNull();
});

it("alamat link membuka halaman klaim", () => {
  const u = new URL(claimUrl("a1b2", "https://sicopa.cloud"));
  expect(pathToView(u.pathname, u.search)).toEqual({ t: "claim", code: "a1b2" });
});

it("ringkasan merge", () => {
  const at = new Date(2026, 11, 30).getTime();
  expect(mergeSummary({ sessions: 1, at })).toBe("1 session, 30 Dec 2026");
  expect(mergeSummary({ sessions: 3, at })).toBe("3 sessions, 30 Dec 2026");
});
