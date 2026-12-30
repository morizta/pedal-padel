import { useEffect, useRef, useState } from "react";
import type { User } from "@supabase/supabase-js";
import { openSignIn,
  useAuth,
  AuthBar,
  signOut,
  updateName,
  displayName,
  handle,
} from "./auth";
import {
  computeStandings,
  reliability,
} from "@pedal/engine";
import { playerStats, searchRanking, winPct, type PlayerMatch, type Ranked } from "./ranking";
import { PlayerStats } from "./player-stats";
import { DivisionScreen } from "./division-screen";
import { LoadError, LeagueScreen } from "./league-screen";
import { LeagueSettingsScreen } from "./league-settings";
import { SessionScreen } from "./session-screen";
import { ShareButton } from "./share";
import { globalCard } from "./share-data";
import {
  Card,
  errMsg,
  eventStatus,
  Field,
  fmtDate,
  FORMAT_LABEL,
  RichText,
  StateText,
  StatusBadge,
  Toggle,
  avatarColor,
  TeamAvatar,
  initialsOf,
  outlineBtn,
  primaryBtn,
  Modal,
} from "./ui";
import { NewSessionScreen } from "./new-session";
import { PrivacyLink, PrivacyScreen } from "./privacy-screen";
import { PushCard, PushSetup } from "./push-card";
import { forget, resync } from "./push";
import { supabase } from "./supabase";
import { checkGuest } from "./people-panel";
import {
  adminListPlayers,
  adminMerge,
  countMatches,
  guestStatus,
  mergesInto,
  createPlayer,
  deletePlayer,
  setPlayerGender,
  globalAvatars,
  uploadImage,
  ensureSelfPlayer,
  getMyProfile,
  updateProfile,
  createLeague,
  setLeagueMembers,
  playersByIds,
  deleteLeague,
  latestLeagues,
  listVisibleEvents,
  myInvolvedEvents,
  amISuperadmin,
  countProfiles,
  myPlayerId,
  inviteUser,
  searchAccounts,
  deleteEvent,
  globalRanking,
  playerRank,
  myRank,
  myHistory,
  countSessions,
  playerHistory,
  eventResultsById,
  type DbEvent,
  type AccountUser,
  type Gender,
  type Player,
} from "./db";
import { useAsync } from "./useAsync";
import { HomeScreen } from "./home-screen";
import { BoardScreen } from "./board-screen";
import { Bell, NotificationsScreen } from "./notifications-screen";
import { ClubsScreen } from "./clubs-screen";
import { ExploreScreen } from "./explore-screen";
import { ClaimScreen } from "./claim-screen";
import { JoinScreen } from "./join-screen";
import { RankingScreen } from "./ranking-screen";
import { PlanFormScreen } from "./plan-form";
import { PlusSheet } from "./plus-sheet";
import { spotsLabel } from "./plan";
import { takeReturn } from "./claims";
import { ClaimLink, MergedList } from "./merge-panel";
import { activeTab, pathToView, useRoutedView, viewToPath, type NavTab, type View } from "./routes";
import { confirmDialog, alertDialog, DialogHost } from "./dialog";

const NAV_TABS: { key: NavTab; label: string; icon: string; view: View }[] = [
  { key: "home", label: "Home", icon: "home", view: { t: "home" } },
  { key: "explore", label: "Explore", icon: "search", view: { t: "leagues" } },
  { key: "create", label: "New session", icon: "add", view: { t: "create", leagueId: null } },
  { key: "clubs", label: "Clubs", icon: "groups", view: { t: "myLeagues" } },
  { key: "profile", label: "Profile", icon: "person", view: { t: "profile" } },
];

