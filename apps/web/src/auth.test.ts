import { afterEach, expect, it, vi } from "vitest";
vi.mock("./db", () => ({ isUsernameTaken: vi.fn() }));
vi.mock("./push", () => ({ turnOff: async () => { throw new Error("offline"); } }));

const store = new Map<string, string>();
vi.stubGlobal("localStorage", {
  getItem: (k: string) => store.get(k) ?? null,
  setItem: (k: string, v: string) => void store.set(k, v),
  removeItem: (k: string) => void store.delete(k),
  key: (i: number) => [...store.keys()][i] ?? null,
  get length() { return store.size; },
});
vi.mock("./supabase", async () => {
  const { createClient } = await import("@supabase/supabase-js");
  return {
    supabaseEnabled: true,
    supabase: createClient("https://x.supabase.co", "k", {
      auth: { storage: localStorage, autoRefreshToken: false },
      global: { fetch: async () => { throw new TypeError("Failed to fetch"); } },
    }),
  };
});
afterEach(() => vi.restoreAllMocks());

it("keluar tanpa sinyal tetap keluar di HP ini", async () => {
  const quiet = vi.spyOn(console, "error").mockImplementation(() => {});
  store.set("push_off", "[]");
  store.set("sb-x-auth-token", JSON.stringify({
    access_token: "a.b.c", refresh_token: "r", token_type: "bearer", expires_in: 9e8, expires_at: 4102444800,
    user: { id: "u" },
  }));
  const { supabase } = await import("./supabase");
  const { signOut } = await import("./auth");
  expect((await supabase!.auth.getSession()).data.session).not.toBeNull();
  const seen: string[] = [];
  supabase!.auth.onAuthStateChange((e) => void seen.push(e));
  await signOut();
  expect((await supabase!.auth.getSession()).data.session).toBeNull();
  expect(seen).toContain("SIGNED_OUT");
  expect([...store.keys()]).toEqual(["push_off"]); // hanya data masuknya
  quiet.mockRestore();
});
