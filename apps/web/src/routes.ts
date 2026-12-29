import { useCallback, useEffect, useState } from "react";
import type { SessionKind } from "./league-view";

const KINDS: SessionKind[] = ["matchday", "division", "mixed"];
const DIVISION_TABS = ["matchday", "divisions", "sessions", "people"] as const;
const REGULAR_TABS = ["standings", "sessions", "people"] as const;
export type LeagueTab =
  | (typeof DIVISION_TABS)[number]
  | (typeof REGULAR_TABS)[number];
const TABS: LeagueTab[] = [...DIVISION_TABS, "standings"];

export function leagueTabs(hasDivisions: boolean): readonly LeagueTab[] {
  return hasDivisions ? DIVISION_TABS : REGULAR_TABS;
}

/** Tab yang tidak ada di jenis liga ini jatuh ke tab pertama. */
export function leagueTab(
  tab: LeagueTab | undefined,
  hasDivisions: boolean
): LeagueTab {
  const tabs = leagueTabs(hasDivisions);
  return tabs.find((t) => t === tab) ?? tabs[0]!;
}

export type View =
  | { t: "home" }
  | { t: "leagues" }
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
  | { t: "session"; id: string }
  | { t: "leaderboard" }
  | { t: "player"; id: string }
  | { t: "discover" }
  | { t: "profile" };

/* ---------- Routing: petakan View ↔ URL path (back/forward + link share) ---------- */

export function viewToPath(v: View): string {
  switch (v.t) {
    case "home":
      return "/";
    case "leagues":
      return "/jelajah";
    case "league":
      return `/liga/${v.id}` + (v.tab ? `?tab=${v.tab}` : "");
    case "division":
      return `/liga/${v.id}/divisi/${v.divisionId}`;
    case "leagueSettings":
      return `/liga/${v.id}/pengaturan`;
    case "createLeague":
      return "/liga/baru";
    case "create":
      if (!v.leagueId) return "/main/baru";
      return (
        `/main/baru?liga=${v.leagueId}` +
        (v.divisionId ? `&divisi=${v.divisionId}` : "") +
        (v.kind ? `&jenis=${v.kind}` : "")
      );
    case "myEvents":
      return "/turnamen-saya";
    case "myLeagues":
      return "/liga-saya";
    case "myMatches":
      return "/pertandingan-saya";
    case "admin":
      return "/admin";
    case "session":
      return `/main/${v.id}`;
    case "leaderboard":
      return "/ranking";
    case "player":
      return `/pemain/${encodeURIComponent(v.id)}`;
    case "discover":
      return "/temukan";
    case "profile":
      return "/profil";
  }
}

export function pathToView(pathname: string, search: string): View {
  const [a, b, c, d] = pathname.split("/").filter(Boolean);
  const q = new URLSearchParams(search);
  switch (a) {
    case undefined:
      return { t: "home" };
    case "jelajah":
      return { t: "leagues" };
    case "liga": {
      if (!b) return { t: "leagues" };
      if (b === "baru") return { t: "createLeague" };
      if (c === "divisi" && d) return { t: "division", id: b, divisionId: d };
      if (c === "pengaturan") return { t: "leagueSettings", id: b };
      const tab = TABS.find((t) => t === q.get("tab"));
      return { t: "league", id: b, ...(tab && { tab }) };
    }
    case "main":
      if (!b || b === "baru") {
        const divisionId = q.get("divisi");
        // Tautan lama tanpa jenis: sesi divisi dulu selalu Matchday.
        const kind =
          KINDS.find((k) => k === q.get("jenis")) ??
          (divisionId ? "matchday" : undefined);
        return {
          t: "create",
          leagueId: q.get("liga"),
          ...(divisionId && { divisionId }),
          ...(kind && { kind }),
        };
      }
      return { t: "session", id: b };
    case "turnamen-saya":
      return { t: "myEvents" };
    case "liga-saya":
      return { t: "myLeagues" };
    case "pertandingan-saya":
      return { t: "myMatches" };
    case "admin":
      return { t: "admin" };
    case "ranking":
      return { t: "leaderboard" };
    case "pemain":
      return b ? { t: "player", id: decodeURIComponent(b) } : { t: "leaderboard" };
    case "temukan":
      return { t: "discover" };
    case "profil":
      return { t: "profile" };
    default:
      return { t: "home" };
  }
}

const here = () => window.location.pathname + window.location.search;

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

  const go = useCallback((v: View, { replace = false }: GoOptions = {}) => {
    setView(v);
    const path = viewToPath(v);
    if (path === here()) return;
    // Entri pengganti mewarisi tanda entri yang digantikan.
    if (replace) window.history.replaceState(window.history.state, "", path);
    else window.history.pushState({ inApp: true }, "", path);
  }, []);

  /** Ke halaman asal; `fallback` bila dibuka langsung dari tautan. */
  const back = useCallback(
    (fallback: View) => {
      if (window.history.state?.inApp) window.history.back();
      else go(fallback, { replace: true });
    },
    [go]
  );

  useEffect(() => {
    const onPop = () =>
      setView(pathToView(window.location.pathname, window.location.search));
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
