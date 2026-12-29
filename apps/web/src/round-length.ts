/** Berapa lama main: jadwal penuh, jumlah ronde, atau waktu sewa (teruji di round-length.test.ts). */
import { isMixFormat, isScheduledFormat, isTeamFormat, scheduledRounds, type RoundContext } from "./session";

export interface Length {
  by: "full" | "rounds" | "time";
  rounds: number;
  minutes: number;
  perRound: number;
}

export const FULL: Length = { by: "full", rounds: 7, minutes: 90, perRound: 12 };
/** Sama dengan batas target_rounds di database. */
export const MAX_ROUNDS = 100;

/** null = jadwal penuh / tanpa batas. */
export function targetOf(l: Length): number | null {
  if (l.by === "full") return null;
  const n = l.by === "rounds" ? l.rounds : Math.floor(l.minutes / l.perRound);
  return Math.min(MAX_ROUNDS, Math.max(1, n));
}

const many = (n: number, one: string, more = `${one}s`) => `${n} ${n === 1 ? one : more}`;

/** Yang akan didapat dengan pilihan ini, tanpa menyusun jadwal pendeknya. */
export function lengthText(
  ctx: Omit<RoundContext, "subs">,
  target: number | null
): { title: string; note: string } {
  const { format, courts, active, genders } = ctx;
  const title = (rounds: number, matches: number) =>
    `${many(rounds, "round")}, ${many(matches, "match", "matches")}`;
  if (!isScheduledFormat(format)) {
    const how = "Each round is made from the last results.";
    return target === null
      ? { title: "No limit", note: `${how} Finish whenever you like.` }
      : { title: title(target, target * courts), note: `${how} You can still play more.` };
  }

  const full = scheduledRounds(ctx, null);
  const played = full.flatMap((r) => r.matches);
  const longer = target !== null && target > full.length;
  const matches =
    target === null || target === full.length
      ? played.length
      : longer
        ? played.length + (target - full.length) * courts
        : target * courts;

  // Yang paling sedikit main selalu didahulukan, jadi jumlahnya rata per kelompok.
  const men = active.filter((p) => genders[p] === "male").length;
  const share = isMixFormat(format)
    ? [men, active.length - men].map((n) => (matches * 2) / n)
    : [(matches * 4) / active.length];
  const least = Math.floor(Math.min(...share));
  const most = Math.ceil(Math.max(...share));
  const games =
    least === most
      ? `Everyone plays ${many(least, "match", "matches")}.`
      : `Players get ${least} to ${most} matches each.`;

  const team = isTeamFormat(format);
  const pairs = () => {
    if (longer)
      return `The full schedule is ${many(full.length, "round")}, so some ${
        team ? "teams meet" : "pairs play together"
      } again.`;
    if (target !== null && target < full.length)
      return team ? "Some teams may not meet." : "Some players may not partner each other.";
    if (team) return "Every team meets every other team once.";
    const n = active.length;
    const all = played.length * 2 === (isMixFormat(format) ? men * (n - men) : (n * (n - 1)) / 2);
    const who = isMixFormat(format) ? "man partners every woman" : "one partners everyone";
    return `${all ? "Every" : "Almost every"}${isMixFormat(format) ? " " : ""}${who} once.`;
  };
  return { title: title(target ?? full.length, matches), note: `${games} ${pairs()}` };
}
