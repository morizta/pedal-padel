/** Helper murni soal pemain & roster (teruji di players.test.ts). */
export const norm = (name: string) => name.trim().toLowerCase();

/** Nama pertama yang muncul dua kali (abaikan kapital & spasi tepi). */
export function duplicateName(names: readonly string[]): string | null {
  const seen = new Set<string>();
  for (const n of names) {
    if (seen.has(norm(n))) return n.trim();
    seen.add(norm(n));
  }
  return null;
}

export const duplicateNameMessage = (name: string) =>
  `Two players are both named "${name}". Names must differ: add one of them again under another name, or change the account's name in Profile.`;

export function rosterDiff(
  current: readonly string[],
  next: readonly string[]
): { add: string[]; remove: string[] } {
  return {
    add: next.filter((id) => !current.includes(id)),
    remove: current.filter((id) => !next.includes(id)),
  };
}
