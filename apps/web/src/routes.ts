import { useCallback, useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { pathToView, viewToPath, type View } from "./paths";

export * from "./paths";

const here = () => window.location.pathname + window.location.search;

/** Ganti halaman dengan halus; tanpa dukungan browser atau gerak dikurangi: langsung. */
export function withTransition(update: () => void) {
  const start = (
    document as { startViewTransition?: (f: () => void) => unknown }
  ).startViewTransition?.bind(document);
  if (start && !matchMedia("(prefers-reduced-motion: reduce)").matches)
    start(() => flushSync(update));
  else update();
}

/** Kartu sesi yang ditekan membesar menjadi kepala halaman sesi (lihat .vt-session). */
function markCard(v: View) {
  if (v.t !== "session") return;
  document
    .querySelector(`[data-session="${CSS.escape(v.id)}"]`)
    ?.classList.add("vt-session");
}

/** true = boleh pindah halaman. */
type LeaveGuard = () => Promise<boolean>;
const guards = new Set<LeaveGuard>();
let asking = false;

/** Dijalankan sebelum pindah halaman (tanya atau tunggu simpanan). Hasil: pelepasnya. */
export function addLeaveGuard(g: LeaveGuard): () => void {
  guards.add(g);
  return () => void guards.delete(g);
}

export function clearLeaveGuards() {
  guards.clear();
}

export async function mayLeave(): Promise<boolean> {
  if (asking) return false; // ketukan kedua selagi menunggu
  asking = true;
  try {
    for (const g of [...guards]) if (!(await g())) return false;
    guards.clear();
    return true;
  } finally {
    asking = false;
  }
}

export interface GoOptions {
  replace?: boolean;
}

/**
 * View tersinkron ke URL. Entri yang dibuat `go` ditandai di history.state,
 * jadi `back` tahu apakah halaman sebelumnya masih di aplikasi ini.
 */
export function useRoutedView() {
  const [view, setView] = useState<View>(() =>
    pathToView(window.location.pathname, window.location.search)
  );

  const shown = useRef(viewToPath(view)); // alamat halaman yang sedang tampil

  const go = useCallback(async (v: View, { replace = false }: GoOptions = {}) => {
    if (guards.size && !(await mayLeave())) return;
    const path = viewToPath(v);
    if (replace) setView(v);
    else {
      markCard(v);
      withTransition(() => {
        setView(v);
        window.scrollTo(0, 0);
      });
    }
    shown.current = path;
    if (path === here()) return;
    // Entri pengganti mewarisi tanda entri yang digantikan.
    if (replace) window.history.replaceState(window.history.state, "", path);
    else window.history.pushState({ inApp: true }, "", path);
  }, []);

  /** Ke halaman asal; `fallback` bila dibuka langsung dari tautan. */
  const back = useCallback(
    async (fallback: View) => {
      if (guards.size && !(await mayLeave())) return;
      if (window.history.state?.inApp) window.history.back();
      else void go(fallback, { replace: true });
    },
    [go]
  );

  useEffect(() => {
    const onPop = () => {
      if (guards.size) {
        // Browser sudah pindah: kembalikan alamatnya dulu, baru tanya.
        window.history.pushState({ inApp: true }, "", shown.current);
        void mayLeave().then((ok) => ok && window.history.back());
        return;
      }
      const v = pathToView(window.location.pathname, window.location.search);
      shown.current = viewToPath(v);
      if (shown.current !== here()) // link lama di riwayat
        window.history.replaceState(window.history.state, "", shown.current);
      withTransition(() => setView(v));
    };
    window.addEventListener("popstate", onPop);
    // Normalkan URL awal agar cocok dengan view awal (mis. path tak dikenal → "/").
    const path = viewToPath(view);
    if (path !== here())
      window.history.replaceState(window.history.state, "", path);
    return () => window.removeEventListener("popstate", onPop);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return { view, go, back };
}
