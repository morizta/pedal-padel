/** Ranking satu club: bulan ini atau sepanjang waktu, dan posisiku. */
import { useState } from "react";
import { monthStart, movement, clubPlace, playedAny, rankGroups, type ClubRank } from "./club-ranking";
import { avatarsOf, clubRanking } from "./db";
import { LoadError } from "./league-screen";
import { Chip } from "./match-fields";
import { ShareButton } from "./share";
import { clubCard } from "./share-data";
import { zeroStanding } from "./standings";
import { StandingsTable } from "./standings-table";
import { Card, fmtDate, Legend } from "./ui";
import { useAsync } from "./useAsync";

const standing = (r: ClubRank) => ({
  ...zeroStanding(r.id),
  points: r.points,
  gamesDiff: r.diff,
  played: r.played,
  wins: r.wins,
  losses: r.losses,
  ties: r.ties,
});

/** Beri `key` ID club: datanya tidak boleh terbawa ke club lain. */
export function ClubRanking({
  club,
  me,
  onOpenPlayer,
}: {
  club: { id: string; name: string; divisions: { id: string; name: string }[] };
  me: string | null;
  onOpenPlayer: (id: string) => void;
}) {
  const monthQ = useAsync(() => clubRanking(club.id, monthStart()), [club.id]);
  const allQ = useAsync(() => clubRanking(club.id), [club.id]);
  const ids = (allQ.data ?? []).filter((r) => r.played > 0).map((r) => r.id);
  const facesQ = useAsync(() => (ids.length ? avatarsOf(ids) : Promise.resolve(null)), [ids.join()]);
  const [picked, setPicked] = useState<"month" | "all" | null>(null);
  const error = monthQ.error ?? allQ.error;
  if (error)
    return (
      <LoadError
        error={error}
        onRetry={() => {
          monthQ.reload();
          allQ.reload();
        }}
      />
    );
  if (!monthQ.data || !allQ.data)
    return <div role="status" aria-label="Loading ranking" className="h-48 animate-pulse rounded-2xl bg-surface-container" />;

  // Awal bulan yang masih kosong: langsung tunjukkan sepanjang waktu.
  const period = picked ?? (playedAny(monthQ.data) ? "month" : "all");
  const rows = period === "month" ? monthQ.data : allQ.data;
  const when = period === "month" ? "this month" : "of all time";
  const mine = clubPlace(rows, me, club.divisions);
  const byId = new Map(rows.map((r) => [r.id, r]));
  const names = Object.fromEntries(rows.map((r) => [r.id, r.name]));
  const moved = period === "all" && rows.some((r) => movement(r) !== 0);

  return (
    <div className="space-y-4">
      <div role="group" aria-label="Period" className="flex flex-wrap gap-2">
        <Chip active={period === "month"} label="This month" onClick={() => setPicked("month")} />
        <Chip active={period === "all"} label="All time" onClick={() => setPicked("all")} />
      </div>
      {mine && (
        <p className="rounded-2xl bg-navy px-5 py-4 text-white">
          You're{" "}
          <strong className="font-display text-2xl font-extrabold tabular-nums text-primary-fixed">#{mine.rank}</strong>
          {mine.division ? ` in ${mine.division}` : ""} {when}
        </p>
      )}
      {!playedAny(rows) ? (
        <p className="text-on-surface-variant">
          {period === "month" ? "No scores yet this month." : "No scores yet. Play a session to start the ranking."}
        </p>
      ) : (
        rankGroups(rows, club.divisions).map((g, i) => (
          <Card
            key={i}
            title={g.name ?? "Club ranking"}
            action={
              playedAny(g.rows) && (
                <ShareButton
                  cards={[
                    clubCard(
                      club.name,
                      [...(g.name ? [g.name] : []), period === "month" ? "This month" : "All time", fmtDate(Date.now())],
                      g.rows,
                      facesQ.data ?? {}
                    ),
                  ]}
                  url={`/club/${club.id}?tab=ranking`}
                />
              )
            }
          >
            {g.rows.length ? (
              <StandingsTable
                standings={g.rows.map(standing)}
                names={names}
                me={me}
                placeOf={(id) => ({
                  rank: byId.get(id)!.played && byId.get(id)!.rank,
                  move: period === "all" ? movement(byId.get(id)!) : 0,
                })}
                onOpen={onOpenPlayer}
              />
            ) : (
              <p className="text-sm text-on-surface-variant">No players yet.</p>
            )}
          </Card>
        ))
      )}
      {playedAny(rows) && (
        <>
          <p className="text-sm text-on-surface-variant">
            {`Every point you score in this club counts.${moved ? " The arrows compare with before the last session." : ""}${
              club.divisions.length ? " This ranking doesn't decide promotion." : ""
            }`}
          </p>
          <Legend
            items={[
              ["P", "Points scored"],
              ["W-L-T", "Wins - Losses - Ties"],
              ["Played", "Matches played"],
              ["Diff", "Point difference (scored − conceded)"],
            ]}
          />
        </>
      )}
    </div>
  );
}
