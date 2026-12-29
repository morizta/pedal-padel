/**
 * Service worker: hanya notifikasi. Tanpa `fetch` dan tanpa cache, jadi tidak
 * pernah menyajikan versi aplikasi yang lama. Dibangun menjadi dist/sw.js.
 */
import { noticeText, noticeView } from "./notices";
import { viewToPath } from "./paths";

/** Payload dari push_take(). Apa pun isinya, hasilnya notifikasi yang masuk akal. */
export function toNotification(
  payload: unknown,
  now: number
): { title: string; body: string; tag: string; path: string } {
  const p = (payload ?? {}) as Record<string, unknown>;
  const str = (k: string) => (typeof p[k] === "string" ? (p[k] as string) : null);
  const kind = str("kind") ?? "";
  const data = (p.data ?? {}) as Record<string, unknown>;
  const { title, note } = noticeText({ kind, data }, now);
  const eventId = str("eventId");
  const view = noticeView({
    id: "", kind, eventId, leagueId: str("leagueId"), data, at: now, read: false,
  });
  return {
    title,
    body: note ?? "",
    // Kabar terbaru menggantikan yang lama; satu sesi satu, supaya "starts at 19:00"
    // tidak berdampingan dengan "moved to 20:00".
    tag: eventId ? `session:${eventId}` : `${kind}:${str("ref") ?? ""}`,
    path: view ? viewToPath(view) : "/notifications",
  };
}

// tsconfig memakai tipe DOM, yang tidak mengenal service worker.
interface Tab {
  visibilityState: string;
  focus(): Promise<unknown>;
  postMessage(m: unknown): void;
}
interface WorkerScope {
  clients?: {
    matchAll(o: object): Promise<Tab[]>;
    openWindow(path: string): Promise<unknown>;
    claim(): Promise<void>;
  };
  registration: { showNotification(title: string, o: object): Promise<void> };
  skipWaiting(): Promise<void>;
  addEventListener(
    type: string,
    f: (e: {
      waitUntil(p: Promise<unknown>): void;
      data: { json(): unknown } | null;
      notification: { data: string; close(): void };
    }) => void
  ): void;
}
const sw = globalThis as unknown as WorkerScope;

if (sw.clients) {
  const { clients } = sw;
  sw.addEventListener("install", (e) => e.waitUntil(sw.skipWaiting()));
  sw.addEventListener("activate", (e) => e.waitUntil(clients.claim()));
  sw.addEventListener("push", (e) => {
    // iPhone mencabut izin bila ada push tanpa notifikasi, jadi selalu tampilkan sesuatu.
    let payload: unknown = null;
    try {
      payload = e.data?.json();
    } catch {
      /* "Something changed" */
    }
    const { title, body, tag, path } = toNotification(payload, Date.now());
    e.waitUntil(
      sw.registration.showNotification(title, { body, tag, renotify: true, data: path, icon: "/icon-192.png" })
    );
  });
  sw.addEventListener("notificationclick", (e) => {
    e.notification.close();
    const path = e.notification.data;
    e.waitUntil(
      clients.matchAll({ type: "window", includeUncontrolled: true }).then((tabs) => {
        const tab = tabs.find((t) => t.visibilityState === "visible") ?? tabs[0];
        if (!tab) return clients.openWindow(path);
        tab.postMessage({ type: "open", path });
        return tab.focus();
      })
    );
  });
}
