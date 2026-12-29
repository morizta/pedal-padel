/** Layar satu sesi: ronde, skor, klasemen, dan statusnya. */
import { useEffect, useState } from "react";
import {
  compareStandings,
  computeStandings,
  computeTeamStandings,
  teamKey,
  type Pair,
  type Standing,
  type TeamStanding,
} from "@pedal/engine";
import { useAuth } from "./auth";
import { createAutosave, type SaveStatus } from "./autosave";
import {
  gendersForPlayers,
  getEvent,
  getLeague,
  updateEvent,
  type DbEvent,
} from "./db";
import { alertDialog, confirmDialog } from "./dialog";
import {
  isMixFormat,
  isScheduledFormat,
  isTeamFormat,
  scoreSpec,
  useSession,
  type Session,
  type SessionConfig,
} from "./session";
import { buildShareRows, ShareButton } from "./share";
import { zeroStanding } from "./standings";
import { Card, errMsg, FORMAT_LABEL, Legend, NotesHtml, StatusBadge } from "./ui";
import { useAsync } from "./useAsync";

export function SessionScreen({
  eventId,
  onExit,
}: {
  eventId: string;
  onExit: (ev: DbEvent | undefined) => void;
}) {
  const eventQ = useAsync(() => getEvent(eventId), [eventId]);
  const ev = eventQ.data;
  const isMix = ev ? isMixFormat(ev.format) : false;
  // Format Mix butuh gender peserta → ambil by id, petakan ke NAMA (PlayerId sesi).
  const gendersQ = useAsync(
    () =>
      ev && isMix
        ? gendersForPlayers(ev.playerIds)
        : Promise.resolve({} as Record<string, "male" | "female" | null>),
    [ev?.id, isMix]
  );
  if (eventQ.loading) return <p className="text-slate-400">Loading session…</p>;
  if (!ev) return <p>Session not found.</p>;
  if (isMix && gendersQ.loading)
    return <p className="text-slate-400">Loading session…</p>;

  const genders: Record<string, "male" | "female"> = {};
  if (isMix && gendersQ.data) {
    ev.playerIds.forEach((id, i) => {
      const g = gendersQ.data![id];
      const name = ev.players[i];
      if (g && name) genders[name] = g;
    });
  }
  return <SessionInner event={ev} genders={genders} onExit={onExit} />;
}

