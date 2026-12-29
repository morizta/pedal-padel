/** Isian sesi terencana: membuat rencana baru dan mengubahnya. */
import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { openSignIn, useAuth } from "./auth";
import { editPlan, getLeague, planSession, type DbEvent } from "./db";
import { LoadError } from "./league-screen";
import { Chip, Fold, FormatPicker } from "./match-fields";
import { dayOf, draftOf, planProblem, planTimes, type PlanDraft } from "./plan";
import { errMsg, Modal, outlineBtn, primaryBtn, RichText, Stepper } from "./ui";
import { useAsync } from "./useAsync";

const input =
  "min-h-12 w-full min-w-0 rounded-xl border border-outline bg-surface-container-lowest px-3 text-base outline-none focus:border-primary focus:ring-2 focus:ring-primary/30";

const Label = ({ text, children }: { text: string; children: ReactNode }) => (
  <label className="block min-w-0 space-y-1.5">
    <span className="block text-sm font-semibold">{text}</span>
    {children}
  </label>
);
const Group = ({ text, children }: { text: string; children: ReactNode }) => (
  <fieldset className="space-y-2">
    <legend className="mb-1.5 text-sm font-semibold">{text}</legend>
    {children}
  </fieldset>
);

function PlanFields({
  value: d,
  onChange,
  club,
  joined = 0,
}: {
  value: PlanDraft;
  onChange: (d: PlanDraft) => void;
  /** Nama club; null = sesi di luar club, jadi terbuka untuk siapa pun. */
  club: string | null;
  joined?: number;
}) {
  const set = (patch: Partial<PlanDraft>) => onChange({ ...d, ...patch });
  const min = Math.max(4, joined);
  return (
    <div className="space-y-5">
      <Label text="Session name">
        <input
          value={d.name}
          onChange={(e) => set({ name: e.target.value })}
          placeholder="Padel session"
          maxLength={80}
          className={input}
        />
      </Label>
      <Label text="Day">
        <input
          type="date"
          required
          min={dayOf(Date.now())}
          value={d.day}
          onChange={(e) => set({ day: e.target.value })}
          className={input}
        />
      </Label>
      <div className="grid grid-cols-2 gap-3">
        <Label text="Starts">
          <input
            type="time"
            required
            value={d.start}
            onChange={(e) => set({ start: e.target.value })}
            className={input}
          />
        </Label>
        <Label text="Ends (optional)">
          <input
            type="time"
            value={d.end}
            onChange={(e) => set({ end: e.target.value })}
            className={input}
          />
        </Label>
      </div>
      <Label text="Place (optional)">
        <input
          value={d.place}
          onChange={(e) => set({ place: e.target.value })}
          placeholder="Court name or address"
          maxLength={200}
          className={input}
        />
      </Label>
      <Group text="How many players">
        <div className="flex flex-wrap items-center gap-2">
          {[4, 8, 12, 16]
            .filter((n) => n >= min)
            .map((n) => (
              <Chip key={n} active={d.capacity === n} label={String(n)} onClick={() => set({ capacity: n })} />
            ))}
          <Stepper value={d.capacity} min={min} max={32} onChange={(capacity) => set({ capacity })} />
        </div>
        {joined > 4 && (
          <p className="text-sm text-on-surface-variant">{`${joined} players already joined.`}</p>
        )}
      </Group>
      {club !== null && (
        <Group text="Who can join">
          <div className="flex flex-wrap gap-2">
            <Chip active={d.access === "club"} label="Club members" onClick={() => set({ access: "club" })} />
            <Chip active={d.access === "anyone"} label="Anyone" onClick={() => set({ access: "anyone" })} />
          </div>
          <p className="text-sm text-on-surface-variant">
            {d.access === "club"
              ? `Only members of ${club} can join.`
              : "Anyone can find it in Explore and join."}
          </p>
        </Group>
      )}
      <Group text="Format">
        <FormatPicker value={d.format} onChange={(format) => set({ format })} />
      </Group>
      <Fold title="Notes (optional)" summary={d.notes ? "Added" : "Price, what to bring, parking"}>
        <RichText value={d.notes} onChange={(notes) => set({ notes })} placeholder="Price, what to bring, parking" />
      </Fold>
    </div>
  );
}

