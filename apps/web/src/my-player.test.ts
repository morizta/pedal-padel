import { expect, it, vi } from "vitest";

const boom = { data: null, error: new Error("boom") };
vi.mock("./supabase", () => {
  const q: any = new Proxy(() => q, {
    get: (_, k) => (k === "then" ? (ok: any) => ok(boom) : () => q),
    apply: () => q,
  });
  return {
    supabase: {
      from: () => q,
      auth: {
        getUser: async () => ({ data: { user: { id: "u" } } }),
        getSession: async () => ({ data: { session: { user: { id: "u" } } } }),
      },
    },
  };
});
import { myInvolvedEvents, myPlayerId } from "./db";

it("gagal mencari pemain saya = error, bukan 'tidak punya sesi'", async () => {
  await expect(myPlayerId()).rejects.toThrow("boom");
  await expect(myInvolvedEvents()).rejects.toThrow("boom");
});
