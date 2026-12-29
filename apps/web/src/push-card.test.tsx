import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
vi.mock("./supabase", () => ({ supabase: null, supabaseEnabled: false }));
import type { PushState } from "./push";
import { PushCardView, TellMeView } from "./push-card";

const props = { off: [], busy: false, problem: null, onTurnOn: () => {}, onTurnOff: () => {}, onOff: () => {} };
const html = (state: PushState, o: object = {}) =>
  renderToStaticMarkup(<PushCardView state={state} {...props} {...o} />);
const text = (h: string) => h.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");

it("lima keadaan", () => {
  expect(html("hidden")).toBe("");
  expect(text(html("install"))).toContain("Tap Share, then Add to Home Screen");
  expect(html("install")).not.toContain("<button");
  expect(text(html("off"))).toContain("Turn on");
  expect(text(html("blocked"))).toMatch(/blocked/i);
  expect(html("blocked")).not.toContain("<button");
  const on = text(html("on"));
  for (const label of ["Sessions I'm in", "New sessions in my clubs", "Club admin", "Turn off"])
    expect(on.replace(/&#x27;/g, "'")).toContain(label);
});

it("pilihan yang dimatikan tidak tercentang", () => {
  expect(html("on").match(/checked=""/g)).toHaveLength(3);
  expect(html("on", { off: ["clubs"] }).match(/checked=""/g)).toHaveLength(2);
});

it("kegagalan terlihat", () => {
  expect(html("off", { problem: "offline" })).toContain('role="alert"');
});

it("tombol di sesi: hanya saat bisa dinyalakan", () => {
  const t = (state: PushState, hint = false) =>
    text(renderToStaticMarkup(<TellMeView state={state} hint={hint} busy={false} problem={null} onTap={() => {}} />));
  expect(t("off")).toContain("Tell me if this changes");
  expect(t("install")).toContain("Tell me if this changes");
  expect(t("install")).not.toContain("Add to Home Screen");
  expect(t("install", true)).toContain("Tap Share, then Add to Home Screen");
  for (const s of ["hidden", "on", "blocked"] as const) expect(t(s)).toBe("");
  expect(t("blocked", true)).toMatch(/blocked/i); // baru saja ditolak
  expect(t("on", true)).toMatch(/phone/i); // baru saja dinyalakan
});
