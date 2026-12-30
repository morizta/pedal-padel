import { Fragment, type ReactNode } from "react";
import type { Standing } from "@pedal/engine";

/** Nama di klasemen yang membuka halaman pemain: target 44px tanpa meninggikan baris. */
export const playerLink =
  "-my-3 min-h-11 text-left underline decoration-outline-variant underline-offset-4 hover:decoration-current";

/** Tabel klasemen liga. `names`: ID → nama bila playerId berisi ID. */
export function StandingsTable({
  standings,
  names = {},
  up = 0,
  down = 0,
  undecidedUp = false,
  undecidedDown = false,
  note,
  compensated = false,
  onOpen,
  placeOf,
  me,
}: {
  standings: Standing[];
  names?: Record<string, string>;
  /** Garis naik/turun setelah `up` teratas dan sebelum `down` terbawah. */
  up?: number;
  down?: number;
  undecidedUp?: boolean;
  undecidedDown?: boolean;
  /** Keterangan kecil di bawah nama. */
  note?: (playerId: string) => string | null;
  /** Urutannya memakai poin + kompensasi (+M): tampilkan jumlah itu. */
  compensated?: boolean;
  /** Buka halaman pemain. Hanya untuk baris yang ID-nya ada di `names`. */
  onOpen?: (playerId: string) => void;
  /** Nomor dari database (seri bernomor sama; 0 = belum main) dan pergerakannya; kosong = urutan baris. */
  placeOf?: (playerId: string) => { rank: number; move: number };
  /** Baris milikku ditandai. */
  me?: string | null;
}) {
  // Pemain belum cukup: garisnya akan bertumpuk dan menyesatkan.
  const lines = up + down > 0 && up + down <= standings.length;
  return (
    <table className="w-full text-sm">
      <thead>
        <tr className="border-b border-outline-variant/30 text-left font-label-caps text-label-caps text-on-surface-variant">
          <th className="pb-2 pr-2">#</th>
          <th className="pb-2">Player</th>
          <th className="pb-2 pl-2 text-right">P</th>
          <th className="pb-2 pl-1.5 text-right" title="Wins-Losses-Ties">
            W-L-T
          </th>
          <th className="pb-2 pl-1.5 text-right" title="Matches played">
            Played
          </th>
          <th className="pb-2 pl-1.5 text-right" title="Point difference">
            Diff
          </th>
        </tr>
      </thead>
      <tbody>
        {standings.map((s, i) => {
          const { rank, move } = placeOf?.(s.playerId) ?? { rank: i + 1, move: 0 };
          return (
          <Fragment key={s.playerId}>
          {lines && down > 0 && i === standings.length - down && (
            <Line icon="arrow_downward" className="text-loss-red">
              Bottom {down} {down === 1 ? "goes" : "go"} down
              {undecidedDown && ", admin decides"}
            </Line>
          )}
          <tr
            className={`border-b border-outline-variant/15 last:border-0 ${me === s.playerId ? "bg-primary-container/25" : ""}`}
          >
            <td className="py-2 pr-2">
              <span
                className={`grid h-6 w-6 place-items-center rounded-full font-data-mono text-xs font-bold ${
                  rank === 1
                    ? "bg-elo-gold/20 text-on-warning-container"
                    : rank === 2
                      ? "bg-elo-silver/20 text-on-surface-variant"
                      : rank === 3
                        ? "bg-elo-bronze/15 text-on-warning-container"
                        : "text-on-surface-variant"
                }`}
              >
                {rank || "–"}
              </span>
              {move !== 0 && (
                <span
                  className="flex w-6 items-center justify-center text-xs font-bold text-on-surface"
                >
                  <span aria-hidden="true" className={`material-symbols-outlined -mx-1 text-[16px] ${move > 0 ? "text-primary" : "text-error"}`}>
                    {move > 0 ? "arrow_drop_up" : "arrow_drop_down"}
                  </span>
                  <span className="sr-only">{move > 0 ? "up " : "down "}</span>
                  {Math.abs(move)}
                </span>
              )}
            </td>
            <td className="break-words py-2 font-semibold">
              {onOpen && names[s.playerId] ? (
                <button onClick={() => onOpen(s.playerId)} className={playerLink}>
                  {names[s.playerId]}
                </button>
              ) : (
                (names[s.playerId] ?? s.playerId)
              )}
              {note?.(s.playerId) && (
                <span className="block text-xs font-normal text-on-surface-variant">
                  {note(s.playerId)}
                </span>
              )}
            </td>
            <td className="py-2 pl-2 text-right font-data-mono font-bold tabular-nums">
              {compensated ? s.adjustedPoints : s.points}
              {compensated && s.compensation > 0 && (
                <span className="block whitespace-nowrap text-xs font-normal text-on-surface-variant">
                  +{s.compensation}
                </span>
              )}
            </td>
            <td className="whitespace-nowrap py-2 pl-1.5 text-right font-data-mono tabular-nums text-on-surface-variant">
              {s.wins}-{s.losses}-{s.ties}
            </td>
            <td className="whitespace-nowrap py-2 pl-1.5 text-right font-data-mono tabular-nums text-on-surface-variant">
              {s.played}
            </td>
            <td className="whitespace-nowrap py-2 pl-1.5 text-right font-data-mono tabular-nums text-on-surface-variant">
              {s.gamesDiff > 0 ? `+${s.gamesDiff}` : s.gamesDiff}
            </td>
          </tr>
          {lines && up > 0 && i === up - 1 && (
            <Line icon="arrow_upward" className="text-win-green">
              Top {up} {up === 1 ? "goes" : "go"} up
              {undecidedUp && ", admin decides"}
            </Line>
          )}
          </Fragment>
          );
        })}
      </tbody>
    </table>
  );
}

function Line({
  icon,
  className,
  children,
}: {
  icon: string;
  className: string;
  children: ReactNode;
}) {
  return (
    <tr className="border-b border-outline-variant/15 bg-surface-container-low">
      <td colSpan={6} className={`px-2 py-1.5 text-xs font-semibold ${className}`}>
        <span className="flex items-center gap-1">
          <span aria-hidden="true" className="material-symbols-outlined text-[16px]">
            {icon}
          </span>
          <span>{children}</span>
        </span>
      </td>
    </tr>
  );
}
