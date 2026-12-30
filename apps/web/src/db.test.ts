import { expect, it, vi } from "vitest";
import sql from "../../../supabase/schema.sql?raw";
import source from "./db.ts?raw";

// Catat tabel dan kolom tiap filter, lalu cocokkan dengan schema.sql: TypeScript
// tidak tahu kolom database, jadi salah tabel baru ketahuan di layar.
const used: [string, string][] = [];
const query = (table: string) => {
  const q: any = new Proxy(
    {},
    {
      get: (_, m: string) => {
        if (m === "then") return (ok: (r: object) => void) => ok({ data: [], error: null });
        return (col: unknown) => {
          if (["eq", "in", "gt", "is", "ilike", "order", "overlaps"].includes(m))
            used.push([table, String(col)]);
          return q;
        };
      },
    }
  );
  return q;
};
vi.mock("./supabase", () => ({
  supabase: { from: query, auth: { getSession: async () => ({ data: { session: null } }), getUser: async () => ({ data: { user: null } }) } },
}));

it("filter daftar publik memakai kolom yang ada di tabelnya", async () => {
  const db = await import("./db");
  await Promise.all([db.discoverLeagues(), db.discoverEvents(), db.latestEvents(1), db.upcomingPlans(1)]);
  const defs = (t: string) =>
    [
      ...sql.matchAll(new RegExp(`create table if not exists public\\.${t} \\([\\s\\S]*?\\n\\);`, "g")),
      ...sql.matchAll(new RegExp(`alter table public\\.${t}\\s[\\s\\S]*?;`, "g")),
    ].join("\n") + "created_at";
  expect(used.length).toBeGreaterThan(5);
  expect(used.filter(([t, c]) => !new RegExp(`\\b${c}\\b`).test(defs(t)))).toEqual([]);
});

it("kode undangan tidak lagi lewat kolom publik leagues.join_code", () => expect(source).not.toMatch(/join_code\b/));

it("club yang terakhir ada sesinya tampil paling atas", async () => {
  const { recentFirst } = await import("./db");
  const club = (id: string, created_at: string, session?: string) => ({
    leagues: { id, created_at, events: session ? [{ created_at: session }] : [] },
  });
  const rows = [
    club("lama", "2026-01-01T00:00:00Z", "2026-02-01T00:00:00Z"),
    club("baru-kosong", "2026-05-01T00:00:00Z"),
    club("ramai", "2025-01-01T00:00:00Z", "2026-12-01T00:00:00Z"),
  ];
  expect(recentFirst(rows).map((r) => r.leagues.id)).toEqual(["ramai", "baru-kosong", "lama"]);
});

it("orang yang belum masuk tetap melihat sesi club", async () => {
  const { listEvents } = await import("./db");
  used.length = 0;
  await listEvents("club-1");
  expect(used).toContainEqual(["events", "league_id"]);
});
