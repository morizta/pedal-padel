/** Divisi liga: status Matchday, pengaturan divisi, dan review promosi/degradasi. */
import { useEffect, useMemo, useRef, useState } from "react";
import { planDivisionMoves } from "@pedal/engine";
import {
  confirmStage,
  createDivision,
  deleteDivision,
  eventResultsById,
  getLeague,
  isConflict,
  listEvents,
  playersByIds,
  reorderDivisions,
  updateDivision,
  updateLeague,
  type DbEvent,
  type Division,
  type League,
} from "./db";
import { alertDialog, confirmDialog } from "./dialog";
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
import { midway } from "./replace";
import { addLeaveGuard, type View } from "./routes";
import {
  FormatPicker,
  RankingFields,
  RulesSummary,
  ScoringFields,
} from "./match-fields";
import type { MatchRules } from "./match-rules";
import { isTeamFormat } from "./session";
import { Card, errMsg, Modal, outlineBtn, primaryBtn, Stepper } from "./ui";
import { useAsync } from "./useAsync";

const DEFAULT_SWAP = 3;
const inputCls =
  "min-h-11 min-w-0 rounded-xl border border-outline-variant bg-surface-container-lowest px-3 text-base sm:text-sm outline-none focus:border-primary focus:ring-2 focus:ring-primary/30 disabled:opacity-50";

const fail = (e: unknown) =>
  alertDialog("Failed: " + errMsg(e), { title: "Failed", tone: "danger" });
export const countPlayers = (n: number) => `${n} player${n === 1 ? "" : "s"}`;

/** Status sesi divisi pada Matchday yang sedang berjalan. */
export function matchdayStatus(e: DbEvent | undefined): string {
  return !e ? "Not started" : e.status === "finished" ? "Finished" : "Not finished";
}

export function MatchdayPanel({
  league,
  events,
  isAdmin,
  onNavigate,
  onChanged,
}: {
  league: League;
  events: DbEvent[];
  isAdmin: boolean;
  onNavigate: (v: View) => void;
  onChanged: () => void;
}) {
  const [reviewing, setReviewing] = useState(false);
  const { divisions, currentStage } = league;
  const ready = stageReady(league, events);
  const waiting = divisions
    .filter((d) => stageEvent(league, events, d.id)?.status !== "finished")
    .map((d) => d.name);

  return (
    <div className="space-y-4">
      <ul className="divide-y divide-outline-variant/30">
        {divisions.map((d, i) => {
          const e = stageEvent(league, events, d.id);
          return (
            <li
              key={d.id}
              className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 py-3 first:pt-0"
            >
              <div className="min-w-0 max-w-full">
                <p className="flex items-center gap-2">
                  <button
                    onClick={() => onNavigate({ t: "division", id: league.id, divisionId: d.id })}
                    className="-my-2 min-h-11 min-w-11 truncate text-left font-semibold underline decoration-outline-variant underline-offset-4 hover:decoration-current"
                  >
                    {d.name}
                  </button>
                  <TierBadge index={i} total={divisions.length} />
                </p>
                <p className="text-sm text-on-surface-variant">
                  {countPlayers(d.memberIds.length)}, {matchdayStatus(e).toLowerCase()}
                </p>
              </div>
              {e ? (
                <button
                  onClick={() => onNavigate({ t: "session", id: e.id })}
                  aria-label={`Open ${d.name} Matchday ${currentStage}`}
                  className={outlineBtn}
                >
                  Open
                </button>
              ) : (
                isAdmin &&
                (d.memberIds.length ? (
                  <button
                    onClick={() =>
                      onNavigate({
                        t: "create",
                        leagueId: league.id,
                        divisionId: d.id,
                        kind: "matchday",
                      })
                    }
                    aria-label={`Start Matchday ${currentStage} for ${d.name}`}
                    className={outlineBtn}
                  >
                    Start Matchday {currentStage}
                  </button>
                ) : (
                  <button
                    onClick={() =>
                      onNavigate({ t: "league", id: league.id, tab: "people" })
                    }
                    aria-label={`Place players in ${d.name}`}
                    className={outlineBtn}
                  >
                    Place players
                  </button>
                ))
              )}
            </li>
          );
        })}
      </ul>
      {divisions.length < 2 ? (
        isAdmin && (
          <p className="text-sm text-on-surface-variant">
            Add a second division in Club settings to use promotion.
          </p>
        )
      ) : (
        <>
          {!ready && (
            <p className="text-sm text-on-surface-variant">
              Divisions can play on different days. Matchday {currentStage + 1} opens
              after promotion is confirmed. Still to finish: {waiting.join(", ")}.
            </p>
          )}
          {isAdmin && (
            <button
              onClick={() => setReviewing(true)}
              disabled={!ready}
              className={primaryBtn}
            >
              Review promotion
            </button>
          )}
        </>
      )}
      {reviewing && (
        <ReviewStage
          league={league}
          events={events}
          onChanged={onChanged}
          onClose={() => setReviewing(false)}
        />
      )}
    </div>
  );
}

