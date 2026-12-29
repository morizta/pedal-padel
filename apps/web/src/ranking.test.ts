import { expect, it } from "vitest";
import { searchRanking } from "./ranking";

const r = (name: string, played: number) => ({ name, played });
const rows = [r("Andi", 5), r("Budi", 4), r("Citra", 3), r("Dodi", 2), r("Andini", 0)];

it("mencari di semua pemain, termasuk tiga teratas dan yang belum main, dengan peringkat asli", () => {
  expect(searchRanking(rows, "ANDI")).toEqual([
    { row: rows[0], rank: 1 },
    { row: rows[4], rank: null },
  ]);
  expect(searchRanking(rows, " dodi ")).toEqual([{ row: rows[3], rank: 4 }]);
  expect(searchRanking(rows, "zzz")).toEqual([]);
});
