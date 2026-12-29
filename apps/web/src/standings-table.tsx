import type { Standing } from "@pedal/engine";

/** Tabel klasemen liga. `names`: ID → nama bila playerId berisi ID. */
export function StandingsTable({
  standings,
  names = {},
}: {
  standings: Standing[];
  names?: Record<string, string>;
}) {
  return (
    <table className="w-full text-sm">
      <thead>
        <tr className="border-b border-outline-variant/30 text-left font-label-caps text-label-caps text-on-surface-variant">
          <th className="pb-2 pr-2">#</th>
          <th className="pb-2">PLAYER</th>
          <th className="pb-2 text-right">P</th>
          <th className="pb-2 text-right" title="Wins-Losses-Ties">
            W-L-T
          </th>
          <th className="pb-2 text-right" title="Matches played">
            PLAYED
          </th>
          <th className="pb-2 text-right" title="Point difference">
            DIFF
          </th>
        </tr>
      </thead>
      <tbody>
        {standings.map((s, i) => (
          <tr
            key={s.playerId}
            className="border-b border-outline-variant/15 last:border-0"
          >
            <td className="py-2 pr-2">
              <span
                className={`grid h-6 w-6 place-items-center rounded-full font-data-mono text-xs font-bold ${
                  i === 0
                    ? "bg-elo-gold/20 text-elo-bronze"
                    : i === 1
                      ? "bg-elo-silver/20 text-on-surface-variant"
                      : i === 2
                        ? "bg-elo-bronze/15 text-elo-bronze"
                        : "text-on-surface-variant"
                }`}
              >
                {i + 1}
              </span>
            </td>
            <td className="py-2 font-semibold">
                  {names[s.playerId] ?? s.playerId}
                </td>
            <td className="py-2 text-right font-data-mono font-bold tabular-nums">
              {s.points}
            </td>
            <td className="py-2 text-right font-data-mono tabular-nums text-on-surface-variant">
              {s.wins}-{s.losses}-{s.ties}
            </td>
            <td className="py-2 text-right font-data-mono tabular-nums text-on-surface-variant">
              {s.played}
            </td>
            <td className="py-2 text-right font-data-mono tabular-nums text-on-surface-variant">
              {s.gamesDiff > 0 ? `+${s.gamesDiff}` : s.gamesDiff}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
