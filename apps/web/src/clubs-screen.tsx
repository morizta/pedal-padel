/** Clubs: club saya, masuk lewat kode, dan buat club baru. */
import { useState, type FormEvent } from "react";
import { openSignIn, useAuth } from "./auth";
import { findClubs, SEARCH_OVER } from "./club-picker";
import { joinWithCode, listLeagues } from "./db";
import { ClubMark } from "./home-screen";
import { LoadError } from "./league-screen";
import type { View } from "./routes";
import { errMsg, outlineBtn, primaryBtn, SearchBox } from "./ui";
import { useAsync } from "./useAsync";

const ROLE = { owner: "Owner", admin: "Admin", member: "Member" } as const;

export function ClubsScreen({ onNavigate }: { onNavigate: (v: View) => void }) {
  const { user, loading } = useAuth();
  const uid = user?.id ?? null;
  const q = useAsync(() => (uid ? listLeagues() : Promise.resolve([])), [uid]);
  const [term, setTerm] = useState("");
  const search = (q.data?.length ?? 0) > SEARCH_OVER;
  const shown = search ? findClubs(q.data ?? [], term) : q.data ?? [];
  const find = (
    <button onClick={() => onNavigate({ t: "leagues", tab: "clubs" })} className={outlineBtn}>
      Find a club
    </button>
  );

  return (
    <div className="mx-auto max-w-xl space-y-6">
      <div>
        <h1 className="font-display text-[1.75rem] font-extrabold leading-tight tracking-tight">Clubs</h1>
        <p className="mt-1 text-on-surface-variant">
          The people you play with, with a ranking of their own.
        </p>
      </div>

      {!loading && !uid ? (
        <div className="flex flex-wrap gap-2.5">
          <button onClick={openSignIn} className={`${primaryBtn} flex-1`}>
            Sign in to see your clubs
          </button>
          {find}
        </div>
      ) : (
        <>
          {q.error ? (
            <LoadError error={q.error} onRetry={q.reload} />
          ) : loading || !q.data || (q.loading && !q.data.length) ? (
            <div role="status" aria-label="Loading your clubs" className="h-20 animate-pulse rounded-2xl bg-surface-container" />
          ) : q.data.length ? (
            <div className="space-y-3">
              {search && <SearchBox value={term} onChange={setTerm} label="Search your clubs" />}
              {!shown.length && (
                <p role="status" className="text-on-surface-variant">{`No club called "${term.trim()}".`}</p>
              )}
              <ul className="divide-y divide-surface-container overflow-hidden rounded-2xl bg-surface-container-lowest shadow-sm">
                {shown.map((l) => (
                  <li key={l.id}>
                    <button
                      onClick={() => onNavigate({ t: "league", id: l.id })}
                      className="flex min-h-14 w-full items-center gap-3 px-4 py-3 text-left transition hover:bg-surface-container-low"
                    >
                      <ClubMark name={l.name} photo={l.photoUrl} />
                      <span className="min-w-0 flex-1">
                        <span className="block break-words font-semibold">{l.name}</span>
                        <span className="text-sm text-on-surface-variant">
                          {`${l.visibility === "private" ? "Private" : "Public"}${
                            l.myRole ? `, ${ROLE[l.myRole].toLowerCase()}` : ""
                          }`}
                        </span>
                      </span>
                      <span aria-hidden className="material-symbols-outlined text-[20px] text-outline">
                        chevron_right
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          ) : (
            <p className="text-on-surface-variant">
              You're not in a club yet. Create one, join with a code, or find a public club.
            </p>
          )}
          <div className="flex flex-wrap gap-2.5">
            <button onClick={() => onNavigate({ t: "createLeague" })} className={`${primaryBtn} flex-1`}>
              Create a club
            </button>
            {find}
          </div>
          <JoinByCode onJoined={(id) => onNavigate({ t: "league", id })} />
        </>
      )}
    </div>
  );
}

function JoinByCode({ onJoined }: { onJoined: (id: string) => void }) {
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!code.trim()) return setError("Type the code you got from the club.");
    setBusy(true);
    setError(null);
    try {
      onJoined(await joinWithCode(code));
    } catch (e) {
      setError(errMsg(e));
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-1.5">
      <label htmlFor="club-code" className="block font-semibold">
        Have an invite code?
      </label>
      <div className="flex gap-2.5">
        <input
          id="club-code"
          value={code}
          onChange={(e) => setCode(e.target.value.toUpperCase())}
          autoComplete="off"
          aria-invalid={!!error}
          aria-describedby={error ? "club-code-error" : undefined}
          className="min-h-11 w-full min-w-0 flex-1 rounded-xl border border-outline bg-surface-container-lowest px-3 font-data-mono text-base tracking-wider outline-none focus:border-primary focus:ring-2 focus:ring-primary/30"
        />
        <button disabled={busy} className={outlineBtn}>
          {busy ? "Joining…" : "Join"}
        </button>
      </div>
      {error && (
        <p id="club-code-error" role="alert" className="text-sm text-error">
          {error}
        </p>
      )}
    </form>
  );
}
