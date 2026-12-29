import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { ClubList, ClubPicker, findClubs } from "./club-picker";

const clubs = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `c${i}`, name: `Club ${i}` }));
const list = (n: number, now?: string, other?: { id: string; name: string }) =>
  renderToStaticMarkup(<ClubList mine={clubs(n)} other={other} now={now} onPick={() => {}} />);

it("mencari nama club tanpa peduli huruf besar dan spasi di ujung", () => {
  const all = [{ name: "SiCopa X" }, { name: "Senayan" }];
  expect(findClubs(all, " sicopa ")).toEqual([all[0]]);
  expect(findClubs(all, "  ")).toEqual(all);
});

it("tombolnya menulis ranking yang sedang dibuka, bukan semua club", () => {
  const html = renderToStaticMarkup(<ClubPicker mine={clubs(100)} current={undefined} label="Everyone" onPick={() => {}} />);
  expect(html).toContain("Everyone");
  expect(html).not.toContain("Club 1");
});

it("pencarian hanya muncul kalau clubnya lebih dari 8", () => {
  expect(list(8)).not.toContain('type="search"');
  expect(list(9)).toContain('type="search"');
});

it("menandai satu pilihan, dan club dari link tidak masuk My clubs", () => {
  expect(list(3).match(/aria-current="true"/g)).toHaveLength(1);
  const html = list(2, "x", { id: "x", name: "Tamu Club" });
  expect(html.match(/aria-current="true"/g)).toHaveLength(1);
  expect(html.indexOf("Tamu Club")).toBeLessThan(html.indexOf("My clubs"));
});
