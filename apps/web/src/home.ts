/** Sesi mana yang tampil di Home dan apa judulnya. Murni (teruji di home.test.ts). */
import type { DbEvent } from "./db";
import { openPlans } from "./plan";
import { eventStatus } from "./ui";

export type HomeEvent = Pick<
  DbEvent,
  "id" | "name" | "status" | "startAt" | "createdAt" | "updatedAt"
>;
export type HomeState = "live" | "upcoming" | "none";

/** Nama saya di sesi ini; null = saya tidak (lagi) ikut main. */
export function myNameIn(
  e: Pick<DbEvent, "players" | "playerIds" | "inactiveIds">,
  myId: string | null | undefined
): string | null {
  const i = myId && !e.inactiveIds.includes(myId) ? e.playerIds.indexOf(myId) : -1;
  return e.players[i] ?? null;
}

/** Sesi yang saya buat atau masih saya mainkan; yang sudah diganti tidak dihitung. */
export const mySessions = <
  E extends Pick<DbEvent, "ownerId" | "players" | "playerIds" | "inactiveIds">,
>(
  events: readonly E[],
  uid: string | null,
  myId: string | null
): E[] => events.filter((e) => e.ownerId === uid || myNameIn(e, myId) !== null);

const DAY = 24 * 3600_000;
const touched = (e: HomeEvent) =>
  Math.max(Date.parse(e.updatedAt) || e.createdAt, e.startAt ?? 0);

export function homeSessions<E extends HomeEvent>(
  events: readonly E[],
  now: number
): { next: E | null; state: HomeState; later: E[] } {
  const status = (e: E) => eventStatus(e, now);
  // Sesi yang lupa diselesaikan tidak boleh menempel di Home selamanya.
  const live = events
    .filter((e) => status(e) === "live" && now - touched(e) < DAY)
    .sort((a, b) => touched(b) - touched(a));
  const soon = events
    .filter((e) => status(e) === "scheduled")
    .concat(openPlans(events, now))
    .sort((a, b) => a.startAt! - b.startAt!);
  const [next = null, ...later] = [...live, ...soon];
  return { next, later, state: live.length ? "live" : soon.length ? "upcoming" : "none" };
}

/** Selisih tanggal lokal, bukan selisih 24 jam. */
function daysAway(t: number, now: number): number {
  const day = (x: number) => new Date(x).setHours(0, 0, 0, 0);
  return Math.round((day(t) - day(now)) / DAY);
}

function dayName(t: number, now: number): string {
  const d = daysAway(t, now);
  if (d === 0) return "today";
  if (d === 1) return "tomorrow";
  return new Date(t).toLocaleDateString(
    "en-GB",
    d > 1 && d < 7 ? { weekday: "long" } : { day: "numeric", month: "short" }
  );
}

/** "Tomorrow, 19:00" */
export function whenLabel(t: number, now: number): string {
  const d = dayName(t, now);
  const time = new Date(t).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
  return `${d[0]!.toUpperCase()}${d.slice(1)}, ${time}`;
}

/** `playing` false = saya membuat sesinya tetapi tidak ikut main. */
export function homeTitle(
  state: HomeState | "signedOut",
  startAt: number | null,
  now: number,
  playing = true
): string {
  if (state === "signedOut") return "Play padel, keep score, see who's on top";
  if (state === "none") return "Ready for a game?";
  if (state === "live") return playing ? "You're playing now" : "Your session is on now";
  if (startAt! < now) return playing ? "Time to play" : "Your session can start";
  const d = dayName(startAt!, now);
  const when = d === "today" || d === "tomorrow" ? d : `on ${d}`;
  return playing ? `You play ${when}` : `Your session is ${when}`;
}
