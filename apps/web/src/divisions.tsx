/** Divisi liga: panel putaran, pengaturan divisi, dan review promosi/degradasi. */
import { useMemo, useRef, useState, type ReactNode } from "react";
import { planDivisionMoves } from "@pedal/engine";
import {
  confirmStage,
  createDivision,
  deleteDivision,
  getLeague,
  isConflict,
  listEvents,
  placeablePlayers,
  placePlayer,
  playersByIds,
  reorderDivisions,
  updateDivision,
  type DbEvent,
  type Division,
  type League,
} from "./db";
import { alertDialog, confirmDialog } from "./dialog";
import { duplicateNameMessage, placementClash } from "./players";
import {
  divisionResults,
  initialPicks,
  movesFrom,
  reviewProblem,
  stageEvent,
  stageKey,
  stageReady,
  swapOrder,
  tierLabel,
  type Picks,
} from "./stage";
import { errMsg, Stepper } from "./ui";
import { useAsync } from "./useAsync";

const DEFAULT_SWAP = 3;
const primaryBtn =
  "rounded-xl bg-primary-fixed px-4 py-2.5 text-sm font-semibold text-on-primary-fixed transition hover:bg-primary-fixed-dim active:scale-95 disabled:cursor-not-allowed disabled:opacity-40";
const outlineBtn =
  "rounded-xl border border-outline-variant px-3 py-2 text-sm font-semibold text-on-surface transition hover:bg-surface-container-low disabled:cursor-not-allowed disabled:opacity-40";
const inputCls =
  "min-w-0 rounded-xl border border-outline-variant bg-surface-container-lowest px-3 py-2 text-sm outline-none focus:border-primary focus:ring-2 focus:ring-primary/30 disabled:opacity-50";

const fail = (e: unknown) =>
  alertDialog("Failed: " + errMsg(e), { title: "Failed", tone: "danger" });
const count = (n: number) => `${n} player${n === 1 ? "" : "s"}`;

export function DivisionsPanel({
  league,
  events,
  isAdmin,
  onOpenEvent,
  onCreateEvent,
  onChanged,
}: {
  league: League;
  events: DbEvent[];
  isAdmin: boolean;
  onOpenEvent: (id: string) => void;
  onCreateEvent: (divisionId: string) => void;
  onChanged: () => void;
}) {
  const [modal, setModal] = useState<"manage" | "review" | null>(null);
  const { divisions } = league;
  const ready = stageReady(league, events);
  const finished = (d: Division) =>
    stageEvent(league, events, d.id)?.status === "finished";
  const waiting = divisions.filter((d) => !finished(d)).map((d) => d.name);

  return (
    <div className="space-y-3">
      {divisions.length === 0 ? (
        <p className="text-sm text-on-surface-variant">
          Split this league into divisions with promotion and relegation after
          every matchday.
        </p>
      ) : (
        <>
          <p className="font-label-caps text-label-caps text-on-surface-variant">
            MATCHDAY {league.currentStage}
          </p>
          <ul className="grid grid-cols-1 gap-2 md:grid-cols-2">
            {divisions.map((d, i) => {
              const e = stageEvent(league, events, d.id);
              return (
                <li
                  key={d.id}
                  className="flex flex-col gap-3 rounded-xl border border-outline-variant/50 p-3 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0">
                    <p className="flex items-center gap-2">
                      <span className="truncate font-semibold">{d.name}</span>
                      <TierBadge index={i} total={divisions.length} />
                    </p>
                    <p className="text-xs text-on-surface-variant">
                      {count(d.memberIds.length)} ·{" "}
                      {!e
                        ? "Not started"
                        : e.status === "finished"
                          ? "Finished"
                          : "Not finished"}
                    </p>
                  </div>
                  {e ? (
                    <button onClick={() => onOpenEvent(e.id)} className={outlineBtn}>
                      Open
                    </button>
                  ) : (
                    isAdmin && (
                      <button
                        onClick={() => onCreateEvent(d.id)}
                        aria-label={`Start Matchday ${league.currentStage} for ${d.name}`}
                        className={`${outlineBtn} shrink-0`}
                      >
                        Start Matchday {league.currentStage}
                      </button>
                    )
                  )}
                </li>
              );
            })}
          </ul>
        </>
      )}

      {isAdmin && (
        <div className="flex flex-wrap items-center gap-2">
          {divisions.length >= 2 && (
            <button
              onClick={() => setModal("review")}
              disabled={!ready}
              className={primaryBtn}
            >
              Review promotion
            </button>
          )}
          <button onClick={() => setModal("manage")} className={outlineBtn}>
            {divisions.length ? "Manage divisions" : "Set up divisions"}
          </button>
          {divisions.length >= 2 && !ready && (
            <p className="text-xs text-on-surface-variant">
              Divisions can play Matchday {league.currentStage} on different days.
              Matchday {league.currentStage + 1} opens after you confirm promotion.
              Still to finish: {waiting.join(", ")}.
            </p>
          )}
        </div>
      )}

      {modal === "manage" && (
        <ManageDivisions
          league={league}
          locked={divisions.some((d) => stageEvent(league, events, d.id))}
          onChanged={onChanged}
          onClose={() => setModal(null)}
        />
      )}
      {modal === "review" && (
        <ReviewStage
          league={league}
          events={events}
          onChanged={onChanged}
          onClose={() => setModal(null)}
        />
      )}
    </div>
  );
}

