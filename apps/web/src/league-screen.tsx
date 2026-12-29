/** Halaman liga: kepala + tab. */
import { useState } from "react";
import { useAuth } from "./auth";
import {
  getLeague,
  leagueMoves,
  leagueStandings,
  listEvents,
  type DbEvent,
  type League,
  type LeagueStandings,
} from "./db";
import { alertDialog } from "./dialog";
import { countPlayers, MatchdayPanel, matchdayStatus, TierBadge } from "./divisions";
import { groupMoves, sessionLabel } from "./league-view";
import { Chip } from "./match-fields";
import { MoveList } from "./move-list";
import { PeoplePanel } from "./people-panel";
import { leagueTab, leagueTabs, type LeagueTab, type View } from "./routes";
import { SessionsCard } from "./session-list";
import { buildShareRows, ShareButton } from "./share";
import { stageEvent } from "./stage";
import { StandingsTable } from "./standings-table";
import { Card, Legend, NotesHtml } from "./ui";
import { useAsync } from "./useAsync";

const TAB_LABEL: Record<LeagueTab, string> = {
  matchday: "Matchday",
  divisions: "Divisions",
  standings: "Ranking",
  sessions: "Sessions",
  people: "People",
};

export function LoadError({ error, onRetry }: { error: string; onRetry: () => void }) {
  return (
    <p role="alert" className="text-sm text-error">
      Couldn't load this: {error}{" "}
      <button onClick={onRetry} className="min-h-11 font-semibold underline">
        Try again
      </button>
    </p>
  );
}

