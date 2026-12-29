/** Aturan tampilan sesi terencana. Murni (teruji di plan.test.ts). */
import type { DbEvent } from "./db";
import type { Format } from "./session";

const DAY = 24 * 3600_000;

type Spots = Pick<DbEvent, "capacity" | "playerIds" | "waitIds">;
export const spotsLeft = (e: Spots) => Math.max(0, (e.capacity ?? 0) - e.playerIds.length);

export function spotsLabel(e: Spots): string {
  const n = spotsLeft(e);
  if (n) return `${n} ${n === 1 ? "spot" : "spots"} left`;
  return e.waitIds.length ? `Full, ${e.waitIds.length} waiting` : "Full";
}

export function myPlace(
  e: Spots,
  myId: string | null | undefined
): "in" | "out" | { waiting: number } {
  if (!myId) return "out";
  if (e.playerIds.includes(myId)) return "in";
  const i = e.waitIds.indexOf(myId);
  return i < 0 ? "out" : { waiting: i + 1 };
}

export function waitNote(e: Spots, myId: string | null | undefined): string | null {
  const p = myPlace(e, myId);
  return typeof p === "object" ? `You're number ${p.waiting} on the waitlist` : null;
}

/** Tombol utama halaman rencana; "members" = hanya anggota club yang boleh ikut. */
export function planAction(
  e: Spots & Pick<DbEvent, "status" | "access">,
  me: { id: string | null; host: boolean; member: boolean }
): "start" | "leave" | "join" | "waitlist" | "members" | "none" {
  if (e.status !== "planned") return "none";
  if (me.host) return "start";
  if (myPlace(e, me.id) !== "out") return "leave";
  if (e.access === "club" && !me.member) return "members";
  return spotsLeft(e) ? "join" : "waitlist";
}

/** Rencana yang terlupakan hilang dari daftar 24 jam setelah jam mulainya. */
export const openPlans = <E extends { status: string; startAt: number | null }>(
  events: readonly E[],
  now: number
): E[] =>
  events
    .filter((e) => e.status === "planned" && e.startAt! > now - DAY)
    .sort((a, b) => a.startAt! - b.startAt!);

/** Centang pembuat setelah daftar peserta berubah: `before` → `now`. */
export const syncPicked = (
  picked: readonly string[],
  before: readonly string[],
  now: readonly string[]
): { picked: string[]; changed: boolean } => ({
  picked: now.filter((id) => picked.includes(id) || !before.includes(id)),
  changed: before.join() !== now.join(),
});

export const mapUrl = (place: string) =>
  `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(place)}`;

export interface PlanDraft {
  name: string;
  /** "YYYY-MM-DD" dan "HH:MM", waktu setempat. */
  day: string;
  start: string;
  end: string;
  place: string;
  capacity: number;
  access: "anyone" | "club";
  format: Format;
  notes: string;
}

export function planTimes(d: Pick<PlanDraft, "day" | "start" | "end">): {
  startAt: number;
  endAt: number | null;
} {
  const startAt = new Date(`${d.day}T${d.start}`).getTime();
  if (!d.end) return { startAt, endAt: null };
  const end = new Date(`${d.day}T${d.end}`);
  if (end.getTime() < startAt) end.setDate(end.getDate() + 1); // lewat tengah malam
  return { startAt, endAt: end.getTime() };
}

/** Alasan rencana belum bisa disimpan. `before` = jam mulai yang sudah tersimpan. */
export function planProblem(d: PlanDraft, now: number, before?: number | null): string | null {
  if (!d.day || !d.start) return "Pick a day and a start time.";
  const { startAt, endAt } = planTimes(d);
  if (startAt < now && startAt !== before) return "That time has already passed.";
  if (endAt === startAt) return "The end time is the same as the start time.";
  return null;
}

const pad = (n: number) => String(n).padStart(2, "0");
export const dayOf = (t: number) => {
  const d = new Date(t);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};
const timeOf = (t: number | null) =>
  t === null ? "" : `${pad(new Date(t).getHours())}:${pad(new Date(t).getMinutes())}`;

/** `when` = label jam mulainya. */
export const planTimeRange = (e: Pick<DbEvent, "endAt">, when: string) =>
  e.endAt ? `${when} to ${timeOf(e.endAt)}` : when;

export const draftOf = (
  e: Pick<
    DbEvent,
    "name" | "startAt" | "endAt" | "place" | "capacity" | "access" | "format" | "notes"
  >
): PlanDraft => ({
  name: e.name,
  day: dayOf(e.startAt!),
  start: timeOf(e.startAt),
  end: timeOf(e.endAt),
  place: e.place ?? "",
  capacity: e.capacity!,
  access: e.access!,
  format: e.format,
  notes: e.notes ?? "",
});
