/** /join/KODE: undangan ke club Private. */
import { useState } from "react";
import { openSignIn, useAuth } from "./auth";
import { keepReturn } from "./claims";
import { clubInvite, joinWithCode } from "./db";
import { ClubMark } from "./home-screen";
import { LoadError } from "./league-screen";
import type { View } from "./routes";
import { errMsg, primaryBtn } from "./ui";
import { useAsync } from "./useAsync";

const h1 = "text-balance break-words font-display text-[1.75rem] font-extrabold leading-tight tracking-tight";

export function JoinScreen({
  code,
  onOpenClub,
  onNavigate,
}: {
  code: string;
  /** Mengganti alamat undangan, supaya Back tidak kembali ke sini. */
  onOpenClub: (id: string) => void;
  onNavigate: (v: View) => void;
}) {
  const { user, loading } = useAuth();
  const q = useAsync(() => clubInvite(code), [code, user?.id]);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  if (q.error)
    return (
      <div className="mx-auto max-w-xl">
        <LoadError error={q.error} onRetry={q.reload} />
      </div>
    );
  if (q.loading || loading)
    return (
      <p role="status" className="mx-auto max-w-xl text-on-surface-variant">
        Loading…
      </p>
    );
  const club = q.data;
  if (!club)
    return (
      <div className="mx-auto max-w-xl space-y-4">
        <h1 className={h1}>This invite link doesn't work anymore</h1>
        <p className="text-on-surface-variant">Ask the club for a new one.</p>
        <button onClick={() => onNavigate({ t: "home" })} className={`${primaryBtn} w-full`}>
          Go to Home
        </button>
      </div>
    );

  async function join() {
    if (!user) {
      keepReturn(`/join/${encodeURIComponent(code)}`);
      openSignIn();
      return;
    }
    setBusy(true);
    setProblem(null);
    try {
      onOpenClub(await joinWithCode(code));
    } catch (e) {
      setProblem("Couldn't join: " + errMsg(e));
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto max-w-xl space-y-5">
      <h1 className={h1}>{club.joined ? "You're already in this club" : "You're invited"}</h1>
      <section className="flex items-center gap-4 rounded-3xl bg-navy p-5 text-white">
        <ClubMark name={club.name} photo={club.photoUrl} />
        <div className="min-w-0">
          <h2 className="break-words font-display text-xl font-extrabold">{club.name}</h2>
          <p className="text-sm text-white/75">{`${club.members} ${club.members === 1 ? "member" : "members"}`}</p>
        </div>
      </section>
      {problem && (
        <p role="alert" className="text-sm text-error">
          {problem}
        </p>
      )}
      {club.joined ? (
        <button onClick={() => onOpenClub(club.id)} className={`${primaryBtn} min-h-12 w-full`}>
          Open club
        </button>
      ) : (
        <>
          <button disabled={busy} onClick={() => void join()} className={`${primaryBtn} min-h-12 w-full`}>
            {busy ? "Joining…" : "Join club"}
          </button>
          <p className="text-sm text-on-surface-variant">
            {user
              ? "You'll see its sessions and get a place in its ranking when you play."
              : "You'll sign in or create a free account first."}
          </p>
        </>
      )}
    </div>
  );
}
