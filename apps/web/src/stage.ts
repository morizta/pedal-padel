/** Logika murni satu putaran divisi (teruji di stage.test.ts). */
import type { DivisionPlan, DivisionResult } from "@pedal/engine";
import { eventResultsById, type DbEvent, type Division, type League } from "./db";
import { partialIds } from "./replace";
import { isTeamFormat } from "./session";

/** Pilihan admin per batas divisi (urut sama dengan plan.boundaries). */
export type Picks = { down: string[]; up: string[] }[];

/** Label posisi divisi ke-i (0 = teratas) dari total n. */
export function tierLabel(i: number, n: number): "Upper" | "Middle" | "Lower" {
  return i === 0 ? "Upper" : i === n - 1 ? "Lower" : "Middle";
}

/**
 * Tukar divisi ke-i dengan yang tepat di bawahnya. swapDown ikut posisi:
 * jumlah naik/turun adalah milik batasnya, bukan milik divisi.
 */
export function swapOrder(
  divisions: readonly Division[],
  i: number
): Pick<Division, "id" | "name" | "level" | "swapDown">[] {
  const upper = divisions[i]!;
  const lower = divisions[i + 1]!;
  return [
    { id: upper.id, name: upper.name, level: lower.level, swapDown: lower.swapDown },
    { id: lower.id, name: lower.name, level: upper.level, swapDown: upper.swapDown },
  ];
}

/** Event sebuah divisi pada putaran berjalan. */
export function stageEvent(
  league: League,
  events: DbEvent[],
  divisionId: string
): DbEvent | undefined {
  return events.find(
    (e) => e.divisionId === divisionId && e.stage === league.currentStage
  );
}

export function stageReady(league: League, events: DbEvent[]): boolean {
  return (
    league.divisions.length >= 2 &&
    league.divisions.every(
      (d) => stageEvent(league, events, d.id)?.status === "finished"
    )
  );
}

export function divisionResults(
  league: League,
  events: DbEvent[]
): DivisionResult[] {
  return league.divisions.map((d) =>
    divisionResult(d, stageEvent(league, events, d.id))
  );
}

/** Hasil satu divisi dengan aturan sesinya. */
export function divisionResult(
  d: Pick<Division, "id" | "swapDown" | "memberIds">,
  e: DbEvent | undefined
): DivisionResult {
  return {
    id: d.id,
    swapDown: d.swapDown,
    members: d.memberIds,
    results: e ? eventResultsById(e) : [],
    sortBy: e?.standingsSort ?? "points",
    // Klasemen tim yang tampil tidak memakai +M.
    compensate: !!e && e.compensate && !isTeamFormat(e.format),
    partial: e ? partialIds(e) : [],
  };
}

/** Sidik jari semua yang menentukan naik/turun; beda = hasil review basi. */
export function stageKey(league: League, events: DbEvent[]): string {
  return JSON.stringify([
    league.currentStage,
    league.divisions.map((d) => {
      const e = stageEvent(league, events, d.id);
      return [
        d.id,
        d.swapDown,
        [...d.memberIds].sort(),
        e && [e.id, e.status, e.rounds, e.scores, e.playerIds, e.inactiveIds],
      ];
    }),
  ]);
}

/** Pilihan awal: hanya yang pasti pindah; yang seri harus dipilih admin. */
export function initialPicks(plan: DivisionPlan): Picks {
  return plan.boundaries.map((b) => ({
    down: b.down.filter((id) => !b.openDown.includes(id)),
    up: b.up.filter((id) => !b.openUp.includes(id)),
  }));
}

/** Alasan konfirmasi belum boleh; null = siap. */
export function reviewProblem(plan: DivisionPlan, picks: Picks): string | null {
  if (plan.shortDivisionIds.length)
    return "Not enough ranked players to move. Lower the promotion number in League settings.";
  for (const [i, b] of plan.boundaries.entries()) {
    const p = picks[i]!;
    if (p.down.length !== b.swap || p.up.length !== b.swap)
      return `Pick ${b.swap} player${b.swap === 1 ? "" : "s"} for each side.`;
  }
  const moving = picks.flatMap((p) => [...p.down, ...p.up]);
  if (new Set(moving).size !== moving.length)
    return "A player cannot move both up and down.";
  return null;
}

export function movesFrom(
  plan: DivisionPlan,
  picks: Picks
): { playerId: string; toDivisionId: string }[] {
  return plan.boundaries.flatMap((b, i) => [
    ...picks[i]!.down.map((playerId) => ({ playerId, toDivisionId: b.lowerId })),
    ...picks[i]!.up.map((playerId) => ({ playerId, toDivisionId: b.upperId })),
  ]);
}
