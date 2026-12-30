/** Home: "kapan saya main lagi?". Tiap bagian memuat dan gagal sendiri-sendiri. */
import { useState, type ReactNode } from "react";
import { openSignIn, useAuth } from "./auth";
import { ClaimRequests } from "./claim-screen";
import { CourtPreview, courtSlots, SessionCard } from "./court";
import { PrivacyLink } from "./privacy-screen";
import { clubPlace, monthStart } from "./club-ranking";
import {
  clubRanking,
  latestEvents,
  listLeagues,
  myInvolvedEvents,
  myPlayerId,
  myRank,
  upcomingPlans,
  type DbEvent,
  type League,
} from "./db";
import { homeSessions, homeTitle, myNameIn, mySessions, whenLabel } from "./home";
import { LoadError } from "./league-screen";
import { myPlace, openPlans, spotsLabel, spotsLeft, waitNote } from "./plan";
import type { View } from "./routes";
import { FORMAT_LABEL, outlineBtn, primaryBtn } from "./ui";
import { useAsync } from "./useAsync";

function Section({
  title,
  onAll,
  children,
}: {
  title: string;
  onAll?: () => void;
  children: ReactNode;
}) {
  return (
    <section className="space-y-3">
      <div className="flex min-h-11 items-center justify-between gap-3">
        <h2 className="font-display text-lg font-bold">{title}</h2>
        {onAll && (
          <button onClick={onAll} className="min-h-11 px-1 text-sm font-semibold text-tertiary">
            See all
          </button>
        )}
      </div>
      {children}
    </section>
  );
}

const Skeleton = ({ className }: { className: string }) => (
  <div aria-hidden className={`animate-pulse rounded-2xl bg-surface-container ${className}`} />
);

const row =
  "flex min-h-14 w-full items-center gap-3 px-4 py-2.5 text-left transition hover:bg-surface-container-low";
const list =
  "divide-y divide-surface-container overflow-hidden rounded-2xl bg-surface-container-lowest shadow-sm";
const Chevron = () => (
  <span aria-hidden className="material-symbols-outlined text-[20px] text-outline">
    chevron_right
  </span>
);

export function HomeScreen({ onNavigate }: { onNavigate: (v: View) => void }) {
  const { user, loading: authLoading } = useAuth();
  const uid = user?.id ?? null;
  const mineQ = useAsync(
    () => (uid ? Promise.all([myInvolvedEvents(), myPlayerId()]) : Promise.resolve(null)),
    [uid]
  );
  const plansQ = useAsync(() => upcomingPlans(20), []);
  const recentQ = useAsync(() => latestEvents(8), []);
  // Naik setelah klaim diterima: ranking dan club memuat ulang.
  const [merged, setMerged] = useState(0);
  const now = Date.now();
  const [events = [], myId = null] = mineQ.data ?? [];
  const { next, state, later } = homeSessions(mySessions(events, uid, myId), now);
  const queued = openPlans(events, now).filter((e) => waitNote(e, myId));
  const plans = (plansQ.data ?? [])
    .filter((e) => spotsLeft(e) && e.ownerId !== uid && myPlace(e, myId) === "out")
    .slice(0, 3);
  const coming = [...later, ...queued.filter((e) => e.ownerId !== uid)];
  const waiting = authLoading || (!!uid && mineQ.loading && !mineQ.data);
  const open = (id: string) => onNavigate({ t: "session", id });
  const card = (e: DbEvent) => (
    <SessionCard key={e.id} event={e} me={myNameIn(e, myId)} now={now} note={waitNote(e, myId)} onOpen={() => open(e.id)} />
  );
  const mine = new Set([next, ...later].map((e) => e?.id));
  const recent = (recentQ.data ?? []).filter((e) => !mine.has(e.id)).slice(0, 5);

  return (
    <div className="mx-auto max-w-xl space-y-6">
      {waiting ? (
        <div role="status" aria-label="Loading your sessions" className="space-y-4">
          <Skeleton className="h-9 w-2/3" />
          <Skeleton className="h-80" />
        </div>
      ) : (
        <div className="space-y-4">
          <h1 className="text-balance font-display text-[1.75rem] font-extrabold leading-tight tracking-tight">
            {mineQ.error && uid
              ? "Your sessions"
              : homeTitle(
                  uid ? state : "signedOut",
                  next?.startAt ?? null,
                  now,
                  !next || myNameIn(next, myId) !== null
                )}
          </h1>
          {!uid ? (
            <>
              <button onClick={openSignIn} className={`${primaryBtn} w-full`}>
                Sign in
              </button>
              <p className="mt-1 text-center text-sm">
                <PrivacyLink className="inline-flex min-h-11 items-center" />
              </p>
            </>
          ) : mineQ.error ? (
            <LoadError error={mineQ.error} onRetry={mineQ.reload} />
          ) : next ? (
            <NextSession event={next} me={myNameIn(next, myId)} now={now} onOpen={() => open(next.id)} />
          ) : (
            <div className="flex flex-wrap gap-2">
              <button
                onClick={() => onNavigate({ t: "create", leagueId: null })}
                className={`${primaryBtn} flex-1`}
              >
                Play now
              </button>
              <button
                onClick={() => onNavigate({ t: "plan", leagueId: null })}
                className={`${outlineBtn} flex-1`}
              >
                Plan a session
              </button>
            </div>
          )}
        </div>
      )}

      {uid && (
        <ClaimRequests
          uid={uid}
          onMerged={() => {
            mineQ.reload();
            setMerged((n) => n + 1);
          }}
        />
      )}

      {coming.length > 0 && (
        <Section title="Also coming up" onAll={coming.length > 3 ? () => onNavigate({ t: "myEvents" }) : undefined}>
          <div className="space-y-2.5">{coming.slice(0, 3).map(card)}</div>
        </Section>
      )}

      {(plansQ.error || plans.length > 0) && (
        <Section title="Sessions you can join" onAll={() => onNavigate({ t: "leagues" })}>
          {plansQ.error ? (
            <LoadError error={plansQ.error} onRetry={plansQ.reload} />
          ) : (
            <div className="space-y-2.5">{plans.map(card)}</div>
          )}
        </Section>
      )}

      {uid && <YourRanking key={`r${merged}`} uid={uid} onNavigate={onNavigate} />}
      {uid && <YourClubs key={`c${merged}`} uid={uid} onNavigate={onNavigate} />}

      {(recentQ.loading || recentQ.error || recent.length > 0) && (
        <Section title="Recent sessions" onAll={() => onNavigate({ t: "leagues" })}>
          {recentQ.error ? (
            <LoadError error={recentQ.error} onRetry={recentQ.reload} />
          ) : recentQ.data ? (
            <div className="space-y-2.5">{recent.map(card)}</div>
          ) : (
            <Skeleton className="h-28" />
          )}
        </Section>
      )}
    </div>
  );
}

