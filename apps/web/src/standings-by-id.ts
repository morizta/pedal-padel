import type { MatchResult } from "@pedal/engine";
import { norm } from "./players";

/**
 * Sesi lama tanpa ID menyimpan nama. Ganti dengan ID bila tepat satu pemain
 * pernah bernama itu; nama milik dua orang dibiarkan, tidak ditebak.
 */
export function resolveNames(
  results: readonly MatchResult[],
  known: readonly { id: string; name: string }[]
): MatchResult[] {
  const ids = new Set(known.map((k) => k.id));
  const owners = new Map<string, Set<string>>();
  for (const { id, name } of known)
    owners.set(norm(name), (owners.get(norm(name)) ?? new Set()).add(id));
  const fix = (x: string) => {
    const o = owners.get(norm(x));
    return !ids.has(x) && o?.size === 1 ? [...o][0]! : x;
  };
  const pair = (t: readonly string[]) => [fix(t[0]!), fix(t[1]!)] as [string, string];
  return results.map((r) => ({
    ...r,
    match: { ...r.match, teamA: pair(r.match.teamA), teamB: pair(r.match.teamB) },
  }));
}
