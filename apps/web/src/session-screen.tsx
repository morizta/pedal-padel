/** Layar satu sesi: ronde, skor, klasemen, dan statusnya. */
import { useEffect, useRef, useState, type ReactNode } from "react";
import type { Match, Round } from "@pedal/engine";
import { useAuth } from "./auth";
import { playerLink } from "./standings-table";
import { createAutosave, saveBeforeLeaving, type SaveStatus } from "./autosave";
import { PlanScreen } from "./plan-screen";
import { addLeaveGuard, type View } from "./routes";
import {
  avatarsOf,
  gendersForPlayers,
  getEvent,
  getLeague,
  isConflict,
  leagueMoves,
  myPlayerId,
  replacePlayerInSession,
  saveSession,
  sessionState,
  updateEvent,
  uploadImage,
  type DbEvent,
  type League,
  type LeagueMove,
} from "./db";
import { alertDialog, confirmDialog } from "./dialog";
import {
  ackScores,
  carryOver,
  enterScore,
  firstOpenRound,
  roundDone,
  scoreProblem,
  unscoredCount,
  type PartialScore,
  viewScores,
  type Score,
  type ScoreDraft,
} from "./scores";
import {
  isMixFormat,
  isScheduledFormat,
  isTeamFormat,
  scoreSpec,
  useSession,
  type ScoringConfig,
  type Session,
  type SessionConfig,
} from "./session";
import { ShareButton } from "./share";
import { sessionCards } from "./share-data";
import { expectedMoves } from "./league-view";
import { MatchdayMoves, SessionPodium } from "./session-podium";
import {
  myResult,
  sessionResult,
  type RankMode,
  type SortBy,
} from "./session-result";
import {
  Card,
  DateTimePicker,
  errMsg,
  Field,
  FORMAT_LABEL,
  Legend,
  Modal,
  NotesHtml,
  primaryBtn,
  RichText,
  StatusBadge,
  eventStatus,
} from "./ui";
import { ReplacePlayer, type Swap } from "./replace-player";
import { resultText, subsOf } from "./replace";
import { inOrder, watchSession } from "./live";
import { useAsync } from "./useAsync";

/** Kepala navy sudah ada saat memuat, supaya kartu sesi punya tujuan membesar. */
const LoadingSession = () => (
  <div role="status" aria-label="Loading session" className="space-y-5">
    <div className="vt-session h-36 rounded-3xl bg-navy" />
    <div className="h-64 animate-pulse rounded-2xl bg-surface-container" />
  </div>
);

export function SessionScreen({
  eventId,
  invite,
  onExit,
  onNavigate,
  onOpenPlayer,
}: {
  eventId: string;
  invite?: boolean;
  onExit: (ev: DbEvent | undefined) => void;
  onNavigate: (v: View) => void;
  onOpenPlayer: (id: string) => void;
}) {
  // Gender dimuat BERSAMA sesinya: jadwal Mix disusun saat layar pertama tampil.
  const carry = useRef<Unsaved | null>(null);
  // Hanya setelah Finish tersimpan: podium naik sekali.
  const justFinished = useRef(false);
  const eventQ = useAsync(async () => {
    const ev = await getEvent(eventId);
    const byId =
      ev && isMixFormat(ev.format) ? await gendersForPlayers(ev.playerIds) : {};
    const unsaved = carry.current;
    carry.current = null; // hanya setelah semua berhasil dimuat
    if (!unsaved || !ev) return { ev, byId };
    const open = ev.status !== "finished" && !ev.locked;
    const { dirty, lost } = carryOver(
      unsaved.dirty,
      unsaved.rounds,
      open ? ev.rounds : []
    );
    void alertDialog(
      (open
        ? "The schedule was changed on another device."
        : "This session was finished on another device.") +
        (lost.length
          ? ` Not saved: ${lost.join("; ")}.${open ? " Check the new schedule and enter them again." : ""}`
          : " Your scores were kept."),
      { title: "Session reloaded" }
    );
    return { ev, byId, dirty };
  }, [eventId]);
  const ev = eventQ.data?.ev;
  // Rencana tidak pernah sampai ke SessionInner: di sana jadwal langsung dibuat.
  // Penyegarannya berjalan di belakang layar, jadi tanpa layar memuat.
  if (ev && (ev.status === "planned" || ev.status === "cancelled"))
    return (
      <PlanScreen
        event={ev}
        invite={invite}
        loadError={eventQ.error}
        onReload={eventQ.reload}
        onExit={() => onExit(ev)}
        onNavigate={onNavigate}
      />
    );
  if (eventQ.loading)
    return <LoadingSession />;
  if (eventQ.error)
    return (
      <div role="alert" className="space-y-3">
        <p className="text-error">Couldn't load this session. {eventQ.error}</p>
        <button
          onClick={eventQ.reload}
          className="min-h-11 rounded-xl border border-outline-variant px-4 font-semibold"
        >
          Try again
        </button>
      </div>
    );
  if (!ev) return <p>Session not found.</p>;

  // Sesi memakai NAMA sebagai identitas pemain.
  const genders: Record<string, "male" | "female"> = {};
  ev.playerIds.forEach((id, i) => {
    const g = eventQ.data!.byId[id];
    const name = ev.players[i];
    if (g && name) genders[name] = g;
  });
  const count = (g: "male" | "female") =>
    Object.values(genders).filter((x) => x === g).length;
  if (
    isMixFormat(ev.format) &&
    ev.rounds.length === 0 &&
    Math.min(count("male"), count("female")) < 2
  )
    return (
      <div className="space-y-3">
        <button
          onClick={() => onExit(ev)}
          className="min-h-11 text-sm font-semibold text-primary"
        >
          Back
        </button>
        <p role="alert" className="rounded-xl bg-surface-container-low p-4 text-sm">
          This mixed session can't start yet: at least 2 men and 2 women need
          their gender set.
        </p>
      </div>
    );
  return (
    <SessionInner
      event={ev}
      genders={genders}
      onExit={onExit}
      onNavigate={onNavigate}
      onOpenPlayer={onOpenPlayer}
      dirty={eventQ.data?.dirty}
      justFinished={justFinished}
      onReload={(unsaved) => {
        if (unsaved) carry.current = unsaved;
        eventQ.reload();
      }}
    />
  );
}

