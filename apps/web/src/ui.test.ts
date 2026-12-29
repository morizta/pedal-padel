import { describe, it, expect } from "vitest";
import { errMsg } from "./ui";

describe("errMsg", () => {
  it("membaca pesan error Supabase (objek biasa, bukan Error)", () => {
    expect(errMsg({ code: "P0001", message: "This round is confirmed." })).toBe(
      "This round is confirmed."
    );
  });
  it("Error dan nilai lain", () => {
    expect(errMsg(new Error("x"))).toBe("x");
    expect(errMsg("y")).toBe("y");
  });
});