export function App() {
  const { view, go, back } = useRoutedView();
  const { user } = useAuth();

  // Saat login: pastikan user punya "self-player" (jadi bisa dicari & di-add).
  useEffect(() => {
    if (user) void ensureSelfPlayer(displayName(user));
  }, [user]);

  // Alamat push HP ini bisa berganti; simpan yang terbaru untuk akun ini.
  useEffect(() => {
    if (user?.id) void resync().catch(() => {}); // dicoba lagi saat aplikasi dibuka berikutnya
  }, [user?.id]);
  // Keluar dari tab lain, atau sesi masuknya berakhir.
  useEffect(() => {
    const sub = supabase?.auth.onAuthStateChange(
      (e) => e === "SIGNED_OUT" && void forget().catch(() => {})
    ).data.subscription;
    return () => sub?.unsubscribe();
  }, []);
  // Notifikasi diketuk selagi aplikasi terbuka; lewat `go` supaya skor yang belum tersimpan ditanyakan.
  useEffect(() => {
    const sw = navigator.serviceWorker;
    const onMessage = (e: MessageEvent) => {
      if (e.data?.type !== "open") return;
      const { pathname, search } = new URL(e.data.path, window.location.origin);
      void go(pathToView(pathname, search));
    };
    sw?.addEventListener("message", onMessage);
    return () => sw?.removeEventListener("message", onMessage);
  }, [go]);

  // Kembali dari login (Google dan email mendarat di Home) ke link yang tadi dibuka.
  useEffect(() => {
    const path = user && takeReturn();
    if (path && path !== viewToPath(view))
      void go(pathToView(path, ""), { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user]);

  if (view.t === "board")
    return (
      <>
        <BoardScreen
          key={view.id}
          id={view.id}
          onClose={() => back({ t: "session", id: view.id })}
        />
        {/* Simpanan skor yang gagal setelah pindah ke sini tetap harus terlihat. */}
        <DialogHost />
      </>
    );
  return (
    <>
      <AppShell view={view} user={user} onNavigate={go}>
      {view.t === "home" && (
        <HomeScreen onNavigate={go} />
      )}
      {view.t === "leagues" && (
        <ExploreScreen
          tab={view.tab}
          onTab={(tab) => go({ t: "leagues", tab }, { replace: true })}
          onNavigate={go}
        />
      )}
      {view.t === "createLeague" && (
        <CreateLeagueScreen
          onCreated={async (id, divided) => {
            await go({ t: "league", id }, { replace: true });
            if (divided) void go({ t: "leagueSettings", id });
          }}
          onCancel={() => back({ t: "myLeagues" })}
        />
      )}
      {view.t === "league" && (
        <LeagueScreen
          key={view.id}
          leagueId={view.id}
          tab={view.tab}
          onTab={(tab) => go({ t: "league", id: view.id, tab }, { replace: true })}
          onNavigate={go}
        />
      )}
      {view.t === "division" && (
        <DivisionScreen
          key={view.divisionId}
          leagueId={view.id}
          divisionId={view.divisionId}
          onNavigate={go}
          onBack={() => back({ t: "league", id: view.id, tab: "divisions" })}
        />
      )}
      {view.t === "leagueSettings" && (
        <LeagueSettingsScreen
          key={view.id}
          leagueId={view.id}
          onNavigate={go}
          onBack={() => back({ t: "league", id: view.id })}
        />
      )}
      {view.t === "create" && (
        <NewSessionScreen
          key={`${view.leagueId}|${view.divisionId}|${view.kind}`}
          leagueId={view.leagueId}
          divisionId={view.divisionId}
          kind={view.kind}
          onKind={(kind, divisionId) =>
            go(
              { t: "create", leagueId: view.leagueId, divisionId, kind },
              { replace: true }
            )
          }
          onCreated={(id) => go({ t: "session", id }, { replace: true })}
          onCancel={() =>
            back(
              view.leagueId ? { t: "league", id: view.leagueId } : { t: "home" }
            )
          }
        />
      )}
      {view.t === "plan" && (
        <PlanFormScreen
          key={view.leagueId}
          leagueId={view.leagueId}
          onCreated={(id) => go({ t: "session", id, invite: true }, { replace: true })}
          onCancel={() =>
            back(view.leagueId ? { t: "league", id: view.leagueId } : { t: "home" })
          }
        />
      )}
      {view.t === "myEvents" && (
        <MyEventsScreen
          user={user}
          onNavigate={go}
          onBack={() => back({ t: "profile" })}
        />
      )}
      {view.t === "myMatches" && (
        <MyMatchesScreen
          user={user}
          onBack={() => back({ t: "profile" })}
        />
      )}
      {view.t === "myLeagues" && <ClubsScreen onNavigate={go} />}
      {view.t === "session" && (
        <SessionScreen
          key={view.id}
          eventId={view.id}
          invite={view.invite}
          onNavigate={go}
          onExit={(ev) =>
            back(
              ev?.leagueId ? { t: "league", id: ev.leagueId } : { t: "home" }
            )
          }
          onOpenPlayer={(id) => go({ t: "player", id })}
        />
      )}
      {view.t === "leaderboard" && (
        <RankingScreen
          uid={user?.id ?? null}
          club={view.club}
          onNavigate={go}
          onClub={(club) => go({ t: "leaderboard", ...(club && { club }) }, { replace: true })}
        >
          <LeaderboardScreen
            user={user}
            onOpenPlayer={(id) => go({ t: "player", id })}
          />
        </RankingScreen>
      )}
      {view.t === "player" && (
        <PlayerProfileScreen
          key={view.id}
          id={view.id}
          onBack={() => back({ t: "leaderboard" })}
          onNavigate={go}
        />
      )}
      {view.t === "privacy" && <PrivacyScreen />}
      {view.t === "notifications" && <NotificationsScreen onNavigate={go} />}
      {view.t === "claim" && (
        <ClaimScreen key={view.code} code={view.code} onNavigate={go} />
      )}
      {view.t === "join" && (
        <JoinScreen
          key={view.code}
          code={view.code}
          onOpenClub={(id) => go({ t: "league", id }, { replace: true })}
          onNavigate={go}
        />
      )}
      {view.t === "profile" && (
        <ProfileScreen
          user={user}
          onNavigate={go}
          onBack={() => back({ t: "home" })}
        />
      )}
      {view.t === "admin" && (
        <AdminPanel onNavigate={go} onBack={() => back({ t: "home" })} />
      )}
      </AppShell>
      <DialogHost />
    </>
  );
}

/* ---------- App shell: header navy (desktop nav) + bottom nav (mobile) ---------- */

function AppShell({
  view,
  user,
  onNavigate,
  children,
}: {
  view: View;
  user: User | null;
  onNavigate: (v: View) => void;
  children: React.ReactNode;
}) {
  const active = activeTab(view);
  const [plus, setPlus] = useState(false);
  const open = (t: (typeof NAV_TABS)[number]) =>
    t.key !== "create" ? onNavigate(t.view) : user ? setPlus(true) : openSignIn();
  return (
    <div className="min-h-screen bg-surface text-on-surface">
      <header className="sticky top-0 z-40 bg-navy text-white">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-3 px-4">
          <button
            onClick={() => onNavigate({ t: "home" })}
            aria-label="SICOPA home"
            className="flex min-h-11 items-center gap-2"
          >
            <img src="/logo.png" alt="" width={36} height={36} className="h-9 w-9" />
            <span className="font-display text-xl font-extrabold tracking-tight">
              SICOPA
            </span>
          </button>

          <nav aria-label="Main" className="hidden items-center gap-1 md:flex">
            {NAV_TABS.map((t) => (
              <button
                key={t.key}
                onClick={() => open(t)}
                aria-current={active === t.key ? "page" : undefined}
                className={`min-h-11 rounded-lg px-3 text-sm font-semibold transition ${
                  active === t.key ? "text-primary-fixed" : "text-white/70 hover:text-white"
                }`}
              >
                {t.label}
              </button>
            ))}
          </nav>

          <div className="flex items-center gap-1">
            {user && (
              <Bell uid={user.id} view={view} onOpen={() => onNavigate({ t: "notifications" })} />
            )}
            <AuthBar user={user} onProfile={() => onNavigate({ t: "profile" })} />
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-6 pb-28 md:pb-10">
        {children}
      </main>

      <nav
        aria-label="Main"
        className="fixed bottom-0 left-0 z-40 grid w-full grid-cols-5 border-t border-outline-variant/60 bg-surface-container-lowest pb-safe md:hidden"
      >
        {NAV_TABS.map((t) => {
          const on = active === t.key;
          const plus = t.key === "create";
          return (
            <button
              key={t.key}
              onClick={() => open(t)}
              aria-label={plus ? t.label : undefined}
              aria-current={on ? "page" : undefined}
              className={`flex min-h-14 flex-col items-center justify-center gap-0.5 text-xs font-semibold ${
                on ? "text-on-surface" : "text-on-surface-variant"
              }`}
            >
              {plus ? (
                <span className="-mt-7 grid h-14 w-14 place-items-center rounded-full bg-primary-fixed text-on-primary-fixed shadow-md transition active:scale-95">
                  <span aria-hidden className="material-symbols-outlined text-[30px]">{t.icon}</span>
                </span>
              ) : (
                <>
                  <span aria-hidden className={`material-symbols-outlined text-[24px] ${on ? "fill" : ""}`}>
                    {t.icon}
                  </span>
                  {t.label}
                </>
              )}
            </button>
          );
        })}
      </nav>
      {plus && (
        <PlusSheet
          onClose={() => setPlus(false)}
          onPick={(v) => {
            setPlus(false);
            onNavigate(v);
          }}
        />
      )}
    </div>
  );
}

/** Baris kedua sesi saya: peringkat, atau sisa tempat bila belum dimulai. */
const resultLine = (e: DbEvent, r: { rank: number; total: number } | null) =>
  e.status === "planned"
    ? spotsLabel(e)
    : r
      ? `Rank #${r.rank}/${r.total}`
      : "No results yet";

/* ---------- Turnamen Saya (kelola: buat / ikuti, berlangsung + selesai) ---------- */

function MyEventsScreen({
  user,
  onNavigate,
  onBack,
}: {
  user: User | null;
  onNavigate: (v: View) => void;
  onBack: () => void;
}) {
  const q = useAsync(() => myInvolvedEvents(), []);
  const all = q.data ?? [];
  const myIdQ = useAsync(() => (user ? myPlayerId() : Promise.resolve(null)), [user]);
  const myId = myIdQ.data ?? null;
  const over = (e: DbEvent) => e.status === "finished" || e.status === "cancelled";
  const ongoing = all.filter((e) => !over(e));
  const finished = all.filter(over);

  const row = (e: DbEvent) => {
    const r = myRankInEvent(e, myId);
    // Hanya pembuat turnamen yang boleh menghapus (RLS juga menegakkan).
    const canDelete = !!user && e.ownerId === user.id;
    return (
    <li key={e.id} className="flex items-stretch gap-2">
      <button
        onClick={() => onNavigate({ t: "session", id: e.id })}
        className="flex min-w-0 flex-1 items-center gap-3 rounded-2xl border border-outline-variant/40 bg-surface-container-lowest p-3 text-left shadow-sm transition hover:border-primary-fixed-dim"
      >
        <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-surface-container">
          <span className="material-symbols-outlined text-on-surface-variant">
            sports_tennis
          </span>
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate font-semibold">{e.name}</span>
          <span className="text-xs text-on-surface-variant">
            {FORMAT_LABEL[e.format]} · {e.players.length - e.inactiveIds.length} players ·{" "}
            {resultLine(e, r)}
          </span>
        </span>
        <StatusBadge event={e} />
      </button>
      {canDelete && !e.locked && (
        <button
          onClick={async () => {
            if (
              await confirmDialog(
                `Delete session "${e.name}"? This action is permanent.`,
                { title: "Delete session", confirmText: "Delete", tone: "danger" }
              )
            ) {
              await deleteEvent(e.id);
              q.reload();
            }
          }}
          className="grid w-11 shrink-0 place-items-center rounded-2xl border border-outline-variant/40 text-outline transition hover:border-error hover:bg-error-container hover:text-error"
          aria-label="Delete session"
          title="Delete session"
        >
          <span className="material-symbols-outlined text-[20px]">delete</span>
        </button>
      )}
    </li>
    );
  };

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <button
        onClick={onBack}
        className="flex min-h-11 items-center gap-1 text-sm font-medium text-on-surface-variant hover:text-on-surface"
      >
        <span className="material-symbols-outlined text-[18px]">arrow_back</span>
        Back
      </button>

      <div>
        <div className="flex items-center gap-1.5">
          <span className="material-symbols-outlined fill text-[18px] text-primary">
            sports_tennis
          </span>
          <span className="font-label-caps text-label-caps text-on-surface-variant">
            MY SESSIONS
          </span>
        </div>
        <h2 className="mt-1 font-display text-2xl font-bold">Your sessions</h2>
        <p className="mt-1 text-sm text-on-surface-variant">
          Sessions you created or played in.
        </p>
      </div>

      <StateText
        loading={q.loading}
        error={q.error}
        empty={!q.loading && all.length === 0}
        emptyText="No sessions yet. Tap + to start one."
      />

      {ongoing.length > 0 && (
        <section className="space-y-2">
          <div className="font-label-caps text-label-caps text-on-surface-variant">
            ONGOING ({ongoing.length})
          </div>
          <ul className="space-y-2">{ongoing.map(row)}</ul>
        </section>
      )}

      {finished.length > 0 && (
        <section className="space-y-2">
          <div className="font-label-caps text-label-caps text-on-surface-variant">
            FINISHED ({finished.length})
          </div>
          <ul className="space-y-2">{finished.map(row)}</ul>
        </section>
      )}
    </div>
  );
}

/* ---------- Semua Pertandingan Saya ---------- */

function MyMatchesScreen({
  user,
  onBack,
}: {
  user: User | null;
  onBack: () => void;
}) {
  const q = useAsync(async () => (user ? myHistory() : undefined), [user]);
  const history = q.data ?? [];

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <button
        onClick={onBack}
        className="flex min-h-11 items-center gap-1 text-sm font-medium text-on-surface-variant hover:text-on-surface"
      >
        <span className="material-symbols-outlined text-[18px]">arrow_back</span>
        Back
      </button>

      <div>
        <div className="flex items-center gap-1.5">
          <span className="material-symbols-outlined fill text-[18px] text-primary">
            history
          </span>
          <span className="font-label-caps text-label-caps text-on-surface-variant">
            MY MATCHES
          </span>
        </div>
        <h2 className="mt-1 font-display text-2xl font-bold">
          All Matches
        </h2>
        <p className="mt-1 text-sm text-on-surface-variant">
          {q.data && `${history.length} ${history.length === 1 ? "match" : "matches"}, `}most recent first.
        </p>
      </div>

      <StateText
        loading={q.loading}
        error={q.error}
        onRetry={q.reload}
        empty={!q.loading && history.length === 0}
        emptyText="No matches yet."
      />
      <ul className="space-y-2">
        {history.map((m, i) => (
          <MatchRow key={i} m={m} />
        ))}
      </ul>
    </div>
  );
}

