/** Explore: cari sesi dan club publik. */
import { useState } from "react";
import { openSignIn, useAuth } from "./auth";
import { SessionCard } from "./court";
import { discoverEvents, discoverLeagues, myPlayerId, requestJoin, upcomingPlans, type DbEvent } from "./db";
import { alertDialog } from "./dialog";
import { myNameIn } from "./home";
import { ClubMark } from "./home-screen";
import { LoadError } from "./league-screen";
import { Chip } from "./match-fields";
import { spotsLeft, waitNote } from "./plan";
import type { View } from "./routes";
import { errMsg, outlineBtn } from "./ui";
import { useAsync } from "./useAsync";

type Tab = "sessions" | "clubs";
const TABS: [Tab, string][] = [
  ["sessions", "Sessions"],
  ["clubs", "Clubs"],
];

export function ExploreScreen({
  tab = "sessions",
  onTab,
  onNavigate,
}: {
  tab?: Tab;
  onTab: (t: Tab) => void;
  onNavigate: (v: View) => void;
}) {
  const { user } = useAuth();
  const uid = user?.id ?? null;
  const [q, setQ] = useState("");
  const [asking, setAsking] = useState<string | null>(null);
  const [openOnly, setOpenOnly] = useState(false);
  const eventsQ = useAsync(
    () => Promise.all([upcomingPlans(50), discoverEvents()]).then((x) => x.flat()),
    []
  );
  const clubsQ = useAsync(() => discoverLeagues(), [uid]);
  const meQ = useAsync(() => (uid ? myPlayerId() : Promise.resolve(null)), [uid]);
  const now = Date.now();

  const term = q.trim().toLowerCase();
  const match = (x: { name: string }) => x.name.toLowerCase().includes(term);
  const events = (eventsQ.data ?? []).filter(
    (e) =>
      (match(e) || !!e.place?.toLowerCase().includes(term)) &&
      (!openOnly || (e.status === "planned" && spotsLeft(e) > 0))
  );
  const plans = events.filter((e) => e.status === "planned");
  const recent = events.filter((e) => e.status !== "planned");
  const card = (e: DbEvent) => (
    <SessionCard
      key={e.id}
      event={e}
      me={myNameIn(e, meQ.data)}
      now={now}
      note={waitNote(e, meQ.data)}
      onOpen={() => onNavigate({ t: "session", id: e.id })}
    />
  );
  const clubs = (clubsQ.data ?? []).filter(match);
  const list = tab === "sessions" ? eventsQ : clubsQ;
  const empty = tab === "sessions" ? !events.length : !clubs.length;

  async function ask(id: string) {
    if (!user) return openSignIn();
    setAsking(id);
    try {
      await requestJoin(id);
      clubsQ.reload();
    } catch (e) {
      void alertDialog("Couldn't send the request: " + errMsg(e), { title: "Not sent", tone: "danger" });
    } finally {
      setAsking(null);
    }
  }

  return (
    <div className="mx-auto max-w-xl space-y-4">
      <h1 className="font-display text-[1.75rem] font-extrabold leading-tight tracking-tight">Explore</h1>

      <div className="relative">
        <span aria-hidden className="material-symbols-outlined absolute left-3 top-1/2 -translate-y-1/2 text-[20px] text-outline">
          search
        </span>
        <input
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          aria-label={`Search ${tab}`}
          placeholder={`Search ${tab}`}
          className="min-h-12 w-full rounded-xl border border-outline bg-surface-container-lowest pl-10 pr-3 text-base outline-none placeholder:text-on-surface-variant focus:border-primary focus:ring-2 focus:ring-primary/30"
        />
      </div>

      <div role="group" aria-label="What to explore" className="grid grid-cols-2 rounded-xl bg-surface-container p-1">
        {TABS.map(([k, l]) => (
          <button
            key={k}
            aria-pressed={tab === k}
            onClick={() => onTab(k)}
            className={`min-h-11 rounded-lg text-sm font-semibold transition ${
              tab === k ? "bg-surface-container-lowest text-on-surface shadow-sm" : "text-on-surface-variant"
            }`}
          >
            {l}
          </button>
        ))}
      </div>

      {tab === "sessions" && (
        <Chip active={openOnly} label="With open spots" onClick={() => setOpenOnly(!openOnly)} />
      )}

      {list.error ? (
        <LoadError error={list.error} onRetry={list.reload} />
      ) : !list.data ? (
        <div role="status" aria-label="Loading" className="h-28 animate-pulse rounded-2xl bg-surface-container" />
      ) : empty ? (
        <p className="text-on-surface-variant">
          {term
            ? `Nothing found for "${q.trim()}".`
            : tab === "sessions" && openOnly
              ? "No open spots right now. Plan a session and invite people."
              : `No public ${tab} yet.`}
        </p>
      ) : tab === "sessions" ? (
        <div className="space-y-6">
          {plans.length > 0 && (
            <section className="space-y-2.5">
              <h2 className="font-display text-lg font-bold">Coming up</h2>
              {plans.map(card)}
            </section>
          )}
          {recent.length > 0 && (
            <section className="space-y-2.5">
              <h2 className="font-display text-lg font-bold">Recent</h2>
              {recent.map(card)}
            </section>
          )}
        </div>
      ) : (
        <ul className="divide-y divide-surface-container overflow-hidden rounded-2xl bg-surface-container-lowest shadow-sm">
          {clubs.map((l) => (
            <li key={l.id} className="flex items-center gap-2 py-2 pl-4 pr-3">
              <button
                onClick={() => onNavigate({ t: "league", id: l.id })}
                className="flex min-h-12 min-w-0 flex-1 items-center gap-3 text-left"
              >
                <ClubMark name={l.name} photo={l.photoUrl} />
                <span className="min-w-0">
                  <span className="block break-words font-semibold">{l.name}</span>
                  <span className="text-sm text-on-surface-variant">
                    {`${l.memberCount} ${l.memberCount === 1 ? "member" : "members"}`}
                  </span>
                </span>
              </button>
              {l.myStatus === "member" ? (
                <span className="shrink-0 text-sm font-semibold text-on-surface-variant">Joined</span>
              ) : l.myStatus === "pending" ? (
                <span className="shrink-0 text-sm font-semibold text-on-surface-variant">Request sent</span>
              ) : (
                <button
                  onClick={() => ask(l.id)}
                  disabled={asking === l.id}
                  aria-label={`Ask to join ${l.name}`}
                  className={`${outlineBtn} shrink-0`}
                >
                  {asking === l.id ? "Sending…" : "Ask to join"}
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
