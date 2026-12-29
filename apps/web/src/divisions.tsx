/** Divisi liga: panel putaran, pengaturan divisi, dan review promosi/degradasi. */
import { useMemo, useState, type ReactNode } from "react";
import { planDivisionMoves } from "@pedal/engine";
import {
  confirmStage,
  createDivision,
  deleteDivision,
  getLeague,
  listEvents,
  placeablePlayers,
  placePlayer,
  playersByIds,
  updateDivision,
  type DbEvent,
  type Division,
  type League,
} from "./db";
import { alertDialog, confirmDialog } from "./dialog";
import { duplicateName, duplicateNameMessage } from "./players";
import {
  divisionResults,
  movesFrom,
  reviewProblem,
  stageEvent,
  stageKey,
  stageReady,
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

  return (
    <div className="space-y-3">
      {divisions.length === 0 ? (
        <p className="text-sm text-on-surface-variant">
          Split this league into divisions with promotion and relegation after
          every round.
        </p>
      ) : (
        <>
          <p className="font-label-caps text-label-caps text-on-surface-variant">
            ROUND {league.currentStage}
          </p>
          <ul className="grid gap-2 md:grid-cols-2">
            {divisions.map((d) => {
              const e = stageEvent(league, events, d.id);
              return (
                <li
                  key={d.id}
                  className="flex items-center justify-between gap-3 rounded-xl border border-outline-variant/50 p-3"
                >
                  <div className="min-w-0">
                    <p className="truncate font-semibold">{d.name}</p>
                    <p className="text-xs text-on-surface-variant">
                      {count(d.memberIds.length)} ·{" "}
                      {!e
                        ? "No event yet"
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
                        className={`${outlineBtn} shrink-0`}
                      >
                        Create event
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
              Finish every division's event to review promotion.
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
  const playersQ = useAsync(() => placeablePlayers(league), [league]);
  const players = playersQ.data ?? [];

  async function act(fn: () => Promise<void>) {
    setBusy(true);
    try {
      await fn();
    } catch (e) {
      void fail(e);
    }
    onChanged();
    setBusy(false);
  }

  async function add() {
    if (!newName.trim()) return;
    await act(() => createDivision(league, newName, DEFAULT_SWAP));
    setNewName("");
  }

  async function remove(d: Division) {
    const ok = await confirmDialog(
      `Delete division "${d.name}"? Its players stay in the league without a division.`,
      { title: "Delete division", confirmText: "Delete", tone: "danger" }
    );
    if (ok) await act(() => deleteDivision(d.id));
  }

  function place(playerId: string, divisionId: string | null) {
    const dup =
      divisionId &&
      duplicateName(
        players
          .filter((p) => p.id === playerId || p.divisionId === divisionId)
          .map((p) => p.name)
      );
    if (dup) {
      void alertDialog(duplicateNameMessage(dup), { title: "Same name" });
      return;
    }
    void act(() => placePlayer(league.id, playerId, divisionId));
  }

  return (
    <Modal
      title="Divisions"
      subtitle="Top division first."
      onClose={onClose}
    >
      {locked && (
        <p className="rounded-xl bg-surface-container-low px-3 py-2 text-xs text-on-surface-variant">
          Round {league.currentStage} already has an event, so divisions and
          players can't be changed until the round is confirmed.
        </p>
      )}

      <section className="space-y-3">
        {divisions.map((d, i) => {
          const below = divisions[i + 1];
          return (
            <div key={d.id} className="space-y-3">
              <div className="flex items-center gap-2">
                <input
                  defaultValue={d.name}
                  aria-label={`Name of division ${i + 1}`}
                  onBlur={(e) => {
                    const name = e.target.value.trim();
                    if (!name) e.target.value = d.name;
                    else if (name !== d.name)
                      void act(() => updateDivision(d.id, { name }));
                  }}
                  className={`${inputCls} flex-1 font-semibold`}
                />
                <button
                  onClick={() => void remove(d)}
                  disabled={busy || locked}
                  aria-label={`Delete ${d.name}`}
                  className="grid h-10 w-10 place-items-center rounded-xl text-outline hover:bg-error-container hover:text-error disabled:opacity-40"
                >
                  <span className="material-symbols-outlined text-[20px]">
                    delete
                  </span>
                </button>
              </div>
              {below && (
                <div className="flex items-center justify-between gap-3 rounded-xl bg-surface-container-low px-3 py-2">
                  <span className="min-w-0 text-xs text-on-surface-variant">
                    Players swapped with {below.name} (same number up and down)
                  </span>
                  <Stepper
                    value={d.swapDown}
                    min={0}
                    max={busy ? d.swapDown : 99}
                    onChange={(swapDown) => {
                      if (!busy) void act(() => updateDivision(d.id, { swapDown }));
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
            placeholder={`e.g. League ${divisions.length + 1}`}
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

      {divisions.length > 0 && (
        <section>
          <h4 className="mb-2 font-display font-bold">Players</h4>
          {playersQ.error && (
            <p className="text-sm text-error">{playersQ.error}</p>
          )}
          {!playersQ.loading && players.length === 0 && (
            <p className="text-sm text-on-surface-variant">
              Add players or members to the league first.
            </p>
          )}
          <ul className="space-y-2">
            {players.map((p) => (
              <li key={p.id} className="flex items-center gap-3">
                <span className="min-w-0 flex-1 truncate text-sm font-semibold">
                  {p.name}
                </span>
                <select
                  value={p.divisionId ?? ""}
                  onChange={(e) => place(p.id, e.target.value || null)}
                  disabled={busy || locked || playersQ.loading}
                  aria-label={`Division of ${p.name}`}
                  className={`${inputCls} w-40`}
                >
                  <option value="">No division</option>
                  {divisions.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name}
                    </option>
                  ))}
                </select>
              </li>
            ))}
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
  const suggested = () => plan.boundaries.map((b) => ({ down: b.down, up: b.up }));
  const [edited, setEdited] = useState<Picks | null>(null);
  const picks = edited ?? suggested();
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
      `Confirm round ${league.currentStage}? Players move to their new divisions and this round's results are locked. This can't be undone.`,
      { title: "Confirm round", confirmText: "Confirm" }
    );
    if (!ok) return;
    setBusy(true);
    try {
      const [freshLeague, freshEvents] = await Promise.all([
        getLeague(league.id),
        listEvents(league.id),
      ]);
      if (!freshLeague) throw new Error("League not found.");
      if (stageKey(freshLeague, freshEvents) !== stageKey(league, events)) {
        onChanged();
        void alertDialog("Results changed. Please review again.", {
          title: "Review again",
        });
        if (!stageReady(freshLeague, freshEvents)) return onClose();
        setEdited(null);
        setData({ league: freshLeague, events: freshEvents });
        setBusy(false);
        return;
      }
      await confirmStage(league.id, league.currentStage, movesFrom(plan, picks));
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
      title={`Review round ${league.currentStage}`}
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
