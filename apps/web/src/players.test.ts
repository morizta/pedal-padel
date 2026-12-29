import { describe, it, expect } from "vitest";
import { duplicateName, mergeConflict, placementClash, replacePlayer, rosterDiff } from "./players";

describe("duplicateName", () => {
  it("mengabaikan kapital dan spasi tepi", () => {
    expect(duplicateName(["Budi", " budi "])).toBe("budi");
  });
  it("null bila semua berbeda", () => {
    expect(duplicateName(["Budi", "Beni"])).toBeNull();
  });
});

describe("rosterDiff", () => {
  it("hanya selisihnya, supaya divisi pemain yang tetap tidak hilang", () => {
    expect(rosterDiff(["a", "b"], ["b", "c"])).toEqual({ add: ["c"], remove: ["a"] });
  });
});

describe("replacePlayer", () => {
  const event = (name: string, ids: string[]) => ({
    players: [name, "B", "C", "D", "E"],
    playerIds: ids,
    teams: [[name, "B"]] as [string, string][],
    rounds: [
      {
        index: 0,
        matches: [
          {
            court: 1,
            teamA: [name, "B"] as [string, string],
            teamB: ["C", "D"] as [string, string],
          },
        ],
        resting: ["E"],
      },
      { index: 1, matches: [], resting: [name] },
    ],
  });
  const guest = { id: "g1", name: "Budi" };
  const account = { id: "u1", name: "Budi S" };
  const ids = ["g1", "b", "c", "d", "e"];
  const merged = event("Budi S", ["u1", "b", "c", "d", "e"]);

  it("mengganti nama dan ID di semua tempat", () => {
    expect(replacePlayer(event("Budi", ids), guest, account)).toEqual(merged);
  });
  it("nama snapshot lama ditemukan lewat ID", () => {
    expect(replacePlayer(event("Budi Lama", ids), guest, account)).toEqual(merged);
  });
  it("nama sama: ID tetap diganti", () => {
    expect(replacePlayer(event("Budi", ids), guest, { id: "u1", name: "Budi" })).toEqual(
      event("Budi", ["u1", "b", "c", "d", "e"])
    );
  });
  it("pemain lain yang kebetulan bernama sama tidak tersentuh", () => {
    const other = event("Budi", ["x9", "b", "c", "d", "e"]);
    expect(replacePlayer(other, guest, account)).toEqual(other);
  });
  it("event lama tanpa ID diganti lewat nama", () => {
    expect(replacePlayer(event("Budi", []), guest, account)).toEqual(event("Budi S", []));
  });

  it("bentrok bila akun sudah ikut event yang sama", () => {
    expect(mergeConflict(event("Budi", ["g1", "u1", "c", "d", "e"]), guest, account)).toBe(true);
    expect(mergeConflict(event("Budi", ids), guest, { id: "u1", name: "B" })).toBe(true);
    expect(mergeConflict(event("Budi", ids), guest, { id: "u1", name: "Budi" })).toBe(false);
    expect(mergeConflict(event("Lain", ["x9"]), guest, account)).toBe(false);
  });
});

describe("placementClash", () => {
  const players = [
    { id: "a", name: "Budi", divisionId: "L1" },
    { id: "b", name: " budi", divisionId: null },
    { id: "c", name: "Citra", divisionId: null },
  ];
  it("nama kembar di divisi LAIN pun ditolak, karena bisa bertemu setelah naik/turun", () => {
    expect(placementClash(players, "b")).toBe(true);
  });
  it("nama unik, diri sendiri, dan yang belum ditempatkan tidak bentrok", () => {
    expect(placementClash(players, "c")).toBe(false);
    expect(placementClash(players, "a")).toBe(false);
  });
});
