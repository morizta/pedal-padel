/** Yang ditawarkan kepala halaman club kepada orang yang membukanya. */
import type { League } from "./db";

type Seen = Pick<League, "visibility" | "myRole" | "myStatus">;

export function clubAction(c: Seen): "admin" | "member" | "ask" | "sent" | "private" {
  if (c.myRole === "owner" || c.myRole === "admin") return "admin";
  if (c.myRole) return "member";
  if (c.myStatus === "pending") return "sent";
  return c.visibility === "public" ? "ask" : "private";
}

/** Null = club Private yang kodenya belum dimuat. */
export const inviteUrl = (
  c: Pick<League, "id" | "visibility">,
  code: string | null,
  origin = window.location.origin
) =>
  c.visibility === "public" ? `${origin}/club/${c.id}` : code && `${origin}/join/${code}`;
