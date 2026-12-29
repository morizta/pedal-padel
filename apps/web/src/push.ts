/** Notifikasi di HP ini: izin, langganan, dan pilihan jenisnya. */
import { dropPush, pushKey, savePush } from "./db";

/** Kelompok yang bisa dimatikan; dicocokkan dengan jenis kabar di queue_push (schema.sql). */
export type PushGroup = "sessions" | "clubs" | "admin";
/** install = iPhone, harus lewat Home Screen dulu. hidden = tidak ditawarkan. */
export type PushState = "hidden" | "install" | "blocked" | "off" | "on";

export function pushState(o: {
  key: string | null;
  supported: boolean;
  ios: boolean;
  standalone: boolean;
  permission: NotificationPermission;
  subscribed: boolean;
}): PushState {
  if (!o.key) return "hidden";
  if (o.ios && !o.standalone) return "install";
  if (!o.supported) return "hidden";
  if (o.permission === "denied") return "blocked";
  return o.permission === "granted" && o.subscribed ? "on" : "off";
}

let key: string | null = null;
async function serverKey(): Promise<string | null> {
  return (key ??= await pushKey());
}

const subscription = async () =>
  (await (await navigator.serviceWorker?.getRegistration())?.pushManager?.getSubscription()) ?? null;

/** Keadaan HP ini. Gagal memuat = tidak ditawarkan. */
export async function readState(): Promise<PushState> {
  const supported = "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
  return pushState({
    key: await serverKey().catch(() => null),
    supported,
    // iPad mengaku Mac, tetapi layarnya sentuh.
    ios: /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Mac/.test(navigator.userAgent) && navigator.maxTouchPoints > 1),
    standalone: matchMedia("(display-mode: standalone)").matches,
    permission: supported ? Notification.permission : "default",
    subscribed: supported && (await subscription()) !== null,
  });
}

const STORE = "push_off";
/** Pilihan milik HP ini, bukan milik akun. */
export function savedOff(): PushGroup[] {
  try {
    return JSON.parse(localStorage.getItem(STORE) ?? "[]");
  } catch {
    return [];
  }
}

const save = (sub: PushSubscription, off: PushGroup[]) => {
  const { endpoint, keys } = sub.toJSON();
  return savePush(endpoint!, keys!.p256dh!, keys!.auth!, off);
};

const bytes = (base64url: string) =>
  Uint8Array.from(atob(base64url.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));

/** Panggil langsung di dalam ketukan: iPhone menolak meminta izin di luar itu. */
export async function turnOn(off: PushGroup[] = savedOff()): Promise<void> {
  if ((await Notification.requestPermission()) !== "granted") return;
  await navigator.serviceWorker.register("/sw.js");
  const { pushManager } = await navigator.serviceWorker.ready;
  const old = await pushManager.getSubscription();
  const sub =
    old ??
    (await pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: bytes((await serverKey())!),
    }));
  try {
    await save(sub, off);
  } catch (e) {
    if (!old) await sub.unsubscribe(); // jangan tampak menyala padahal server tidak tahu
    throw e;
  }
  localStorage.setItem(STORE, JSON.stringify(off));
}

async function unsubscribe(): Promise<string | null> {
  const sub = await subscription();
  await sub?.unsubscribe();
  return sub?.endpoint ?? null;
}

/**
 * Akunnya keluar dari HP ini: tidak ada kabarnya yang datang atau tertinggal.
 * Server menghapus HP ini sendiri saat kiriman berikutnya ditolak.
 */
export async function forget(): Promise<void> {
  await unsubscribe();
  const reg = await navigator.serviceWorker?.getRegistration();
  for (const n of (await reg?.getNotifications()) ?? []) n.close();
  await navigator.clearAppBadge?.();
}

export async function turnOff(): Promise<void> {
  const endpoint = await unsubscribe();
  if (endpoint) await dropPush(endpoint);
}

export async function resync(): Promise<void> {
  const sub = await subscription();
  if (sub) await save(sub, savedOff());
}
