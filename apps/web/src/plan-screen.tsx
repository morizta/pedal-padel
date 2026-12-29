/** Halaman sesi terencana: siapa yang ikut, Join, antrean, dan alat pembuatnya. */
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { AddPeople } from "./add-people";
import { openSignIn, useAuth } from "./auth";
import { keepReturn } from "./claims";
import { CourtPreview, courtSlots } from "./court";
import {
  accountName,
  cancelPlan,
  getLeague,
  joinSession,
  leaveSession,
  myPlayerId,
  playersByIds,
  removeFromSession,
  setPlayerGender,
  type DbEvent,
  type Gender,
} from "./db";
import { confirmDialog } from "./dialog";
import { myNameIn, whenLabel } from "./home";
import { StartPlan } from "./new-session";
import { GenderButtons } from "./people-panel";
import { mapUrl, myPlace, planAction, planTimeRange, spotsLabel, spotsLeft, waitNote } from "./plan";
import { EditPlan } from "./plan-form";
import type { View } from "./routes";
import { isMixFormat } from "./session";
import {
  Card,
  errMsg,
  FORMAT_LABEL,
  Modal,
  NotesHtml,
  outlineBtn,
  primaryBtn,
  ShareLink,
  StatusBadge,
} from "./ui";
import { useAsync } from "./useAsync";

const REFRESH_MS = 10_000;

