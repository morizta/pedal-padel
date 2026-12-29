/** Kalimat dan tujuan tiap notifikasi. Murni (teruji di notices.test.ts). */
import type { Notice } from "./db";
import { whenLabel } from "./when";
import type { View } from "./paths";

export const badge = (n: number): string => (n > 9 ? "9+" : n > 0 ? String(n) : "");

/** Jenis yang tidak dikenal: tab lama setelah database diperbarui. */
export function noticeText(
  { kind, data }: Pick<Notice, "kind" | "data">,
  now: number
): { title: string; note: string | null; icon: string } {
  const text = (k: string) => (typeof data[k] === "string" && data[k]) || null;
  const name = text("name") ?? "Your session";
  const club = text("club");
  const place = text("place");
  const start = Date.parse(text("start_at") ?? "");
  const when = Number.isNaN(start) ? null : whenLabel(start, now);
  // Di tengah kalimat: "tomorrow, 19:00", tetapi "Friday, 19:00".
  const whenIn = when?.replace(/^T(?=oday|omorrow)/, "t");
  const join = (...parts: (string | null)[]) => parts.filter(Boolean).join(" · ") || null;

  switch (kind) {
    case "spot":
      return { title: `You're in: ${name}`, note: join(when, place), icon: "check_circle" };
    case "changed":
      if (data.time && whenIn)
        return { title: `${name} moved to ${whenIn}`, note: place, icon: "schedule" };
      return {
        title: place ? `${name} is now at ${place}` : `${name} has no place yet`,
        note: when,
        icon: "location_on",
      };
    case "reminder": {
      const time = when?.split(", ")[1];
      return { title: `${name} starts ${time ? `at ${time}` : "soon"}`, note: place, icon: "alarm" };
    }
    case "test":
      return { title: "Phone notifications work", note: null, icon: "check_circle" };
    case "removed":
      return { title: `You were removed from ${name}`, note: join(when, place), icon: "person_remove" };
    case "cancelled":
      return { title: `${name} was cancelled`, note: join(when, place), icon: "event_busy" };
    case "new_session":
      return {
        title: `New session in ${club ?? "your club"}${whenIn ? `: ${whenIn}` : ""}`,
        note: join(text("name"), place),
        icon: "event",
      };
    case "finished":
      return { title: `${name} is finished`, note: "See the result", icon: "emoji_events" };
    case "join_request":
      return {
        title: `${text("who") ?? "Someone"} asked to join ${club ?? "your club"}`,
        note: null,
        icon: "person_add",
      };
    case "accepted":
      return { title: `You're now a member of ${club ?? "a club"}`, note: null, icon: "groups" };
    case "claim":
      return {
        title: text("guest") ? `Is "${text("guest")}" you?` : "Did you play as a guest?",
        note: club,
        icon: "help",
      };
    case "moved": {
      const up = data.direction === "up";
      return {
        title: `You moved ${up ? "up" : "down"}${text("to") ? ` to ${text("to")}` : ""}`,
        note: club,
        icon: up ? "arrow_upward" : "arrow_downward",
      };
    }
    default:
      return { title: "Something changed", note: null, icon: "notifications" };
  }
}

export function noticeView({ kind, eventId, leagueId }: Notice): View | null {
  switch (kind) {
    case "claim":
      return { t: "home" }; // kartu persetujuannya di sana
    case "join_request":
      return leagueId ? { t: "league", id: leagueId, tab: "people" } : null;
    case "accepted":
      return leagueId ? { t: "league", id: leagueId } : null;
    case "moved":
      return leagueId ? { t: "league", id: leagueId, tab: "divisions" } : null;
    case "spot":
    case "changed":
    case "removed":
    case "cancelled":
    case "new_session":
    case "finished":
    case "reminder":
      return eventId ? { t: "session", id: eventId } : null;
    default:
      return null;
  }
}
