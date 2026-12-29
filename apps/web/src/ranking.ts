/** Pencarian di halaman Ranking: semua pemain, dengan peringkat aslinya. Murni (teruji). */
export function searchRanking<R extends { name: string; played: number }>(
  rows: readonly R[], // yang sudah main dulu, urut rating
  term: string
): { row: R; rank: number | null }[] {
  const t = term.trim().toLowerCase();
  return rows
    .map((row, i) => ({ row, rank: row.played > 0 ? i + 1 : null }))
    .filter(({ row }) => row.name.toLowerCase().includes(t));
}
