/** Halaman liga. */
import { useRef, useState } from "react";
import { EditLeagueModal } from "./App";
import { useAuth } from "./auth";
import {
  deleteEvent,
  deleteLeague,
  getLeague,
  leagueStandings,
  leaveLeague,
  listEvents,
} from "./db";
import { alertDialog, confirmDialog } from "./dialog";
import { DivisionsPanel } from "./divisions";
import { PeoplePanel } from "./people-panel";
import type { View } from "./routes";
import { EventList } from "./session-list";
import { buildShareRows, ShareButton } from "./share";
import { stageEvent } from "./stage";
import { StandingsTable } from "./standings-table";
import { Card, errMsg, fmtDate, Legend, NotesHtml, StateText } from "./ui";
import { useAsync } from "./useAsync";

export function LeagueScreen({
  leagueId,
  onNavigate,
}: {
  leagueId: string;
  onNavigate: (v: View) => void;
}) {
  const { user } = useAuth();
  const [editing, setEditing] = useState(false);
  const [showAllEvents, setShowAllEvents] = useState(false);
  // Mobile: tampilkan satu panel (Standings / Tournaments / Members), tak numpuk.
  const [tab, setTab] = useState<"standings" | "tournaments" | "members">(
    "standings"
  );
  const peopleRef = useRef<HTMLDivElement>(null);
  const leagueQ = useAsync(() => getLeague(leagueId), [leagueId]);
  const eventsQ = useAsync(() => listEvents(leagueId), [leagueId]);
  const standingsQ = useAsync(() => leagueStandings(leagueId), [leagueId]);

  const league = leagueQ.data;
  // Terbaru dulu, batasi tampilan (liga bisa punya banyak turnamen).
  const events = [...(eventsQ.data ?? [])].sort(
    (a, b) => (b.startAt ?? b.createdAt) - (a.startAt ?? a.createdAt)
  );
  const EVENT_PREVIEW = 6;
  const shownEvents = showAllEvents ? events : events.slice(0, EVENT_PREVIEW);
  const standings = standingsQ.data?.standings ?? []; // sudah urut by poin
  const groups = standingsQ.data?.groups; // hanya liga berdivisi
  const playerNames = standingsQ.data?.names ?? {};

  // Reload tidak boleh menutup modal yang sedang terbuka.
  if (leagueQ.loading && !league) return <p className="text-slate-400">Loading…</p>;
  if (!league) return <p>League not found.</p>;

  // Admin/owner liga: boleh kelola semua sesi, roster, & buat sesi di liga.
  const isAdmin =
    league.myRole === "owner" || league.myRole === "admin";

  return (
    <div className="space-y-5">
      <section className="relative overflow-hidden rounded-2xl bg-navy p-5 text-white md:p-6">
        <div className="pointer-events-none absolute -right-12 -top-12 h-44 w-44 rounded-full bg-primary-fixed/10 blur-3xl" />
        <div className="relative flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0">
            <span className="font-label-caps text-label-caps text-primary-fixed">
              {league.visibility === "private" ? "PRIVATE LEAGUE" : "PUBLIC LEAGUE"}
            </span>
            <h2 className="mt-1 truncate font-display text-2xl font-bold">
              {league.name}
            </h2>
            {league.description && (
              <p className="mt-0.5 text-sm text-white/60">
                {league.description}
              </p>
            )}
            <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
              <span className="rounded-full bg-white/10 px-2.5 py-1 font-label-caps text-label-caps">
                {events.length} SESSIONS
              </span>
              <span className="rounded-full bg-white/10 px-2.5 py-1 font-label-caps text-label-caps">
                🗓 {fmtDate(league.createdAt)}
              </span>
              {league.visibility === "private" && league.joinCode && (
                <button
                  onClick={() => {
                    navigator.clipboard?.writeText(league.joinCode!);
                    void alertDialog(
                      `Code "${league.joinCode}" copied. Share it to invite people.`,
                      { title: "Code copied" }
                    );
                  }}
                  className="flex items-center gap-1 rounded-full bg-primary-fixed/15 px-2.5 py-1 font-data-mono text-data-mono font-bold tracking-wider text-primary-fixed hover:bg-primary-fixed/25"
                  title="Copy join code"
                >
                  {league.joinCode}
                  <span className="material-symbols-outlined text-[14px]">
                    content_copy
                  </span>
                </button>
              )}
            </div>
          </div>
          <div className="flex shrink-0 flex-col items-end gap-1.5">
            {isAdmin && (
              <button
                onClick={() => onNavigate({ t: "create", leagueId })}
                className="flex items-center justify-center gap-1.5 rounded-xl bg-primary-fixed px-4 py-2.5 font-semibold text-on-primary-fixed transition hover:bg-primary-fixed-dim active:scale-95"
              >
                <span className="material-symbols-outlined text-[20px]">add</span>
                {league.divisions.length ? "Add extra session" : "Add Session"}
              </button>
            )}
            {isAdmin && (
              <button
                onClick={() => setEditing(true)}
                className="flex items-center gap-1 font-label-caps text-label-caps text-white/50 transition hover:text-primary-fixed"
              >
                <span className="material-symbols-outlined text-[14px]">
                  edit
                </span>
                Edit league
              </button>
            )}
            {league.myRole === "owner" ? (
              <button
                onClick={async () => {
                  if (
                    await confirmDialog(
                      `Delete league "${league.name}"? Its sessions become standalone tournaments.`,
                      { title: "Delete league", confirmText: "Delete", tone: "danger" }
                    )
                  ) {
                    await deleteLeague(league.id);
                    onNavigate({ t: "leagues" });
                  }
                }}
                className="font-label-caps text-label-caps text-white/50 transition hover:text-loss-red"
              >
                Delete league
              </button>
            ) : league.myRole ? (
              <button
                onClick={async () => {
                  if (
                    await confirmDialog(`Leave league "${league.name}"?`, {
                      title: "Leave league",
                      confirmText: "Leave",
                      tone: "danger",
                    })
                  ) {
                    await leaveLeague(league.id);
                    onNavigate({ t: "leagues" });
                  }
                }}
                className="font-label-caps text-label-caps text-white/50 transition hover:text-loss-red"
              >
                Leave league
              </button>
            ) : null}
          </div>
        </div>
      </section>

      {league.notes && (
        <Card title="📝 League notes">
          <NotesHtml html={league.notes} />
        </Card>
      )}

      {eventsQ.data && (isAdmin || league.divisions.length > 0) && (
        <Card title="Divisions">
          <DivisionsPanel
            league={league}
            events={events}
            isAdmin={isAdmin}
            onOpenEvent={(id) => onNavigate({ t: "session", id })}
            onCreateEvent={(divisionId) =>
              onNavigate({ t: "create", leagueId, divisionId })
            }
            onPlacePlayers={() => {
              setTab("members");
              // Tunggu tab tampil dulu, baru gulir.
              setTimeout(() => peopleRef.current?.scrollIntoView(), 0);
            }}
            onChanged={() => {
              leagueQ.reload();
              eventsQ.reload();
              standingsQ.reload();
            }}
          />
        </Card>
      )}

      {/* Mobile: tab switcher (desktop tampil semua kolom). */}
      <div className="flex rounded-2xl border border-outline-variant/40 bg-surface-container p-1 text-sm font-semibold lg:hidden">
        {(
          [
            ["standings", "Standings", "leaderboard"],
            ["tournaments", "Matches", "sports_tennis"],
            ["members", "People", "group"],
          ] as const
        ).map(([k, l, icon]) => (
          <button
            key={k}
            onClick={() => setTab(k)}
            className={`flex flex-1 items-center justify-center gap-1 rounded-xl py-2 transition ${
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

      {/* Berdampingan: Standings (kiri) & Tournaments (kanan). Mobile: per-tab. */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <div className={tab === "standings" ? "" : "hidden lg:block"}>
        <Card
          title="📊 League Standings (player totals)"
          action={
            standings.length > 0 ? (
              <ShareButton
                title={league.name}
                rows={buildShareRows(
                  standings.map((s) => ({
                    ...s,
                    playerId: playerNames[s.playerId] ?? s.playerId,
                  }))
                )}
                label="Share"
              />
            ) : undefined
          }
        >
          {groups ? (
            <div className="space-y-5">
              {groups.map((g, i) => (
                <section key={i}>
                  <div className="mb-2 flex items-center justify-between gap-2">
                    <h4 className="min-w-0 truncate font-display font-bold">
                      {g.name}
                    </h4>
                    {g.standings.length > 0 && (
                      <ShareButton
                        title={`${league.name} – ${g.name}`}
                        rows={buildShareRows(
                          g.standings.map((s) => ({
                            ...s,
                            playerId: playerNames[s.playerId] ?? s.playerId,
                          }))
                        )}
                        label="Share"
                      />
                    )}
                  </div>
                  {g.standings.length ? (
                    <StandingsTable standings={g.standings} names={playerNames} />
                  ) : (
                    <p className="text-sm text-on-surface-variant">
                      No players yet.
                    </p>
                  )}
                </section>
              ))}
            </div>
          ) : standings.length === 0 ? (
            <p className="rounded-xl bg-surface-container-low px-3 py-6 text-center text-sm text-on-surface-variant">
              No scores yet. Add a session & enter scores to fill the standings.
            </p>
          ) : (
            <StandingsTable standings={standings} names={playerNames} />
          )}
          <Legend
            items={[
              ["P", "Total points across all sessions"],
              ["W-L-T", "Wins - Losses - Ties"],
              ["Played", "Matches played"],
              ["Diff", "Point difference (scored − conceded)"],
            ]}
          />
        </Card>
        </div>

        {/* Turnamen — kanan. Mobile: per-tab. */}
        <div className={tab === "tournaments" ? "" : "hidden lg:block"}>
        <Card
          title={`🎾 Tournaments${events.length ? ` (${events.length})` : ""}`}
          action={
            events.length > EVENT_PREVIEW ? (
              <button
                onClick={() => setShowAllEvents((v) => !v)}
                className="text-xs font-semibold text-primary"
              >
                {showAllEvents ? "Show less" : `Show all ${events.length}`}
              </button>
            ) : undefined
          }
        >
          <StateText
            loading={eventsQ.loading}
            error={eventsQ.error}
            empty={events.length === 0}
            emptyText="No tournaments yet."
          />
          <EventList
            events={shownEvents}
            meId={user?.id ?? null}
            canManage={isAdmin}
            onOpen={(id) => onNavigate({ t: "session", id })}
            onDelete={async (id) => {
              try {
                await deleteEvent(id);
              } catch (e) {
                void alertDialog("Failed: " + errMsg(e), { title: "Failed", tone: "danger" });
              }
              eventsQ.reload();
              standingsQ.reload();
            }}
          />
          {!showAllEvents && events.length > EVENT_PREVIEW && (
            <button
              onClick={() => setShowAllEvents(true)}
              className="mt-2 w-full rounded-xl border border-outline-variant/50 py-2.5 text-sm font-semibold text-primary hover:bg-surface-container-low"
            >
              Show {events.length - EVENT_PREVIEW} more tournament
              {events.length - EVENT_PREVIEW > 1 ? "s" : ""}
            </button>
          )}
        </Card>
        </div>
      </div>

      <div
        ref={peopleRef}
        className={`scroll-mt-20 ${tab === "members" ? "" : "hidden lg:block"}`}
      >
        <PeoplePanel
          league={league}
          isAdmin={isAdmin}
          locked={league.divisions.some((d) => !!stageEvent(league, events, d.id))}
          onChanged={() => {
            leagueQ.reload();
            standingsQ.reload();
          }}
        />
      </div>
      {editing && (
        <EditLeagueModal
          league={league}
          onClose={() => setEditing(false)}
          onSaved={() => {
            setEditing(false);
            leagueQ.reload();
          }}
        />
      )}
    </div>
  );
}
