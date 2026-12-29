/** Penutup sesi: podium, hasilmu, dan siapa yang naik atau turun. */
import { useEffect, useRef, useState, type ReactNode } from "react";
import { podium, type ResultRow } from "./session-result";
import { avatarColor, Card, initialsOf } from "./ui";

/** Tempat di layar; urutan DOM tetap 1, 2, 3. */
const ORDER = ["order-2", "order-1", "order-3"];
const STEP: Record<number, string> = {
  1: "min-h-28 bg-primary-fixed text-on-primary-fixed",
  2: "min-h-20 bg-white/20 text-white",
  3: "min-h-14 bg-white/10 text-white",
};

function Face({ name, src, small }: { name: string; src?: string; small: boolean }) {
  const box = `${small ? "h-9 w-9 text-xs" : "h-12 w-12 text-sm"} rounded-full ring-2 ring-navy`;
  const [broken, setBroken] = useState(false);
  return src && !broken ? (
    <img src={src} alt="" onError={() => setBroken(true)} className={`${box} object-cover`} />
  ) : (
    <span aria-hidden className={`${box} grid place-items-center font-display font-bold ${avatarColor(name)}`}>
      {initialsOf(name)}
    </span>
  );
}

export function SessionPodium({
  rows,
  me,
  avatars,
  rise,
  action,
}: {
  rows: ResultRow[];
  me: { row: ResultRow; of: number } | null;
  /** Nama → foto profil. */
  avatars: Record<string, string>;
  /** Baru selesai: anak tangga naik satu per satu. */
  rise: boolean;
  action?: ReactNode;
}) {
  const top = podium(rows);
  const steps = [...new Set(top.map((r) => r.rank))].map((rank) => ({
    rank,
    rows: top.filter((r) => r.rank === rank),
  }));
  const heading = useRef<HTMLHeadingElement>(null);
  // Tombol Finish sudah hilang: pindahkan fokus ke hasilnya.
  useEffect(() => {
    if (rise) heading.current?.focus({ preventScroll: true });
  }, [rise]);
  return (
    <section className="overflow-hidden rounded-2xl bg-navy px-4 pb-5 pt-5 text-white">
      <h3 ref={heading} tabIndex={-1} className="text-center font-display text-xl font-bold outline-none">
        Final result
      </h3>
      {steps.length ? (
        <ol className="mx-auto mt-5 flex max-w-md items-end justify-center gap-2">
          {steps.map(({ rank, rows: tied }, i) => (
            <li
              key={rank}
              data-rank={rank}
              className={`flex min-w-0 max-w-40 flex-1 flex-col ${ORDER[i]} ${rise ? "podium-rise" : ""}`}
              style={rise ? { animationDelay: `${(steps.length - 1 - i) * 220}ms` } : undefined}
            >
              <ul className="mb-2 space-y-2">
                {tied.map((r) => (
                  <li key={r.key} className="flex flex-col items-center gap-1">
                    <span className="flex -space-x-2">
                      {r.players.map((p) => (
                        <Face key={p} name={p} src={avatars[p]} small={tied.length > 1 || r.players.length > 1} />
                      ))}
                    </span>
                    <span className="line-clamp-2 w-full break-words text-center text-sm font-semibold leading-tight">
                      {r.name}
                    </span>
                    <span className="font-data-mono text-xs tabular-nums text-white/75">
                      {r.points} pts
                    </span>
                  </li>
                ))}
              </ul>
              <span
                className={`grid place-items-center rounded-t-xl font-display text-3xl font-bold ${STEP[rank]}`}
              >
                {rank}
              </span>
            </li>
          ))}
        </ol>
      ) : (
        <p className="mt-2 text-center text-sm text-white/75">
          {rows.some((r) => r.played > 0) ? "Everyone finished level." : "No scores were entered."}
        </p>
      )}
      {steps.length > 0 && me && (
        <p className="mt-5 text-center font-semibold">
          {`You finished #${me.row.rank} of ${me.of}${me.row.players.length > 1 ? " teams" : ""}`}
        </p>
      )}
      {action && <div className="mt-4 flex justify-center">{action}</div>}
    </section>
  );
}

/** Teks = belum bisa ditentukan, misalnya "2 players, admin decides". */
export function MatchdayMoves({
  up,
  down,
  final,
}: {
  up: string[] | string;
  down: string[] | string;
  final: boolean;
}) {
  if (!up.length && !down.length) return null;
  const side = (label: string, icon: string, color: string, who: string[] | string) =>
    who.length > 0 && (
      <div className="flex items-start gap-2">
        <span aria-hidden className={`material-symbols-outlined text-[20px] ${color}`}>
          {icon}
        </span>
        <p className="min-w-0 break-words">
          <b className="font-semibold">{label}</b>{" "}
          <span>{typeof who === "string" ? who : who.join(", ")}</span>
        </p>
      </div>
    );
  return (
    <Card title="Promotion">
      <div className="space-y-2 text-sm">
        {side("Going up", "arrow_upward", "text-win-green", up)}
        {side("Going down", "arrow_downward", "text-loss-red", down)}
        {!final && (
          <p className="text-on-surface-variant">Final once an admin confirms.</p>
        )}
      </div>
    </Card>
  );
}
