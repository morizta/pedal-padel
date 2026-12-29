/** Halaman Ranking: global, atau salah satu club saya. */
import type { ReactNode } from "react";
import { ClubPicker } from "./club-picker";
import { ClubRanking } from "./club-table";
import { getLeague, listLeagues, myPlayerId } from "./db";
import { LoadError } from "./league-screen";
import type { View } from "./routes";
import { outlineBtn } from "./ui";
import { useAsync } from "./useAsync";

export function RankingScreen({
  uid,
  club,
  onNavigate,
  onClub,
  children,
}: {
  uid: string | null;
  club: string | undefined;
  onNavigate: (v: View) => void;
  onClub: (id: string | undefined) => void;
  /** Ranking global. */
  children: ReactNode;
}) {
  const mineQ = useAsync(() => (uid ? listLeagues() : Promise.resolve([])), [uid]);
  const meQ = useAsync(() => (uid ? myPlayerId() : Promise.resolve(null)), [uid]);
  // Club dari link bisa saja bukan club saya.
  const clubQ = useAsync(() => (club ? getLeague(club) : Promise.resolve(undefined)), [club]);
  const shown = clubQ.data?.id === club ? clubQ.data : undefined;
  const mine = mineQ.data ?? [];
  const other = shown && !mine.some((c) => c.id === shown.id) ? shown : undefined;

  return (
    <div className="space-y-6">
      {(mine.length > 0 || club) && (
        <ClubPicker
          label={club ? (shown ?? mine.find((c) => c.id === club))?.name ?? "Choose a ranking" : "Everyone"}
          mine={mine}
          other={other}
          current={club}
          onPick={onClub}
        />
      )}
      {mineQ.error && <LoadError error={mineQ.error} onRetry={mineQ.reload} />}
      {!club ? (
        children
      ) : clubQ.error ? (
        <LoadError error={clubQ.error} onRetry={clubQ.reload} />
      ) : shown ? (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h1 className="min-w-0 break-words font-display text-2xl font-extrabold">{shown.name}</h1>
            <button onClick={() => onNavigate({ t: "league", id: shown.id })} className={outlineBtn}>
              Open club
            </button>
          </div>
          <ClubRanking
            key={shown.id}
            club={shown}
            me={meQ.data ?? null}
            onOpenPlayer={(id) => onNavigate({ t: "player", id })}
          />
        </>
      ) : clubQ.loading ? (
        <p role="status" className="text-on-surface-variant">Loading…</p>
      ) : (
        <p>Club not found.</p>
      )}
    </div>
  );
}
