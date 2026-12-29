/** Orang di liga: akun + roster digabung lewat ID pemain (teruji di people.test.ts). */
import type { League, LeagueMember, Player } from "./db";
import { norm } from "./players";

export interface Person {
  playerId: string;
  /** null = tamu. */
  userId: string | null;
  name: string;
  username: string | null;
  /** null = tidak punya akses ke liga (tamu, atau akun yang sudah keluar). */
  role: LeagueMember["role"] | null;
  gender: Player["gender"];
  divisionId: string | null;
}

export type PeopleFilter = "all" | "none" | "guests" | { division: string };

const RANK = { owner: 0, admin: 1, member: 2 };
const rank = (p: Person) => Math.min(p.role ? RANK[p.role] : 2, 2);

export function mergePeople(
  accounts: readonly LeagueMember[],
  players: readonly Player[],
  userOf: Record<string, string | null>,
  league: Pick<League, "memberIds" | "divisions">
): Person[] {
  const active = new Map(
    accounts.filter((a) => a.status === "member").map((a) => [a.userId, a])
  );
  return players
    .map((p) => {
      const userId = userOf[p.id] ?? null;
      const account = userId ? active.get(userId) : undefined;
      return {
        playerId: p.id,
        userId,
        name: p.name,
        username: account?.username ?? null,
        role: account?.role ?? null,
        gender: p.gender,
        divisionId:
          league.divisions.find((d) => d.memberIds.includes(p.id))?.id ?? null,
      };
    })
    .filter((p) => p.role || league.memberIds.includes(p.playerId))
    .sort(
      (a, b) =>
        rank(a) - rank(b) ||
        norm(a.name).localeCompare(norm(b.name)) ||
        a.playerId.localeCompare(b.playerId)
    );
}

/** ID pemain → nama orang lain yang sama dengannya. */
export function sameName(
  people: readonly { playerId: string; name: string }[]
): Record<string, string> {
  const out: Record<string, string> = {};
  for (const p of people) {
    const twin = people.find(
      (o) => o.playerId !== p.playerId && norm(o.name) === norm(p.name)
    );
    if (twin) out[p.playerId] = twin.name;
  }
  return out;
}

export function filterPeople(
  people: readonly Person[],
  filter: PeopleFilter,
  query: string
): Person[] {
  const q = norm(query);
  return people.filter(
    (p) =>
      (filter === "all" ||
        (filter === "guests"
          ? !p.userId
          : p.divisionId === (filter === "none" ? null : filter.division))) &&
      (norm(p.name).includes(q) ||
        (!!p.username && `@${norm(p.username)}`.includes(q)))
  );
}

/** Pilihan yang orangnya masih ada di liga (bisa saja baru dikeluarkan). */
export const stillHere = (
  picked: readonly string[],
  people: readonly { playerId: string }[]
): string[] => picked.filter((id) => people.some((p) => p.playerId === id));

/** "Budi" → "Budi 2", "Budi 3", … yang belum dipakai. */
export function freeName(name: string, taken: readonly string[]): string {
  const used = new Set(taken.map(norm));
  for (let n = 2; ; n++) {
    const next = `${name.trim()} ${n}`;
    if (!used.has(norm(next))) return next;
  }
}
