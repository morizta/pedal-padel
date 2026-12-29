import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { NoticeList } from "./notifications-screen";

const show = (list: Parameters<typeof NoticeList>[0]["notices"]) =>
  renderToStaticMarkup(<NoticeList notices={list} now={Date.now()} onNavigate={() => {}} />);

it("kosong", () => expect(show([])).toContain("Nothing new yet."));

it("yang belum dibaca ditandai dengan teks", () => {
  const n = { id: "a", kind: "accepted", eventId: null, leagueId: "L", data: { club: "Senayan" }, at: Date.now() };
  expect(show([{ ...n, read: false }])).toMatch(/>New</);
  expect(show([{ ...n, read: true }])).not.toMatch(/>New</);
});
