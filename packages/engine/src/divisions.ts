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
  /** Hanya main sebagian sesi: tidak diusulkan otomatis. */
  partial?: readonly PlayerId[];
}

export interface DivisionBoundary {
  upperId: string;
  lowerId: string;
  swap: number;
  /** Usulan yang turun/naik (panjang = swap bila pemain cukup). */
  down: PlayerId[];
  up: PlayerId[];
  /** Yang harus dipilih admin: seri di garis batas, atau ada yang main sebagian. */
  openDown: PlayerId[];
  openUp: PlayerId[];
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

/** rows: dari ujung yang pindah. Kosong = `swap` baris pertama sudah pasti. */
function openAt(rows: Standing[], swap: number, d: DivisionResult): PlayerId[] {
  const cmp = compareStandings(d.sortBy);
  /** Pemain yang seri melintasi garis setelah baris ke-`swap`. */
  const tied = (list: Standing[]): Standing[] => {
    const [inside, outside] = [list[swap - 1], list[swap]];
    return inside && outside && cmp(inside, outside) === 0
      ? list.filter((s) => cmp(s, inside) === 0)
      : [];
  };
  const isPartial = (s: Standing) => !!d.partial?.includes(s.playerId);
  const open = new Set(tied(rows));
  const partial = rows.filter((s, i) => isPartial(s) && (i < swap || open.has(s)));
  if (partial.length) {
    // Calon berikutnya: cukup sampai semua yang main sebagian bisa dilewati.
    const full = rows.filter((s) => !isPartial(s));
    const last = full[swap - 1] ? rows.indexOf(full[swap - 1]!) : rows.length;
    const next = rows.filter(
      (s, i) => i >= swap && (i <= last || cmp(s, rows[last]!) === 0)
    );
    for (const s of [...partial, ...next, ...tied(full)]) open.add(s);
  }
  return ids(rows.filter((s) => open.has(s)));
}

/** divisions: urut dari divisi teratas. */
export function planDivisionMoves(
  divisions: readonly DivisionResult[]
): DivisionPlan {
  const ranked = divisions.map(rankDivision);

  const boundaries = divisions.slice(0, -1).map((upper, i) => {
    const swap = upper.swapDown;
    const cut = Math.max(0, ranked[i]!.length - swap);
    return {
      upperId: upper.id,
      lowerId: divisions[i + 1]!.id,
      swap,
      down: ids(ranked[i]!.slice(cut)),
      up: ids(ranked[i + 1]!.slice(0, swap)),
      openDown: openAt([...ranked[i]!].reverse(), swap, upper).reverse(),
      openUp: openAt(ranked[i + 1]!, swap, divisions[i + 1]!),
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