export function TierBadge({ index, total }: { index: number; total: number }) {
  const label = tierLabel(index, total);
  return (
    <span
      className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-semibold ${
        label === "Upper"
          ? "bg-elo-gold/20 text-on-warning-container"
          : "bg-surface-container text-on-surface-variant"
      }`}
    >
      {label}
    </span>
  );
}

/** Urutan divisi, jumlah naik/turun, dan aturan Matchday; tersimpan langsung. */
export function DivisionSettings({
  league,
  locked,
  onPlacePlayers,
  onChanged,
}: {
  league: League;
  /** Putaran ini sudah punya event → susunan divisi & pemain dibekukan. */
  locked: boolean;
  /** Penempatan pemain dilakukan di People. */
  onPlacePlayers: () => void;
  onChanged: () => void;
}) {
  const { divisions } = league;
  const [newName, setNewName] = useState("");
  const [busy, setBusy] = useState(false);
  // Ketukan langsung tampil; penyimpanan antre berurutan di belakang.
  const [rulePatch, setRulePatch] = useState<Partial<MatchRules>>({});
  const rules = { ...league.matchRules, ...rulePatch };
  const [swaps, setSwaps] = useState<Record<string, number>>({});
  const queue = useRef<Promise<void>>(Promise.resolve());
  const pending = useRef(0);
  const failed = useRef(false);
  function save(fn: () => Promise<void>): Promise<void> {
    pending.current++;
    queue.current = queue.current.then(async () => {
      try {
        await fn();
      } catch (e) {
        // Kembali ke data server; perubahan yang gagal tidak boleh tampak tersimpan.
        setSwaps({});
        setRulePatch({});
        failed.current = true;
        void fail(e);
      }
      if (--pending.current === 0) onChanged();
    });
    return queue.current;
  }

  // Nama yang masih diketik ikut tersimpan, dan halaman berikutnya memuat data baru.
  useEffect(
    () =>
      addLeaveGuard(async () => {
        failed.current = false;
        (document.activeElement as HTMLElement | null)?.blur();
        await queue.current;
        return !failed.current; // gagal: tetap di sini bersama pesannya
      }),
    []
  );

  // Data server sudah termuat ulang: ketukan yang tersimpan tak perlu ditahan.
  useEffect(() => {
    if (!pending.current) setRulePatch({});
  }, [league]);

  /** Perubahan susunan divisi: tombol dikunci sampai selesai. */
  async function act(fn: () => Promise<void>) {
    setBusy(true);
    await save(fn);
    setSwaps({});
    setBusy(false);
  }

  function changeRules(patch: Partial<MatchRules>) {
    setRulePatch((cur) => ({ ...cur, ...patch }));
    void save(async () => {
      // Baca dulu: admin lain bisa baru mengubah aturan yang lain.
      const now = await getLeague(league.id);
      if (!now) throw new Error("Club not found.");
      await updateLeague(league.id, { matchRules: { ...now.matchRules, ...patch } });
    });
  }

  async function add() {
    if (!newName.trim()) return;
    setNewName(""); // sebelum await, agar ketikan berikutnya tidak terhapus
    await act(() => createDivision(league, newName, DEFAULT_SWAP));
  }

  async function remove(d: Division) {
    const ok = await confirmDialog(
      `Delete division "${d.name}"? Its players stay in the club without a division.`,
      { title: "Delete division", confirmText: "Delete", tone: "danger" }
    );
    if (!ok) return;
    await act(() => deleteDivision(d.id));
  }

  const iconBtn =
    "grid h-11 w-11 shrink-0 place-items-center rounded-xl text-on-surface-variant transition hover:bg-surface-container disabled:opacity-30";

  return (
    <>
      <Card title="Divisions">
        <div className="space-y-3">
        {locked && (
          <p className="text-sm text-on-surface-variant">
            Matchday {league.currentStage} has started, so division order, players and
            rules can't change until you confirm promotion.
          </p>
        )}
          <p className="text-sm text-on-surface-variant">
            {divisions.length
              ? "The top one is the upper division."
              : "Split the club into divisions with promotion and relegation after every matchday. Add the top division first."}
          </p>
        {divisions.map((d, i) => {
          const below = divisions[i + 1];
          const swap = swaps[d.id] ?? d.swapDown;
          return (
            <div key={d.id} className="space-y-2">
              <div className="border-t border-outline-variant/30 pt-2">
                <div className="flex items-center justify-between">
                  <p className="flex min-w-0 items-center gap-2 text-sm text-on-surface-variant">
                    <TierBadge index={i} total={divisions.length} />
                    {countPlayers(d.memberIds.length)}
                  </p>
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
                  <span className="min-w-0 text-sm text-on-surface-variant">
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
          {divisions.length > 0 && (
            <button onClick={onPlacePlayers} className={`${outlineBtn} w-full`}>
              Place players
            </button>
          )}
        </div>
      </Card>

      {divisions.length > 0 && (
        <Card title="Matchday rules">
          <div className="space-y-3">
          <p className="text-sm text-on-surface-variant">
            Every division plays by the same rules, so points compare fairly.
          </p>
          {locked ? (
            <RulesSummary rules={rules} />
          ) : (
            <>
              <FormatPicker
                value={rules.format}
                onChange={(format) => changeRules({ format })}
              />
              {isTeamFormat(rules.format) && (
                <p className="text-sm text-on-warning-container">
                  Partners always finish level, so promotion ties are common.
                </p>
              )}
              <ScoringFields
                value={rules.scoring}
                onChange={(scoring) => changeRules({ scoring })}
              />
              <RankingFields value={rules} onChange={changeRules} />
            </>
          )}
          </div>
        </Card>
      )}
    </>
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
      if (!l) throw new Error("Club not found.");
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
    const open = dir === "down" ? b.openDown : b.openUp;
    const event = stageEvent(league, events, dir === "down" ? b.upperId : b.lowerId);
    const label = (id: string) => {
      const n = event
        ? eventResultsById(event).filter(({ match: m }) =>
            [...m.teamA, ...m.teamB].includes(id)
          ).length
        : 0;
      return [
        nameOf(id),
        `${n} ${n === 1 ? "match" : "matches"}`,
        event && midway(event, id),
      ]
        .filter(Boolean)
        .join(", ");
    };
    const partial = !!event && open.some((id) => midway(event, id));
    const chosen = picks[i]![dir];
    const fixed = chosen.filter((id) => !open.includes(id));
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
              {label(id)}
            </li>
          ))}
        </ul>
        {b.swap === 0 && (
          <p className="text-sm text-on-surface-variant">Nobody moves.</p>
        )}
        {open.length > 0 && (
          <fieldset className="mt-2">
            <legend className="text-xs text-on-surface-variant">
              {partial ? "Not everyone played the whole session" : "Exact tie"}: pick{" "}
              {b.swap - fixed.length}
            </legend>
            {open.map((id) => (
              <label key={id} className="flex min-h-10 items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={chosen.includes(id)}
                  onChange={() => toggle(i, dir, id)}
                  disabled={busy}
                  className="h-4 w-4"
                />
                {label(id)}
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
