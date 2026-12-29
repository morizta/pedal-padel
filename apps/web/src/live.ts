/** Tanda langsung bahwa sebuah sesi berubah. Datanya tetap diambil lewat jalur biasa. */
import type { RealtimeChannel } from "@supabase/supabase-js";
import { supabase } from "./supabase";

const REFRESH_MS = 10_000; // cadangan bila sambungan langsungnya putus

/** Paling banyak sekali per `ms`; panggilan selama jeda dijalankan sekali di akhir. */
export function throttle(cb: () => void, ms: number): (() => void) & { cancel(): void } {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let again = false;
  const run = () => {
    again = false;
    timer = setTimeout(() => (again ? run() : (timer = undefined)), ms);
    cb();
  };
  return Object.assign(() => void (timer === undefined ? run() : (again = true)), {
    cancel() {
      clearTimeout(timer);
      timer = undefined;
      again = false;
    },
  });
}

/** Permintaan yang bisa saling menyusul. `const usable = start()` sebelum meminta;
 *  sesudahnya usable() false = jawaban yang lebih baru sudah dipakai. */
export function inOrder(): () => () => boolean {
  let asked = 0;
  let used = 0;
  return () => {
    const n = ++asked;
    return () => n > used && !!(used = n);
  };
}

/** Satu saluran per sesi. Dilepas dengan jeda: Supabase tidak bisa membuka lagi
 *  saluran yang sedang ditutup, dan layar rencana berganti ke layar sesi seketika. */
const channels = new Map<
  string,
  { channel: RealtimeChannel; listeners: Set<() => void>; closing?: ReturnType<typeof setTimeout> }
>();

function listen(id: string, cb: () => void): () => void {
  if (!supabase) return () => {};
  let c = channels.get(id);
  if (!c) {
    const listeners = new Set<() => void>();
    const tell = () => listeners.forEach((l) => l());
    const channel = supabase
      .channel(`session:${id}`)
      .on("broadcast", { event: "changed" }, tell)
      // Tersambung (lagi): ambil yang terlewat selama putus.
      .subscribe((status) => status === "SUBSCRIBED" && tell());
    c = { channel, listeners };
    channels.set(id, c);
  }
  const shared = c;
  clearTimeout(shared.closing);
  shared.listeners.add(cb);
  return () => {
    shared.listeners.delete(cb);
    if (shared.listeners.size) return;
    shared.closing = setTimeout(() => {
      channels.delete(id);
      void supabase!.removeChannel(shared.channel);
    }, 1000);
  };
}

/** Panggil cb saat sesi berubah: tanda live, tiap 10 detik, dan saat aplikasi
 *  dibuka lagi. Halaman yang tersembunyi tidak mengambil data. Hasil: pelepasnya. */
export function watchSession(id: string, cb: () => void): () => void {
  const tick = () => void (document.visibilityState === "visible" && cb());
  const signal = throttle(tick, 1000);
  const unlisten = listen(id, signal);
  const timer = setInterval(tick, REFRESH_MS);
  document.addEventListener("visibilitychange", tick);
  return () => {
    unlisten();
    signal.cancel();
    clearInterval(timer);
    document.removeEventListener("visibilitychange", tick);
  };
}