/** Skor yang ditolak server karena jadwalnya berubah, beserta jadwal lamanya. */
interface Unsaved {
  dirty: ScoreDraft["dirty"];
  rounds: Round[];
}

function SessionInner({
  event,
  genders,
  onExit,
  onNavigate,
  onOpenPlayer,
  dirty,
  justFinished,
  onReload,
}: {
  event: DbEvent;
  genders: Record<string, "male" | "female">;
  onExit: (ev: DbEvent | undefined) => void;
  onNavigate: (v: View) => void;
  onOpenPlayer: (id: string) => void;
  dirty?: ScoreDraft["dirty"];
  justFinished: { current: boolean };
  onReload: (unsaved?: Unsaved) => void;
}) {
  const config: SessionConfig = {
    name: event.name,
    format: event.format,
    courts: event.courts,
    scoring: event.scoring,
    randomizeStart: event.randomizeStart,
    targetRounds: event.targetRounds,
  };
  const restore =
    event.rounds.length > 0
      ? { rounds: event.rounds, scores: event.scores, teams: event.teams, dirty }
      : undefined;
  // Mobile: tampilkan satu panel (Rounds / Leaderboard); desktop dua kolom.
  const [mobileTab, setMobileTab] = useState<"rounds" | "leaderboard">("rounds");

  const { user } = useAuth();
  // Pembuat turnamen ATAU admin/owner liga boleh acak, ubah jadwal & skor.
  // Peserta/tamu hanya bisa melihat. (RLS Supabase juga menegakkan ini.)
  const leagueQ = useAsync(
    () =>
      event.leagueId ? getLeague(event.leagueId) : Promise.resolve(undefined),
    [event.leagueId, user?.id]
  );
  const isLeagueAdmin =
    leagueQ.data?.myRole === "owner" || leagueQ.data?.myRole === "admin";
  // canManage = boleh kelola (owner/admin) → tombol finish/reopen tetap muncul.
  // canEdit = boleh ubah skor/jadwal → HANYA bila belum finished (kunci hasil).
  const canManage = !!user && (user.id === event.ownerId || isLeagueAdmin);
  const canEdit = canManage && event.status !== "finished" && !event.locked;

  const session = useSession(
    {
      config,
      players: event.players,
      restore,
      initialTeams: event.teams,
      genders,
      subs: subsOf(event),
    },
    () => onExit(event)
  );

  const finished = event.status === "finished";
  const [rise] = useState(finished && justFinished.current);
  useEffect(() => {
    justFinished.current = false;
  }, [justFinished]);

  const [editing, setEditing] = useState(false);
  const [replacing, setReplacing] = useState(false);
  const [save, setSave] = useState<{ status: SaveStatus; error?: unknown }>({
    status: "saved",
  });
  // Simpanan membaca keadaan TERBARU saat berjalan, bukan saat dijadwalkan.
  const latest = useRef(session);
  latest.current = session;
  const server = useRef({ version: event.roundsVersion, rounds: event.rounds });
  const conflicted = useRef(false);
  const left = useRef(false);

  const [autosave] = useState(() =>
    createAutosave<void>(
      async () => {
        const { draft, rounds, teams } = latest.current;
        const schedule =
          rounds !== server.current.rounds ? { rounds, teams } : undefined;
        if (conflicted.current || (!schedule && !Object.keys(draft.dirty).length))
          return;
        try {
          const saved = await saveSession(
            event.id,
            server.current.version,
            draft.dirty,
            schedule
          );
          server.current = { version: saved.version, rounds };
          latest.current = {
            ...latest.current,
            draft: ackScores(latest.current.draft, draft.dirty, saved.scores),
          };
          session.ackScores(draft.dirty, saved.scores);
        } catch (e) {
          if (!isConflict(e)) throw e;
          // Mengulang tidak akan berhasil: tampilkan keadaan server.
          conflicted.current = true;
          if (left.current) {
            const { lost } = carryOver(draft.dirty, rounds, []);
            void alertDialog(
              `"${event.name}" changed on another device. Not saved: ${lost.join("; ") || "your last change"}.`,
              { title: "Scores not saved", tone: "danger" }
            );
          } else onReload({ dirty: latest.current.draft.dirty, rounds });
        }
      },
      (status, error) => setSave({ status, error })
    )
  );

  const [startRefresh] = useState(inOrder);
  /** Ambil skor pencatat lain. false = sesi berubah dan sedang dimuat ulang. */
  async function refresh(): Promise<boolean> {
    if (autosave.unsaved()) return true; // simpanan sendiri membawa yang terbaru
    const before = server.current;
    const usable = startRefresh();
    const now = await sessionState(event.id);
    if (conflicted.current) return false; // permintaan lain sudah memuat ulang
    if (left.current || !usable()) return true;
    // Ada simpanan sejak permintaan ini: jawabannya sudah basi.
    if (!now || autosave.unsaved() || server.current !== before) return true;
    if (now.version !== before.version || now.status !== event.status) {
      conflicted.current = true;
      onReload();
      return false;
    }
    latest.current = {
      ...latest.current,
      draft: ackScores(latest.current.draft, {}, now.scores),
    };
    session.ackScores({}, now.scores);
    return true;
  }

  useEffect(() => {
    if (event.status === "finished") return;
    return watchSession(event.id, () => {
      if (!left.current) void refresh().catch(() => {}); // gagal sesaat: dicoba lagi berikutnya
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [event.id, event.status]);

  // Hanya perubahan yang ditulis: membuka sesi tidak menyimpan apa pun.
  useEffect(() => {
    if (
      canEdit &&
      (session.rounds !== server.current.rounds ||
        Object.keys(session.draft.dirty).length)
    )
      autosave.push();
  }, [autosave, session.rounds, session.draft, canEdit]);

  // Pindah layar, aplikasi disembunyikan, atau koneksi pulih → simpan segera.
  useEffect(() => {
    left.current = false;
    const flush = () => void autosave.flush();
    const warn = (e: BeforeUnloadEvent) => {
      if (autosave.unsaved()) e.preventDefault();
    };
    document.addEventListener("visibilitychange", flush);
    window.addEventListener("online", flush);
    window.addEventListener("beforeunload", warn);
    // Berlaku untuk tombol Back di layar, menu bawah, dan Back browser.
    const release = addLeaveGuard(
      async () =>
        (await saveBeforeLeaving(autosave, (reason) =>
          confirmDialog(
            reason === "slow"
              ? "The connection is slow and your latest scores are still being saved. If you leave now, we keep trying and tell you if it fails."
              : "Your latest scores are not saved. If you leave now, they will be lost.",
            {
              title: reason === "slow" ? "Still saving" : "Scores not saved",
              confirmText: "Leave anyway",
              cancelText: "Stay",
              tone: "danger",
            }
          )
        )) && !conflicted.current // sedang dimuat ulang + pesannya
    );
    return () => {
      release();
      document.removeEventListener("visibilitychange", flush);
      window.removeEventListener("online", flush);
      window.removeEventListener("beforeunload", warn);
      left.current = true;
      void autosave.flush().then((ok) => {
        if (!ok)
          void alertDialog(
            `The latest scores in "${event.name}" were not saved. Open the session and enter them again.`,
            { title: "Scores not saved", tone: "danger" }
          );
      });
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autosave]);

  async function finish() {
    try {
      if (!(await autosave.flush()))
        throw new Error("Your latest scores are not saved yet. Try again.");
      if (conflicted.current || !(await refresh())) return;
    } catch (e) {
      void alertDialog(errMsg(e), { title: "Failed", tone: "danger" });
      return;
    }
    const { rounds, draft } = latest.current;
    const total = rounds.reduce((n, r) => n + r.matches.length, 0);
    const open = unscoredCount(rounds, viewScores(draft));
    if (event.stage !== null && open === total) {
      void alertDialog("Enter at least one score first.", {
        title: "Can't finish yet",
      });
      return;
    }
    if (
      await confirmDialog(
        open
          ? `${open} of ${total} matches have no score. They won't count.`
          : "Every match has a score.",
        {
          title: "Finish this session?",
          confirmText: "Finish",
          cancelText: "Keep playing",
        }
      )
    )
      await patchStatus({ status: "finished" });
  }

  /** Ubah status sesi; skor terakhir harus sudah tersimpan lebih dulu. */
  async function patchStatus(patch: Parameters<typeof updateEvent>[1]) {
    try {
      if (!(await autosave.flush()))
        throw new Error("Your latest scores are not saved yet. Try again.");
      if (conflicted.current) return;
      await updateEvent(event.id, patch);
    } catch (e) {
      void alertDialog(errMsg(e), { title: "Failed", tone: "danger" });
      return;
    }
    justFinished.current = patch.status === "finished";
    onReload();
  }

  async function replacePlayer(leaving: Swap, coming: Swap) {
    if (!(await autosave.flush()))
      throw new Error("Your latest scores are not saved yet. Try again.");
    if (conflicted.current) return; // sedang dimuat ulang + pesannya
    try {
      const { changed } = await replacePlayerInSession(
        event.id,
        server.current.version,
        leaving.id,
        coming.id
      );
      conflicted.current = true; // versi lama: jangan menyimpan lagi sebelum dimuat ulang
      void alertDialog(
        resultText(latest.current.rounds, changed, leaving.name, coming.name),
        { title: "Player replaced" }
      );
    } catch (e) {
      if (!isConflict(e)) throw e;
      conflicted.current = true;
      void alertDialog(
        "This session changed on another device. Check it, then choose the players again.",
        { title: "Player not replaced" }
      );
    }
    onReload();
  }

  // Tim tetap tidak bisa diganti; sesi lama bisa belum punya ID pemain.
  const canReplace =
    canEdit &&
    !isTeamFormat(event.format) &&
    event.playerIds.length === event.players.length &&
    event.playerIds.every(Boolean) &&
    (!event.leagueId || !!leagueQ.data);

  // Jadwal dibuat perangkat pengelola; penonton jangan melihat acakan sendiri.
  const notReady = !canEdit && event.rounds.length === 0;
  if (notReady && leagueQ.loading)
    return <LoadingSession />;

  return (
    <div className="space-y-5">
      <MetaBar
        session={session}
        event={event}
        onBack={() => onExit(event)}
        onPatch={patchStatus}
        onEdit={() => setEditing(true)}
        onReplace={canReplace ? () => setReplacing(true) : undefined}
        onBoard={
          eventStatus(event) === "live" ? () => onNavigate({ t: "board", id: event.id }) : undefined
        }
        onFinish={() => void finish()}
        canEdit={canManage && !event.locked}
      />
      {replacing && (
        <ReplacePlayer
          event={event}
          league={leagueQ.data}
          session={session}
          genders={genders}
          onPeopleChanged={leagueQ.reload}
          onClose={() => setReplacing(false)}
          onSubmit={replacePlayer}
        />
      )}
      {editing && (
        <EditDetails
          event={event}
          canMoveStart={session.results.length === 0}
          onClose={() => setEditing(false)}
          onSubmit={async (patch) => {
            if (!(await autosave.flush()))
              throw new Error("Your latest scores are not saved yet. Try again.");
            await updateEvent(event.id, patch);
            onReload();
          }}
        />
      )}
      {finished && (
        <SessionResult event={event} session={session} league={leagueQ.data} rise={rise} />
      )}
      {(event.description || event.notes || event.photoUrl) && (
        <Card title="About this session">
          {event.photoUrl && (
            <img
              src={event.photoUrl}
              alt=""
              className="mb-3 h-40 w-full rounded-xl object-cover"
            />
          )}
          {event.description && (
            <p className="text-sm text-on-surface-variant">
              {event.description}
            </p>
          )}
          {event.notes && (
            <div className={event.description ? "mt-2" : ""}>
              <NotesHtml html={event.notes} />
            </div>
          )}
        </Card>
      )}
      {finished && (
        <div className="flex items-center gap-2 rounded-xl border border-outline-variant/50 bg-surface-container-low px-4 py-3 text-sm text-on-surface-variant">
          <span className="material-symbols-outlined text-[20px]">lock</span>
          {event.locked
            ? "Matchday confirmed — results are locked."
            : "Session finished. Results are locked."}
          {canManage && !event.locked && " Reopen it to edit again."}
        </div>
      )}
      {canEdit && save.status === "error" && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-error-container px-4 py-3 text-sm text-on-error-container"
        >
          <span className="min-w-0 flex-1">
            <b>Scores not saved.</b> Keep this page open and try again. (
            {errMsg(save.error)})
          </span>
          <button
            onClick={() => void autosave.flush()}
            className="min-h-11 rounded-xl border border-on-error-container/40 px-4 font-semibold"
          >
            Try again
          </button>
        </div>
      )}
      {notReady ? (
        <p className="rounded-xl bg-surface-container-low px-4 py-6 text-center text-sm text-on-surface-variant">
          Schedule not ready yet. It appears once an organizer opens this
          session.
        </p>
      ) : (
        <>
      {/* Desktop: Leaderboard kiri + Match Rounds kanan. Mobile: satu panel. */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[26rem_1fr]">
        <div className={finished || mobileTab === "leaderboard" ? "" : "hidden lg:block"}>
          <Leaderboard
            session={session}
            sortBy={event.standingsSort}
            rankMode={event.tiebreak}
            compensate={event.compensate}
            onOpen={(name) => {
              const id = event.playerIds[event.players.indexOf(name)];
              return id ? () => onOpenPlayer(id) : undefined;
            }}
            action={
              // Setelah selesai tombolnya ada di hasil paling atas.
              !finished && (
                <ShareButton
                  cards={sessionCards({
                    event,
                    club: leagueQ.data?.name ?? null,
                    rows: sessionResult(session, {
                      sortBy: event.standingsSort,
                      rankMode: event.tiebreak,
                      compensate: event.compensate,
                    }),
                    me: null,
                    avatars: {},
                  })}
                  url={`/session/${event.id}`}
                  photo={event.photoUrl}
                />
              )
            }
          />
        </div>
        <div className={finished || mobileTab === "rounds" ? "" : "hidden lg:block"}>
          <RoundsPanel
            session={session}
            canEdit={canEdit}
            onFinish={canManage && !event.locked ? () => void finish() : undefined}
          />
          {canEdit && save.status !== "error" && (
            <p role="status" className="mt-2 text-center text-xs text-on-surface-variant">
              {save.status === "saving" ? "Saving…" : "All scores saved"}
            </p>
          )}
        </div>
      </div>

      {/* Mobile: tab bar mengambang (di atas nav global) untuk ganti panel. */}
      {!finished && (
      <>
      <div className="fixed inset-x-0 bottom-[calc(5.75rem+env(safe-area-inset-bottom))] z-30 mx-auto flex w-[calc(100%-2rem)] max-w-xs overflow-hidden rounded-full border border-outline-variant bg-surface-container-lowest p-1 text-sm font-semibold shadow-lg lg:hidden">
        {(
          [
            ["rounds", "Rounds", "sports_tennis"],
            ["leaderboard", "Ranking", "leaderboard"],
          ] as const
        ).map(([k, label, icon]) => (
          <button
            key={k}
            onClick={() => setMobileTab(k)}
            className={`flex flex-1 items-center min-h-11 justify-center gap-1.5 rounded-full transition ${
              mobileTab === k
                ? "bg-navy text-white"
                : "text-on-surface-variant"
            }`}
            aria-pressed={mobileTab === k}
          >
            <span aria-hidden className="material-symbols-outlined text-[18px]">{icon}</span>
            {label}
          </button>
        ))}
      </div>
      {/* Clearance agar konten tak ketutup bar tab mengambang di mobile. */}
      <div className="h-16 lg:hidden" />
      </>
      )}
        </>
      )}
    </div>
  );
}

/** Bagian atas sesi yang sudah selesai. */
function SessionResult({
  event,
  session,
  league,
  rise,
}: {
  event: DbEvent;
  session: Session;
  league: League | undefined;
  rise: boolean;
}) {
  const { user } = useAuth();
  const ids = event.playerIds.filter(Boolean);
  const nameOf = (id: string) => event.players[event.playerIds.indexOf(id)] ?? "";
  const meQ = useAsync(() => (user ? myPlayerId() : Promise.resolve(null)), [user?.id]);
  const facesQ = useAsync(() => avatarsOf(ids), [ids.join()]);
  const movesQ = useAsync(
    () =>
      event.leagueId && event.stage != null && event.locked
        ? leagueMoves(event.leagueId)
        : Promise.resolve([]),
    [event.leagueId, event.stage, event.locked]
  );
  const rows = sessionResult(session, {
    sortBy: event.standingsSort,
    rankMode: event.tiebreak,
    compensate: event.compensate,
  });
  const me = myResult(rows, session.results, meQ.data ? nameOf(meQ.data) : null);
  const avatars: Record<string, string> = {};
  for (const [id, url] of Object.entries(facesQ.data ?? {})) avatars[nameOf(id)] = url;
  return (
    <>
      <SessionPodium
        rows={rows}
        me={me}
        avatars={avatars}
        rise={rise}
        action={
          <ShareButton
            cards={sessionCards({ event, club: league?.name ?? null, rows, me, avatars })}
            url={`/session/${event.id}`}
            photo={event.photoUrl}
            className={primaryBtn}
          />
        }
      />
      {event.locked ? (
        <MatchdayMoves
          final
          {...confirmedMoves(movesQ.data ?? [], event)}
        />
      ) : (
        league && event.divisionId && event.stage != null && (
          <MatchdayMoves final={false} {...expectedMoves(league, event, nameOf)} />
        )
      )}
    </>
  );
}

function confirmedMoves(moves: readonly LeagueMove[], event: DbEvent) {
  const who = (d: LeagueMove["direction"]) =>
    moves
      .filter((m) => m.stage === event.stage && m.fromId === event.divisionId && m.direction === d)
      .map((m) => m.playerName);
  return { up: who("up"), down: who("down") };
}

/** Nama, jadwal, foto, dan catatan; format & aturan skor tidak bisa diubah. */
function EditDetails({
  event,
  canMoveStart,
  onClose,
  onSubmit,
}: {
  event: DbEvent;
  canMoveStart: boolean;
  onClose: () => void;
  onSubmit: (patch: Parameters<typeof updateEvent>[1]) => Promise<void>;
}) {
  const [name, setName] = useState(event.name);
  const [description, setDescription] = useState(event.description ?? "");
  const [notes, setNotes] = useState(event.notes ?? "");
  const [photo, setPhoto] = useState(event.photoUrl);
  const [start, setStart] = useState(
    event.startAt ? localDateTime(event.startAt) : ""
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit() {
    setBusy(true);
    setError(null);
    try {
      await onSubmit({
        name,
        description,
        notes,
        photoUrl: photo,
        ...(canMoveStart
          ? { startAt: start ? new Date(start).getTime() : null }
          : {}),
      });
    } catch (e) {
      setError(errMsg(e));
      setBusy(false);
    }
  }

  return (
    <Modal
      title="Edit details"
      subtitle="Format, courts and scoring stay as they are."
      onClose={onClose}
    >
      <Field label="Session name">
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          className="input"
        />
      </Field>
      {canMoveStart && (
        <Field label="Start">
          <DateTimePicker value={start} onChange={setStart} />
          {start && (
            <button
              type="button"
              onClick={() => setStart("")}
              className="min-h-11 text-sm font-semibold text-primary"
            >
              Remove start date
            </button>
          )}
        </Field>
      )}
      <Field label="Photo (optional)">
        {photo && (
          <img
            src={photo}
            alt=""
            className="mb-2 h-32 w-full rounded-xl object-cover"
          />
        )}
        <input
          type="file"
          accept="image/*"
          aria-label="Choose a photo"
          className="block w-full text-sm file:mr-3 file:min-h-11 file:rounded-xl file:border file:border-solid file:border-outline-variant file:bg-transparent file:px-4 file:font-semibold"
          onChange={async (e) => {
            const f = e.target.files?.[0];
            if (!f) return;
            try {
              setPhoto(await uploadImage(f, "event-photos", 800));
            } catch {
              setError("Failed to read image. Try another photo.");
            }
          }}
        />
        {photo && (
          <button
            type="button"
            onClick={() => setPhoto(null)}
            className="min-h-11 text-sm font-semibold text-error"
          >
            Remove photo
          </button>
        )}
      </Field>
      <Field label="Description (optional)">
        <input
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          className="input"
        />
      </Field>
      <Field label="Notes (optional)">
        <RichText value={notes} onChange={setNotes} />
      </Field>
      {error && (
        <p role="alert" className="text-sm text-error">
          {error}
        </p>
      )}
      <button
        onClick={() => void submit()}
        disabled={busy || !name.trim()}
        className={`${primaryBtn} min-h-12 w-full`}
      >
        {busy ? "Saving…" : "Save details"}
      </button>
    </Modal>
  );
}

/** ms → "YYYY-MM-DDTHH:MM" waktu setempat (format DateTimePicker). */
function localDateTime(ms: number): string {
  const d = new Date(ms);
  return new Date(ms - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
}

function MetaBar({
  session,
  event,
  onBack,
  onPatch,
  onEdit,
  onReplace,
  onBoard,
  onFinish,
  canEdit,
}: {
  session: Session;
  event: DbEvent;
  onBack: () => void;
  onPatch: (patch: Parameters<typeof updateEvent>[1]) => Promise<void>;
  onEdit: () => void;
  onReplace?: () => void;
  onBoard?: () => void;
  onFinish: () => void;
  canEdit: boolean;
}) {
  const { config, rounds } = session;
  const items = [
    FORMAT_LABEL[config.format],
    scoreSpec(config.scoring).label,
    `${session.active.length} players`,
    `${rounds.length} round${rounds.length === 1 ? "" : "s"}`,
    `${config.courts} court${config.courts === 1 ? "" : "s"}`,
  ];
  const upcoming =
    canEdit && event.status !== "finished" && !!event.startAt && event.startAt > Date.now();
  // Ikon, tulisan pendek, nama lengkap. Tombol lime ada di dekat skor, bukan di sini.
  const actions = [
    ["edit", "Edit", "Edit details", canEdit && onEdit],
    ["swap_horiz", "Replace", "Replace a player", canEdit && onReplace],
    ["scoreboard", "Scoreboard", "Scoreboard", onBoard],
    ["check_circle", "Finish", "Finish session", canEdit && !upcoming && event.status !== "finished" && onFinish],
    ["restart_alt", "Reopen", "Reopen session", canEdit && event.status === "finished" && (() => void onPatch({ status: "live" }))],
  ] as const;
  return (
    <section className="vt-session relative overflow-hidden rounded-3xl bg-navy px-5 pb-3 pt-3 text-white">
      <div className="pointer-events-none absolute -right-12 -top-12 h-44 w-44 rounded-full bg-primary-fixed/10 blur-3xl" />
      <div className="relative">
        <div className="min-w-0">
          <button
            onClick={onBack}
            className="-ml-1 flex min-h-11 items-center gap-1 px-1 text-sm font-semibold text-white/75 transition hover:text-primary-fixed"
          >
            <span className="material-symbols-outlined text-[16px]">
              arrow_back
            </span>
            Back
          </button>
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <h2 className="min-w-0 break-words font-display text-2xl font-extrabold leading-tight">
              {config.name}
            </h2>
            <StatusBadge event={event} />
          </div>
          <p className="mt-1 text-sm text-white/75">
            {items.map((it, i) => (
              <span key={i} className="inline-block whitespace-pre">
                {i < items.length - 1 ? `${it} · ` : it}
              </span>
            ))}
          </p>
        </div>
        {actions.some(([, , , run]) => run) && (
          <div className="-mx-2 mt-3 flex justify-around gap-1 border-t border-white/15 pt-2 md:mx-0 md:justify-start md:gap-6">
            {actions.map(
              ([icon, label, full, run]) =>
                run && (
                  <button
                    key={label}
                    onClick={run}
                    aria-label={full}
                    className="flex min-h-14 min-w-14 flex-col items-center justify-center gap-0.5 rounded-xl px-1 text-xs font-semibold text-white/80 transition hover:bg-white/10 hover:text-white"
                  >
                    <span className="material-symbols-outlined text-[22px]" aria-hidden>
                      {icon}
                    </span>
                    {label}
                  </button>
                )
            )}
          </div>
        )}
        {upcoming && (
          // Terjadwal: boleh dimulai lebih awal (otomatis "Live" begitu waktunya lewat).
          <button
            onClick={() => void onPatch({ startAt: null })}
            className={`${primaryBtn} mt-2 min-h-12 w-full md:w-auto md:px-10`}
          >
            Start now
          </button>
        )}
      </div>
    </section>
  );
}

function RoundsPanel({
  session,
  canEdit,
  onFinish,
}: {
  session: Session;
  canEdit: boolean;
  onFinish?: () => void;
}) {
  const { rounds, scores, config } = session;
  // Shuffle hanya boleh sebelum ada skor (acak ulang merusak hasil tercatat).
  const noScores = session.results.length === 0;
  const [picked, setActive] = useState(() => firstOpenRound(rounds, scores));
  const active = Math.min(picked, rounds.length - 1); // ronde bisa baru dihapus
  const [picking, setPicking] = useState<{
    court: number;
    side: "a" | "b";
  } | null>(null);

  // Ronde ditambah/dihapus → ke ronde terakhir (bukan saat pertama dibuka).
  const count = useRef(rounds.length);
  useEffect(() => {
    if (count.current === rounds.length) return;
    count.current = rounds.length;
    setActive(rounds.length - 1);
  }, [rounds.length]);

  const round = rounds[active];
  const isLast = active === rounds.length - 1;
  // Format dinamis dibuat per ronde: targetnya hanya penanda, bukan batas.
  const target = isScheduledFormat(config.format) ? null : config.targetRounds;
  const targetDone =
    target !== null && rounds.length === target && session.lastRoundComplete;
  const allScored = unscoredCount(rounds, scores) === 0;
  // Langkah berikutnya, satu saja yang lime: isi skor → ronde baru → selesai.
  const done = allScored && (isScheduledFormat(config.format) || target === null || rounds.length >= target);
  const nextUp = !done && session.lastRoundComplete && !isScheduledFormat(config.format);
  const pickMatch = picking
    ? round?.matches.find((m) => m.court === picking.court)
    : undefined;

  return (
    <Card title={`Round ${active + 1} of ${Math.max(rounds.length, target ?? 0)}`}>
      <div className="mb-4 flex flex-wrap gap-1.5">
        {rounds.map((r, i) => {
          const done = roundDone(r, scores);
          return (
            <button
              key={r.index}
              onClick={() => setActive(i)}
              aria-label={`Round ${i + 1}${done ? ", done" : ""}`}
              aria-current={i === active}
              className={`flex h-11 min-w-11 items-center justify-center gap-0.5 rounded-lg px-2 font-data-mono text-sm font-bold transition ${
                i === active
                  ? "bg-navy text-white"
                  : "bg-surface-container text-on-surface-variant hover:bg-surface-container-high"
              }`}
            >
              {i + 1}
              {done && (
                <span className="material-symbols-outlined text-[16px]" aria-hidden>
                  check
                </span>
              )}
            </button>
          );
        })}
      </div>

      {round && (
        <div className="space-y-3">
          {round.resting.length > 0 && (
            <p className="rounded-lg bg-surface-container-low px-3 py-2 text-sm text-on-surface-variant">
              Resting: {round.resting.join(", ")}
            </p>
          )}
          {round.matches.map((m) => {
            const s = scores[`${round.index}-${m.court}`];
            const played = !!s && s.a + s.b > 0;
            const aWin = played && s!.a > s!.b;
            const bWin = played && s!.b > s!.a;
            const nameCls = (win: boolean, lose: boolean) =>
              `text-sm ${win ? "font-bold text-on-surface" : lose ? "font-medium text-on-surface-variant" : "font-semibold"}`;
            return (
              <div
                key={m.court}
                className="rounded-xl border border-outline-variant/40 bg-surface-container-low px-3 pb-3 pt-2"
              >
                <div className="mb-1 flex min-h-6 items-center justify-between text-xs font-semibold text-on-surface-variant">
                  <span>Court {m.court}</span>
                  {played && (
                    <span className="rounded-full bg-success-container px-2 py-0.5 text-on-success-container">
                      Done
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-1 sm:gap-2">
                  {/* Sisi kiri: klik → pilih skor tim A */}
                  <button
                    onClick={() => setPicking({ court: m.court, side: "a" })}
                    disabled={!canEdit}
                    className="flex min-w-0 flex-1 items-center justify-between gap-1.5 rounded-lg py-1 sm:gap-2 sm:px-1 text-left transition enabled:hover:bg-surface-container-high disabled:cursor-default"
                  >
                    <span className={`min-w-0 flex items-center gap-1 ${nameCls(aWin, bWin)}`}>
                      {aWin && <span aria-hidden className="material-symbols-outlined fill max-sm:!hidden text-[16px]">emoji_events</span>}
                      <span className="min-w-0 break-words">{m.teamA.join(" & ")}</span>
                    </span>
                    <ScoreChip value={s?.a} win={aWin} />
                  </button>
                  <span className="font-display text-outline">:</span>
                  {/* Sisi kanan: klik → pilih skor tim B */}
                  <button
                    onClick={() => setPicking({ court: m.court, side: "b" })}
                    disabled={!canEdit}
                    className="flex min-w-0 flex-1 items-center justify-between gap-1.5 rounded-lg py-1 sm:gap-2 sm:px-1 text-right transition enabled:hover:bg-surface-container-high disabled:cursor-default"
                  >
                    <ScoreChip value={s?.b} win={bWin} />
                    <span
                      className={`min-w-0 flex items-center justify-end gap-1 ${nameCls(bWin, aWin)}`}
                    >
                      <span className="min-w-0 break-words">{m.teamB.join(" & ")}</span>
                      {bWin && <span aria-hidden className="material-symbols-outlined fill max-sm:!hidden text-[16px]">emoji_events</span>}
                    </span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {canEdit && (targetDone || (done && onFinish)) && (
        <div className="mt-4 space-y-3 rounded-xl bg-success-container p-3 text-sm text-on-success-container">
          <p role="status">
            {!targetDone
              ? "Every match has a score."
              : `${target === 1 ? "The planned round is" : `All ${target} planned rounds are`} played.`}{" "}
            Mark the session finished, or play another round.
          </p>
          {onFinish && (
            <button onClick={onFinish} className={`${primaryBtn} min-h-12 w-full`}>
              Finish session
            </button>
          )}
        </div>
      )}
      {canEdit && (
        <div className="mt-4 flex flex-wrap gap-2">
          <button
            onClick={session.addRound}
            disabled={!session.canAddRound}
            className={`min-h-12 flex-1 rounded-xl px-4 text-sm font-semibold transition disabled:cursor-not-allowed disabled:bg-surface-container disabled:text-outline ${
              nextUp
                ? "bg-primary-fixed text-on-primary-fixed hover:bg-primary-fixed-dim"
                : "border border-outline-variant hover:bg-surface-container-low"
            }`}
          >
            {isScheduledFormat(config.format)
              ? "Add 1 round"
              : session.lastRoundComplete
                ? "Next round"
                : "Complete this round's scores first"}
          </button>
          {noScores && (isLast || isScheduledFormat(config.format)) && (
            <button
              onClick={session.reshuffle}
              className="flex min-h-11 items-center justify-center gap-1.5 rounded-xl border border-outline-variant px-4 py-2.5 text-sm font-semibold hover:bg-surface-container-low"
            >
              <span className="material-symbols-outlined text-[18px]" aria-hidden>
                shuffle
              </span>
              Shuffle
            </button>
          )}
          {isLast && session.canRemoveRound && (
            <button
              onClick={session.removeLastRound}
              className="min-h-11 rounded-xl border border-outline-variant px-4 py-2.5 text-sm font-semibold hover:bg-surface-container-low"
            >
              Remove last round
            </button>
          )}
        </div>
      )}

      {round && pickMatch && picking && (
        <ScorePicker
          roundIndex={round.index}
          match={pickMatch}
          initialSide={picking.side}
          scoring={config.scoring}
          current={scores[`${round.index}-${pickMatch.court}`]}
          onPick={(score) =>
            session.setMatchScore(round.index, pickMatch.court, score)
          }
          onClose={() => setPicking(null)}
        />
      )}
    </Card>
  );
}

function ScoreChip({ value, win = false }: { value?: number; win?: boolean }) {
  // Hanya skor yang berubah yang bergerak, bukan semua saat halaman dibuka.
  const first = useRef(value);
  return (
    <span
      key={value}
      className={`${value !== undefined && value !== first.current ? "score-pop" : ""} grid h-11 w-10 shrink-0 sm:w-12 place-items-center rounded-lg font-data-mono text-lg font-bold tabular-nums ${
        win
          ? "bg-primary-fixed text-on-primary-fixed"
          : value === undefined
            ? "border border-outline bg-surface-container-lowest text-on-surface-variant"
            : "bg-navy text-white"
      }`}
    >
      {value ?? "–"}
    </span>
  );
}

function ScorePicker({
  roundIndex,
  match,
  initialSide,
  scoring,
  current,
  onPick,
  onClose,
}: {
  roundIndex: number;
  match: Match;
  initialSide: "a" | "b";
  scoring: ScoringConfig;
  current?: Score;
  onPick: (score: Score | null) => void;
  onClose: () => void;
}) {
  const spec = scoreSpec(scoring);
  const [side, setSide] = useState<"a" | "b">(initialSide);
  // Skor yang belum lengkap hanya hidup di sini; menutup = batal.
  const [value, setValue] = useState<PartialScore>(
    current && current.a + current.b > 0 ? current : {}
  );

  function pick(n: number) {
    const next = enterScore(scoring, value, side, n);
    setValue(next);
    if (scoreProblem(scoring, next)) {
      setSide(side === "a" ? "b" : "a");
      return;
    }
    onPick(next as Score);
    onClose();
  }

  const half = (value.a === undefined) !== (value.b === undefined);

  return (
    <div
      className="sim-fade-in fixed inset-0 z-50 flex items-end justify-center bg-black/50 md:items-center md:p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`Score, round ${roundIndex + 1}, court ${match.court}`}
        className="sim-sheet-in max-h-[90dvh] w-full max-w-lg overflow-y-auto rounded-t-3xl bg-surface-container-lowest p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] shadow-2xl md:rounded-3xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-3 text-sm font-semibold text-on-surface-variant">
          Round {roundIndex + 1} · Court {match.court}
        </div>

        <div className="mb-4 grid grid-cols-2 gap-2">
          <TeamScoreTab
            active={side === "a"}
            label={match.teamA.join(" & ")}
            value={value.a}
            onClick={() => setSide("a")}
          />
          <TeamScoreTab
            active={side === "b"}
            label={match.teamB.join(" & ")}
            value={value.b}
            onClick={() => setSide("b")}
          />
        </div>

        <div
          className="mb-2 text-sm font-semibold text-on-surface-variant"
          aria-live="polite"
        >
          {half ? "Now pick the other team's score" : "Pick score"} ·{" "}
          {spec.label}
        </div>
        <div className="grid grid-cols-6 gap-2">
          {Array.from({ length: spec.max + 1 }, (_, n) => (
            <button
              key={n}
              onClick={() => pick(n)}
              className={`min-h-12 rounded-lg font-data-mono text-base font-bold tabular-nums transition ${
                value[side] === n
                  ? "bg-navy text-white"
                  : "bg-surface-container text-on-surface hover:bg-surface-container-high"
              }`}
            >
              {n}
            </button>
          ))}
        </div>

        <div className="mt-5 flex justify-between">
          <button
            onClick={() => {
              onPick(null);
              onClose();
            }}
            disabled={!current}
            className="min-h-11 rounded-lg px-3 text-sm text-on-surface-variant hover:bg-surface-container-low disabled:cursor-not-allowed disabled:text-outline"
          >
            Clear score
          </button>
          <button
            onClick={onClose}
            className="min-h-11 rounded-lg px-4 text-sm font-semibold text-on-surface-variant hover:bg-surface-container-low"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}

function TeamScoreTab({
  active,
  label,
  value,
  onClick,
}: {
  active: boolean;
  label: string;
  value?: number;
  onClick: () => void;
}) {
  return (
    <button
      onClick={onClick}
      className={`flex items-center justify-between rounded-xl border px-3 py-2.5 text-left transition ${
        active
          ? "border-navy ring-1 ring-navy"
          : "border-outline-variant hover:border-outline"
      }`}
    >
      <span className="line-clamp-2 min-w-0 break-words text-sm font-semibold">{label}</span>
      <span className="ml-2 font-data-mono text-lg font-bold tabular-nums">
        {value ?? "–"}
      </span>
    </button>
  );
}

function Leaderboard({
  session,
  sortBy,
  rankMode,
  compensate = true,
  onOpen,
  action,
}: {
  session: Session;
  sortBy: SortBy;
  rankMode: RankMode;
  /** false = tanpa poin +M, klasemen memakai poin mentah. */
  compensate?: boolean;
  /** Pembuka halaman pemain; undefined = sesi lama tanpa ID. */
  onOpen: (name: string) => (() => void) | undefined;
  action?: ReactNode;
}) {
  if (isTeamFormat(session.config.format)) {
    return (
      <TeamLeaderboard session={session} sortBy={sortBy} rankMode={rankMode} action={action} />
    );
  }
  const left = (p: string) => !session.active.includes(p);
  const rows = sessionResult(session, { sortBy, rankMode, compensate });
  return (
    <Card
      title="Ranking"
      action={action}
    >
      {(
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-outline-variant/30 text-left font-label-caps text-label-caps text-on-surface-variant">
                <th className="pb-2 pr-2">#</th>
                <th className="pb-2">Player</th>
                <th className="pb-2 pl-2 text-right">P</th>
                {compensate && (
                  <th className="pb-2 pl-2 text-right" title="Compensation (+M)">
                    +M
                  </th>
                )}
                <th className="pb-2 pl-2 text-right" title="Wins-Losses-Ties">
                  W-L-T
                </th>
                <th className="pb-2 pl-2 text-right" title="Matches played">
                  Played
                </th>
                <th className="pb-2 pl-2 text-right" title="Point difference">
                  Diff
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((s) => {
                const open = onOpen(s.name);
                return (
                <tr key={s.name} className="border-b border-outline-variant/15 last:border-0">
                  <td className="py-2 pr-2 text-on-surface-variant">{s.rank}</td>
                  <td className="py-2 font-semibold">
                    {open ? (
                      <button onClick={open} className={playerLink}>
                        {s.name}
                      </button>
                    ) : (
                      s.name
                    )}
                    {left(s.name) && (
                      <span className="block text-xs font-normal text-on-surface-variant">
                        Left
                      </span>
                    )}
                  </td>
                  <td className="py-2 pl-2 text-right font-data-mono font-bold tabular-nums">
                    {s.points}
                  </td>
                  {compensate && (
                    <td className="py-2 pl-2 text-right text-win-green">
                      {s.plusM > 0 ? `+${s.plusM}` : "–"}
                    </td>
                  )}
                  <td className="py-2 pl-2 text-right font-data-mono tabular-nums text-on-surface-variant">
                    {s.wins}-{s.losses}-{s.ties}
                  </td>
                  <td className="py-2 pl-2 text-right font-data-mono tabular-nums text-on-surface-variant">
                    {s.played}
                  </td>
                  <td className="py-2 pl-2 text-right font-data-mono tabular-nums text-on-surface-variant">
                    {s.diff > 0 ? `+${s.diff}` : s.diff}
                  </td>
                </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      <Legend
        items={[
          ...(compensate
            ? ([
                ["P", "Points (already includes +M)"],
                [
                  "+M",
                  "Compensation for missed matches: your average points per match \u00d7 matches missed",
                ],
              ] as [string, string][])
            : ([["P", "Points scored (no compensation)"]] as [string, string][])),
          ["W-L-T", "Wins - Losses - Ties"],
          ["Played", "Matches played"],
          ["Diff", "Point difference (scored − conceded)"],
        ]}
      />
    </Card>
  );
}

function TeamLeaderboard({
  session,
  sortBy,
  rankMode,
  action,
}: {
  session: Session;
  sortBy: SortBy;
  rankMode: RankMode;
  action?: ReactNode;
}) {
  const rows = sessionResult(session, { sortBy, rankMode, compensate: false });
  return (
    <Card title="Team ranking" action={action}>
      {(
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-outline-variant/30 text-left font-label-caps text-label-caps text-on-surface-variant">
                <th className="pb-2 pr-2">#</th>
                <th className="pb-2">Team</th>
                <th className="pb-2 pl-2 text-right">P</th>
                <th className="pb-2 pl-2 text-right" title="Wins-Losses-Ties">
                  W-L-T
                </th>
                <th className="pb-2 pl-2 text-right" title="Matches played">
                  Played
                </th>
                <th className="pb-2 pl-2 text-right" title="Point difference">
                  Diff
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((s) => (
                <tr
                  key={s.key}
                  className="border-b border-outline-variant/15 last:border-0"
                >
                  <td className="py-2 pr-2 text-on-surface-variant">{s.rank}</td>
                  <td className="py-2 font-semibold">{s.name}</td>
                  <td className="py-2 pl-2 text-right font-data-mono font-bold tabular-nums">
                    {s.points}
                  </td>
                  <td className="py-2 pl-2 text-right font-data-mono tabular-nums text-on-surface-variant">
                    {s.wins}-{s.losses}-{s.ties}
                  </td>
                  <td className="py-2 pl-2 text-right font-data-mono tabular-nums text-on-surface-variant">
                    {s.played}
                  </td>
                  <td className="py-2 pl-2 text-right font-data-mono tabular-nums text-on-surface-variant">
                    {s.diff > 0 ? `+${s.diff}` : s.diff}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <Legend
        items={[
          ["P", "Total points"],
          ["W-L-T", "Wins - Losses - Ties"],
          ["Played", "Matches played"],
          ["Diff", "Point difference (scored − conceded)"],
        ]}
      />
    </Card>
  );
}

/* ---------- Primitif UI ---------- */
