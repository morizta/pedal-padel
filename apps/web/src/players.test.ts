import { describe, it, expect } from "vitest";
import { duplicateName, rosterDiff } from "./players";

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
