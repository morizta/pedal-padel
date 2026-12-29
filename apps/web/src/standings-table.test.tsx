import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { zeroStanding } from "./standings";
import { StandingsTable } from "./standings-table";

const rows = [
  { ...zeroStanding("a"), points: 40, compensation: 13, adjustedPoints: 53 },
  { ...zeroStanding("c"), points: 45, compensation: 0, adjustedPoints: 45 },
];
const text = (el: JSX.Element) => renderToStaticMarkup(el).replace(/<[^>]+>/g, " ");

it("compensated: P yang tampil sama dengan yang menentukan urutan", () => {
  const t = text(<StandingsTable standings={rows} compensated />);
  expect(t).toMatch(/a\s+53\s+\+13/);
  expect(t).toMatch(/c\s+45\s+0-0-0/);
});

it("klasemen total tetap poin mentah", () =>
  expect(text(<StandingsTable standings={rows} />)).toMatch(/a\s+40\s+0-0-0/));

it("garis naik/turun menyebut bila admin yang menentukan", () => {
  const t = text(<StandingsTable standings={rows} up={1} down={1} undecidedUp />);
  expect(t).toMatch(/Top 1 goes up, admin decides/);
  expect(t).toMatch(/Bottom 1 goes down(?!, admin)/);
});

it("nama jadi tombol ke halaman pemain hanya bila ID-nya dikenal", () => {
  const html = renderToStaticMarkup(<StandingsTable standings={rows} names={{ a: "Andi" }} onOpen={() => {}} />);
  expect(html).toMatch(/<button[^>]*>Andi<\/button>/);
  expect(html.match(/<button/g)).toHaveLength(1);
});

it("nomor dan pergerakan dari database: seri bernomor sama, arahnya terbaca", () => {
  const place = { a: { rank: 1, move: 2 }, c: { rank: 1, move: -3 } } as Record<string, { rank: number; move: number }>;
  const t = text(<StandingsTable standings={rows} placeOf={(id) => place[id]!} />);
  expect(t.match(/\s1\s/g)).toHaveLength(2);
  expect(t).toMatch(/up\s+2/);
  expect(t).toMatch(/down\s+3/);
});

it("nomor 0 = belum main: tanpa nomor, bukan juara", () => {
  const t = text(<StandingsTable standings={[zeroStanding("z")]} placeOf={() => ({ rank: 0, move: 0 })} />);
  expect(t).toMatch(/–\s+z/);
});