export function LeagueScreen({
  leagueId,
  tab: wanted,
  onTab,
  onNavigate,
}: {
  leagueId: string;
  tab: LeagueTab | undefined;
  onTab: (tab: LeagueTab) => void;
  onNavigate: (v: View) => void;
}) {
  const { user } = useAuth();
  const leagueQ = useAsync(() => getLeague(leagueId), [leagueId]);
  const eventsQ = useAsync(() => listEvents(leagueId), [leagueId]);
  const standingsQ = useAsync(() => leagueStandings(leagueId), [leagueId]);
  const league = leagueQ.data;
  const divided = !!league?.divisions.length;
  const movesQ = useAsync(
    () => (divided ? leagueMoves(leagueId) : Promise.resolve([])),
    [leagueId, divided]
  );
  const reload = () => {
    leagueQ.reload();
    eventsQ.reload();
    standingsQ.reload();
    movesQ.reload();
  };

  if (!league)
    return leagueQ.error ? (
      <LoadError error={leagueQ.error} onRetry={reload} />
    ) : (
      <p className="text-on-surface-variant">
        {leagueQ.loading ? "Loading…" : "Club not found."}
      </p>
    );

  const isAdmin = league.myRole === "owner" || league.myRole === "admin";
  const tab = leagueTab(wanted, divided);
  const events = eventsQ.data;
  const names = standingsQ.data?.names ?? {};
  const last = groupMoves(movesQ.data ?? [])[0];
  const openSession = (id: string) => onNavigate({ t: "session", id });
  const openPlayer = (id: string) => onNavigate({ t: "player", id });
  const loadError = leagueQ.error ?? eventsQ.error ?? standingsQ.error ?? movesQ.error;

  return (
    <div className="space-y-5">
      <LeagueHeader league={league} isAdmin={isAdmin} onNavigate={onNavigate} />

      <div
        role="tablist"
        aria-label="Club sections"
        className="flex rounded-2xl border border-outline-variant/40 bg-surface-container p-1"
      >
        {leagueTabs(divided).map((k) => (
          <button
            key={k}
            role="tab"
            id={`tab-${k}`}
            aria-selected={tab === k}
            aria-controls="league-panel"
            onClick={() => onTab(k)}
            className={`min-h-11 min-w-0 flex-1 rounded-xl px-0.5 text-[13px] font-semibold transition sm:text-sm ${
              tab === k
                ? "bg-primary-fixed text-on-primary-fixed"
                : "text-on-surface-variant hover:text-on-surface"
            }`}
          >
            {TAB_LABEL[k]}
          </button>
        ))}
      </div>

      {loadError && <LoadError error={loadError} onRetry={reload} />}

      <div
        role="tabpanel"
        id="league-panel"
        aria-labelledby={`tab-${tab}`}
        className="space-y-5"
      >
        {tab === "matchday" && events && (
          <Card title={`Matchday ${league.currentStage}`}>
            <MatchdayPanel
              league={league}
              events={events}
              isAdmin={isAdmin}
              onNavigate={onNavigate}
              onChanged={reload}
            />
          </Card>
        )}
        {tab === "matchday" && last && (
          <Card title={`Last promotion: Matchday ${last.stage}`}>
            <MoveList moves={last.moves} league={league} names={names} />
          </Card>
        )}
        {(tab === "matchday" || tab === "standings") && (
          <>
            {standingsQ.data ? (
              <TotalsCard league={league} data={standingsQ.data} onOpenPlayer={openPlayer} />
            ) : (
              standingsQ.loading && <p className="text-on-surface-variant">Loading…</p>
            )}
            {league.notes && (
              <Card title="Club notes">
                <NotesHtml html={league.notes} />
              </Card>
            )}
          </>
        )}

        {tab === "divisions" && (
          <Card title="Divisions">
            <ul className="divide-y divide-outline-variant/30">
              {league.divisions.map((d, i) => (
                <li key={d.id}>
                  <button
                    onClick={() =>
                      onNavigate({ t: "division", id: league.id, divisionId: d.id })
                    }
                    className="flex min-h-16 w-full items-center gap-3 rounded-xl py-3 text-left transition hover:bg-surface-container-low"
                  >
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-2">
                        <span className="truncate font-semibold">{d.name}</span>
                        <TierBadge index={i} total={league.divisions.length} />
                      </span>
                      <span className="block text-sm text-on-surface-variant">
                        {countPlayers(d.memberIds.length)}
                        {events &&
                          `, Matchday ${league.currentStage} ${matchdayStatus(
                            stageEvent(league, events, d.id)
                          ).toLowerCase()}`}
                      </span>
                    </span>
                    <span
                      aria-hidden="true"
                      className="material-symbols-outlined text-on-surface-variant"
                    >
                      chevron_right
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </Card>
        )}

        {tab === "sessions" &&
          (events ? (
            <LeagueSessions
              league={league}
              events={events}
              meId={user?.id ?? null}
              canManage={isAdmin}
              onOpen={openSession}
              onChanged={reload}
            />
          ) : (
            eventsQ.loading && <p className="text-on-surface-variant">Loading…</p>
          ))}

        {tab === "people" && (
          <PeoplePanel
            league={league}
            isAdmin={isAdmin}
            locked={league.divisions.some(
              (d) => !!stageEvent(league, events ?? [], d.id)
            )}
            onChanged={() => {
              leagueQ.reload();
              standingsQ.reload();
            }}
          />
        )}
      </div>
    </div>
  );
}

function LeagueHeader({
  league,
  isAdmin,
  onNavigate,
}: {
  league: League;
  isAdmin: boolean;
  onNavigate: (v: View) => void;
}) {
  return (
    <section className="rounded-2xl bg-navy p-5 text-white md:p-6">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="break-words font-display text-2xl font-bold">{league.name}</h2>
          {league.description && (
            <p className="mt-1 text-sm text-white/70">{league.description}</p>
          )}
        </div>
        {league.myRole && (
          <button
            onClick={() => onNavigate({ t: "leagueSettings", id: league.id })}
            aria-label="Club settings"
            className="grid h-11 w-11 shrink-0 place-items-center rounded-xl text-white/80 transition hover:bg-white/10 hover:text-white"
          >
            <span className="material-symbols-outlined text-[22px]">settings</span>
          </button>
        )}
      </div>
      <div className="mt-4 flex flex-wrap items-center gap-2 text-sm">
        {isAdmin && (
          <button
            onClick={() => onNavigate({ t: "create", leagueId: league.id })}
            className="flex min-h-11 items-center gap-1.5 rounded-xl bg-primary-fixed px-4 font-semibold text-on-primary-fixed transition hover:bg-primary-fixed-dim active:scale-95"
          >
            <span aria-hidden="true" className="material-symbols-outlined text-[20px]">
              add
            </span>
            New session
          </button>
        )}
        {isAdmin && (
          <button
            onClick={() => onNavigate({ t: "plan", leagueId: league.id })}
            className="flex min-h-11 items-center gap-1.5 rounded-xl border border-white/25 px-4 font-semibold transition hover:bg-white/10 active:scale-95"
          >
            <span aria-hidden="true" className="material-symbols-outlined text-[20px]">
              event
            </span>
            Plan a session
          </button>
        )}
        {league.visibility === "private" && league.joinCode && (
          <button
            onClick={() => {
              navigator.clipboard?.writeText(league.joinCode!);
              void alertDialog(
                `Code "${league.joinCode}" copied. Share it to invite people.`,
                { title: "Code copied" }
              );
            }}
            aria-label={`Copy join code ${league.joinCode}`}
            className="flex min-h-11 items-center gap-1.5 rounded-xl border border-white/25 px-3 font-data-mono font-bold tracking-wider transition hover:bg-white/10"
          >
            {league.joinCode}
            <span aria-hidden="true" className="material-symbols-outlined text-[16px]">
              content_copy
            </span>
          </button>
        )}
        <span className="text-white/70">
          {league.visibility === "private" ? "Private club" : "Public club"}
        </span>
      </div>
    </section>
  );
}

/** Poin total semua sesi; per divisi saat ini bila liganya berdivisi. */
function TotalsCard({
  league,
  data,
  onOpenPlayer,
}: {
  league: League;
  data: LeagueStandings;
  onOpenPlayer: (id: string) => void;
}) {
  const { standings, groups, names } = data;
  const share = (title: string, rows: typeof standings) =>
    rows.length > 0 && (
      <ShareButton
        title={title}
        rows={buildShareRows(
          rows.map((s) => ({ ...s, playerId: names[s.playerId] ?? s.playerId }))
        )}
        label="Share"
      />
    );
  return (
    <Card title="Club ranking" action={share(league.name, standings)}>
      {groups ? (
        <div className="space-y-6">
          <p className="text-sm text-on-surface-variant">
            Every session counts here. This table doesn't decide promotion.
          </p>
          {groups.map((g, i) => (
            <section key={i}>
              <div className="mb-2 flex items-center justify-between gap-2">
                <h4 className="min-w-0 truncate font-display font-bold">{g.name}</h4>
                {share(`${league.name} – ${g.name}`, g.standings)}
              </div>
              {g.standings.length ? (
                <StandingsTable standings={g.standings} names={names} onOpen={onOpenPlayer} />
              ) : (
                <p className="text-sm text-on-surface-variant">No players yet.</p>
              )}
            </section>
          ))}
        </div>
      ) : standings.length ? (
        <StandingsTable standings={standings} names={names} onOpen={onOpenPlayer} />
      ) : (
        <p className="text-sm text-on-surface-variant">
          No scores yet. Start a session and enter scores to fill the ranking.
        </p>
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
  );
}

function LeagueSessions({
  league,
  events,
  ...rest
}: {
  league: League;
  events: DbEvent[];
  meId: string | null;
  canManage: boolean;
  onOpen: (id: string) => void;
  onChanged: () => void;
}) {
  // "all", "mixed", atau ID divisi.
  const [filter, setFilter] = useState("all");
  const shown = events.filter(
    (e) => filter === "all" || (e.divisionId ?? "mixed") === filter
  );
  return (
    <SessionsCard
      {...rest}
      events={shown}
      label={(e) => sessionLabel(e, league)}
      filters={
        league.divisions.length > 0 && (
          <div className="flex flex-wrap gap-2" role="group" aria-label="Filter sessions">
            {[
              { id: "all", name: "All" },
              ...league.divisions,
              { id: "mixed", name: "Everyone together" },
            ].map((d) => (
              <Chip
                key={d.id}
                active={filter === d.id}
                label={d.name}
                onClick={() => setFilter(d.id)}
              />
            ))}
          </div>
        )
      }
    />
  );
}
