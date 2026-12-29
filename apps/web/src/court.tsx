/** Sesi digambar sebagai lapangan padel dengan pemainnya. */
import type { DbEvent } from "./db";
import { whenLabel } from "./home";
import { spotsLabel } from "./plan";
import { firstOpenRound } from "./scores";
import { avatarColor, eventStatus, FORMAT_LABEL, initialsOf, StatusBadge } from "./ui";

export interface CourtSlots {
  court: number;
  /** Tim A (2), lalu tim B (2); null = kosong. */
  names: (string | null)[];
}

const MAX = 4;

export function courtSlots(
  e: Pick<
    DbEvent,
    "status" | "capacity" | "rounds" | "scores" | "players" | "playerIds" | "inactiveIds"
  >
): CourtSlots[] {
  const round = e.rounds[firstOpenRound(e.rounds, e.scores)];
  if (round)
    return round.matches.map((m) => ({ court: m.court, names: [...m.teamA, ...m.teamB] }));
  const active = e.players.filter((_, i) => !e.inactiveIds.includes(e.playerIds[i]!));
  const planned = e.status === "planned";
  const size = planned ? Math.max(e.capacity ?? 0, active.length) : active.length;
  return Array.from({ length: Math.ceil(size / 4) }, (_, c) => ({
    court: c + 1,
    names: Array.from(
      { length: planned ? Math.min(4, size - c * 4) : 4 },
      (_, k) => active[c * 4 + k] ?? null
    ),
  }));
}

const POS = ["left-[26%] top-[30%]", "left-[74%] top-[30%]", "left-[26%] top-[76%]", "left-[74%] top-[76%]"];

export function CourtPreview({
  courts,
  me,
  small = false,
  max = MAX,
  onJoin,
}: {
  courts: CourtSlots[];
  /** Nama saya di sesi ini. */
  me?: string | null;
  small?: boolean;
  max?: number;
  /** Slot kosong menjadi tombol Join. */
  onJoin?: (from: HTMLElement) => void;
}) {
  const shown = courts.slice(0, max);
  const extra = courts.length - shown.length;
  const label = (n: string) => (n === me ? "You" : n);
  const open = (names: (string | null)[]) => {
    const n = names.filter((x) => x === null).length;
    return n ? [`${n} open`] : [];
  };
  return (
    <div className={small ? "rounded-xl bg-navy p-1" : ""}>
      <div className={`grid ${small ? "gap-1" : "gap-2"} ${shown.length > 1 ? "grid-cols-2" : ""}`}>
        {shown.map((c) => (
          <div
            key={c.court}
            className={`relative overflow-hidden bg-tertiary text-white ${
              small ? `rounded-lg ${shown.length > 2 ? "h-10" : "h-[5.25rem]"}` : "h-44 rounded-xl"
            }`}
          >
            <svg
              viewBox="0 0 100 120"
              preserveAspectRatio="none"
              fill="none"
              stroke="currentColor"
              strokeWidth={small ? 1 : 1.6}
              aria-hidden
              className="absolute inset-0 h-full w-full"
            >
              <g strokeOpacity=".5">
                <rect x="5" y="5" width="90" height="110" vectorEffect="non-scaling-stroke" />
                <path d="M5 23H95M5 97H95M50 23V97" vectorEffect="non-scaling-stroke" />
              </g>
              <path d="M0 60H100" strokeWidth={small ? 1.5 : 2.6} vectorEffect="non-scaling-stroke" />
            </svg>
            {!small && (
              <p className="sr-only">
                {`Court ${c.court}: ${[...c.names.flatMap((n) => n ?? []).map(label), ...open(c.names)].join(", ")}`}
              </p>
            )}
            {c.names.map((n, i) =>
              n === null && onJoin ? (
                <button
                  key={i}
                  onClick={(ev) => onJoin(ev.currentTarget)}
                  aria-label={`Join, court ${c.court}`}
                  className={`absolute grid min-h-14 min-w-14 -translate-x-1/2 -translate-y-1/2 place-items-center gap-0.5 rounded-xl text-xs font-semibold ${POS[i]}`}
                >
                  <span
                    aria-hidden
                    className="grid h-10 w-10 place-items-center rounded-full border-2 border-dashed border-white/70"
                  >
                    <span className="material-symbols-outlined text-[20px]">add</span>
                  </span>
                  Join
                </button>
              ) : (
              <span
                key={i}
                aria-hidden
                data-me={(n !== null && n === me) || undefined}
                className={`absolute grid -translate-x-1/2 -translate-y-1/2 justify-items-center gap-0.5 ${POS[i]}`}
              >
                <span
                  className={`grid place-items-center rounded-full font-display font-bold ${
                    small ? (shown.length > 2 ? "h-2.5 w-2.5" : "h-4 w-4") : "h-10 w-10 text-sm"
                  } ${
                    n === null
                      ? "border-2 border-dashed border-white/70"
                      : n === me
                        ? "bg-primary-fixed text-on-primary-fixed"
                        : avatarColor(n)
                  }`}
                >
                  {!small && n !== null && initialsOf(n)}
                </span>
                {!small && (
                  <span className="min-h-4 max-w-[4.5rem] truncate text-xs font-semibold">
                    {n !== null && label(n)}
                  </span>
                )}
              </span>
              )
            )}
          </div>
        ))}
      </div>
      {extra > 0 && !small && (
        <p className="pt-2 text-center text-xs font-semibold text-white/75">
          {`+${extra} ${extra === 1 ? "court" : "courts"}`}
        </p>
      )}
    </div>
  );
}

/** Kartu sesi di Home dan Explore. */
export function SessionCard({
  event: e,
  me,
  now,
  note,
  onOpen,
}: {
  event: DbEvent;
  me?: string | null;
  now: number;
  /** Pengganti sisa tempat, mis. nomor antrean saya. */
  note?: string | null;
  onOpen: () => void;
}) {
  const courts = courtSlots(e);
  return (
    <button
      data-session={e.id}
      onClick={onOpen}
      className="grid w-full grid-cols-[6rem_1fr] items-center gap-3 rounded-2xl bg-surface-container-lowest p-2.5 text-left shadow-sm transition hover:shadow-md active:scale-[.99]"
    >
      {courts.length ? (
        <CourtPreview courts={courts} me={me} small />
      ) : (
        <span className="grid h-[5.75rem] place-items-center rounded-xl bg-navy text-white/70">
          <span aria-hidden className="material-symbols-outlined">sports_tennis</span>
        </span>
      )}
      <span className="min-w-0">
        <span className="block text-xs font-semibold text-on-surface-variant">
          {whenLabel(e.startAt ?? e.createdAt, now)}
        </span>
        <span className="block break-words font-display text-base font-bold leading-snug">{e.name}</span>
        <span className="mb-1.5 block text-xs text-on-surface-variant">
          {e.status === "planned"
            ? [FORMAT_LABEL[e.format], e.place].filter(Boolean).join(", ")
            : `${FORMAT_LABEL[e.format]}, ${e.players.length - e.inactiveIds.length} players`}
        </span>
        {e.status === "planned" ? (
          <span className="block text-sm font-semibold">
            {note ?? (me ? `You're in. ${spotsLabel(e)}` : spotsLabel(e))}
          </span>
        ) : (
          eventStatus(e, now) !== "scheduled" && <StatusBadge event={e} />
        )}
      </span>
    </button>
  );
}
