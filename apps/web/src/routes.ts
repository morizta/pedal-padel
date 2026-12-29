import { useCallback, useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import type { SessionKind } from "./league-view";

const KINDS: SessionKind[] = ["matchday", "division", "mixed"];
const TABS = ["sessions", "ranking", "divisions", "people"] as const;
export type LeagueTab = (typeof TABS)[number];
/** Nama tab di link yang sudah dibagikan. */
const OLD_TABS: Record<string, LeagueTab> = { matchday: "divisions", standings: "ranking" };

export function leagueTabs(hasDivisions: boolean): readonly LeagueTab[] {
  return TABS.filter((t) => hasDivisions || t !== "divisions");
}

/** Tab yang tidak ada di jenis club ini jatuh ke tab pertama. */
export function leagueTab(
  tab: LeagueTab | undefined,
  hasDivisions: boolean
): LeagueTab {
  const tabs = leagueTabs(hasDivisions);
  return tabs.find((t) => t === tab) ?? tabs[0]!;
}

export type View =
  | { t: "home" }
  | { t: "leagues"; tab?: "sessions" | "clubs" } // Explore
  | { t: "league"; id: string; tab?: LeagueTab }
  | { t: "division"; id: string; divisionId: string }
  | { t: "leagueSettings"; id: string }
  | { t: "createLeague" }
  | {
      t: "create";
      leagueId: string | null;
      divisionId?: string;
      kind?: SessionKind;
    }
  | { t: "myEvents" }
  | { t: "myLeagues" }
  | { t: "myMatches" }
  | { t: "admin" }
  | { t: "plan"; leagueId: string | null }
  /** invite: buka lembar undangan (rencana baru saja disimpan); tidak ikut di alamat. */
  | { t: "session"; id: string; invite?: boolean }
  /** club: ranking club itu; kosong = global. */
  | { t: "leaderboard"; club?: string }
  | { t: "player"; id: string }
  | { t: "claim"; code: string }
  | { t: "join"; code: string }
  | { t: "notifications" }
  /** Papan skor layar penuh, tanpa header dan menu. */
  | { t: "board"; id: string }
  | { t: "profile" };

export type NavTab = "home" | "explore" | "create" | "clubs" | "profile";

/** Menu yang menyala untuk sebuah halaman. */
export function activeTab(v: View): NavTab {
  switch (v.t) {
    case "leagues":
      return "explore";
    case "create":
    case "plan":
      return "create";
    case "league":
    case "division":
    case "leagueSettings":
    case "createLeague":
    case "myLeagues":
    case "join":
      return "clubs";
    case "leaderboard":
    case "player":
    case "myEvents":
    case "myMatches":
    case "admin":
    case "profile":
      return "profile";
    default:
      return "home";
  }
}

/* ---------- Routing: petakan View ↔ URL path (back/forward + link share) ---------- */

export function viewToPath(v: View): string {
  switch (v.t) {
    case "home":
      return "/";
    case "leagues":
      return "/explore" + (v.tab ? `?tab=${v.tab}` : "");
    case "league":
      return `/club/${v.id}` + (v.tab ? `?tab=${v.tab}` : "");
    case "division":
      return `/club/${v.id}/division/${v.divisionId}`;
    case "leagueSettings":
      return `/club/${v.id}/settings`;
    case "createLeague":
      return "/club/new";
    case "create":
      if (!v.leagueId) return "/session/new";
      return (
        `/session/new?club=${v.leagueId}` +
        (v.divisionId ? `&division=${v.divisionId}` : "") +
        // Divisi tanpa jenis: tautan lama berarti Matchday, jadi sebut "choose".
        (v.kind || v.divisionId ? `&kind=${v.kind ?? "choose"}` : "")
      );
    case "plan":
      return "/session/plan" + (v.leagueId ? `?club=${v.leagueId}` : "");
    case "myEvents":
      return "/sessions";
    case "myLeagues":
      return "/clubs";
    case "myMatches":
      return "/matches";
    case "admin":
      return "/admin";
    case "session":
      return `/session/${v.id}`;
    case "board":
      return `/session/${v.id}/board`;
    case "leaderboard":
      return "/ranking" + (v.club ? `?club=${v.club}` : "");
    case "player":
      return `/player/${encodeURIComponent(v.id)}`;
    case "claim":
      return `/claim/${encodeURIComponent(v.code)}`;
    case "join":
      return `/join/${encodeURIComponent(v.code)}`;
    case "notifications":
      return "/notifications";
    case "profile":
      return "/profile";
  }
}

/** Alamat berbahasa Indonesia = link lama yang sudah dibagikan; hanya dibaca. */
export function pathToView(pathname: string, search: string): View {
  const [a, b, c, d] = pathname.split("/").filter(Boolean);
  const q = new URLSearchParams(search);
  switch (a) {
    case undefined:
      return { t: "home" };
    case "explore":
    case "jelajah": {
      const tab = (["sessions", "clubs"] as const).find((t) => t === q.get("tab"));
      return { t: "leagues", ...(tab && { tab }) };
    }
    case "temukan":
      return { t: "leagues", tab: "clubs" };
    case "clubs":
    case "liga-saya":
      return { t: "myLeagues" };
    case "club":
    case "liga": {
      if (!b) return { t: "myLeagues" };
      if (b === "new" || b === "baru") return { t: "createLeague" };
      if ((c === "division" || c === "divisi") && d)
        return { t: "division", id: b, divisionId: d };
      if (c === "settings" || c === "pengaturan")
        return { t: "leagueSettings", id: b };
      const asked = q.get("tab") ?? "";
      const tab = OLD_TABS[asked] ?? TABS.find((t) => t === asked);
      return { t: "league", id: b, ...(tab && { tab }) };
    }
    case "session":
    case "main":
      if (b === "plan") return { t: "plan", leagueId: q.get("club") };
      if (!b || b === "new" || b === "baru") {
        const divisionId = q.get("division") ?? q.get("divisi");
        const asked = q.get("kind") ?? q.get("jenis");
        // Tautan lama tanpa jenis: sesi divisi dulu selalu Matchday.
        const kind =
          KINDS.find((k) => k === asked) ??
          (divisionId && asked === null ? "matchday" : undefined);
        return {
          t: "create",
          leagueId: q.get("club") ?? q.get("liga"),
          ...(divisionId && { divisionId }),
          ...(kind && { kind }),
        };
      }
      return { t: c === "board" ? "board" : "session", id: b };
    case "sessions":
    case "turnamen-saya":
      return { t: "myEvents" };
    case "matches":
    case "pertandingan-saya":
      return { t: "myMatches" };
    case "admin":
      return { t: "admin" };
    case "ranking": {
      const club = q.get("club");
      return { t: "leaderboard", ...(club && { club }) };
    }
    case "player":
    case "pemain":
      return b ? { t: "player", id: decodeURIComponent(b) } : { t: "leaderboard" };
    case "claim":
      return b ? { t: "claim", code: decodeURIComponent(b) } : { t: "home" };
    case "join":
      return b ? { t: "join", code: decodeURIComponent(b) } : { t: "myLeagues" };
    case "notifications":
      return { t: "notifications" };
    case "profile":
    case "profil":
      return { t: "profile" };
    default:
      return { t: "home" };
  }
}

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
