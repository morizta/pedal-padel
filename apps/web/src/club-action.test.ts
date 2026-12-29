import { expect, it } from "vitest";
import { clubAction, inviteUrl } from "./club-action";

it.each([
  ["admin", { visibility: "private", myRole: "owner", myStatus: "member" }],
  ["admin", { visibility: "public", myRole: "admin", myStatus: "member" }],
  ["member", { visibility: "public", myRole: "member", myStatus: "member" }],
  ["ask", { visibility: "public", myRole: null, myStatus: null }],
  ["sent", { visibility: "public", myRole: null, myStatus: "pending" }],
  ["private", { visibility: "private", myRole: null, myStatus: null }],
  // Diminta selagi Public, lalu clubnya menjadi Private: permintaannya masih ada.
  ["sent", { visibility: "private", myRole: null, myStatus: "pending" }],
] as const)("%s", (want, club) => expect(clubAction(club)).toBe(want));

it("link undangan: halaman club, atau kode untuk club Private", () => {
  expect(inviteUrl({ id: "L", visibility: "public" }, null, "https://x")).toBe("https://x/club/L");
  expect(inviteUrl({ id: "L", visibility: "private" }, "AB12CD34", "https://x")).toBe("https://x/join/AB12CD34");
  expect(inviteUrl({ id: "L", visibility: "private" }, null, "https://x")).toBeNull();
});
