/** Link "Is this you?" dan ringkasan merge; halaman yang menunggu login. */
import { fmtDate } from "./ui";

const KEY = "sicopa-return";
const DAY = 86_400_000;

export const claimUrl = (code: string, origin = window.location.origin) =>
  `${origin}/claim/${code}`;

/** Ingat halaman ini selama orangnya masuk: Google dan email verifikasi kembali ke Home. */
export function keepReturn(path: string, now = Date.now()) {
  try {
    localStorage.setItem(KEY, JSON.stringify({ path, at: now }));
  } catch {
    // Mode privat: orangnya tinggal membuka linknya lagi.
  }
}

export function takeReturn(now = Date.now()): string | null {
  try {
    const { path, at } = JSON.parse(localStorage.getItem(KEY) ?? "{}");
    localStorage.removeItem(KEY);
    // Hanya alamat di aplikasi ini: "//situs.lain" juga diawali garis miring.
    return typeof path === "string" && /^\/(?![/\\])/.test(path) && now - at < DAY ? path : null;
  } catch {
    return null;
  }
}

export const mergeSummary = (m: { sessions: number; at: number }) =>
  `${m.sessions} ${m.sessions === 1 ? "session" : "sessions"}, ${fmtDate(m.at)}`;
