/**
 * Promosi/degradasi antar divisi: dari hasil event tiap divisi, usulkan siapa
 * yang turun dan naik di setiap batas. Semua dihitung dari posisi SEBELUM pindah.
 */

import { compareStandings, computeStandings } from "./standings.js";
import type { Standing, StandingsSort } from "./standings.js";
import type { MatchResult, PlayerId } from "./types.js";

export interface DivisionResult {
  id: string;
  /** Jumlah yang ditukar dengan divisi tepat di bawahnya (diabaikan di terbawah). */
  swapDown: number;
  members: readonly PlayerId[];
  results: readonly MatchResult[];
  sortBy: StandingsSort;
  compensate: boolean;
}

export interface DivisionBoundary {
  upperId: string;
  lowerId: string;
  swap: number;
  /** Usulan yang turun/naik (panjang = swap bila pemain cukup). */
  down: PlayerId[];
  up: PlayerId[];
  /** Semua pemain yang seri di garis batas; kosong bila tidak ada seri. */
  tiedDown: PlayerId[];
  tiedUp: PlayerId[];
}

export interface DivisionPlan {
  boundaries: DivisionBoundary[];
  /** Divisi yang pemainnya kurang dari jumlah naik + turun. */
  shortDivisionIds: string[];
}

/** Klasemen anggota divisi, dalam urutan yang menentukan naik/turun. */
export function rankDivision(d: DivisionResult): Standing[] {
  const members = new Set(d.members);
  // Kompensasi +M bergantung pada semua peserta, jadi saring sesudahnya.
  return computeStandings(d.results, { compensate: d.compensate })
    .filter((s) => members.has(s.playerId))
    .sort(compareStandings(d.sortBy));
}

/** divisions: urut dari divisi teratas. */
export function planDivisionMoves(
  divisions: readonly DivisionResult[]
): DivisionPlan {
  const ranked = divisions.map(rankDivision);

  /** Pemain yang seri melintasi garis antara posisi cut-1 dan cut. */
  const tiedAt = (i: number, cut: number): PlayerId[] => {
    const rows = ranked[i]!;
    const cmp = compareStandings(divisions[i]!.sortBy);
    const above = rows[cut - 1];
    const below = rows[cut];
    if (!above || !below || cmp(above, below) !== 0) return [];
    return ids(rows.filter((s) => cmp(s, above) === 0));
  };

  const boundaries = divisions.slice(0, -1).map((upper, i) => {
    const swap = upper.swapDown;
    const cut = Math.max(0, ranked[i]!.length - swap);
    return {
      upperId: upper.id,
      lowerId: divisions[i + 1]!.id,
      swap,
      down: ids(ranked[i]!.slice(cut)),
      up: ids(ranked[i + 1]!.slice(0, swap)),
      tiedDown: tiedAt(i, cut),
      tiedUp: tiedAt(i + 1, swap),
    };
  });

  const shortDivisionIds = divisions
    .filter((_, i) => {
      const moving = (boundaries[i - 1]?.swap ?? 0) + (boundaries[i]?.swap ?? 0);
      return ranked[i]!.length < moving;
    })
    .map((d) => d.id);

  return { boundaries, shortDivisionIds };
}

function ids(rows: readonly Standing[]): PlayerId[] {
  return rows.map((s) => s.playerId);
}
