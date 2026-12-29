import { describe, expect, it } from "vitest";
import type { League, LeagueMember, Player } from "./db";
import { filterPeople, freeName, mergePeople, sameName, stillHere } from "./people";

const acc = (
  userId: string,
  role: LeagueMember["role"] = "member",
  status: LeagueMember["status"] = "member"
): LeagueMember => ({ userId, role, status, name: "?", username: `@${userId}`.slice(1), avatarUrl: null });
const pl = (id: string, name: string, isGuest = true): Player => ({ id, name, isGuest, gender: null });
const league = {
  memberIds: ["pA", "g1", "pOut"],
  divisions: [
    { id: "d1", memberIds: ["pA"] },
    { id: "d2", memberIds: ["g1"] },
  ],
} as unknown as League;
const players = [
  pl("pZ", "Zaki", false),
  pl("pA", "Budi", false),
  pl("g1", " budi"),
  pl("pOut", "Keluar", false),
  pl("pAdm", "Yani", false),
  pl("pPend", "Pending", false),
];
const userOf = { pZ: "z", pA: "a", pOut: "out", pAdm: "adm", pPend: "pend" };
const people = mergePeople(
  [acc("a"), acc("adm", "admin"), acc("z", "owner"), acc("pend", "member", "pending")],
  players,
  userOf,
  league
);
const by = (id: string) => people.find((p) => p.playerId === id);

describe("mergePeople", () => {
  it("akun yang juga di roster tampil sekali, dengan peran dan divisi", () => {
    expect(people.filter((p) => p.playerId === "pA")).toHaveLength(1);
    expect(by("pA")).toMatchObject({ role: "member", divisionId: "d1", userId: "a", username: "a" });
  });
  it("akun di luar roster tetap tampil tanpa divisi", () => {
    expect(by("pZ")).toMatchObject({ role: "owner", divisionId: null });
  });
  it("akun dan tamu bernama sama tampil dua baris dan ditandai", () => {
    expect(by("g1")).toMatchObject({ userId: null, role: null, divisionId: "d2" });
    expect(sameName(people)).toEqual({ pA: " budi", g1: "Budi" });
  });
  it("akun pending tidak ikut", () => expect(by("pPend")).toBeUndefined());
  it("akun yang sudah keluar tetap di roster", () => {
    expect(by("pOut")).toMatchObject({ role: null, userId: "out" });
  });
  it("urut pemilik, admin, lalu nama", () => {
    expect(people.map((p) => p.playerId)).toEqual(["pZ", "pAdm", "g1", "pA", "pOut"]);
  });
});

it("filterPeople: filter dan pencarian", () => {
  const ids = (...a: Parameters<typeof filterPeople> extends [unknown, ...infer R] ? R : never) =>
    filterPeople(people, ...a).map((p) => p.playerId);
  expect(ids("all", "")).toHaveLength(5);
  expect(ids("guests", "")).toEqual(["g1"]);
  expect(ids("none", "")).toEqual(["pZ", "pAdm", "pOut"]);
  expect(ids({ division: "d1" }, "")).toEqual(["pA"]);
  expect(ids("all", " BUD ")).toEqual(["g1", "pA"]);
  expect(ids("all", "@adm")).toEqual(["pAdm"]);
});

it("freeName: angka naik sampai bebas", () => {
  expect(freeName("Budi", ["Budi"])).toBe("Budi 2");
  expect(freeName(" Budi ", ["budi", " BUDI 2"])).toBe("Budi 3");
});

it("stillHere: orang yang sudah dikeluarkan tidak ikut dipindahkan", () => {
  expect(stillHere(["pA", "hilang", "g1"], people)).toEqual(["pA", "g1"]);
});
