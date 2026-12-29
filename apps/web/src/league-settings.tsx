/** League settings: detail, divisi, aturan Matchday, dan keluar/hapus liga. */
import { useEffect, useRef, useState } from "react";
import {
  deleteLeague,
  getLeague,
  leaveLeague,
  listEvents,
  updateLeague,
  uploadImage,
  type League,
  type LeaguePatch,
} from "./db";
import { useAuth } from "./auth";
import { alertDialog, confirmDialog } from "./dialog";
import { DivisionSettings } from "./divisions";
import { LoadError } from "./league-screen";
import { addLeaveGuard, clearLeaveGuards, type View } from "./routes";
import { stageEvent } from "./stage";
import { Card, errMsg, Field, outlineBtn, primaryBtn, RichText, Toggle } from "./ui";
import { useAsync } from "./useAsync";

export function LeagueSettingsScreen({
  leagueId,
  onNavigate,
  onBack,
}: {
  leagueId: string;
  onNavigate: (v: View) => void;
  onBack: () => void;
}) {
  const { user } = useAuth();
  // user?.id: peran ikut berubah saat masuk di halaman ini.
  const leagueQ = useAsync(() => getLeague(leagueId), [leagueId, user?.id]);
  const eventsQ = useAsync(() => listEvents(leagueId), [leagueId]);
  const reload = () => {
    leagueQ.reload();
    eventsQ.reload();
  };
  const league = leagueQ.data;
  const events = eventsQ.data;
  const error = leagueQ.error ?? eventsQ.error;
  const isAdmin = league?.myRole === "owner" || league?.myRole === "admin";

  return (
    <div className="mx-auto max-w-2xl space-y-5">
      <button
        onClick={onBack}
        className="flex min-h-11 items-center gap-1 text-sm font-semibold text-on-surface-variant hover:text-on-surface"
      >
        <span aria-hidden="true" className="material-symbols-outlined text-[18px]">
          arrow_back
        </span>
        Back
      </button>
      <div>
        <h2 className="font-display text-2xl font-bold">Club settings</h2>
        {league && (
          <p className="mt-1 break-words text-sm text-on-surface-variant">
            {league.name}
          </p>
        )}
      </div>
      {error && <LoadError error={error} onRetry={reload} />}
      {!league || !events ? (
        !error && (
          <p className="text-on-surface-variant">
            {leagueQ.loading || eventsQ.loading ? "Loading…" : "Club not found."}
          </p>
        )
      ) : !league.myRole ? (
        <p>Only club members can open these settings.</p>
      ) : (
        <>
          {isAdmin && (
            <>
              <LeagueDetails league={league} onSaved={reload} />
              <DivisionSettings
                league={league}
                locked={league.divisions.some((d) => !!stageEvent(league, events, d.id))}
                onPlacePlayers={() =>
                  onNavigate({ t: "league", id: league.id, tab: "people" })
                }
                onChanged={reload}
              />
            </>
          )}
          <LeaveOrDelete league={league} onGone={() => onNavigate({ t: "myLeagues" })} />
        </>
      )}
    </div>
  );
}

type Details = Required<
  Pick<LeaguePatch, "name" | "description" | "notes" | "photoUrl" | "visibility" | "place">
>;
const detailsOf = (l: League): Details => ({
  name: l.name,
  description: l.description ?? "",
  notes: l.notes ?? "",
  photoUrl: l.photoUrl,
  place: l.place ?? "",
  visibility: l.visibility,
});

