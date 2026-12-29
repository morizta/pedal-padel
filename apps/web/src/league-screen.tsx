/** Halaman liga: kepala + tab. */
import { useState } from "react";
import { useAuth } from "./auth";
import {
  clubNames,
  getLeague,
  leagueMoves,
  listEvents,
  myPlayerId,
  type DbEvent,
  type League,
} from "./db";
import { ClubHeader } from "./club-header";
import { ClubRanking } from "./club-table";
import { countPlayers, MatchdayPanel, matchdayStatus, TierBadge } from "./divisions";
import { groupMoves, sessionLabel } from "./league-view";
import { Chip } from "./match-fields";
import { MoveList } from "./move-list";
import { PeoplePanel } from "./people-panel";
import { leagueTab, leagueTabs, type LeagueTab, type View } from "./routes";
import { SessionsCard } from "./session-list";
import { stageEvent } from "./stage";
import { Card, NotesHtml, outlineBtn } from "./ui";
import { useAsync } from "./useAsync";

const TAB_LABEL: Record<LeagueTab, string> = {
  sessions: "Sessions",
  ranking: "Ranking",
  divisions: "Divisions",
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
  const meQ = useAsync(() => (user ? myPlayerId() : Promise.resolve(null)), [user?.id]);
  const league = leagueQ.data;
  const divided = !!league?.divisions.length;
  const movesQ = useAsync(
    () => (divided ? leagueMoves(leagueId) : Promise.resolve([])),
    [leagueId, divided]
  );
  // Nama hanya untuk daftar promosi terakhir.
  const namesQ = useAsync(
    () => (divided && eventsQ.data ? clubNames(league!, eventsQ.data) : Promise.resolve({})),
    [divided, league, eventsQ.data]
  );
  const reload = () => {
    leagueQ.reload();
    eventsQ.reload();
    movesQ.reload();
    namesQ.reload();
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
  const names: Record<string, string> = namesQ.data ?? {};
  const last = groupMoves(movesQ.data ?? [])[0];
  const openSession = (id: string) => onNavigate({ t: "session", id });
  const openPlayer = (id: string) => onNavigate({ t: "player", id });
  const loadError = leagueQ.error ?? eventsQ.error ?? movesQ.error ?? namesQ.error;

  return (
    <div className="space-y-5">
      <ClubHeader league={league} onNavigate={onNavigate} onChanged={leagueQ.reload} />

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
        {tab === "ranking" && (
          <ClubRanking club={league} me={meQ.data ?? null} onOpenPlayer={openPlayer} />
        )}

        {tab === "divisions" && events && (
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
        {tab === "divisions" && last && (
          <Card title={`Last promotion: Matchday ${last.stage}`}>
            <MoveList moves={last.moves} league={league} names={names} />
          </Card>
        )}

        {tab === "sessions" && events && league.divisions.some((d) => stageEvent(league, events, d.id)) && (
          <Card
            title={`Matchday ${league.currentStage} is on`}
            action={
              <button onClick={() => onTab("divisions")} className={outlineBtn}>
                See matchday
              </button>
            }
          >
            <p className="text-sm text-on-surface-variant">
              {league.divisions
                .map((d) => `${d.name}: ${matchdayStatus(stageEvent(league, events, d.id)).toLowerCase()}`)
                .join(". ")}
              .
            </p>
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
        {tab === "sessions" && league.notes && (
          <Card title="Club notes">
            <NotesHtml html={league.notes} />
          </Card>
        )}

        {tab === "people" && (
          <PeoplePanel
            league={league}
            isAdmin={isAdmin}
            locked={league.divisions.some(
              (d) => !!stageEvent(league, events ?? [], d.id)
            )}
            onChanged={leagueQ.reload}
          />
        )}
      </div>
    </div>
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
