/** Ranking club: angkanya dari database (club_ranking), pengelompokannya di sini. */
import type { ShareRow } from "./share";

export interface ClubRank {
  divisionId: string | null;
  rank: number;
  /** Urutan sebelum sesi terakhir; null = baru main di sesi terakhir, atau belum main. */
  prevRank: number | null;
  id: string;
  name: string;
  points: number;
  diff: number;
  played: number;
  wins: number;
  losses: number;
  ties: number;
}

type DivisionName = { id: string; name: string };

/** Awal bulan menurut jam HP. */
export function monthStart(now = Date.now()): string {
  const d = new Date(now);
  return new Date(d.getFullYear(), d.getMonth(), 1).toISOString();
}

/** Satu grup tanpa nama, atau satu per divisi menurut level lalu sisanya. */
export function rankGroups(
  rows: ClubRank[],
  divisions: readonly DivisionName[]
): { name: string | null; rows: ClubRank[] }[] {
  if (!divisions.length) return [{ name: null, rows }];
  const groups: { name: string | null; rows: ClubRank[] }[] = divisions.map((d) => ({
    name: d.name,
    rows: rows.filter((r) => r.divisionId === d.id),
  }));
  const rest = rows.filter((r) => !divisions.some((d) => d.id === r.divisionId));
  return rest.length ? [...groups, { name: "No division", rows: rest }] : groups;
}

export function clubPlace(
  rows: readonly ClubRank[],
  me: string | null,
  divisions: readonly DivisionName[]
): { rank: number; division: string | null } | null {
  const r = rows.find((x) => x.id === me);
  if (!r?.played) return null;
  return { rank: r.rank, division: divisions.find((d) => d.id === r.divisionId)?.name ?? null };
}

/** Positif = naik. */
export const movement = (r: ClubRank) => (r.prevRank === null ? 0 : r.prevRank - r.rank);

/** Baris gambar berbagi; yang belum main tidak punya posisi. */
export const shareRows = (rows: readonly ClubRank[]): ShareRow[] =>
  rows
    .filter((r) => r.played > 0)
    .map(({ rank, name, wins, losses, ties, diff, points }) => ({
      rank, name, wins, losses, ties, diff, points, plusM: 0,
    }));

/** Anggota divisi yang belum main ikut tampil dengan nilai 0. */
export const playedAny = (rows: readonly ClubRank[]) => rows.some((r) => r.played > 0);
