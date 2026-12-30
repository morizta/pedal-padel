import { expect, it, vi } from "vitest";
import { limitLogout } from "./supabase";

/** Server yang tidak pernah menjawab, sampai permintaannya dibatalkan. */
const silent = vi.fn(
  (_: RequestInfo | URL, init?: RequestInit) =>
    new Promise<Response>((_ok, fail) =>
      init?.signal?.addEventListener("abort", () => fail(init.signal!.reason))
    )
);

it("logout yang tidak dijawab server dibatalkan, permintaan lain tidak dibatasi", async () => {
  const f = limitLogout(silent as typeof fetch, 20);
  await expect(f("https://x.supabase.co/auth/v1/logout?scope=global", { method: "POST" })).rejects.toThrow();
  void f("https://x.supabase.co/rest/v1/events", { method: "GET" });
  expect(silent.mock.lastCall![1]!.signal).toBeUndefined();
});