function Modal({
  title,
  subtitle,
  onClose,
  children,
}: {
  title: string;
  subtitle: string;
  onClose: () => void;
  children: ReactNode;
}) {
  return (
    <div
      className="fixed inset-0 z-50 grid place-items-center bg-black/50 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="flex max-h-[85vh] w-full max-w-md flex-col overflow-hidden rounded-3xl bg-surface-container-lowest text-on-surface shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="relative shrink-0 bg-navy px-6 pb-4 pt-5 text-white">
          <button
            onClick={onClose}
            aria-label="Close"
            className="absolute right-3 top-3 grid h-8 w-8 place-items-center rounded-full text-white/55 transition hover:bg-white/10 hover:text-white"
          >
            <span className="material-symbols-outlined text-[20px]">close</span>
          </button>
          <h3 className="font-display text-lg font-bold">{title}</h3>
          <p className="text-xs text-white/55">{subtitle}</p>
        </div>
        <div className="space-y-5 overflow-y-auto p-5">{children}</div>
      </div>
    </div>
  );
}

function TierBadge({ index, total }: { index: number; total: number }) {
  const label = tierLabel(index, total);
  return (
    <span
      className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase ${
        label === "Upper"
          ? "bg-elo-gold/20 text-elo-bronze"
          : "bg-surface-container text-on-surface-variant"
      }`}
    >
      {label}
    </span>
  );
}

function ManageDivisions({
  league,
  locked,
  onChanged,
  onClose,
}: {
  league: League;
  /** Putaran ini sudah punya event → susunan divisi & pemain dibekukan. */
  locked: boolean;
  onChanged: () => void;
  onClose: () => void;
}) {
  const { divisions } = league;
  const [newName, setNewName] = useState("");
  const [busy, setBusy] = useState(false);
  const [tab, setTab] = useState<string | null>(null);
  const active = divisions.find((d) => d.id === tab) ?? divisions[0];
  const playersQ = useAsync(() => placeablePlayers(league), [league]);

  // Ketukan langsung tampil; penyimpanan antre berurutan di belakang.
  const [placed, setPlaced] = useState<Record<string, string | null>>({});
  const [swaps, setSwaps] = useState<Record<string, number>>({});
  const queue = useRef<Promise<void>>(Promise.resolve());
  const pending = useRef(0);
  const players = (playersQ.data ?? []).map((p) =>
    p.id in placed ? { ...p, divisionId: placed[p.id]! } : p
  );
  const sizeOf = (id: string) =>
    players.filter((p) => p.divisionId === id).length;
  const unplaced = players.filter((p) => !p.divisionId).length;

  function save(fn: () => Promise<void>): Promise<void> {
    pending.current++;
    queue.current = queue.current.then(async () => {
      try {
        await fn();
      } catch (e) {
        // Kembali ke data server; perubahan yang gagal tidak boleh tampak tersimpan.
        setPlaced({});
        setSwaps({});
        void fail(e);
      }
      if (--pending.current === 0) onChanged();
    });
    return queue.current;
  }

  /** Perubahan susunan divisi: tombol dikunci sampai selesai. */
  async function act(fn: () => Promise<void>) {
    setBusy(true);
    await save(fn);
    setSwaps({});
    setBusy(false);
  }

  async function add() {
    if (!newName.trim()) return;
    setNewName(""); // sebelum await, agar ketikan berikutnya tidak terhapus
    await act(() => createDivision(league, newName, DEFAULT_SWAP));
  }

  async function remove(d: Division) {
    const ok = await confirmDialog(
      `Delete division "${d.name}"? Its players stay in the league without a division.`,
      { title: "Delete division", confirmText: "Delete", tone: "danger" }
    );
    if (!ok) return;
    await act(() => deleteDivision(d.id));
    setPlaced({});
  }

  function toggle(playerId: string, target: string) {
    const p = players.find((x) => x.id === playerId)!;
    const divisionId = p.divisionId === target ? null : target;
    if (divisionId && placementClash(players, playerId)) {
      void alertDialog(duplicateNameMessage(p.name), { title: "Same name" });
      return;
    }
    setPlaced((cur) => ({ ...cur, [playerId]: divisionId }));
    void save(() => placePlayer(league.id, playerId, divisionId));
  }

  const iconBtn =
    "grid h-10 w-10 shrink-0 place-items-center rounded-xl text-on-surface-variant transition hover:bg-surface-container disabled:opacity-30";

  return (
    <Modal
      title="Manage divisions"
      subtitle="The top one is the upper division."
      onClose={onClose}
    >
      {locked && (
        <p className="rounded-xl bg-surface-container-low px-3 py-2 text-xs text-on-surface-variant">
          Matchday {league.currentStage} has started, so division order and players
          can't change until you confirm promotion.
        </p>
      )}

      <section className="space-y-2">
        <h4 className="font-display font-bold">1. Order</h4>
        {divisions.map((d, i) => {
          const below = divisions[i + 1];
          const swap = swaps[d.id] ?? d.swapDown;
          return (
            <div key={d.id} className="space-y-2">
              <div className="rounded-xl border border-outline-variant/50 p-2">
                <div className="flex items-center justify-between">
                  <TierBadge index={i} total={divisions.length} />
                  <div className="flex">
                    <button
                      onClick={() =>
                        void act(() =>
                          reorderDivisions(league.id, swapOrder(divisions, i - 1))
                        )
                      }
                      disabled={busy || locked || i === 0}
                      aria-label={`Move ${d.name} up`}
                      className={iconBtn}
                    >
                      <span className="material-symbols-outlined text-[20px]">
                        arrow_upward
                      </span>
                    </button>
                    <button
                      onClick={() =>
                        void act(() =>
                          reorderDivisions(league.id, swapOrder(divisions, i))
                        )
                      }
                      disabled={busy || locked || !below}
                      aria-label={`Move ${d.name} down`}
                      className={iconBtn}
                    >
                      <span className="material-symbols-outlined text-[20px]">
                        arrow_downward
                      </span>
                    </button>
                    <button
                      onClick={() => void remove(d)}
                      disabled={busy || locked}
                      aria-label={`Delete ${d.name}`}
                      className={`${iconBtn} hover:text-error`}
                    >
                      <span className="material-symbols-outlined text-[20px]">
                        delete
                      </span>
                    </button>
                  </div>
                </div>
                <input
                  defaultValue={d.name}
                  aria-label={`Name of division ${i + 1}`}
                  onBlur={(e) => {
                    const name = e.target.value.trim();
                    if (!name) e.target.value = d.name;
                    else if (name !== d.name)
                      void save(() => updateDivision(d.id, { name }));
                  }}
                  className={`${inputCls} w-full font-semibold`}
                />
              </div>
              {below && (
                <div className="flex items-center justify-between gap-3 rounded-xl bg-surface-container-low px-3 py-2">
                  <span className="min-w-0 text-xs text-on-surface-variant">
                    <b className="text-loss-red">▼ {swap}</b> go down,{" "}
                    <b className="text-win-green">▲ {swap}</b> come up each matchday
                  </span>
                  <Stepper
                    value={swap}
                    min={0}
                    max={99}
                    onChange={(n) => {
                      if (busy) return;
                      setSwaps((cur) => ({ ...cur, [d.id]: n }));
                      void save(() => updateDivision(d.id, { swapDown: n }));
                    }}
                  />
                </div>
              )}
            </div>
          );
        })}
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            void add();
          }}
        >
          <input
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            placeholder={
              divisions.length ? "Add a lower division" : "Upper division name"
            }
            aria-label="New division name"
            disabled={locked}
            className={`${inputCls} flex-1`}
          />
          <button
            type="submit"
            disabled={busy || locked || !newName.trim()}
            className={primaryBtn}
          >
            Add
          </button>
        </form>
      </section>

      {active && (
        <section className="space-y-2">
          <h4 className="font-display font-bold">2. Players</h4>
          <p className="text-xs text-on-surface-variant">
            Pick a division, then tap its players.{" "}
            {unplaced > 0 && `${count(unplaced)} without a division.`}
          </p>
          <div className="flex flex-wrap gap-2">
            {divisions.map((d) => (
              <button
                key={d.id}
                onClick={() => setTab(d.id)}
                aria-pressed={d.id === active.id}
                className={`min-h-10 max-w-full truncate rounded-xl px-3 text-sm font-semibold transition ${
                  d.id === active.id
                    ? "bg-primary-fixed text-on-primary-fixed"
                    : "border border-outline-variant text-on-surface-variant"
                }`}
              >
                {d.name} · {sizeOf(d.id)}
              </button>
            ))}
          </div>
          {playersQ.error && (
            <p className="text-sm text-error">{playersQ.error}</p>
          )}
          {playersQ.data && players.length === 0 && (
            <p className="text-sm text-on-surface-variant">
              Add players or members to the league first.
            </p>
          )}
          <ul>
            {players.map((p) => {
              const here = p.divisionId === active.id;
              const other =
                !here && divisions.find((d) => d.id === p.divisionId)?.name;
              return (
                <li key={p.id}>
                  <label className="flex min-h-11 items-center gap-3 border-b border-outline-variant/20 text-sm">
                    <input
                      type="checkbox"
                      checked={here}
                      onChange={() => toggle(p.id, active.id)}
                      disabled={busy || locked}
                      className="h-5 w-5 shrink-0"
                    />
                    <span className="min-w-0 flex-1 truncate font-semibold">
                      {p.name}
                    </span>
                    {other && (
                      <span className="max-w-[45%] truncate text-xs text-on-surface-variant">
                        in {other}
                      </span>
                    )}
                  </label>
                </li>
              );
            })}
          </ul>
        </section>
      )}
    </Modal>
  );
}

function ReviewStage({
  league: initialLeague,
  events: initialEvents,
  onChanged,
  onClose,
}: {
  league: League;
  events: DbEvent[];
  onChanged: () => void;
  onClose: () => void;
}) {
  // Potret data yang direview; hanya diganti bila hasilnya ternyata berubah.
  const [{ league, events }, setData] = useState({
    league: initialLeague,
    events: initialEvents,
  });
  const plan = useMemo(
    () => planDivisionMoves(divisionResults(league, events)),
    [league, events]
  );
  const [edited, setEdited] = useState<Picks | null>(null);
  const picks = edited ?? initialPicks(plan);
  const [busy, setBusy] = useState(false);
  const namesQ = useAsync(() => playersByIds(league.memberIds), [league]);
  const nameOf = (id: string) =>
    namesQ.data?.find((p) => p.id === id)?.name ?? "…";
  const divisionName = (id: string) =>
    league.divisions.find((d) => d.id === id)?.name ?? "";
  const problem = reviewProblem(plan, picks);
  const short = plan.shortDivisionIds.map(divisionName).join(", ");

  function toggle(i: number, side: "down" | "up", id: string) {
    setEdited(
      picks.map((p, j) => {
        if (j !== i) return p;
        const cur = p[side];
        return {
          ...p,
          [side]: cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id],
        };
      })
    );
  }

  async function confirm() {
    const ok = await confirmDialog(
      `Confirm Matchday ${league.currentStage}? Players move to their new divisions and this matchday's results are locked. This can't be undone.`,
      { title: "Confirm matchday", confirmText: "Confirm" }
    );
    if (!ok) return;
    setBusy(true);
    const refetch = async () => {
      const [l, e] = await Promise.all([getLeague(league.id), listEvents(league.id)]);
      if (!l) throw new Error("League not found.");
      return { league: l, events: e };
    };
    const reviewAgain = (fresh: { league: League; events: DbEvent[] }) => {
      onChanged();
      void alertDialog("Results changed. Please review again.", {
        title: "Review again",
      });
      if (!stageReady(fresh.league, fresh.events)) return onClose();
      setEdited(null);
      setData(fresh);
      setBusy(false);
    };
    try {
      const fresh = await refetch();
      if (stageKey(fresh.league, fresh.events) !== stageKey(league, events))
        return reviewAgain(fresh);
      try {
        await confirmStage(
          league.id,
          league.currentStage,
          movesFrom(plan, picks),
          fresh.events
        );
      } catch (e) {
        if (!isConflict(e)) throw e;
        return reviewAgain(await refetch());
      }
      onChanged();
      onClose();
    } catch (e) {
      void fail(e);
      setBusy(false);
    }
  }

  const side = (i: number, dir: "down" | "up") => {
    const b = plan.boundaries[i]!;
    const tied = dir === "down" ? b.tiedDown : b.tiedUp;
    const chosen = picks[i]![dir];
    const fixed = chosen.filter((id) => !tied.includes(id));
    return (
      <div className="rounded-xl border border-outline-variant/50 p-3">
        <p
          className={`text-sm font-semibold ${dir === "down" ? "text-loss-red" : "text-win-green"}`}
        >
          {dir === "down"
            ? `▼ Down to ${divisionName(b.lowerId)}`
            : `▲ Up to ${divisionName(b.upperId)}`}
        </p>
        <ul className="mt-1 text-sm">
          {fixed.map((id) => (
            <li key={id} className="py-0.5">
              {nameOf(id)}
            </li>
          ))}
        </ul>
        {b.swap === 0 && (
          <p className="text-sm text-on-surface-variant">Nobody moves.</p>
        )}
        {tied.length > 0 && (
          <fieldset className="mt-2">
            <legend className="text-xs text-on-surface-variant">
              Exact tie: pick {b.swap - fixed.length}
            </legend>
            {tied.map((id) => (
              <label key={id} className="flex min-h-10 items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={chosen.includes(id)}
                  onChange={() => toggle(i, dir, id)}
                  disabled={busy}
                  className="h-4 w-4"
                />
                {nameOf(id)}
              </label>
            ))}
          </fieldset>
        )}
      </div>
    );
  };

  return (
    <Modal
      title={`Review Matchday ${league.currentStage}`}
      subtitle="Nothing moves until you confirm."
      onClose={onClose}
    >
      {plan.boundaries.map((b, i) => (
        <section key={b.upperId} className="space-y-2">
          <h4 className="font-display font-bold">
            {divisionName(b.upperId)} ↔ {divisionName(b.lowerId)}
          </h4>
          {side(i, "down")}
          {side(i, "up")}
        </section>
      ))}
      {namesQ.error && <p className="text-sm text-error">{namesQ.error}</p>}
      {problem && (
        <p role="alert" className="text-sm text-error">
          {short && `${short}: `}
          {problem}
        </p>
      )}
      <button
        onClick={() => void confirm()}
        disabled={busy || !!problem || !namesQ.data}
        className={`${primaryBtn} w-full`}
      >
        {busy ? "Confirming…" : "Confirm"}
      </button>
    </Modal>
  );
}