function NextSession({
  event: e,
  me,
  now,
  onOpen,
}: {
  event: DbEvent;
  me: string | null;
  now: number;
  onOpen: () => void;
}) {
  return (
    <div data-session={e.id} className="rounded-3xl bg-navy p-2 text-white">
      <div className="px-2.5 pb-3 pt-2">
        <h2 className="break-words font-display text-lg font-bold">{e.name}</h2>
        <p className="text-sm text-white/75">
          {`${e.startAt ? `${whenLabel(e.startAt, now)}. ` : ""}${FORMAT_LABEL[e.format]}, ${
            e.status === "planned"
              ? spotsLabel(e).toLowerCase()
              : `${e.players.length - e.inactiveIds.length} players`
          }`}
        </p>
      </div>
      <CourtPreview courts={courtSlots(e)} me={me} />
      <button onClick={onOpen} className={`${primaryBtn} mt-2 min-h-12 w-full`}>
        Open session
      </button>
    </div>
  );
}

function YourRanking({
  uid,
  onNavigate,
}: {
  uid: string;
  onNavigate: (v: View) => void;
}) {
  const q = useAsync(() => myRank(), [uid]);
  if (q.data === null && !q.error) return null; // belum pernah main
  return (
    <Section title="Your ranking">
      {q.error ? (
        <LoadError error={q.error} onRetry={q.reload} />
      ) : !q.data ? (
        <Skeleton className="h-16" />
      ) : (
        <div className={list}>
          <button onClick={() => onNavigate({ t: "leaderboard" })} className={row}>
            <span aria-hidden className="material-symbols-outlined text-tertiary">public</span>
            <span className="min-w-0 flex-1">
              <span className="block font-semibold">Global</span>
              <span className="text-sm text-on-surface-variant">
                {`Rating ${Math.round(q.data.rating)}`}
              </span>
            </span>
            <span className="font-display text-xl font-extrabold tabular-nums">{`#${q.data.rank}`}</span>
            <Chevron />
          </button>
        </div>
      )}
    </Section>
  );
}

function YourClubs({ uid, onNavigate }: { uid: string; onNavigate: (v: View) => void }) {
  const q = useAsync(() => listLeagues(), [uid]);
  const meQ = useAsync(() => myPlayerId(), [uid]);
  return (
    <Section
      title="Your clubs"
      onAll={q.data?.length ? () => onNavigate({ t: "myLeagues" }) : undefined}
    >
      {q.error ? (
        <LoadError error={q.error} onRetry={q.reload} />
      ) : !q.data ? (
        <Skeleton className="h-16" />
      ) : q.data.length ? (
        <div className={list}>
          {q.data.slice(0, 3).map((l) => (
            <button key={l.id} onClick={() => onNavigate({ t: "league", id: l.id })} className={row}>
              <ClubMark name={l.name} photo={l.photoUrl} />
              <span className="min-w-0 flex-1">
                <span className="block break-words font-semibold">{l.name}</span>
                <ClubPlace club={l} me={meQ.data ?? null} />
              </span>
              <Chevron />
            </button>
          ))}
        </div>
      ) : (
        <div className="space-y-3">
          <p className="text-sm text-on-surface-variant">
            Play with the same people often? Create a club to keep one ranking together.
          </p>
          <button onClick={() => onNavigate({ t: "createLeague" })} className={outlineBtn}>
            Create a club
          </button>
        </div>
      )}
    </Section>
  );
}

/** Tambahan saja: belum main bulan ini, atau gagal dimuat, berarti tidak ditulis. */
function ClubPlace({ club, me }: { club: League; me: string | null }) {
  const q = useAsync(() => (me ? clubRanking(club.id, monthStart()) : Promise.resolve([])), [club.id, me]);
  const p = clubPlace(q.data ?? [], me, club.divisions);
  return p ? (
    <span className="text-sm text-on-surface-variant">
      {`#${p.rank}${p.division ? ` in ${p.division}` : ""} this month`}
    </span>
  ) : null;
}

export function ClubMark({ name, photo }: { name: string; photo?: string | null }) {
  return photo ? (
    <img src={photo} alt="" className="h-11 w-11 shrink-0 rounded-xl object-cover" />
  ) : (
    <span
      aria-hidden
      className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-tertiary font-display font-extrabold text-white"
    >
      {name.trim().charAt(0).toUpperCase()}
    </span>
  );
}