function LeagueDetails({ league, onSaved }: { league: League; onSaved: () => void }) {
  const [saved, setSaved] = useState(() => detailsOf(league));
  const [form, setForm] = useState(saved);
  const [busy, setBusy] = useState<"photo" | "save" | null>(null);
  const [status, setStatus] = useState<{ ok: boolean; text: string } | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  // Hanya yang diubah yang dikirim: ubahan admin lain tidak ikut tertimpa.
  const patch = Object.fromEntries(
    Object.entries(form).filter(([k, v]) => v !== saved[k as keyof Details])
  ) as LeaguePatch;
  const dirty = Object.keys(patch).length > 0;
  const set = (p: Partial<Details>) => {
    setForm((cur) => ({ ...cur, ...p }));
    setStatus(null);
  };

  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    const release = addLeaveGuard(() =>
      confirmDialog("Your changes to the club details are not saved.", {
        title: "Leave without saving?",
        confirmText: "Leave anyway",
        cancelText: "Stay",
        tone: "danger",
      })
    );
    return () => {
      window.removeEventListener("beforeunload", warn);
      release();
    };
  }, [dirty]);

  async function pickPhoto(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0];
    e.target.value = ""; // foto yang sama boleh dipilih lagi setelah gagal
    if (!f) return;
    setBusy("photo");
    try {
      set({ photoUrl: await uploadImage(f, "league-photos", 800) });
    } catch (err) {
      setStatus({ ok: false, text: "Couldn't upload the photo: " + errMsg(err) });
    }
    setBusy(null);
  }

  async function save() {
    setBusy("save");
    const sent = form;
    try {
      await updateLeague(league.id, patch);
      setSaved(sent);
      setStatus({ ok: true, text: "Saved." });
      onSaved();
    } catch (e) {
      setStatus({ ok: false, text: "Couldn't save: " + errMsg(e) });
    }
    setBusy(null);
  }

  return (
    <Card title="Club details">
      <Field label="Club name">
        <input
          value={form.name}
          onChange={(e) => set({ name: e.target.value })}
          aria-label="Club name"
          className="input w-full"
        />
      </Field>
      <Field label="Photo (optional)">
        <div className="flex flex-wrap items-center gap-3">
          {form.photoUrl && (
            <img src={form.photoUrl} alt="" className="h-14 w-14 rounded-xl object-cover" />
          )}
          <button
            type="button"
            disabled={!!busy}
            onClick={() => fileRef.current?.click()}
            className={outlineBtn}
          >
            {busy === "photo"
              ? "Uploading…"
              : form.photoUrl
                ? "Change photo"
                : "Upload photo"}
          </button>
          {form.photoUrl && (
            <button
              type="button"
              disabled={!!busy}
              onClick={() => set({ photoUrl: null })}
              className={outlineBtn}
            >
              Remove photo
            </button>
          )}
        </div>
        <input
          ref={fileRef}
          type="file"
          accept="image/*"
          onChange={(e) => void pickPhoto(e)}
          className="hidden"
        />
      </Field>
      <Field label="Home court (optional)">
        <input
          value={form.place ?? ""}
          onChange={(e) => set({ place: e.target.value })}
          aria-label="Home court"
          placeholder="Where you usually play"
          maxLength={120}
          className="input w-full"
        />
      </Field>
      <Field label="Description (optional)">
        <textarea
          value={form.description ?? ""}
          onChange={(e) => set({ description: e.target.value })}
          aria-label="Description"
          rows={2}
          className="input w-full resize-y"
        />
      </Field>
      <Field label="Notes (optional)">
        <RichText
          value={form.notes ?? ""}
          onChange={(notes) => set({ notes })}
          placeholder="Rules, schedule, extra info…"
        />
      </Field>
      <Field label="Visibility">
        <Toggle
          value={form.visibility === "private"}
          onChange={(v) => set({ visibility: v ? "private" : "public" })}
          onLabel="Private"
          offLabel="Public"
        />
        <p className="mt-1 text-sm text-on-surface-variant">
          {form.visibility === "private"
            ? "People join with your invite link."
            : "Shows up in Explore. People can ask to join and you approve them."}
        </p>
      </Field>
      <div className="flex flex-wrap items-center gap-3">
        <button
          onClick={() => void save()}
          disabled={!!busy || !dirty || !form.name.trim()}
          className={primaryBtn}
        >
          {busy === "save" ? "Saving…" : "Save details"}
        </button>
        <p
          role={status?.ok === false ? "alert" : "status"}
          className={`text-sm ${status?.ok === false ? "text-error" : "text-on-surface-variant"}`}
        >
          {status?.text ?? (dirty ? "Not saved yet." : "")}
        </p>
      </div>
    </Card>
  );
}

function LeaveOrDelete({ league, onGone }: { league: League; onGone: () => void }) {
  const owner = league.myRole === "owner";
  const label = owner ? "Delete club" : "Leave club";

  async function run() {
    const ok = await confirmDialog(
      owner
        ? `Delete "${league.name}"? Its sessions stay as standalone sessions.`
        : `Leave "${league.name}"? ${
            league.visibility === "private"
              ? "You need an invite link to come back."
              : "An admin has to approve you if you want to come back."
          }`,
      { title: label, confirmText: owner ? "Delete" : "Leave", tone: "danger" }
    );
    if (!ok) return;
    try {
      await (owner ? deleteLeague(league.id) : leaveLeague(league.id));
    } catch (e) {
      void alertDialog(`Couldn't ${label.toLowerCase()}: ${errMsg(e)}`, {
        title: "Failed",
        tone: "danger",
      });
      return;
    }
    clearLeaveGuards();
    onGone();
  }

  return (
    <Card title={label}>
      <p className="mb-3 text-sm text-on-surface-variant">
        {owner
          ? "Sessions are kept, but divisions, ranking and members are gone for good."
          : "Your past results stay in the club."}
      </p>
      <button onClick={() => void run()} className={`${outlineBtn} !text-error`}>
        {label}
      </button>
    </Card>
  );
}