/** Pemain melompat dari tombol yang ditekan ke slotnya. */
function jump(from: DOMRect, court: HTMLElement | null) {
  const slot = court?.querySelector<HTMLElement>("[data-me]");
  if (!slot || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const to = slot.getBoundingClientRect();
  // Tiruan di atas halaman: lapangan memotong apa pun yang keluar dari tepinya.
  const ghost = slot.cloneNode(true) as HTMLElement;
  ghost.removeAttribute("class");
  ghost.removeAttribute("data-me");
  Object.assign(ghost.style, {
    position: "fixed",
    left: `${to.left}px`,
    top: `${to.top}px`,
    width: `${to.width}px`,
    display: "grid",
    justifyItems: "center",
    color: "white",
    pointerEvents: "none",
    zIndex: "60",
  });
  document.body.append(ghost);
  slot.style.visibility = "hidden";
  const x = from.left + from.width / 2 - (to.left + to.width / 2);
  const y = from.top + from.height / 2 - (to.top + to.height / 2);
  const done = () => {
    ghost.remove();
    slot.style.visibility = "";
  };
  ghost
    .animate(
      [
        { transform: `translate(${x}px, ${y}px)` },
        { transform: `translate(${x / 3}px, ${y / 3 - 36}px) scale(1.15)`, offset: 0.6 },
        { transform: "none" },
      ],
      { duration: 380, easing: "cubic-bezier(0.16, 1, 0.3, 1)" }
    )
    .finished.then(done, done);
}

export function PlanScreen({
  event: e,
  invite = false,
  loadError,
  onReload,
  onExit,
  onNavigate,
}: {
  event: DbEvent;
  invite?: boolean;
  /** Penyegaran terakhir gagal; yang tampil mungkin sudah lama. */
  loadError: string | null;
  onReload: () => void;
  onExit: () => void;
  onNavigate: (v: View) => void;
}) {
  const { user } = useAuth();
  const uid = user?.id ?? null;
  const meQ = useAsync(async () => {
    const id = uid ? await myPlayerId() : null;
    return id ? (await playersByIds([id]))[0] ?? null : null;
  }, [uid]);
  const leagueQ = useAsync(
    () => (e.leagueId ? getLeague(e.leagueId) : Promise.resolve(undefined)),
    [e.leagueId, uid]
  );
  const waitingQ = useAsync(() => playersByIds(e.waitIds), [e.waitIds.join()]);
  const hostQ = useAsync(() => accountName(e.ownerId), [e.ownerId]);
  const [sheet, setSheet] = useState<"invite" | "edit" | "gender" | null>(invite ? "invite" : null);
  const [starting, setStarting] = useState(false);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const courtRef = useRef<HTMLDivElement>(null);
  const jumpFrom = useRef<DOMRect | null>(null);

  const league = leagueQ.data;
  const role = league?.myRole;
  const host = !!uid && (uid === e.ownerId || role === "owner" || role === "admin");
  const myId = meQ.data?.id ?? null;
  const place = myPlace(e, myId);
  const planned = e.status === "planned";
  // Selagi keanggotaan dimuat, gagal dimuat, atau belum masuk, tawarkan Join: server yang memutuskan.
  const member = !uid || leagueQ.loading || !!leagueQ.error || !!role;
  const action = planAction(e, { id: myId, host, member });
  const canTake = planned && place === "out" && spotsLeft(e) > 0 && action !== "members";
  const now = Date.now();
  const failed = loadError ?? leagueQ.error ?? meQ.error;
  const retry = () => {
    onReload();
    if (leagueQ.error) leagueQ.reload();
    if (meQ.error) meQ.reload();
  };

  // Daftar yang sedang diperiksa pembuatnya tidak boleh berubah diam-diam.
  useEffect(() => {
    if (!planned || starting) return;
    const refresh = () => document.visibilityState === "visible" && onReload();
    const t = setInterval(refresh, REFRESH_MS);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      clearInterval(t);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [planned, starting, onReload]);

  // Tombol tetap "sibuk" sampai data barunya tiba, supaya Join tidak berkedip.
  useEffect(() => setBusy(false), [e, loadError]);
  useLayoutEffect(() => {
    if (place === "in" && jumpFrom.current) {
      jump(jumpFrom.current, courtRef.current);
      jumpFrom.current = null;
    }
  }, [place]);

  async function run(fn: () => Promise<unknown>) {
    setBusy(true);
    setProblem(null);
    setNote(null);
    try {
      await fn();
    } catch (err) {
      setProblem(errMsg(err));
    }
    onReload(); // juga saat gagal: sesinya mungkin sudah dimulai atau dibatalkan
  }

  const join = (waitlist: boolean, from: HTMLElement | null, gender = meQ.data?.gender) => {
    if (!uid) {
      keepReturn(`/session/${e.id}`);
      openSignIn();
      return;
    }
    if (isMixFormat(e.format) && !gender) return setSheet("gender");
    const rect = from?.getBoundingClientRect() ?? null;
    void run(async () => {
      const { state } = await joinSession(e.id, waitlist);
      if (state === "in") jumpFrom.current = rect;
      if (state === "full") setNote("That was the last spot. You can join the waitlist.");
    });
  };
  const leave = async () => {
    if (
      place !== "in" ||
      (await confirmDialog(
        e.waitIds.length ? "Your spot goes to the next person on the waitlist." : "Someone else can take your spot.",
        { title: "Leave this session?", confirmText: "Leave", cancelText: "Stay", tone: "danger" }
      ))
    )
      void run(() => leaveSession(e.id));
  };
  const remove = async (id: string, name: string) => {
    if (await confirmDialog(`${name} loses their place in this session.`, { title: `Remove ${name}?`, confirmText: "Remove", tone: "danger" }))
      void run(() => removeFromSession(e.id, id));
  };
  const cancel = async () => {
    const n = e.playerIds.length + e.waitIds.length;
    if (
      await confirmDialog(
        `${n === 0 ? "Nobody has joined yet." : `${n} ${n === 1 ? "person" : "people"} joined or waiting. Tell them yourself, SICOPA doesn't send messages yet.`} You can't undo this.`,
        { title: "Cancel this session?", confirmText: "Cancel session", cancelText: "Keep it", tone: "danger" }
      )
    )
      void run(() => cancelPlan(e.id));
  };

  if (starting && planned)
    return (
      <StartPlan plan={e} league={league} loadError={loadError} onReload={onReload} onCancel={() => setStarting(false)} />
    );

  const waitName = (id: string) => waitingQ.data?.find((p) => p.id === id)?.name ?? "…";
  const joinBtn = (cls: string) => (
    <button
      disabled={busy}
      onClick={(ev) => join(!spotsLeft(e), ev.currentTarget)}
      className={cls}
    >
      {busy ? "One moment…" : spotsLeft(e) ? "Join" : "Join waitlist"}
    </button>
  );

  return (
    <div className="mx-auto max-w-xl space-y-5">
      <section className="vt-session rounded-3xl bg-navy p-2 text-white">
        <div className="space-y-2 px-2.5 pb-3 pt-1">
          <button onClick={onExit} className="-ml-1 flex min-h-11 items-center gap-1 px-1 text-sm font-semibold text-white/75 hover:text-white">
            <span aria-hidden className="material-symbols-outlined text-[18px]">arrow_back</span>
            Back
          </button>
          <div className="flex items-start justify-between gap-3">
            <h1 className="min-w-0 break-words font-display text-2xl font-extrabold leading-tight">{e.name}</h1>
            {!planned && <StatusBadge event={e} className="mt-1.5" />}
          </div>
          <p className="font-semibold text-primary-fixed">{planTimeRange(e, whenLabel(e.startAt!, now))}</p>
          {e.place && (
            <a
              href={mapUrl(e.place)}
              target="_blank"
              rel="noreferrer"
              className="inline-flex min-h-11 max-w-full items-center gap-1.5 text-white"
            >
              <span aria-hidden className="material-symbols-outlined shrink-0 text-[20px]">location_on</span>
              <span className="min-w-0 break-words underline decoration-white/40 underline-offset-4">{e.place}</span>
            </a>
          )}
          <p className="text-sm text-white/75">
            {[
              FORMAT_LABEL[e.format],
              e.access === "club" ? `${league?.name ?? "Club"} members only` : "open to anyone",
              hostQ.data && `hosted by ${hostQ.data}`,
            ]
              .filter(Boolean)
              .join(", ")}
          </p>
        </div>
        <div ref={courtRef}>
          <CourtPreview
            courts={courtSlots(e)}
            me={myNameIn(e, myId)}
            max={8}
            onJoin={canTake && !busy ? (from) => join(false, from) : undefined}
          />
        </div>
        {planned && (
          <p role="status" className="px-2.5 py-3 text-center font-display text-lg font-bold">
            {waitNote(e, myId) ?? (place === "in" ? `You're in. ${spotsLabel(e)}` : spotsLabel(e))}
          </p>
        )}
      </section>

      {!planned && (
        <p role="status" className="rounded-2xl bg-surface-container p-4 font-semibold">
          This session was cancelled.
        </p>
      )}
      {failed && (
        <p role="alert" className="text-sm text-error">
          {`Couldn't refresh. ${failed} `}
          <button onClick={retry} className="min-h-11 font-semibold underline">Try again</button>
        </p>
      )}

      {planned && (
        <div className="flex flex-wrap gap-2">
          <button onClick={() => setSheet("invite")} className={`${outlineBtn} flex-1`}>Invite people</button>
          {host && <button onClick={() => setSheet("edit")} className={`${outlineBtn} flex-1`}>Edit</button>}
        </div>
      )}

      {e.notes && (
        <Card title="Notes">
          <NotesHtml html={e.notes} />
        </Card>
      )}

      <Card title={`Players (${e.playerIds.length} of ${e.capacity})`}>
        {!e.playerIds.length && <p className="text-sm text-on-surface-variant">Nobody yet. Be the first.</p>}
        <ul className="divide-y divide-surface-container">
          {e.playerIds.map((id, i) => (
            <PersonRow
              key={id}
              name={e.players[i]!}
              me={id === myId}
              onOpen={() => onNavigate({ t: "player", id })}
              onRemove={host && planned && id !== myId ? () => void remove(id, e.players[i]!) : undefined}
            />
          ))}
        </ul>
      </Card>
      {e.waitIds.length > 0 && (
        <Card title={`Waitlist (${e.waitIds.length})`}>
          <ol className="divide-y divide-surface-container">
            {e.waitIds.map((id, i) => (
              <PersonRow
                key={id}
                n={i + 1}
                name={waitName(id)}
                me={id === myId}
                onOpen={() => onNavigate({ t: "player", id })}
                onRemove={host && planned && id !== myId ? () => void remove(id, waitName(id)) : undefined}
              />
            ))}
          </ol>
          <p className="mt-2 text-sm text-on-surface-variant">
            When a spot opens, the first person gets it automatically.
          </p>
        </Card>
      )}

      {host && planned && !(e.leagueId && leagueQ.loading) && (
        <Card title="Add people">
          <AddPeople event={e} league={league} onAdded={onReload} />
        </Card>
      )}
      {host && planned && (
        <button disabled={busy} onClick={() => void cancel()} className="min-h-11 w-full rounded-xl text-sm font-semibold text-error hover:bg-error-container">
          Cancel session
        </button>
      )}

      {planned && (
        <div className="sticky bottom-20 z-10 space-y-2 rounded-2xl border border-outline-variant/60 bg-surface-container-lowest p-3 shadow-lg md:bottom-4">
          {note && <p role="status" className="text-sm font-semibold">{note}</p>}
          {problem && <p role="alert" className="text-sm text-error">{problem}</p>}
          {action === "start" ? (
            <>
              {e.playerIds.length < 4 && (
                <p className="text-sm text-on-surface-variant">You can start with at least 4 players.</p>
              )}
              <div className="flex gap-2">
                {place === "out" ? (
                  joinBtn(outlineBtn)
                ) : (
                  <button disabled={busy} onClick={() => void leave()} className={outlineBtn}>
                    {place === "in" ? "Leave" : "Leave waitlist"}
                  </button>
                )}
                <button
                  disabled={busy || e.playerIds.length < 4}
                  onClick={() => {
                    setStarting(true);
                    window.scrollTo({ top: 0 });
                  }}
                  className={`${primaryBtn} min-h-12 flex-1`}
                >
                  Start session
                </button>
              </div>
            </>
          ) : action === "leave" ? (
            <button disabled={busy} onClick={() => void leave()} className={`${outlineBtn} min-h-12 w-full`}>
              {busy ? "One moment…" : place === "in" ? "Leave session" : "Leave waitlist"}
            </button>
          ) : action === "members" ? (
            <>
              <p className="text-sm">{`Only members of ${league?.name ?? "this club"} can join.`}</p>
              <button onClick={() => onNavigate({ t: "league", id: e.leagueId! })} className={`${outlineBtn} w-full`}>
                See the club
              </button>
            </>
          ) : (
            joinBtn(`${primaryBtn} min-h-12 w-full`)
          )}
        </div>
      )}

      {sheet === "invite" && planned && (
        <Modal title="Invite people" subtitle={`${e.name}, ${whenLabel(e.startAt!, now)}`} onClose={() => setSheet(null)}>
          <ShareLink
            url={`${window.location.origin}/session/${e.id}`}
            label="Session link"
            text={`${e.name}, ${whenLabel(e.startAt!, now)}${e.place ? ` at ${e.place}` : ""}. Join here:`}
          />
          <p className="text-sm text-on-surface-variant">
            {e.access === "club"
              ? "Anyone with the link can see it. Only club members can join."
              : "Anyone with the link can see it and join."}
          </p>
        </Modal>
      )}
      {sheet === "edit" && planned && (
        <EditPlan
          event={e}
          club={e.leagueId ? league?.name ?? "this club" : null}
          onClose={() => setSheet(null)}
          onSaved={() => {
            setSheet(null);
            onReload();
          }}
        />
      )}
      {sheet === "gender" && (
        <Modal title="One question first" subtitle="This is a mixed session, so teams need your gender." onClose={() => setSheet(null)}>
          <GenderButtons
            value={meQ.data?.gender ?? null}
            disabled={busy || !myId}
            onChange={(g: Gender) => {
              setSheet(null);
              void (async () => {
                setBusy(true);
                try {
                  await setPlayerGender(myId!, g);
                  meQ.reload();
                  join(!spotsLeft(e), null, g);
                } catch (err) {
                  setProblem(errMsg(err));
                  setBusy(false);
                }
              })();
            }}
          />
        </Modal>
      )}
    </div>
  );
}

function PersonRow({
  n,
  name,
  me,
  onOpen,
  onRemove,
}: {
  n?: number;
  name: string;
  me: boolean;
  onOpen: () => void;
  onRemove?: () => void;
}) {
  return (
    <li className="flex min-h-12 items-center gap-2">
      {n && <span className="w-6 shrink-0 font-display font-bold tabular-nums">{n}</span>}
      <button onClick={onOpen} className="min-h-11 min-w-0 flex-1 break-words text-left font-semibold hover:underline">
        {name}
        {me && <span className="font-normal text-on-surface-variant"> (you)</span>}
      </button>
      {onRemove && (
        <button onClick={onRemove} aria-label={`Remove ${name}`} className="grid h-11 w-11 shrink-0 place-items-center rounded-xl text-on-surface-variant hover:bg-error-container hover:text-error">
          <span aria-hidden className="material-symbols-outlined text-[20px]">close</span>
        </button>
      )}
    </li>
  );
}
