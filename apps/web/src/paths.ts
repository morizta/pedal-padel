/** Halaman ↔ alamat. Tanpa React: dipakai juga oleh service worker. */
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
  | { t: "privacy" }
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
    case "privacy":
      return "/privacy";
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
    case "privacy":
      return { t: "privacy" };
    case "profile":
    case "profil":
      return { t: "profile" };
    default:
      return { t: "home" };
  }
}