/* ---------- Panel Admin (superadmin: moderasi terpusat) ---------- */

function AdminPanel({
  onNavigate,
  onBack,
}: {
  onNavigate: (v: View) => void;
  onBack: () => void;
}) {
  const saQ = useAsync(() => amISuperadmin(), []);
  const leaguesQ = useAsync(() => latestLeagues(500), []);
  const eventsQ = useAsync(() => listVisibleEvents(), []);
  const playersQ = useAsync(() => adminListPlayers(), []);
  const userCountQ = useAsync(() => countProfiles(), []);
  const [tab, setTab] = useState<"liga" | "turnamen" | "pemain">("turnamen");
  const [mergeGuest, setMergeGuest] = useState<{
    id: string;
    name: string;
  } | null>(null);

  const back = (
    <button
      onClick={onBack}
      className="flex min-h-11 items-center gap-1 text-sm font-medium text-on-surface-variant hover:text-on-surface"
    >
      <span className="material-symbols-outlined text-[18px]">arrow_back</span>
      Back
    </button>
  );

  if (saQ.loading)
    return <p className="text-sm text-on-surface-variant">Loading…</p>;
  if (!saQ.data)
    return (
      <div className="mx-auto max-w-2xl space-y-4">
        {back}
        <div className="rounded-2xl border border-outline-variant/40 bg-surface-container-lowest p-8 text-center shadow-sm">
          <span className="material-symbols-outlined mb-2 text-5xl text-error">
            lock
          </span>
          <h2 className="font-display text-xl font-bold">Access denied</h2>
          <p className="mt-1 text-sm text-on-surface-variant">
            This page is for superadmins only.
          </p>
        </div>
      </div>
    );

  const leagues = leaguesQ.data ?? [];
  const events = eventsQ.data ?? [];
  const players = playersQ.data ?? [];

  async function delPlayer(id: string, name: string) {
    if (
      !(await confirmDialog(
        `Delete player "${name}"? Match history (name snapshot) is kept.`,
        { title: "Delete player", confirmText: "Delete", tone: "danger" }
      ))
    )
      return;
    try {
      await deletePlayer(id);
      playersQ.reload();
    } catch (e) {
      void alertDialog("Failed: " + errMsg(e), { title: "Failed", tone: "danger" });
    }
  }

  async function delLeague(id: string, name: string) {
    if (
      !(await confirmDialog(`Delete club "${name}"? Permanent.`, {
        title: "Delete club",
        confirmText: "Delete",
        tone: "danger",
      }))
    )
      return;
    try {
      await deleteLeague(id);
      leaguesQ.reload();
    } catch (e) {
      void alertDialog("Failed: " + errMsg(e), { title: "Failed", tone: "danger" });
    }
  }
  async function delEvent(id: string, name: string) {
    if (
      !(await confirmDialog(`Delete session "${name}"? Permanent.`, {
        title: "Delete session",
        confirmText: "Delete",
        tone: "danger",
      }))
    )
      return;
    try {
      await deleteEvent(id);
      eventsQ.reload();
    } catch (e) {
      void alertDialog("Failed: " + errMsg(e), { title: "Failed", tone: "danger" });
    }
  }

  const stats = [
    { k: "Clubs", v: leagues.length },
    { k: "Sessions", v: events.length },
    { k: "Accounts", v: userCountQ.data ?? "—" },
    { k: "Players", v: players.length },
  ];

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      {back}
      <div>
        <div className="flex items-center gap-1.5">
          <span className="material-symbols-outlined fill text-[18px] text-primary">
            shield_person
          </span>
          <span className="font-label-caps text-label-caps text-on-surface-variant">
            SUPERADMIN
          </span>
        </div>
        <h2 className="mt-1 font-display text-2xl font-bold">Admin Panel</h2>
        <p className="mt-1 text-sm text-on-surface-variant">
          Centralized moderation — all clubs & sessions on the platform.
        </p>
      </div>

      <PushSetup />

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {stats.map((s) => (
          <div
            key={s.k}
            className="rounded-2xl border border-outline-variant/40 bg-surface-container-lowest p-3 text-center shadow-sm"
          >
            <div className="font-data-mono text-2xl font-bold">{s.v}</div>
            <div className="font-label-caps text-label-caps text-on-surface-variant">
              {s.k}
            </div>
          </div>
        ))}
      </div>

      <div className="flex w-fit rounded-xl border border-outline-variant/40 bg-surface-container p-1 text-sm">
        {(
          [
            ["turnamen", "Session", "sports_tennis"],
            ["liga", "Club", "emoji_events"],
            ["pemain", "Player", "group"],
          ] as const
        ).map(([k, l, icon]) => (
          <button
            key={k}
            onClick={() => setTab(k)}
            className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 font-semibold transition ${
              tab === k
                ? "bg-surface-container-lowest text-on-surface shadow-sm"
                : "text-on-surface-variant hover:text-on-surface"
            }`}
          >
            <span className="material-symbols-outlined text-[18px]">{icon}</span>
            {l}
          </button>
        ))}
      </div>

      {tab === "liga" && (
        <ul className="space-y-2">
          {leagues.map((l) => (
            <li
              key={l.id}
              className="flex items-center gap-3 rounded-2xl border border-outline-variant/40 bg-surface-container-lowest p-3 shadow-sm"
            >
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-surface-container">
                <span className="material-symbols-outlined text-[20px] text-on-surface-variant">
                  {l.visibility === "private" ? "lock" : "public"}
                </span>
              </span>
              <button
                onClick={() => onNavigate({ t: "league", id: l.id })}
                className="min-w-0 flex-1 text-left"
              >
                <span className="block truncate font-semibold">{l.name}</span>
                <span className="text-xs text-on-surface-variant">
                  {l.visibility === "private" ? "Private" : "Public"} ·{" "}
                  {l.memberCount} members · {fmtDate(l.createdAt)}
                </span>
              </button>
              <button
                onClick={() => delLeague(l.id, l.name)}
                className="grid h-8 w-8 shrink-0 place-items-center rounded-lg text-outline hover:bg-error-container hover:text-error"
                title="Delete club"
              >
                <span className="material-symbols-outlined text-[18px]">
                  delete
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}

      {tab === "turnamen" && (
        <ul className="space-y-2">
          {events.map((e) => (
            <li
              key={e.id}
              className="flex items-center gap-3 rounded-2xl border border-outline-variant/40 bg-surface-container-lowest p-3 shadow-sm"
            >
              {e.photoUrl ? (
                <img
                  src={e.photoUrl}
                  alt=""
                  className="h-10 w-10 shrink-0 rounded-lg object-cover"
                />
              ) : (
                <span className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-surface-container">
                  <span className="material-symbols-outlined text-[20px] text-on-surface-variant">
                    sports_tennis
                  </span>
                </span>
              )}
              <button
                onClick={() => onNavigate({ t: "session", id: e.id })}
                className="min-w-0 flex-1 text-left"
              >
                <span className="block truncate font-semibold">{e.name}</span>
                <span className="text-xs text-on-surface-variant">
                  {FORMAT_LABEL[e.format]} · {e.players.length - e.inactiveIds.length} players ·{" "}
                  {eventStatus(e)}
                </span>
              </button>
              {!e.locked && (
                <button
                  onClick={() => delEvent(e.id, e.name)}
                  className="grid h-8 w-8 shrink-0 place-items-center rounded-lg text-outline hover:bg-error-container hover:text-error"
                  title="Delete session"
                >
                  <span className="material-symbols-outlined text-[18px]">
                    delete
                  </span>
                </button>
              )}
            </li>
          ))}
        </ul>
      )}

      {tab === "pemain" && (
        <ul className="space-y-2">
          {players.map((p) => (
            <li
              key={p.id}
              className="flex items-center gap-3 rounded-2xl border border-outline-variant/40 bg-surface-container-lowest p-3 shadow-sm"
            >
              <TeamAvatar name={p.name} />
              <button
                onClick={() => onNavigate({ t: "player", id: p.id })}
                className="min-w-0 flex-1 text-left"
              >
                <span className="flex items-center gap-1.5">
                  <span className="truncate font-semibold">{p.name}</span>
                  {p.isGuest && (
                    <span className="rounded bg-elo-bronze/15 px-1 text-[10px] font-semibold uppercase text-elo-bronze">
                      guest
                    </span>
                  )}
                </span>
              </button>
              {p.isGuest && (
                <button
                  onClick={() => setMergeGuest({ id: p.id, name: p.name })}
                  className="grid h-8 w-8 shrink-0 place-items-center rounded-lg text-outline hover:bg-primary-container hover:text-on-primary-container"
                  title="Merge into account"
                >
                  <span className="material-symbols-outlined text-[18px]">
                    call_merge
                  </span>
                </button>
              )}
              <button
                onClick={() => delPlayer(p.id, p.name)}
                className="grid h-8 w-8 shrink-0 place-items-center rounded-lg text-outline hover:bg-error-container hover:text-error"
                title="Delete player"
              >
                <span className="material-symbols-outlined text-[18px]">
                  delete
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}

      {mergeGuest && (
        <MergePlayerModal
          guest={mergeGuest}
          onClose={() => setMergeGuest(null)}
          onDone={() => {
            setMergeGuest(null);
            playersQ.reload();
            eventsQ.reload();
          }}
        />
      )}
    </div>
  );
}

/** Superadmin: gabungkan tamu ke akun. Syaratnya diperiksa di database. */
function MergePlayerModal({
  guest,
  onClose,
  onDone,
}: {
  guest: { id: string; name: string };
  onClose: () => void;
  onDone: () => void;
}) {
  const playersQ = useAsync(() => adminListPlayers(), []);
  const countQ = useAsync(() => countMatches(guest.id), [guest.id]);
  const [q, setQ] = useState("");
  const [target, setTarget] = useState<Player | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const shown = (playersQ.data ?? [])
    .filter((p) => !p.isGuest && p.name.toLowerCase().includes(q.trim().toLowerCase()))
    .slice(0, 8);

  async function submit() {
    if (!target) return;
    setBusy(true);
    setProblem(null);
    try {
      await adminMerge(guest.id, target.id);
      await alertDialog(
        `"${guest.name}" is now part of ${target.name}. To undo this, open ${target.name}'s player page.`,
        { title: "Merged" }
      );
      onDone();
    } catch (e) {
      setProblem(errMsg(e));
      setBusy(false);
    }
  }

  return (
    <Modal
      title={`Merge ${guest.name}`}
      subtitle={
        countQ.data === undefined
          ? "Guest"
          : `Guest, ${countQ.data} ${countQ.data === 1 ? "match" : "matches"}`
      }
      onClose={onClose}
    >
      <input
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder="Search accounts"
        aria-label="Search accounts"
        className="input w-full"
      />
      <ul className="space-y-1">
        {shown.map((a) => (
          <li key={a.id}>
            <button
              onClick={() => setTarget(a)}
              aria-pressed={target?.id === a.id}
              className={`flex min-h-11 w-full items-center gap-2 rounded-lg border px-2.5 text-left text-sm font-medium ${
                target?.id === a.id
                  ? "border-primary bg-primary-container/30"
                  : "border-outline-variant/50 hover:bg-surface-container-low"
              }`}
            >
              <TeamAvatar name={a.name} />
              <span className="min-w-0 flex-1 truncate">{a.name}</span>
            </button>
          </li>
        ))}
      </ul>
      <StateText
        loading={playersQ.loading}
        error={playersQ.error}
        onRetry={playersQ.reload}
        empty={!!playersQ.data && !shown.length}
        emptyText="No matching accounts."
      />
      {problem && (
        <p role="alert" className="text-sm text-error">
          {problem}
        </p>
      )}
      <button
        onClick={() => void submit()}
        disabled={busy || !target}
        className={`${primaryBtn} w-full`}
      >
        {busy ? "Merging…" : target ? `Merge into ${target.name}` : "Choose an account"}
      </button>
    </Modal>
  );
}

