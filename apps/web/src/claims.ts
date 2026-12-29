/** Link "Is this you?": alamat, kode yang menunggu login, dan ringkasan merge. */
import { fmtDate } from "./ui";

const KEY = "sicopa-claim";
const DAY = 86_400_000;

export const claimUrl = (code: string, origin = window.location.origin) =>
  `${origin}/claim/${code}`;

/** Ingat kode selama orangnya masuk: Google dan email verifikasi kembali ke Home. */
export function keepClaim(code: string, now = Date.now()) {
  try {
    localStorage.setItem(KEY, JSON.stringify({ code, at: now }));
  } catch {
    // Mode privat: orangnya tinggal membuka linknya lagi.
  }
}

export function takeClaim(now = Date.now()): string | null {
  try {
    const { code, at } = JSON.parse(localStorage.getItem(KEY) ?? "{}");
    localStorage.removeItem(KEY);
    return typeof code === "string" && now - at < DAY ? code : null;
  } catch {
    return null;
  }
}

export const mergeSummary = (m: { sessions: number; at: number }) =>
  `${m.sessions} ${m.sessions === 1 ? "session" : "sessions"}, ${fmtDate(m.at)}`;
