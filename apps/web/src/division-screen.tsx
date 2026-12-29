/** Halaman satu divisi: klasemen Matchday, poin divisi, sesi, dan riwayat. */
import { useAuth } from "./auth";
import { clubNames, getLeague, leagueMoves, listEvents } from "./db";
import { countPlayers, TierBadge } from "./divisions";
import { LoadError } from "./league-screen";
import {
  divisionPoints,
  divisionTable,
  groupMoves,
  sessionLabel,
} from "./league-view";
import { MoveList } from "./move-list";
import { ShareButton } from "./share";
import { movesCard } from "./share-data";
import { midway } from "./replace";
import type { View } from "./routes";
import { SessionsCard } from "./session-list";
import { StandingsTable } from "./standings-table";
import { Card, outlineBtn, primaryBtn } from "./ui";
import { useAsync } from "./useAsync";

export function DivisionScreen({
  leagueId,
  divisionId,
  onNavigate,
  onBack,
}: {
  leagueId: string;
  divisionId: string;
  onNavigate: (v: View) => void;
  onBack: () => void;
}) {
  const { user } = useAuth();
  // user?.id: peran ikut berubah saat masuk di halaman ini.
  const leagueQ = useAsync(() => getLeague(leagueId), [leagueId, user?.id]);
  const eventsQ = useAsync(() => listEvents(leagueId), [leagueId]);
  const league = leagueQ.data;
  const events = eventsQ.data;
  const namesQ = useAsync(
    () => (league && events ? clubNames(league, events) : Promise.resolve(undefined)),
    [league, events]
  );
  const movesQ = useAsync(() => leagueMoves(leagueId), [leagueId]);
  const openPlayer = (id: string) => onNavigate({ t: "player", id });
  const reload = () => {
    for (const q of [leagueQ, eventsQ, namesQ, movesQ]) q.reload();
  };
  const index = league?.divisions.findIndex((d) => d.id === divisionId) ?? -1;
  const division = league?.divisions[index];
  const error = leagueQ.error ?? eventsQ.error ?? namesQ.error ?? movesQ.error;

  const back = (
    <button
      onClick={onBack}
      className="flex min-h-11 items-center gap-1 text-sm font-semibold text-on-surface-variant hover:text-on-surface"
    >
      <span aria-hidden="true" className="material-symbols-outlined text-[18px]">
        arrow_back
      </span>
      Back
    </button>
  );
  if (!league || !division || !events || !namesQ.data)
    return (
      <div className="space-y-3">
        {back}
        {error ? (
          <LoadError error={error} onRetry={reload} />
        ) : leagueQ.loading || eventsQ.loading || namesQ.loading ? (
          <p className="text-on-surface-variant">Loading…</p>
        ) : (
          <>
            <p>
              {league
                ? "This division doesn't exist anymore."
                : "Club not found."}
            </p>
            {league && (
              <button
                onClick={() => onNavigate({ t: "league", id: leagueId, tab: "divisions" })}
                className={outlineBtn}
              >
                Go to {league.name}
              </button>
            )}
          </>
        )}
      </div>
    );

  const isAdmin = league.myRole === "owner" || league.myRole === "admin";
  const names = namesQ.data;
  const table = divisionTable(league, events, divisionId);
  const running = table?.stage === league.currentStage;
  const points = divisionPoints(events, divisionId);
  const history = groupMoves(movesQ.data ?? [], divisionId);
  const midwayNote = (id: string) => {
    const how = midway(table!.event, id);
    return how && (how === "left midway" ? "Left midway" : "Joined midway");
  };
  const whereNow = (id: string) => {
    if (division.memberIds.includes(id)) return null;
    const now = league.divisions.find((d) => d.memberIds.includes(id));
    return now ? `Now in ${now.name}` : "Not in a division";
  };

  return (
    <div className="space-y-5">
      {back}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="flex flex-wrap items-center gap-2 font-display text-2xl font-bold">
            <span className="min-w-0 break-words">{division.name}</span>
            <TierBadge index={index} total={league.divisions.length} />
          </h2>
          <p className="mt-1 text-sm text-on-surface-variant">
            {league.name}, {countPlayers(division.memberIds.length)}
          </p>
        </div>
        {isAdmin && (
          <button
            onClick={() => onNavigate({ t: "create", leagueId, divisionId })}
            className={primaryBtn}
          >
            New session
          </button>
        )}
      </div>
      {error && <LoadError error={error} onRetry={reload} />}

      <Card title={`Matchday ${table?.stage ?? league.currentStage}`}>
        {table ? (
          <div className="space-y-3">
            <p className="text-sm text-on-surface-variant">
              {!running
                ? "Confirmed. These are the final results."
                : table.event.status === "finished"
                  ? "Finished, waiting for promotion to be confirmed."
                  : "So far. This can still change."}
              {table.substitutes > 0 &&
                running &&
                ` ${countPlayers(table.substitutes)} from outside the division can't go up or down, so they aren't listed.`}
            </p>
            {table.standings.length ? (
              <StandingsTable
                standings={table.standings}
                names={names}
                compensated
                up={table.up}
                down={table.down}
                undecidedUp={table.undecidedUp}
                undecidedDown={table.undecidedDown}
                note={midwayNote}
                onOpen={openPlayer}
              />
            ) : (
              <p className="text-sm text-on-surface-variant">No scores yet.</p>
            )}
            {table.standings.some((s) => s.compensation > 0) && (
              <p className="text-sm text-on-surface-variant">
                P includes extra points for players with fewer matches. The small
                + shows how many.
              </p>
            )}
            <button
              onClick={() => onNavigate({ t: "session", id: table.event.id })}
              className={outlineBtn}
            >
              Open session
            </button>
          </div>
        ) : (
          <p className="text-sm text-on-surface-variant">
            This division hasn't played a matchday yet.
          </p>
        )}
      </Card>

      <Card title="Division points">
        <p className="mb-3 text-sm text-on-surface-variant">
          From Matchdays and extra sessions. These points don't decide who moves up
          or down.
        </p>
        {points.length ? (
          <StandingsTable standings={points} names={names} note={whereNow} onOpen={openPlayer} />
        ) : (
          <p className="text-sm text-on-surface-variant">No scores yet.</p>
        )}
      </Card>

      <SessionsCard
        events={events.filter((e) => e.divisionId === divisionId)}
        meId={user?.id ?? null}
        canManage={isAdmin}
        label={(e) => sessionLabel(e, league)}
        onOpen={(id) => onNavigate({ t: "session", id })}
        onChanged={reload}
      />

      {history.length > 0 && (
        <Card title="History">
          <div className="space-y-4">
            {history.map((h) => (
              <section key={h.stage}>
                <div className="mb-1 flex items-center justify-between gap-3">
                  <h4 className="font-display font-bold">Matchday {h.stage}</h4>
                  <ShareButton
                    cards={[movesCard(league.name, h.stage, h.moves, names ?? {})]}
                    url={`/club/${leagueId}?tab=divisions`}
                  />
                </div>
                <MoveList
                  moves={h.moves}
                  league={league}
                  names={names}
                  divisionId={divisionId}
                />
              </section>
            ))}
          </div>
        </Card>
      )}
    </div>
  );
}