function SessionInner({
  event,
  genders,
  onExit,
}: {
  event: DbEvent;
  genders: Record<string, "male" | "female">;
  onExit: (ev: DbEvent | undefined) => void;
}) {
  const config: SessionConfig = {
    name: event.name,
    format: event.format,
    courts: event.courts,
    scoring: event.scoring,
    randomizeStart: event.randomizeStart,
  };
  const restore =
    event.rounds.length > 0
      ? { rounds: event.rounds, scores: event.scores, teams: event.teams }
      : undefined;
  // Mobile: tampilkan satu panel (Rounds / Leaderboard); desktop dua kolom.
  const [mobileTab, setMobileTab] = useState<"rounds" | "leaderboard">("rounds");

  const { user } = useAuth();
  // Pembuat turnamen ATAU admin/owner liga boleh acak, ubah jadwal & skor.
  // Peserta/tamu hanya bisa melihat. (RLS Supabase juga menegakkan ini.)
  const leagueQ = useAsync(
    () =>
      event.leagueId ? getLeague(event.leagueId) : Promise.resolve(undefined),
    [event.leagueId]
  );
  const isLeagueAdmin =
    leagueQ.data?.myRole === "owner" || leagueQ.data?.myRole === "admin";
  // canManage = boleh kelola (owner/admin) → tombol finish/reopen tetap muncul.
  // canEdit = boleh ubah skor/jadwal → HANYA bila belum finished (kunci hasil).
  const canManage = !!user && (user.id === event.ownerId || isLeagueAdmin);
  const canEdit = canManage && event.status !== "finished" && !event.locked;

  const session = useSession(
    { config, players: event.players, restore, initialTeams: event.teams, genders },
    () => onExit(event)
  );

  const [save, setSave] = useState<{ status: SaveStatus; error?: unknown }>({
    status: "saved",
  });
  const [autosave] = useState(() =>
    createAutosave(
      (patch: Pick<DbEvent, "rounds" | "scores" | "teams">) =>
        updateEvent(event.id, patch),
      (status, error) => setSave({ status, error })
    )
  );

  // Persist perubahan ronde/skor/tim ke Supabase. Yang masih persis sama dengan
  // data termuat tidak ditulis: membuka sesi tak boleh menimpa skor admin lain.
  useEffect(() => {
    if (!canEdit) return;
    if (
      session.rounds === event.rounds &&
      session.scores === event.scores &&
      session.teams === event.teams
    )
      return;
    autosave.push({
      rounds: session.rounds,
      scores: session.scores,
      teams: session.teams,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [event.id, session.rounds, session.scores, session.teams, canEdit]);

  // Pindah layar, aplikasi disembunyikan, atau koneksi pulih → simpan segera.
  useEffect(() => {
    const flush = () => void autosave.flush();
    const warn = (e: BeforeUnloadEvent) => {
      if (autosave.unsaved()) e.preventDefault();
    };
    document.addEventListener("visibilitychange", flush);
    window.addEventListener("online", flush);
    window.addEventListener("beforeunload", warn);
    return () => {
      document.removeEventListener("visibilitychange", flush);
      window.removeEventListener("online", flush);
      window.removeEventListener("beforeunload", warn);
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

  async function exit() {
    if (!(await autosave.flush())) {
      const leave = await confirmDialog(
        "Your latest scores are not saved. If you leave now, they will be lost.",
        {
          title: "Scores not saved",
          confirmText: "Leave anyway",
          cancelText: "Stay",
          tone: "danger",
        }
      );
      if (!leave) return;
      autosave.discard();
    }
    onExit(event);
  }

  /** Ubah status sesi; skor terakhir harus sudah tersimpan lebih dulu. */
  async function patchAndExit(patch: Parameters<typeof updateEvent>[1]) {
    try {
      if (!(await autosave.flush()))
        throw new Error("Your latest scores are not saved yet. Try again.");
      await updateEvent(event.id, patch);
    } catch (e) {
      void alertDialog(errMsg(e), { title: "Failed", tone: "danger" });
      return;
    }
    onExit(event);
  }

  return (
    <div className="space-y-5">
      <MetaBar
        session={session}
        event={event}
        onBack={() => void exit()}
        onPatch={patchAndExit}
        canEdit={canManage && !event.locked}
      />
      {(event.description || event.notes || event.photoUrl) && (
        <Card title="ℹ️ About this tournament">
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
      {event.status === "finished" && (
        <div className="flex items-center gap-2 rounded-xl border border-outline-variant/50 bg-surface-container-low px-4 py-3 text-sm text-on-surface-variant">
          <span className="material-symbols-outlined text-[20px]">lock</span>
          {event.locked
            ? "Matchday confirmed — results are locked."
            : "Tournament finished — results are locked."}
          {canManage && !event.locked && " Use Reopen (top right) to edit again."}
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
      {/* Desktop: Leaderboard kiri + Match Rounds kanan. Mobile: satu panel. */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[26rem_1fr]">
        <div className={mobileTab === "leaderboard" ? "" : "hidden lg:block"}>
          <Leaderboard
            session={session}
            sortBy={event.standingsSort}
            rankMode={event.tiebreak}
            compensate={event.compensate}
          />
        </div>
        <div className={mobileTab === "rounds" ? "" : "hidden lg:block"}>
          <RoundsPanel session={session} canEdit={canEdit} />
          {canEdit && save.status !== "error" && (
            <p role="status" className="mt-2 text-center text-xs text-on-surface-variant">
              {save.status === "saving" ? "Saving…" : "All scores saved"}
            </p>
          )}
        </div>
      </div>

      {/* Mobile: tab bar mengambang (di atas nav global) untuk ganti panel. */}
      <div className="fixed inset-x-0 bottom-[84px] z-30 mx-auto flex w-[calc(100%-2rem)] max-w-xs overflow-hidden rounded-full border border-outline-variant bg-surface-container-lowest p-1 text-sm font-semibold shadow-lg lg:hidden">
        {(
          [
            ["rounds", "Rounds", "sports_tennis"],
            ["leaderboard", "Leaderboard", "leaderboard"],
          ] as const
        ).map(([k, label, icon]) => (
          <button
            key={k}
            onClick={() => setMobileTab(k)}
            className={`flex flex-1 items-center justify-center gap-1.5 rounded-full py-2 transition ${
              mobileTab === k
                ? "bg-primary-fixed text-on-primary-fixed"
                : "text-on-surface-variant"
            }`}
          >
            <span className="material-symbols-outlined text-[18px]">{icon}</span>
            {label}
          </button>
        ))}
      </div>
      {/* Clearance agar konten tak ketutup bar tab mengambang di mobile. */}
      <div className="h-16 lg:hidden" />
    </div>
  );
}

function MetaBar({
  session,
  event,
  onBack,
  onPatch,
  canEdit,
}: {
  session: Session;
  event: DbEvent;
  onBack: () => void;
  onPatch: (patch: Parameters<typeof updateEvent>[1]) => Promise<void>;
  canEdit: boolean;
}) {
  const { config, rounds } = session;
  const items = [
    FORMAT_LABEL[config.format],
    scoreSpec(config.scoring).label,
    `${session.players.length} players`,
    `${rounds.length} rounds`,
    `${config.courts} courts`,
  ];
  return (
    <section className="relative overflow-hidden rounded-2xl bg-navy px-5 py-4 text-white">
      <div className="pointer-events-none absolute -right-12 -top-12 h-44 w-44 rounded-full bg-primary-fixed/10 blur-3xl" />
      <div className="relative flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <button
            onClick={onBack}
            className="mb-1 flex items-center gap-1 font-label-caps text-label-caps text-white/60 transition hover:text-primary-fixed"
          >
            <span className="material-symbols-outlined text-[16px]">
              arrow_back
            </span>
            BACK
          </button>
          <div className="flex items-center gap-2">
            <h2 className="truncate font-display text-xl font-bold">
              {config.name}
            </h2>
            <StatusBadge event={event} />
          </div>
          <p className="mt-1 flex flex-wrap items-center gap-x-2 text-xs text-white/60">
            {items.map((it, i) => (
              <span key={i} className="flex items-center gap-2">
                {i > 0 && <span className="text-white/25">·</span>}
                {it}
              </span>
            ))}
          </p>
        </div>
        {canEdit &&
          (event.status === "finished" ? (
            // Sudah selesai → tak ada tombol finish; tawarkan buka kembali.
            <button
              onClick={() => void onPatch({ status: "live" })}
              className="flex items-center gap-1.5 rounded-xl border border-white/25 px-4 py-2.5 font-semibold text-white transition hover:bg-white/10 active:scale-95"
            >
              <span className="material-symbols-outlined text-[20px]">
                restart_alt
              </span>
              Reopen
            </button>
          ) : event.startAt && event.startAt > Date.now() ? (
            // Terjadwal (belum waktunya) → tombol mulai lebih awal.
            // (Otomatis jadi "berlangsung" begitu waktu lewat.)
            <button
              onClick={() => void onPatch({ startAt: null })}
              className="flex items-center gap-1.5 rounded-xl bg-primary-fixed px-4 py-2.5 font-semibold text-on-primary-fixed transition hover:bg-primary-fixed-dim active:scale-95"
            >
              <span className="material-symbols-outlined text-[20px]">
                play_arrow
              </span>
              Start now
            </button>
          ) : (
            // Berlangsung → tombol selesai (dengan konfirmasi).
            <button
              onClick={async () => {
                if (
                  !(await confirmDialog(
                    "Mark this tournament as finished? Standings will be final.",
                    { title: "Finish tournament" }
                  ))
                )
                  return;
                await onPatch({ status: "finished" });
              }}
              className="flex items-center gap-1.5 rounded-xl bg-primary-fixed px-4 py-2.5 font-semibold text-on-primary-fixed transition hover:bg-primary-fixed-dim active:scale-95"
            >
              <span className="material-symbols-outlined text-[20px]">
                check_circle
              </span>
              Mark finished
            </button>
          ))}
      </div>
    </section>
  );
}

function RoundsPanel({
  session,
  canEdit,
}: {
  session: Session;
  canEdit: boolean;
}) {
  const { rounds, scores, config } = session;
  // Shuffle hanya boleh sebelum ada skor (acak ulang merusak hasil tercatat).
  const noScores = session.results.length === 0;
  const [active, setActive] = useState(rounds.length - 1);
  const [picking, setPicking] = useState<{
    court: number;
    side: "a" | "b";
  } | null>(null);

  // Lompat ke ronde terbaru saat ronde ditambah.
  useEffect(() => setActive(rounds.length - 1), [rounds.length]);

  const round = rounds[active];
  const isLast = active === rounds.length - 1;
  const pickMatch = picking
    ? round?.matches.find((m) => m.court === picking.court)
    : undefined;

  return (
    <Card title="Match Rounds">
      <div className="mb-4 flex flex-wrap gap-1.5">
        {rounds.map((r, i) => (
          <button
            key={r.index}
            onClick={() => setActive(i)}
            className={`h-9 w-9 rounded-lg font-data-mono text-sm font-bold transition ${
              i === active
                ? "bg-primary-fixed text-on-primary-fixed"
                : "bg-surface-container text-on-surface-variant hover:bg-surface-container-high"
            }`}
          >
            {i + 1}
          </button>
        ))}
      </div>

      {round && (
        <div className="space-y-3">
          {round.resting.length > 0 && (
            <p className="rounded-lg border-l-2 border-primary-fixed-dim bg-surface-container-low px-3 py-2 text-xs text-on-surface-variant">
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
                className="rounded-xl border border-outline-variant/40 bg-surface-container-low p-3"
              >
                <div className="mb-2 flex items-center justify-between font-label-caps text-label-caps text-on-surface-variant">
                  <span>COURT {m.court}</span>
                  {played && (
                    <span className="rounded-full bg-primary-container px-2 py-0.5 text-on-primary-container">
                      DONE
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  {/* Sisi kiri: klik → pilih skor tim A */}
                  <button
                    onClick={() => setPicking({ court: m.court, side: "a" })}
                    disabled={!canEdit}
                    className="flex flex-1 items-center justify-between gap-2 rounded-lg p-1 text-left transition enabled:hover:bg-surface-container-high disabled:cursor-default"
                  >
                    <span className={`flex items-center gap-1 ${nameCls(aWin, bWin)}`}>
                      {aWin && <span className="text-xs">🏆</span>}
                      {m.teamA.join(" & ")}
                    </span>
                    <ScoreChip value={s?.a} win={aWin} />
                  </button>
                  <span className="font-display text-outline">:</span>
                  {/* Sisi kanan: klik → pilih skor tim B */}
                  <button
                    onClick={() => setPicking({ court: m.court, side: "b" })}
                    disabled={!canEdit}
                    className="flex flex-1 items-center justify-between gap-2 rounded-lg p-1 text-right transition enabled:hover:bg-surface-container-high disabled:cursor-default"
                  >
                    <ScoreChip value={s?.b} win={bWin} />
                    <span
                      className={`flex items-center justify-end gap-1 ${nameCls(bWin, aWin)}`}
                    >
                      {m.teamB.join(" & ")}
                      {bWin && <span className="text-xs">🏆</span>}
                    </span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {canEdit && (
      <div className="mt-4 flex gap-2">
        {isScheduledFormat(config.format) ? (
          // Americano: semua ronde tampil. Saat jadwal habis → tambah 1 siklus
          // baru (lanjut tanpa sesi baru); + opsi acak ulang jadwal.
          <>
            <button
              onClick={session.extendSchedule}
              className="flex-1 rounded-xl bg-navy px-4 py-2.5 text-sm font-semibold text-white hover:opacity-90"
            >
              Add round +
            </button>
            {noScores && (
              <button
                onClick={session.reshuffle}
                title="Reshuffle schedule"
                className="flex items-center justify-center gap-1.5 rounded-xl border border-outline-variant px-4 py-2.5 text-sm font-semibold hover:bg-surface-container-low"
              >
                <span className="material-symbols-outlined text-[18px]">
                  shuffle
                </span>
                Shuffle
              </button>
            )}
          </>
        ) : (
          <>
            <button
              onClick={session.nextRound}
              disabled={!session.canAddRound}
              className="flex-1 rounded-xl bg-navy px-4 py-2.5 text-sm font-semibold text-white hover:opacity-90 disabled:cursor-not-allowed disabled:bg-surface-container disabled:text-outline"
            >
              {!session.lastRoundComplete
                ? "Complete this round's scores first"
                : "Next round →"}
            </button>
            {isLast && noScores && (
              <button
                onClick={session.reshuffle}
                className="rounded-xl border border-outline-variant px-4 py-2.5 text-sm font-semibold hover:bg-surface-container-low"
              >
                Reshuffle
              </button>
            )}
          </>
        )}
      </div>
      )}

      {round && pickMatch && picking && (
        <ScorePicker
          roundIndex={round.index}
          match={pickMatch}
          initialSide={picking.side}
          spec={scoreSpec(config.scoring)}
          current={scores[`${round.index}-${pickMatch.court}`]}
          onPick={(a, b) =>
            session.setMatchScore(round.index, pickMatch.court, a, b)
          }
          onClose={() => setPicking(null)}
        />
      )}
    </Card>
  );
}

function ScoreChip({ value, win = false }: { value?: number; win?: boolean }) {
  return (
    <span
      className={`grid h-11 w-12 place-items-center rounded-lg font-data-mono text-lg font-bold tabular-nums ${
        win
          ? "bg-primary-fixed text-on-primary-fixed"
          : "bg-navy text-primary-fixed"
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
  spec,
  current,
  onPick,
  onClose,
}: {
  roundIndex: number;
  match: import("@pedal/engine").Match;
  initialSide: "a" | "b";
  spec: import("./session").ScoreSpec;
  current?: { a: number; b: number };
  onPick: (a: number, b: number) => void;
  onClose: () => void;
}) {
  // Sisi yang sedang dipilih (default = sisi yang diklik). Bisa diganti via tab.
  const [side, setSide] = useState<"a" | "b">(initialSide);
  const a = current?.a;
  const b = current?.b;

  function pick(n: number) {
    if (spec.complement) {
      // Total tetap: lawan otomatis = max − nilai.
      if (side === "a") onPick(n, spec.max - n);
      else onPick(spec.max - n, n);
    } else {
      // Skor bebas: hanya ubah sisi aktif.
      if (side === "a") onPick(n, b ?? 0);
      else onPick(a ?? 0, n);
    }
    onClose(); // langsung terpilih & tutup, tanpa klik "Selesai"
  }

  const activeValue = side === "a" ? a : b;

  return (
    <div
      className="fixed inset-0 z-50 grid place-items-center bg-navy/60 p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg rounded-2xl bg-surface-container-lowest p-5 shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-3 font-label-caps text-label-caps text-on-surface-variant">
          ROUND {roundIndex + 1} · COURT {match.court}
        </div>

        <div className="mb-4 grid grid-cols-2 gap-2">
          <TeamScoreTab
            active={side === "a"}
            label={match.teamA.join(" & ")}
            value={a}
            onClick={() => setSide("a")}
          />
          <TeamScoreTab
            active={side === "b"}
            label={match.teamB.join(" & ")}
            value={b}
            onClick={() => setSide("b")}
          />
        </div>

        <div className="mb-2 text-sm font-semibold text-on-surface-variant">
          Pick score · {spec.label}
        </div>
        <div className="grid grid-cols-6 gap-2">
          {Array.from({ length: spec.max + 1 }, (_, n) => (
            <button
              key={n}
              onClick={() => pick(n)}
              className={`rounded-lg py-2.5 font-data-mono text-sm font-bold tabular-nums transition ${
                activeValue === n
                  ? "bg-primary-fixed text-on-primary-fixed"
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
              onPick(0, 0);
              onClose();
            }}
            className="rounded-lg px-3 py-2 text-sm text-on-surface-variant hover:bg-surface-container-low"
          >
            Reset 0:0
          </button>
          <button
            onClick={onClose}
            className="rounded-lg px-4 py-2 text-sm font-semibold text-on-surface-variant hover:bg-surface-container-low"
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
          ? "border-primary bg-primary-container/30 ring-1 ring-primary"
          : "border-outline-variant hover:border-outline"
      }`}
    >
      <span className="truncate text-sm font-semibold">{label}</span>
      <span className="ml-2 font-data-mono text-lg font-bold tabular-nums">
        {value ?? "–"}
      </span>
    </button>
  );
}

/* Urutan klasemen: by poin (default) atau by jumlah menang. */
export type SortBy = "points" | "wins";

function sortStandings(by: SortBy) {
  return (a: Standing, b: Standing): number =>
    compareStandings(by)(a, b) || a.playerId.localeCompare(b.playerId);
}

/* Aturan tie-break (cara menomori peringkat saat statistik sama) — FR-LB-7. */
export type RankMode = "unique" | "allow" | "skip";

function tieKey(s: Standing): string {
  return `${s.adjustedPoints}|${s.wins}|${s.losses}|${s.ties}|${s.gamesDiff}`;
}

function teamTieKey(s: TeamStanding): string {
  return `${s.points}|${s.wins}|${s.losses}|${s.ties}|${s.gamesDiff}`;
}

/** Urutan klasemen TIM: by poin atau by menang. */
function sortTeamStandings(by: SortBy) {
  return (a: TeamStanding, b: TeamStanding): number =>
    by === "wins"
      ? b.wins - a.wins ||
        b.wins - b.losses - (a.wins - a.losses) ||
        b.points - a.points ||
        teamKey(a.team).localeCompare(teamKey(b.team))
      : b.points - a.points ||
        b.gamesDiff - a.gamesDiff ||
        b.wins - a.wins ||
        teamKey(a.team).localeCompare(teamKey(b.team));
}

/** Nomor peringkat per baris sesuai mode. rows sudah terurut. */
function computeRanks<T>(
  rows: T[],
  mode: RankMode,
  keyFn: (r: T) => string
): number[] {
  if (mode === "unique") return rows.map((_, i) => i + 1); // 1,2,3,4
  const ranks: number[] = [];
  let lastKey: string | null = null;
  let lastRank = 0;
  let dense = 0;
  rows.forEach((r, i) => {
    const key = keyFn(r);
    if (key === lastKey) {
      ranks.push(lastRank); // seri → bagi peringkat
    } else {
      const rank = mode === "skip" ? i + 1 : dense + 1; // 1,2,2,4 vs 1,2,2,3
      ranks.push(rank);
      lastRank = rank;
      lastKey = key;
      dense += 1;
    }
  });
  return ranks;
}

function Leaderboard({
  session,
  sortBy,
  rankMode,
  compensate = true,
}: {
  session: Session;
  sortBy: SortBy;
  rankMode: RankMode;
  /** false = tanpa poin +M, klasemen memakai poin mentah. */
  compensate?: boolean;
}) {
  if (isTeamFormat(session.config.format)) {
    return (
      <TeamLeaderboard session={session} sortBy={sortBy} rankMode={rankMode} />
    );
  }
  // Seed dengan SEMUA pemain (skor 0) supaya tabel tampil sejak awal.
  const byId = new Map(
    computeStandings(session.results, { compensate }).map((s) => [s.playerId, s])
  );
  const standings = session.players
    .map((p) => byId.get(p) ?? zeroStanding(p))
    .sort(sortStandings(sortBy));
  const ranks = computeRanks(standings, rankMode, tieKey);
  return (
    <Card
      title="🏆 Standings"
      action={
        <ShareButton
          title={session.config.name}
          rows={buildShareRows(standings)}
          label="Share"
        />
      }
    >
      {(
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-outline-variant/30 text-left font-label-caps text-label-caps text-on-surface-variant">
                <th className="pb-2 pr-2">#</th>
                <th className="pb-2">Player</th>
                <th className="pb-2 text-right">P</th>
                {compensate && (
                  <th className="pb-2 text-right" title="Compensation (+M)">
                    +M
                  </th>
                )}
                <th className="pb-2 text-right" title="Wins-Losses-Ties">
                  W-L-T
                </th>
                <th className="pb-2 text-right" title="Matches played">
                  Played
                </th>
                <th className="pb-2 text-right" title="Point difference">
                  Diff
                </th>
              </tr>
            </thead>
            <tbody>
              {standings.map((s, i) => (
                <tr key={s.playerId} className="border-b border-outline-variant/15 last:border-0">
                  <td className="py-2 pr-2 text-on-surface-variant">{ranks[i]}</td>
                  <td className="py-2 font-semibold">{s.playerId}</td>
                  <td className="py-2 text-right font-data-mono font-bold tabular-nums">
                    {s.adjustedPoints}
                  </td>
                  {compensate && (
                    <td className="py-2 text-right text-win-green">
                      {s.compensation > 0 ? `+${s.compensation}` : "–"}
                    </td>
                  )}
                  <td className="py-2 text-right font-data-mono tabular-nums text-on-surface-variant">
                    {s.wins}-{s.losses}-{s.ties}
                  </td>
                  <td className="py-2 text-right font-data-mono tabular-nums text-on-surface-variant">
                    {s.played}
                  </td>
                  <td className="py-2 text-right font-data-mono tabular-nums text-on-surface-variant">
                    {s.gamesDiff > 0 ? `+${s.gamesDiff}` : s.gamesDiff}
                  </td>
                </tr>
              ))}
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

function zeroTeamStanding(team: Pair): TeamStanding {
  return {
    team,
    points: 0,
    gamesDiff: 0,
    wins: 0,
    losses: 0,
    ties: 0,
    played: 0,
    winRate: 0,
  };
}

function TeamLeaderboard({
  session,
  sortBy,
  rankMode,
}: {
  session: Session;
  sortBy: SortBy;
  rankMode: RankMode;
}) {
  // Seed dengan SEMUA tim (skor 0) supaya tabel tampil sejak awal.
  const byKey = new Map(
    computeTeamStandings(session.results).map((s) => [teamKey(s.team), s])
  );
  const standings = session.teams
    .map((t) => byKey.get(teamKey(t)) ?? zeroTeamStanding(t))
    .sort(sortTeamStandings(sortBy));
  const ranks = computeRanks(standings, rankMode, teamTieKey);
  return (
    <Card title="🏆 Team Standings">
      {(
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-outline-variant/30 text-left font-label-caps text-label-caps text-on-surface-variant">
                <th className="pb-2 pr-2">#</th>
                <th className="pb-2">Team</th>
                <th className="pb-2 text-right">P</th>
                <th className="pb-2 text-right" title="Wins-Losses-Ties">
                  W-L-T
                </th>
                <th className="pb-2 text-right" title="Matches played">
                  Played
                </th>
                <th className="pb-2 text-right" title="Point difference">
                  Diff
                </th>
              </tr>
            </thead>
            <tbody>
              {standings.map((s, i) => (
                <tr
                  key={s.team.join("|")}
                  className="border-b border-outline-variant/15 last:border-0"
                >
                  <td className="py-2 pr-2 text-on-surface-variant">{ranks[i]}</td>
                  <td className="py-2 font-semibold">{s.team.join(" & ")}</td>
                  <td className="py-2 text-right font-data-mono font-bold tabular-nums">
                    {s.points}
                  </td>
                  <td className="py-2 text-right font-data-mono tabular-nums text-on-surface-variant">
                    {s.wins}-{s.losses}-{s.ties}
                  </td>
                  <td className="py-2 text-right font-data-mono tabular-nums text-on-surface-variant">
                    {s.played}
                  </td>
                  <td className="py-2 text-right font-data-mono tabular-nums text-on-surface-variant">
                    {s.gamesDiff > 0 ? `+${s.gamesDiff}` : s.gamesDiff}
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

// Rating ELO disembunyikan sementara — fungsi & data tetap ada di engine,
// tinggal panggil <RatingsPanel /> lagi untuk memunculkannya.
// function RatingsPanel({ session }: { session: Session }) {
//   const ratings = computeRatings(session.players, session.results);
//   return (
//     <Card title="📈 Rating ELO">
//       ...
//     </Card>
//   );
// }

/* ---------- Primitif UI ---------- */
