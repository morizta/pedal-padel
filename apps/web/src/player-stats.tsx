/** Kartu Rating dan Stats: dipakai Profile dan halaman pemain, jadi angkanya selalu sama. */
import type { ReactNode } from "react";
import { reliability } from "@pedal/engine";
import { LoadError } from "./league-screen";
import { playerStats, type PlayerMatch, type Ranked } from "./ranking";

const card =
  "rounded-2xl border border-outline-variant/40 bg-surface-container-lowest p-5 shadow-sm";
const heading = "mb-3 flex items-center gap-2 font-display text-lg font-bold";

const FORM = {
  win: ["W", "bg-success-container text-on-success-container"],
  loss: ["L", "bg-error-container text-error"],
  tie: ["T", "bg-surface-container-high text-on-surface-variant"],
} as const;

function Stat({ label, value, sub }: { label: string; value: ReactNode; sub?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center rounded-lg bg-surface-container-low px-2 py-3 text-center">
      <span className="font-label-caps text-label-caps text-on-surface-variant">{label}</span>
      <span className="mt-1 font-display text-xl font-bold tabular-nums">{value}</span>
      {sub && <span className="mt-0.5 text-xs text-on-surface-variant">{sub}</span>}
    </div>
  );
}

interface Query<T> {
  data: T | undefined;
  loading: boolean;
  error: string | null;
  reload: () => void;
}

export function PlayerStats({
  rank,
  history,
  isGuest = false,
  children,
}: {
  rank: Query<Ranked | null>;
  history: Query<PlayerMatch[]>;
  isGuest?: boolean;
  children?: ReactNode;
}) {
  const r = rank.data ?? null;
  const s = playerStats(r, history.data);
  const unknown = rank.loading || history.loading ? "…" : "–";
  const form = history.data ?? [];
  const none = rank.loading ? "…" : isGuest ? "guest" : "not played";
  return (
    <div className="grid gap-5 md:grid-cols-2">
      <section className={card}>
        <h3 className={heading}>
          <span aria-hidden className="material-symbols-outlined text-[20px] text-primary">trending_up</span>
          Rating
        </h3>
        {rank.error ? (
          <LoadError error={rank.error} onRetry={rank.reload} />
        ) : (
          <div className="grid grid-cols-3 gap-2">
            <Stat label="Rank" value={r ? `#${r.rank}` : "–"} sub={r ? `of ${r.total}` : none} />
            <Stat label="Rating" value={r ? Math.round(r.rating) : "–"} sub="starts at 1000" />
            <Stat
              label="Reliability"
              value={r ? `${Math.round(reliability(r.matches) * 100)}%` : "–"}
              sub={r ? `${r.matches}/20 matches` : "—"}
            />
          </div>
        )}
        {isGuest && (
          <p className="mt-3 text-sm text-on-surface-variant">
            Guests aren't ranked. Their matches still count for the people they play with.
          </p>
        )}
        {children}
      </section>

      <section className={card}>
        <h3 className={heading}>
          <span aria-hidden className="material-symbols-outlined text-[20px] text-primary">bar_chart</span>
          Stats
        </h3>
        <div className="grid grid-cols-3 gap-2">
          <Stat label="Played" value={s?.played ?? unknown} />
          <Stat label="Wins" value={s?.wins ?? unknown} />
          <Stat label="Win %" value={s ? `${s.winPct}%` : unknown} />
        </div>
        {form.length > 0 && (
          <div className="mt-3 flex items-center justify-between">
            <span className="font-label-caps text-label-caps text-on-surface-variant">Recent form</span>
            <div className="flex gap-1">
              {form.slice(0, 5).map((m, i) => (
                <span
                  key={i}
                  className={`grid h-6 w-6 place-items-center rounded text-xs font-bold ${FORM[m.result][1]}`}
                >
                  {FORM[m.result][0]}
                </span>
              ))}
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