export function PlanFormScreen({
  leagueId,
  onCreated,
  onCancel,
}: {
  leagueId: string | null;
  onCreated: (id: string) => void;
  onCancel: () => void;
}) {
  const { user, loading } = useAuth();
  const leagueQ = useAsync(
    () => (leagueId ? getLeague(leagueId) : Promise.resolve(undefined)),
    [leagueId]
  );
  const [draft, setDraft] = useState<PlanDraft>({
    name: "",
    day: "",
    start: "19:00",
    end: "",
    place: "",
    capacity: 8,
    access: leagueId ? "club" : "anyone",
    format: "americano",
    notes: "",
  });
  const [playing, setPlaying] = useState(true);
  // Tempat biasa club hanya mengisi yang masih kosong.
  const home = leagueQ.data?.place;
  useEffect(() => {
    if (home) setDraft((d) => (d.place ? d : { ...d, place: home }));
  }, [home]);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    const bad = planProblem(draft, Date.now());
    setProblem(bad);
    if (bad) return;
    setBusy(true);
    try {
      onCreated(await planSession(leagueId, draft, playing));
    } catch (err) {
      setProblem("Couldn't save the plan: " + errMsg(err));
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto max-w-xl space-y-5">
      <button
        onClick={onCancel}
        className="flex min-h-11 items-center gap-1 text-sm font-semibold text-on-surface-variant hover:text-on-surface"
      >
        <span aria-hidden className="material-symbols-outlined text-[18px]">arrow_back</span>
        Cancel
      </button>
      <div>
        <h1 className="font-display text-[1.75rem] font-extrabold leading-tight tracking-tight">
          Plan a session
        </h1>
        <p className="mt-1 text-on-surface-variant">
          {leagueQ.data ? `${leagueQ.data.name}. ` : ""}Save it, then share one link so people can join.
        </p>
      </div>
      {!user && !loading ? (
        <button onClick={openSignIn} className={`${primaryBtn} w-full`}>
          Sign in to plan a session
        </button>
      ) : leagueQ.error ? (
        <LoadError error={leagueQ.error} onRetry={leagueQ.reload} />
      ) : loading || leagueQ.loading ? (
        <p role="status" className="text-on-surface-variant">Loading…</p>
      ) : leagueId && !leagueQ.data ? (
        <p>Club not found.</p>
      ) : (
        <form onSubmit={submit} noValidate className="space-y-5">
          <PlanFields value={draft} onChange={setDraft} club={leagueQ.data?.name ?? null} />
          <label className="flex min-h-12 items-center gap-3 font-semibold">
            <input
              type="checkbox"
              checked={playing}
              onChange={(e) => setPlaying(e.target.checked)}
              className="h-5 w-5"
            />
            I'm playing
          </label>
          {problem && <p role="alert" className="text-sm text-error">{problem}</p>}
          <button disabled={busy} className={`${primaryBtn} min-h-12 w-full`}>
            {busy ? "Saving…" : "Save and invite"}
          </button>
        </form>
      )}
    </div>
  );
}

export function EditPlan({
  event,
  club,
  onClose,
  onSaved,
}: {
  event: DbEvent;
  club: string | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [draft, setDraft] = useState(() => draftOf(event));
  // Detik di jam tersimpan tidak ikut ke isian, jadi bandingkan lewat isian yang sama.
  const [before] = useState(() => planTimes(draftOf(event)).startAt);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    const bad = planProblem(draft, Date.now(), before);
    setProblem(bad);
    if (bad) return;
    setBusy(true);
    try {
      await editPlan(event.id, draft);
      onSaved();
    } catch (err) {
      setProblem(errMsg(err));
      setBusy(false);
    }
  }
  return (
    <Modal title="Edit session" subtitle="People with an account are told if the time or place changes. Tell guests yourself." onClose={onClose}>
      <form onSubmit={submit} noValidate className="space-y-5">
        <PlanFields value={draft} onChange={setDraft} club={club} joined={event.playerIds.length} />
        {problem && <p role="alert" className="text-sm text-error">{problem}</p>}
        <div className="flex gap-2">
          <button type="button" onClick={onClose} className={outlineBtn}>Cancel</button>
          <button disabled={busy} className={`${primaryBtn} flex-1`}>{busy ? "Saving…" : "Save"}</button>
        </div>
      </form>
    </Modal>
  );
}