/** Tamu yang sudah masuk ke pemain ini. */
function MergedInto({ playerId, mine, onUndone }: { playerId: string; mine: boolean; onUndone: () => void }) {
  const q = useAsync(() => mergesInto(playerId), [playerId]);
  if (q.error) return <LoadError error={q.error} onRetry={q.reload} />;
  if (!q.data?.length) return null;
  return (
    <section className="rounded-2xl border border-outline-variant/40 bg-surface-container-lowest px-5 py-3 shadow-sm">
      <MergedList
        merges={q.data}
        mine={mine}
        onUndone={() => {
          q.reload();
          onUndone();
        }}
      />
    </section>
  );
}

/* ---------- Profil ---------- */

function ProfileScreen({
  user,
  onNavigate,
  onBack,
}: {
  user: User | null;
  onNavigate: (v: View) => void;
  onBack: () => void;
}) {
  const profileQ = useAsync(() => getMyProfile(), []);
  const profile = profileQ.data;
  const myIdQ = useAsync(() => (user ? myPlayerId() : Promise.resolve(null)), [user]);
  const myId = myIdQ.data ?? null;
  // undefined = belum tahu: status login dibaca dulu, dan nol akan tampil sebagai fakta.
  const rankQ = useAsync(async () => (user ? myRank() : undefined), [user]);
  const histQ = useAsync(async () => (user ? myHistory() : undefined), [user]);
  const eventsQ = useAsync(
    () => (user ? myInvolvedEvents() : Promise.resolve([])),
    [user]
  );
  const isSA = useAsync(
    () => (user ? amISuperadmin() : Promise.resolve(false)),
    [user]
  );
  const [editing, setEditing] = useState(false);
  // Mobile: tab antara dua list (tak numpuk panjang). Desktop tampil berdampingan.
  const [tab, setTab] = useState<"matches" | "tournaments">("matches");
  const [name, setName] = useState("");
  const [username, setUsername] = useState("");
  const [avatarUrl, setAvatarUrl] = useState("");
  const meQ = useAsync(() => playersByIds(myId ? [myId] : []), [myId]);
  const savedGender = meQ.data?.[0]?.gender ?? null;
  // undefined = belum disentuh, jadi menyimpan nama tidak menghapus gender.
  const [gender, setGender] = useState<Gender | null>();
  const [saving, setSaving] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const avatarFileRef = useRef<HTMLInputElement>(null);

  if (!user) {
    return (
      <div className="mx-auto max-w-xl space-y-4">
        <h1 className="font-display text-[1.75rem] font-extrabold leading-tight tracking-tight">Profile</h1>
        <p className="text-on-surface-variant">
          Sign in to keep your results and see your ranking.
        </p>
        <button onClick={openSignIn} className={`${primaryBtn} w-full`}>
          Sign in
        </button>
        <button onClick={() => onNavigate({ t: "leaderboard" })} className={`${outlineBtn} w-full`}>
          See the global ranking
        </button>
      </div>
    );
  }

  const u = user; // sudah dipastikan non-null oleh guard di atas
  const shownName = profile?.name || displayName(u);
  const shownUser = profile?.username || handle(u);
  const shownAvatar = profile?.avatarUrl || null;

  const history = histQ.data ?? [];
  const me = rankQ.data;
  const stats = playerStats(me, histQ.data);
  // Turnamen yang kuikuti — ongoing dulu, lalu terbaru.
  const myTournaments = [...(eventsQ.data ?? [])].sort((a, b) => {
    const ao = a.status === "finished" || a.status === "cancelled" ? 1 : 0;
    const bo = b.status === "finished" || b.status === "cancelled" ? 1 : 0;
    return ao - bo || (b.startAt ?? b.createdAt) - (a.startAt ?? a.createdAt);
  });

  function startEdit() {
    setName(profile?.name || displayName(u));
    setUsername(profile?.username || "");
    setAvatarUrl(profile?.avatarUrl || "");
    setGender(undefined);
    setErr(null);
    setEditing(true);
  }

  async function save() {
    setSaving(true);
    setErr(null);
    try {
      await updateProfile({
        name,
        username: username.trim().toLowerCase().replace(/[^a-z0-9_]/g, ""),
        avatarUrl: avatarUrl.trim() || null,
      });
      if (myId && gender !== undefined && gender !== savedGender) {
        await setPlayerGender(myId, gender);
        meQ.reload();
      }
      await updateName(name); // sinkron ke metadata (header)
      profileQ.reload();
      setEditing(false);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Failed to save.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="mx-auto max-w-2xl space-y-5">
      {/* Header */}
      <section className="relative overflow-hidden rounded-2xl bg-navy p-5 text-white md:p-6">
        <div className="pointer-events-none absolute -right-10 -top-10 h-40 w-40 rounded-full bg-primary-fixed/10 blur-3xl" />
        {editing ? (
          <div className="relative space-y-3">
            <label className="block font-label-caps text-label-caps text-white/60">
              Full name
            </label>
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full rounded-lg bg-white px-3 py-2 text-on-surface"
              placeholder="Name"
            />
            <label className="block font-label-caps text-label-caps text-white/60">
              Username (unique)
            </label>
            <div className="flex items-center rounded-lg bg-white px-3 text-on-surface">
              <span className="text-outline">@</span>
              <input
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                className="w-full py-2 outline-none"
                placeholder="username"
              />
            </div>
            <label className="block font-label-caps text-label-caps text-white/60">
              Gender (for Mix formats)
              <select
                value={(gender === undefined ? savedGender : gender) ?? ""}
                disabled={!meQ.data?.length}
                onChange={(e) => setGender((e.target.value || null) as Gender | null)}
                className="mt-3 min-h-11 w-full rounded-lg bg-white px-3 py-2 font-body-md text-base text-on-surface"
              >
                <option value="">Not set</option>
                <option value="male">Male</option>
                <option value="female">Female</option>
              </select>
            </label>
            <label className="block font-label-caps text-label-caps text-white/60">
              Profile photo (optional)
            </label>
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => avatarFileRef.current?.click()}
                className="grid h-16 w-16 shrink-0 place-items-center overflow-hidden rounded-full border-2 border-dashed border-white/30 bg-white/5 hover:border-primary-fixed"
              >
                {avatarUrl ? (
                  <img
                    src={avatarUrl}
                    alt=""
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <span className="material-symbols-outlined text-white/60">
                    add_a_photo
                  </span>
                )}
              </button>
              <div className="text-sm">
                <button
                  type="button"
                  onClick={() => avatarFileRef.current?.click()}
                  className="font-semibold text-primary-fixed hover:underline"
                >
                  {avatarUrl ? "Change photo" : "Upload photo"}
                </button>
                {avatarUrl && (
                  <button
                    type="button"
                    onClick={() => setAvatarUrl("")}
                    className="ml-3 text-white/50 hover:text-loss-red"
                  >
                    Delete
                  </button>
                )}
              </div>
            </div>
            <input
              ref={avatarFileRef}
              type="file"
              accept="image/*"
              onChange={async (e) => {
                const f = e.target.files?.[0];
                if (!f) return;
                try {
                  setAvatarUrl(await uploadImage(f, "avatars", 256));
                } catch {
                  void alertDialog("Failed to upload image.", {
                    title: "Failed",
                    tone: "danger",
                  });
                }
              }}
              className="hidden"
            />
            {err && <p className="text-sm text-loss-red">{err}</p>}
            <div className="flex gap-2">
              <button
                onClick={save}
                disabled={saving}
                className="rounded-lg bg-primary-fixed px-4 py-2 text-sm font-semibold text-on-primary-fixed disabled:opacity-60"
              >
                {saving ? "Saving…" : "Save"}
              </button>
              <button
                onClick={() => setEditing(false)}
                className="rounded-lg border border-white/20 px-4 py-2 text-sm text-white/80 hover:bg-white/10"
              >
                Cancel
              </button>
            </div>
          </div>
        ) : (
          <div className="relative flex flex-col items-start gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-4">
              {shownAvatar ? (
                <img
                  src={shownAvatar}
                  alt=""
                  className="h-20 w-20 shrink-0 rounded-full border-4 border-on-secondary-fixed-variant object-cover"
                />
              ) : (
                <span className="grid h-20 w-20 shrink-0 place-items-center rounded-full border-4 border-on-secondary-fixed-variant bg-primary-fixed font-display text-3xl font-extrabold text-on-primary-fixed">
                  {shownName.charAt(0).toUpperCase()}
                </span>
              )}
              <div className="min-w-0">
                <h1 className="truncate font-display text-2xl font-bold">
                  {shownName}
                </h1>
                <div className="text-sm text-white/60">@{shownUser}</div>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {me !== undefined && (
                  <span className="rounded border border-primary-fixed/30 bg-primary-fixed/10 px-2 py-1 font-label-caps text-label-caps text-primary-fixed">
                    {Math.round(me?.rating ?? 1000)} Rating
                  </span>
                  )}
                  {me && (
                    <span className="rounded border border-white/15 bg-white/5 px-2 py-1 font-label-caps text-label-caps">
                      #{me.rank} GLOBAL
                    </span>
                  )}
                  {stats && (
                  <span className="rounded border border-white/15 bg-white/5 px-2 py-1 font-label-caps text-label-caps">
                    {stats.played} {stats.played === 1 ? "MATCH" : "MATCHES"}
                  </span>
                  )}
                  {stats && stats.played > 0 && (
                    <span className="rounded border border-white/15 bg-white/5 px-2 py-1 font-label-caps text-label-caps">
                      {stats.winPct}% WIN
                    </span>
                  )}
                </div>
              </div>
            </div>
            <button
              onClick={startEdit}
              className="flex items-center gap-2 rounded-lg border border-white/20 bg-white/5 px-5 py-2.5 font-label-caps text-label-caps transition hover:bg-primary-fixed hover:text-on-primary-fixed active:scale-95"
            >
              <span className="material-symbols-outlined text-[18px]">edit</span>
              Edit Profile
            </button>
          </div>
        )}
      </section>

      <PlayerStats rank={rankQ} history={histQ}>
        <button onClick={() => onNavigate({ t: "leaderboard" })} className={`${outlineBtn} mt-3 w-full`}>
          See the global ranking
        </button>
        <p className="mt-3 text-xs text-on-surface-variant">
          <b>Reliability</b> = how stable your rating is; 100% (stable) after 20 matches.
        </p>
      </PlayerStats>

      {myId && (
        <MergedInto
          playerId={myId}
          mine
          onUndone={() => {
            rankQ.reload();
            histQ.reload();
            eventsQ.reload();
          }}
        />
      )}

      {/* Mobile: tab Matches/Tournaments (tak numpuk). Desktop: berdampingan. */}
      <div className="flex rounded-2xl border border-outline-variant/40 bg-surface-container p-1 text-sm font-semibold lg:hidden">
        {(
          [
            ["matches", "Matches", "history"],
            ["tournaments", "Sessions", "sports_tennis"],
          ] as const
        ).map(([k, l, icon]) => (
          <button
            key={k}
            onClick={() => setTab(k)}
            className={`flex flex-1 items-center justify-center gap-1.5 rounded-xl min-h-11 transition ${
              tab === k
                ? "bg-primary-fixed text-on-primary-fixed"
                : "text-on-surface-variant"
            }`}
          >
            <span className="material-symbols-outlined text-[18px]">{icon}</span>
            {l}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
      {/* Turnamen Terakhir (kanan di desktop) */}
      <div
        className={`${tab === "tournaments" ? "" : "hidden lg:block"} lg:order-2`}
      >
      <section className="rounded-2xl border border-outline-variant/40 bg-surface-container-lowest p-5 shadow-sm">
        <div className="mb-3 flex items-center justify-between gap-2">
          <h3 className="flex items-center gap-2 font-display text-base font-bold">
            <span className="material-symbols-outlined text-[20px] text-primary">
              sports_tennis
            </span>
            Recent sessions
          </h3>
          {myTournaments.length > 0 && (
            <button
              onClick={() => onNavigate({ t: "myEvents" })}
              className="min-h-11 min-w-11 text-sm font-semibold text-primary"
            >
              See all
            </button>
          )}
        </div>
        <StateText
          loading={eventsQ.loading}
          error={eventsQ.error}
          empty={!eventsQ.loading && !eventsQ.error && myTournaments.length === 0}
          emptyText="No sessions joined yet."
        />
        <ul className="space-y-2">
          {myTournaments.slice(0, 5).map((e) => {
            const r = myRankInEvent(e, myId);
            return (
              <li key={e.id}>
                <button
                  onClick={() => onNavigate({ t: "session", id: e.id })}
                  className="flex w-full items-center gap-3 rounded-xl border border-outline-variant/40 p-3 text-left hover:border-primary-fixed-dim"
                >
                  <span className="grid h-11 w-11 shrink-0 place-items-center rounded-lg bg-surface-container">
                    <span className="material-symbols-outlined text-[20px] text-on-surface-variant">
                      sports_tennis
                    </span>
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-semibold">
                      {e.name}
                    </span>
                    <span className="text-xs text-on-surface-variant">
                      {FORMAT_LABEL[e.format]} · {e.players.length - e.inactiveIds.length} players ·{" "}
                      {resultLine(e, r)}
                    </span>
                  </span>
                  <StatusBadge event={e} />
                </button>
              </li>
            );
          })}
        </ul>
      </section>
      </div>

      {/* Pertandingan Terakhir (kiri di desktop) */}
      <div className={`${tab === "matches" ? "" : "hidden lg:block"} lg:order-1`}>
      <section className="rounded-2xl border border-outline-variant/40 bg-surface-container-lowest p-5 shadow-sm">
        <div className="mb-3 flex items-center justify-between gap-2">
          <h3 className="flex items-center gap-2 font-display text-base font-bold">
            <span className="material-symbols-outlined text-[20px] text-primary">
              history
            </span>
            Recent Matches
          </h3>
          {history.length > 0 && (
            <button
              onClick={() => onNavigate({ t: "myMatches" })}
              className="min-h-11 min-w-11 text-sm font-semibold text-primary"
            >
              See all
            </button>
          )}
        </div>
        <StateText
          loading={histQ.loading}
          error={histQ.error}
          onRetry={histQ.reload}
          empty={!histQ.loading && !histQ.error && history.length === 0}
          emptyText="No matches yet."
        />
        <ul className="space-y-2">
          {history.slice(0, 5).map((m, i) => (
            <MatchRow key={i} m={m} />
          ))}
        </ul>
      </section>
      </div>
      </div>

      {user && <PushCard uid={user.id} />}

      {isSA.data && (
        <button
          onClick={() => onNavigate({ t: "admin" })}
          className="flex w-full items-center justify-center gap-2 rounded-xl bg-navy py-3 font-semibold text-white hover:opacity-90"
        >
          <span className="material-symbols-outlined text-[20px] text-primary-fixed">
            shield_person
          </span>
          Admin Panel
        </button>
      )}

      <button
        disabled={leaving}
        onClick={async () => {
          setLeaving(true);
          try {
            await signOut();
            onBack();
          } finally {
            setLeaving(false);
          }
        }}
        className="flex w-full items-center justify-center gap-2 rounded-xl border border-outline-variant bg-surface-container-lowest py-3 font-semibold text-on-surface hover:bg-surface-container-high disabled:opacity-60"
      >
        <span className="material-symbols-outlined text-[20px] text-error">
          logout
        </span>
        {leaving ? "Logging out…" : "Logout"}
      </button>
      <p className="text-center text-sm">
        <PrivacyLink className="inline-flex min-h-11 items-center" />
      </p>
    </div>
  );
}

/* ---------- Home: daftar liga & turnamen ---------- */

/** Peringkat seorang pemain (by ID) di dalam SATU turnamen. null = belum ada hasil. */
function myRankInEvent(
  e: DbEvent,
  playerId: string | null
): { rank: number; total: number } | null {
  if (!playerId) return null;
  const results = eventResultsById(e);
  if (results.length === 0) return null;
  const st = computeStandings(results, { compensate: false });
  const idx = st.findIndex((s) => s.playerId === playerId);
  if (idx < 0) return null;
  return { rank: idx + 1, total: st.length };
}

/** Satu baris pertandingan (dipakai di profil sendiri & profil pemain). */
function MatchRow({ m }: { m: PlayerMatch }) {
  const win = m.result === "win";
  const loss = m.result === "loss";
  const badge = win
    ? ["Win", "bg-primary-container text-on-primary-container"]
    : loss
      ? ["Loss", "bg-error-container text-error"]
      : ["Tie", "bg-surface-container-high text-on-surface-variant"];
  const box = win
    ? "bg-primary-container/40"
    : loss
      ? "bg-error-container/40"
      : "bg-surface-container-high";
  return (
    <li className="flex items-center gap-3 rounded-xl border border-outline-variant/40 p-3">
      <div
        className={`flex h-14 w-14 shrink-0 flex-col items-center justify-center rounded-lg ${box}`}
      >
        <span className="font-data-mono text-base font-bold">
          {m.scoreFor}–{m.scoreAgainst}
        </span>
        <span className="font-label-caps text-[8px] uppercase text-outline">
          {win ? "WIN" : loss ? "LOSS" : "DRAW"}
        </span>
      </div>
      <div className="min-w-0 flex-1">
        <div className="truncate text-sm font-semibold">
          vs {m.opponents.join(" & ")}
        </div>
        <div className="truncate text-xs text-on-surface-variant">
          Partner: {m.partner} · {m.eventName} · {fmtDate(m.date)}
        </div>
      </div>
      <span
        className={`shrink-0 rounded-full px-3 py-1 font-label-caps text-label-caps ${badge[1]}`}
      >
        {badge[0]}
      </span>
    </li>
  );
}

/** Ranking global: podium tiga teratas, lalu daftar dan pencarian. */
function LeaderboardScreen({
  user,
  onOpenPlayer,
}: {
  user: User | null;
  onOpenPlayer: (id: string) => void;
}) {
  const stats = useAsync(() => globalRanking(), []);
  const sessionsQ = useAsync(() => countSessions(), []);
  const avatarsQ = useAsync(() => globalAvatars(), []);
  const avatars = avatarsQ.data ?? {};
  const meIdQ = useAsync(() => (user ? myPlayerId() : Promise.resolve(null)), [user]);
  const [q, setQ] = useState("");
  const [limit, setLimit] = useState(10);
  const meId = meIdQ.data ?? null;

  const rows = stats.data ?? [];
  const top3 = rows.slice(0, 3);
  const term = q.trim();
  const listed = term ? searchRanking(rows, term) : rows.slice(3, 3 + limit);
  const more = rows.length - 3 - limit;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
        <div className="min-w-0">
          <h2 className="font-display text-2xl font-bold">
            Global ranking
          </h2>
          <p className="mt-1 max-w-xl text-sm text-on-surface-variant">
            Rating from every session. Everyone starts at 1000.
          </p>
          {rows.length > 0 && (
            <div className="mt-3">
              <ShareButton cards={[globalCard(rows, avatars)]} url="/ranking" />
            </div>
          )}
        </div>
        <div className="relative md:w-72">
          <span className="material-symbols-outlined absolute left-3 top-1/2 -translate-y-1/2 text-[20px] text-outline">
            search
          </span>
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search names…"
            className="input h-12 pl-10"
          />
        </div>
      </div>

      {/* Strip ringkasan */}
      {rows.length > 0 && (
        <div className="grid grid-cols-2 gap-3">
          {[
            { label: "Ranked players", value: rows[0]!.total },
            { label: "Sessions", value: sessionsQ.data ?? "–" },
          ].map((s) => (
            <div
              key={s.label}
              className="rounded-2xl border border-outline-variant/40 bg-surface-container-lowest px-4 py-3 text-center shadow-sm"
            >
              <div className="font-data-mono text-2xl font-extrabold tabular-nums text-on-surface">
                {s.value}
              </div>
              <div className="mt-0.5 font-label-caps text-label-caps text-on-surface-variant">
                {s.label}
              </div>
            </div>
          ))}
        </div>
      )}

      {stats.error ? (
        <LoadError error={stats.error} onRetry={stats.reload} />
      ) : (
        <StateText
          loading={stats.loading}
          error={null}
          empty={!stats.loading && rows.length === 0}
          emptyText="No ranking yet. It starts with the first match that has a score."
        />
      )}
      {rows.length > 0 && meId && !rows.some((r) => r.id === meId) && (
        <p className="text-sm text-on-surface-variant">
          You're not ranked yet. Play a match with a score to join.
        </p>
      )}

      {/* Podium — 3 kolom (juara di tengah & lebih tinggi), ringkas di mobile */}
      {!term && top3.length > 0 && (
        <div
          className={`mx-auto grid items-end gap-2 sm:gap-4 ${
            ["max-w-1/3 grid-cols-1", "max-w-2/3 grid-cols-2", "grid-cols-3"][top3.length - 1]
          }`}
        >
          {top3.map((r) => (
            <PodiumCard
              key={r.id}
              r={r}
              me={r.id === meId}
              src={avatars[r.id]}
              onOpen={() => onOpenPlayer(r.id)}
            />
          ))}
        </div>
      )}

      {/* Tabel sisa peringkat */}
      {term && listed.length === 0 && rows.length > 0 && (
        <p role="status" className="text-sm text-on-surface-variant">
          {`No player called "${term}".`}
        </p>
      )}
      {listed.length > 0 && (
        <section className="overflow-hidden rounded-2xl border border-outline-variant/40 bg-surface-container-lowest shadow-sm">
          <div className="flex items-center gap-3 border-b border-outline-variant/30 bg-surface-container-low px-4 py-2.5 font-label-caps text-label-caps text-on-surface-variant">
            <span className="w-8">RANK</span>
            <span className="flex-1">PLAYER</span>
            <span>Rating</span>
          </div>
          <ul className="divide-y divide-outline-variant/20">
            {listed.map((r) => {
              const rel = Math.round(reliability(r.matches) * 100);
              const wl = `${r.wins}–${r.losses}${r.ties ? "–" + r.ties : ""}`;
              return (
                <li
                  key={r.id}
                  className={`flex items-center gap-3 px-4 py-2.5 ${
                    r.id === meId ? "bg-primary-container/25" : ""
                  }`}
                >
                  <span className="w-8 font-data-mono text-sm font-bold text-on-surface-variant">
                    {r.rank}
                  </span>
                  <button
                    onClick={() => onOpenPlayer(r.id)}
                    className="flex min-w-0 flex-1 items-center gap-3 text-left"
                  >
                    <TeamAvatar name={r.name} src={avatars[r.id]} />
                    <span className="min-w-0">
                      <span className="block truncate font-semibold">{r.name}</span>
                      <span className="text-xs text-on-surface-variant">
                        {`${r.matches} ${r.matches === 1 ? "match" : "matches"} · ${wl} · ${winPct(r.wins, r.matches)}% wins`}
                      </span>
                    </span>
                  </button>
                  <div className="text-right">
                    <div className="font-data-mono text-sm font-bold">
                      {Math.round(r.rating)}
                    </div>
                    <div className="text-[10px] text-reliability-dimmed">
                      {rel < 100 ? `reliable ${rel}%` : "stable"}
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
          {more > 0 && !term && (
            <button
              onClick={() => setLimit((n) => n + 10)}
              className="w-full border-t border-outline-variant/30 py-2.5 text-sm font-semibold text-primary hover:bg-surface-container-low"
            >
              Load more ({more} more)
            </button>
          )}
        </section>
      )}

    </div>
  );
}

/** Kartu podium top-3 (juara emas elevated, perak/perunggu putih). */
function PodiumCard({
  r,
  me,
  src,
  onOpen,
}: {
  r: Ranked;
  me: boolean;
  src?: string | null;
  onOpen: () => void;
}) {
  const { rank } = r;
  const champ = rank === 1;
  const tierLabel = rank === 1 ? "CHAMPION" : rank === 2 ? "SILVER" : "BRONZE";
  // Susunan podium: perak (kiri) · juara (tengah) · perunggu (kanan).
  const order =
    rank === 1 ? "order-2" : rank === 2 ? "order-1" : "order-3";
  const wr = winPct(r.wins, r.matches);

  const accent =
    rank === 1
      ? {
          bar: "bg-gradient-to-r from-amber-300 via-amber-400 to-amber-500",
          glow: "bg-amber-400/25",
          ring: "ring-amber-400",
          medal: "bg-gradient-to-br from-amber-300 to-amber-500 text-navy",
          badge: "bg-amber-400/20 text-amber-900",
          elo: "text-amber-800",
        }
      : rank === 2
        ? {
            bar: "bg-gradient-to-r from-slate-300 to-slate-400",
            glow: "bg-slate-300/25",
            ring: "ring-slate-300",
            medal: "bg-gradient-to-br from-slate-300 to-slate-400 text-navy",
            badge: "bg-slate-300/30 text-slate-700",
            elo: "text-on-surface",
          }
        : {
            bar: "bg-gradient-to-r from-orange-300 to-orange-500",
            glow: "bg-orange-400/20",
            ring: "ring-orange-400",
            medal: "bg-gradient-to-br from-orange-300 to-orange-500 text-navy",
            badge: "bg-orange-400/15 text-orange-900",
            elo: "text-on-surface",
          };
  const cardCls = champ
    ? "bg-gradient-to-b from-amber-50 to-surface-container-lowest ring-2 ring-amber-300 shadow-lg shadow-amber-500/10 pt-5 sm:pt-6"
    : "border border-outline-variant/40 bg-surface-container-lowest shadow-sm pt-4";

  return (
    <button
      onClick={onOpen}
      className={`relative flex flex-col items-center overflow-hidden rounded-2xl px-2 pb-3 text-center text-on-surface sm:px-3 ${order} ${cardCls} ${
        champ ? "-translate-y-1 sm:-translate-y-3" : ""
      }`}
    >
      <div className={`absolute inset-x-0 top-0 h-1.5 ${accent.bar}`} />
      <div
        className={`pointer-events-none absolute -top-12 left-1/2 h-28 w-28 -translate-x-1/2 rounded-full blur-3xl ${accent.glow}`}
      />
      <span
        className={`mb-1.5 rounded-full px-2 py-0.5 font-label-caps text-label-caps ${accent.badge}`}
      >
        {tierLabel}
      </span>

      <span className="relative">
        {src ? (
          <img
            src={src}
            alt=""
            className={`rounded-full object-cover ring-4 ${accent.ring} ${champ ? "h-16 w-16 sm:h-20 sm:w-20" : "h-14 w-14 sm:h-16 sm:w-16"}`}
          />
        ) : (
          <span
            className={`grid place-items-center rounded-full font-bold ring-4 ${accent.ring} ${avatarColor(
              r.name
            )} ${champ ? "h-16 w-16 text-xl sm:h-20 sm:w-20 sm:text-2xl" : "h-14 w-14 text-lg sm:h-16 sm:w-16 sm:text-xl"}`}
          >
            {initialsOf(r.name)}
          </span>
        )}
        <span
          className={`absolute -bottom-1 -right-1 grid h-6 w-6 place-items-center rounded-full font-data-mono text-[11px] font-extrabold shadow ring-2 ring-surface-container-lowest ${accent.medal}`}
        >
          {rank}
        </span>
      </span>

      <span className="mt-2 block w-full truncate font-display text-sm font-bold leading-tight sm:text-base">
        {r.name}
      </span>
      {me && <span className="text-[10px] text-on-surface-variant">(you)</span>}

      <span
        className={`mt-1 font-display text-2xl font-extrabold leading-none sm:text-3xl ${accent.elo}`}
      >
        {Math.round(r.rating)}
      </span>
      <span className="font-label-caps text-label-caps text-reliability-dimmed">
        Rating
      </span>
      <span className="mt-1 text-[11px] text-on-surface-variant">
        {wr}% wins
      </span>
    </button>
  );
}

/** Profil pemain (by ID): rating ELO, statistik, dan riwayat pertandingan. */
function PlayerProfileScreen({
  id,
  onBack,
  onNavigate,
}: {
  id: string;
  onBack: () => void;
  onNavigate: (v: View) => void;
}) {
  const guestQ = useAsync(() => guestStatus(id), [id]);
  const saQ = useAsync(() => amISuperadmin(), []);
  const became = guestQ.data?.now;
  const playerQ = useAsync(() => playersByIds([id]), [id]);
  const player = playerQ.data?.[0];
  const rankQ = useAsync(() => playerRank(id), [id]);
  const hist = useAsync(() => playerHistory(id), [id]);
  const avatarsQ = useAsync(() => globalAvatars(), []);
  const avatar = avatarsQ.data?.[id] ?? null;
  const name = player?.name ?? (playerQ.loading ? "…" : playerQ.error ? "Player" : "Unknown player");

  const history = hist.data ?? [];
  const played = playerStats(rankQ.data, hist.data)?.played;

  return (
    <div className="mx-auto max-w-2xl space-y-5">
      <button
        onClick={onBack}
        className="flex min-h-11 items-center gap-1 text-sm font-medium text-on-surface-variant hover:text-on-surface"
      >
        <span className="material-symbols-outlined text-[18px]">arrow_back</span>
        Back
      </button>

      <section className="relative overflow-hidden rounded-2xl bg-navy p-5 text-white md:p-6">
        <div className="pointer-events-none absolute -right-10 -top-10 h-40 w-40 rounded-full bg-primary-fixed/10 blur-3xl" />
        <div className="relative flex items-center gap-4">
          {avatar ? (
            <img
              src={avatar}
              alt=""
              className="h-20 w-20 shrink-0 rounded-full border-4 border-on-secondary-fixed-variant object-cover"
            />
          ) : (
            <span
              className={`grid h-20 w-20 shrink-0 place-items-center rounded-full border-4 border-on-secondary-fixed-variant text-3xl font-extrabold ${avatarColor(
                name
              )}`}
            >
              {initialsOf(name)}
            </span>
          )}
          <div className="min-w-0">
            <h1 className="truncate font-display text-2xl font-bold">{name}</h1>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {rankQ.data && (
                <span className="rounded border border-white/15 bg-white/5 px-2 py-1 font-label-caps text-label-caps">
                  #{rankQ.data.rank} GLOBAL
                </span>
              )}
              {played !== undefined && (
              <span className="rounded border border-white/15 bg-white/5 px-2 py-1 font-label-caps text-label-caps">
                {played} {played === 1 ? "MATCH" : "MATCHES"}
              </span>
              )}
            </div>
          </div>
        </div>
      </section>

      {playerQ.error && <LoadError error={playerQ.error} onRetry={playerQ.reload} />}
      {became ? (
        <button
          onClick={() => onNavigate({ t: "player", id: became.id })}
          className={`${outlineBtn} w-full`}
        >
          {`This guest is now ${became.name}. See their results`}
        </button>
      ) : (
        <PlayerStats rank={rankQ} history={hist} isGuest={player?.isGuest} />
      )}
      {guestQ.data?.mine && !became && (
        <section className="space-y-2 rounded-2xl border border-outline-variant/40 bg-surface-container-lowest p-5 shadow-sm">
          <h3 className="font-display text-base font-bold">You added this guest</h3>
          <ClaimLink leagueId={guestQ.data.clubId} playerId={id} name={name} />
        </section>
      )}
      {saQ.data && (
        <MergedInto
          playerId={id}
          mine={false}
          onUndone={() => {
            rankQ.reload();
            hist.reload();
          }}
        />
      )}

      <section className="rounded-2xl border border-outline-variant/40 bg-surface-container-lowest p-5 shadow-sm">
        <h3 className="mb-3 flex items-center gap-2 font-display text-base font-bold">
          <span className="material-symbols-outlined text-[20px] text-primary">
            history
          </span>
          Recent matches
        </h3>
        <StateText
          loading={hist.loading}
          error={hist.error}
          onRetry={hist.reload}
          empty={!hist.loading && !hist.error && history.length === 0}
          emptyText="No matches yet."
        />
        <ul className="space-y-2">
          {history.slice(0, 10).map((m, i) => (
            <MatchRow key={i} m={m} />
          ))}
        </ul>
      </section>
    </div>
  );
}

/** Discover: gabung via kode (private) atau cari & request liga public. */
/* ---------- Setup ---------- */

/** Halaman buat liga (proper): foto, nama, deskripsi, notes (WYSIWYG),
 *  visibilitas, dan tambah anggota (undang akun / tamu). */
function CreateLeagueScreen({
  onCreated,
  onCancel,
}: {
  onCreated: (id: string, divided: boolean) => void;
  onCancel: () => void;
}) {
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [notes, setNotes] = useState("");
  const [photo, setPhoto] = useState<string | null>(null);
  const [visibility, setVisibility] = useState<"private" | "public">("private");
  const fileRef = useRef<HTMLInputElement>(null);

  // anggota
  const [invited, setInvited] = useState<AccountUser[]>([]);
  const [guests, setGuests] = useState<{ name: string; existing: Player | null }[]>([]);
  const [guestProblem, setGuestProblem] = useState<string | null>(null);
  const [accQ, setAccQ] = useState("");
  const [accHits, setAccHits] = useState<AccountUser[]>([]);
  const [guestName, setGuestName] = useState("");
  const [divided, setDivided] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const t = accQ.trim();
    if (t.length < 3) {
      setAccHits([]);
      return;
    }
    const tm = setTimeout(async () => {
      try {
        const r = await searchAccounts(t);
        const have = new Set(invited.map((u) => u.userId));
        setAccHits(r.filter((u) => !have.has(u.userId)));
      } catch {
        setAccHits([]);
      }
    }, 300);
    return () => clearTimeout(tm);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [accQ, invited.length]);

  async function pickPhoto(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0];
    if (f) {
      try {
        setPhoto(await uploadImage(f, "league-photos", 800));
      } catch {
        void alertDialog("Failed to read image.", { title: "Failed", tone: "danger" });
      }
    }
  }

  async function addGuest() {
    if (!guestName.trim()) return;
    const name = guestName.trim();
    const taken = [...guests, ...invited].map((x) => x.name);
    try {
      const g = await checkGuest(name, taken);
      if (typeof g === "string") return setGuestProblem(g);
      setGuests([...guests, { name: g.existing?.name ?? name, existing: g.existing }]);
      setGuestName("");
      setGuestProblem(null);
    } catch (e) {
      setGuestProblem(errMsg(e));
    }
  }

  async function submit() {
    if (!name.trim()) return;
    setBusy(true);
    try {
      const lg = await createLeague({
        name,
        visibility,
        description,
        notes,
        photoUrl: photo,
      });
      // Liga sudah jadi: kegagalan di sini disebut, tidak membatalkan liga.
      const failed: string[] = [];
      for (const u of invited)
        await inviteUser(lg.id, u.userId).catch(() => failed.push(u.name));
      for (const g of guests)
        try {
          const p = g.existing ?? (await createPlayer(g.name));
          await setLeagueMembers(lg.id, [], [p.id]);
        } catch {
          failed.push(g.name);
        }
      if (failed.length)
        void alertDialog(
          `The club was created, but these people weren't added: ${failed.join(", ")}. Add them again under People.`,
          { title: "Some people are missing", tone: "danger" }
        );
      onCreated(lg.id, divided);
    } catch (e) {
      void alertDialog("Failed to create club: " + errMsg(e), {
        title: "Failed",
        tone: "danger",
      });
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto max-w-2xl space-y-5">
      <button
        onClick={onCancel}
        className="flex min-h-11 items-center gap-1 text-sm font-medium text-on-surface-variant hover:text-on-surface"
      >
        <span className="material-symbols-outlined text-[18px]">arrow_back</span>
        Back
      </button>

      <h2 className="font-display text-2xl font-bold">Create club</h2>

      <Card title="Club info">
        {/* Foto */}
        <div className="mb-4 flex items-center gap-4">
          <button
            onClick={() => fileRef.current?.click()}
            className="grid h-20 w-20 shrink-0 place-items-center overflow-hidden rounded-2xl border border-dashed border-outline-variant bg-surface-container-low hover:border-primary-fixed-dim"
          >
            {photo ? (
              <img src={photo} alt="" className="h-full w-full object-cover" />
            ) : (
              <span className="material-symbols-outlined text-on-surface-variant">
                add_a_photo
              </span>
            )}
          </button>
          <div className="text-sm">
            <div className="font-semibold">Club photo (optional)</div>
            <div className="text-on-surface-variant">
              Tap to choose an image.
            </div>
            {photo && (
              <button
                onClick={() => setPhoto(null)}
                className="mt-1 text-xs font-medium text-loss-red hover:underline"
              >
                Delete photo
              </button>
            )}
          </div>
          <input
            ref={fileRef}
            type="file"
            accept="image/*"
            onChange={pickPhoto}
            className="hidden"
          />
        </div>

        <Field label="Club name">
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. Kemang Smashers"
            className="input w-full"
          />
        </Field>

        <Field label="Club type">
          <Toggle
            value={!divided}
            onChange={(v) => setDivided(!v)}
            onLabel="Regular"
            offLabel="With divisions"
          />
          <p className="mt-1 text-xs text-on-surface-variant">
            {divided
              ? "Upper and lower divisions, with promotion after every matchday. You set them up next."
              : "Everyone shares one ranking table. You can add divisions later."}
          </p>
        </Field>

        <Field label="Description (optional)">
          <textarea
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Short club description…"
            rows={2}
            className="input w-full resize-y"
          />
        </Field>

        <Field label="Notes (optional)">
          <RichText
            value={notes}
            onChange={setNotes}
            placeholder="Rules, schedule, other info… (bold/italic/lists supported)"
          />
        </Field>

        <Field label="Visibility">
          <Toggle
            value={visibility === "private"}
            onChange={(v) => setVisibility(v ? "private" : "public")}
            onLabel="Private"
            offLabel="Public"
          />
          <p className="mt-1 text-xs text-on-surface-variant">
            {visibility === "private"
              ? "People join with your invite link."
              : "Shows up in Explore; people can request to join (approval needed)."}
          </p>
        </Field>
      </Card>

      <Card title="First members (optional)">
        {/* Undang akun */}
        <Field label="Invite an account (@username)">
          <div className="relative">
            <input
              value={accQ}
              onChange={(e) => setAccQ(e.target.value)}
              placeholder="Search name / @username…"
              className="input w-full"
            />
            {accHits.length > 0 && (
              <ul className="absolute left-0 right-0 top-full z-20 mt-1 max-h-52 overflow-auto rounded-lg border border-slate-200 bg-white p-1 shadow-lg">
                {accHits.map((u) => (
                  <li key={u.userId}>
                    <button
                      onClick={() => {
                        setInvited([...invited, u]);
                        setAccQ("");
                        setAccHits([]);
                      }}
                      className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm hover:bg-primary-container/40"
                    >
                      <TeamAvatar name={u.name} />
                      <span className="min-w-0 flex-1 truncate">
                        {u.name}
                        {u.username && (
                          <span className="text-on-surface-variant">
                            {" "}
                            @{u.username}
                          </span>
                        )}
                      </span>
                      <span className="text-xs font-medium text-primary">
                        Invite
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </Field>

        {/* Tambah tamu */}
        <Field label="Add a guest (no account)">
          <div className="flex gap-2">
            <input
              value={guestName}
              onChange={(e) => {
                setGuestName(e.target.value);
                setGuestProblem(null);
              }}
              onKeyDown={(e) => e.key === "Enter" && void addGuest()}
              placeholder="Guest name…"
              className="input flex-1"
            />
            <button
              onClick={() => void addGuest()}
              className="rounded-lg bg-navy px-4 text-sm font-semibold text-white"
            >
              Add
            </button>
          </div>
          {guestProblem && (
            <p role="alert" className="mt-1.5 text-sm text-error">
              {guestProblem}
            </p>
          )}
        </Field>

        {(invited.length > 0 || guests.length > 0) && (
          <ul className="flex flex-wrap gap-2">
            {invited.map((u) => (
              <li
                key={"u" + u.userId}
                className="flex items-center gap-1.5 rounded-full bg-sky-100 py-1 pl-2 pr-1 text-sm text-sky-800"
              >
                <TeamAvatar name={u.name} />
                {u.name}
                <button
                  onClick={() =>
                    setInvited(invited.filter((x) => x.userId !== u.userId))
                  }
                  className="grid h-5 w-5 place-items-center rounded-full hover:bg-black/10"
                >
                  ×
                </button>
              </li>
            ))}
            {guests.map((g) => (
              <li
                key={"g" + g.name}
                className="flex items-center gap-1.5 rounded-full bg-amber-100 py-1 pl-2 pr-1 text-sm text-amber-800"
              >
                <TeamAvatar name={g.name} />
                {g.name}
                <span className="text-[10px] uppercase">guest</span>
                <button
                  onClick={() => setGuests(guests.filter((x) => x !== g))}
                  className="grid h-5 w-5 place-items-center rounded-full hover:bg-black/10"
                >
                  ×
                </button>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <button
        onClick={submit}
        disabled={busy || !name.trim()}
        className="w-full rounded-xl bg-primary-fixed px-4 py-3 font-semibold text-on-primary-fixed transition hover:bg-primary-fixed-dim disabled:cursor-not-allowed disabled:bg-surface-container disabled:text-outline"
      >
        {busy ? "Creating…" : "Create club"}
      </button>
    </div>
  );
}


