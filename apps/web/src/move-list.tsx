/** Siapa naik dan turun pada satu Matchday. */
import type { League, LeagueMove } from "./db";

export function MoveList({
  moves,
  league,
  names,
  divisionId,
}: {
  moves: LeagueMove[];
  league: Pick<League, "divisions">;
  /** ID → nama sekarang; pemain yang sudah dihapus memakai salinan namanya. */
  names: Record<string, string>;
  /** Dilihat dari divisi ini: yang masuk ditulis "from". */
  divisionId?: string;
}) {
  const division = (id: string | null, copy: string) =>
    league.divisions.find((d) => d.id === id)?.name ?? copy;
  return (
    <ul className="space-y-1 text-sm">
      {moves.map((m, i) => {
        const up = m.direction === "up";
        return (
          <li key={i} className="flex items-start gap-1.5">
            <span
              role="img"
              aria-label={up ? "Up" : "Down"}
              className={`material-symbols-outlined text-[18px] ${up ? "text-win-green" : "text-loss-red"}`}
            >
              {up ? "arrow_upward" : "arrow_downward"}
            </span>
            <span className="min-w-0 break-words">
              <b className="font-semibold">
                {(m.playerId && names[m.playerId]) || m.playerName}
              </b>{" "}
              <span className="text-on-surface-variant">
                {divisionId && m.toId === divisionId
                  ? `from ${division(m.fromId, m.fromName)}`
                  : `to ${division(m.toId, m.toName)}`}
              </span>
            </span>
          </li>
        );
      })}
    </ul>
  );
}
