/** Helper murni soal pemain & roster (teruji di players.test.ts). */
import type { DbEvent } from "./db";

type Ref = { id: string; name: string };
type EventPlayers = Pick<DbEvent, "players" | "playerIds" | "teams" | "rounds">;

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

/** Nama dibandingkan di SEMUA divisi: naik/turun bisa mempertemukan keduanya. */
export function placementClash(
  players: readonly { id: string; name: string; divisionId: string | null }[],
  playerId: string
): boolean {
  const name = players.find((p) => p.id === playerId)?.name ?? "";
  return players.some(
    (p) => p.id !== playerId && p.divisionId && norm(p.name) === norm(name)
  );
}

export function rosterDiff(
  current: readonly string[],
  next: readonly string[]
): { add: string[]; remove: string[] } {
  return {
    add: next.filter((id) => !current.includes(id)),
    remove: current.filter((id) => !next.includes(id)),
  };
}

/** Posisi pemain di event: lewat ID; nama hanya untuk event lama tanpa ID. */
export function playerIndex(
  e: Pick<DbEvent, "players" | "playerIds">,
  p: Ref
): number {
  const byId = e.playerIds.indexOf(p.id);
  return byId >= 0
    ? byId
    : e.players.findIndex((n, i) => n === p.name && !e.playerIds[i]);
}

/** true bila `to` (atau orang lain bernama sama) sudah ada di event milik `from`. */
export function mergeConflict(
  e: Pick<DbEvent, "players" | "playerIds">,
  from: Ref,
  to: Ref
): boolean {
  const i = playerIndex(e, from);
  return (
    i >= 0 &&
    (e.playerIds.includes(to.id) ||
      e.players.some((n, j) => j !== i && n === to.name))
  );
}

/** Ganti satu peserta di seluruh data event (nama snapshot + ID). */
export function replacePlayer(e: EventPlayers, from: Ref, to: Ref): EventPlayers {
  const i = playerIndex(e, from);
  if (i < 0) return e;
  const old = e.players[i];
  const rn = (n: string) => (n === old ? to.name : n);
  const pair = (t: readonly [string, string]) =>
    [rn(t[0]), rn(t[1])] as [string, string];
  return {
    players: e.players.map(rn),
    playerIds: e.playerIds.map((id) => (id === from.id ? to.id : id)),
    teams: e.teams.map(pair),
    rounds: e.rounds.map((r) => ({
      ...r,
      resting: (r.resting ?? []).map(rn),
      matches: r.matches.map((m) => ({
        ...m,
        teamA: pair(m.teamA),
        teamB: pair(m.teamB),
      })),
    })),
  };
}
