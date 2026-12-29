/** "Is this you?": halaman dari link klaim, dan kartu permintaan di Home. */
import { useState } from "react";
import { displayName, openSignIn, useAuth } from "./auth";
import { keepReturn } from "./claims";
import { answerClaim, claimGuest, claimInfo, myClaims, type ClaimInfo, type ClaimRequest } from "./db";
import { LoadError } from "./league-screen";
import type { View } from "./routes";
import { errMsg, fmtDate, outlineBtn, primaryBtn } from "./ui";
import { useAsync } from "./useAsync";

const h1 = "text-balance font-display text-[1.75rem] font-extrabold leading-tight tracking-tight";
const count = (n: number) => `${n} ${n === 1 ? "match" : "matches"}`;

export function ClaimScreen({
  code,
  onNavigate,
}: {
  code: string;
  onNavigate: (v: View) => void;
}) {
  const { user } = useAuth();
  const q = useAsync(() => claimInfo(code), [code]);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const home = () => onNavigate({ t: "home" });

  if (q.error)
    return (
      <div className="mx-auto max-w-xl">
        <LoadError error={q.error} onRetry={q.reload} />
      </div>
    );
  if (q.data === undefined)
    return (
      <p role="status" className="mx-auto max-w-xl text-on-surface-variant">
        Loading…
      </p>
    );
  if (typeof q.data === "string")
    return (
      <div className="mx-auto max-w-xl space-y-4">
        <h1 className={h1}>This link doesn't work</h1>
        <p className="text-on-surface-variant">{q.data}</p>
        <button onClick={home} className={`${primaryBtn} w-full`}>
          Go to Home
        </button>
      </div>
    );

  const info = q.data;
  if (done)
    return (
      <div role="status" className="mx-auto max-w-xl space-y-4">
        <h1 className={h1}>
          {info.matches ? `Done. ${count(info.matches)} ${info.matches === 1 ? "is" : "are"} now yours.` : "Done. You're all set."}
        </h1>
        <p className="text-on-surface-variant">
          {info.club ? `You're in ${info.club}. ` : ""}
          Not right after all? You can undo this in Profile.
        </p>
        <button onClick={() => onNavigate({ t: "profile" })} className={`${primaryBtn} w-full`}>
          See your results
        </button>
        {info.club && (
          <button onClick={() => onNavigate({ t: "myLeagues" })} className={`${outlineBtn} w-full`}>
            See your clubs
          </button>
        )}
      </div>
    );

  async function claim() {
    if (!user) {
      keepReturn(`/claim/${encodeURIComponent(code)}`);
      openSignIn();
      return;
    }
    setBusy(true);
    setProblem(null);
    try {
      await claimGuest(code);
      setDone(true);
    } catch (e) {
      setProblem(errMsg(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto max-w-xl space-y-5">
      <div className="space-y-2">
        <h1 className={h1}>Is this you?</h1>
        <p className="text-on-surface-variant">
          Someone added you as a guest. Say yes to keep these results in your account.
        </p>
      </div>
      <GuestCard info={info} />
      {problem && (
        <p role="alert" className="text-sm text-error">
          {problem}
        </p>
      )}
      <div className="space-y-2">
        <button disabled={busy} onClick={() => void claim()} className={`${primaryBtn} min-h-12 w-full`}>
          {busy ? "Adding…" : "Yes, this is me"}
        </button>
        <button disabled={busy} onClick={home} className={`${outlineBtn} w-full`}>
          Not me
        </button>
      </div>
      <p className="text-sm text-on-surface-variant">
        {user
          ? `The results go to ${displayName(user)}, the account you're signed in with.`
          : "You'll sign in or create a free account first."}
      </p>
    </div>
  );
}

function GuestCard({ info }: { info: ClaimInfo }) {
  return (
    <section className="rounded-3xl bg-navy p-5 text-white">
      <h2 className="break-words font-display text-2xl font-extrabold">{info.name}</h2>
      <p className="text-sm text-white/75">
        {[info.club, count(info.matches)].filter(Boolean).join(" · ")}
      </p>
      {info.recent.length > 0 && (
        <ul className="mt-4 divide-y divide-white/15 border-t border-white/15">
          {info.recent.map((m, i) => (
            <li key={i} className="flex items-center gap-3 py-3">
              <span className="min-w-0 flex-1 text-sm">
                <span className="block break-words font-semibold">
                  {`${m.partner ? `With ${m.partner} ` : ""}vs ${(m.opponents ?? []).join(" & ") || "unknown players"}`}
                </span>
                <span className="block break-words text-white/75">
                  {`${m.session}, ${fmtDate(new Date(m.date).getTime())}`}
                </span>
              </span>
              <span className="shrink-0 font-display text-lg font-bold tabular-nums">
                {m.for}–{m.against}
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** Permintaan admin club untuk akun ini. Kosong: tidak tampil apa-apa. */
export function ClaimRequests({ uid, onMerged }: { uid: string; onMerged: () => void }) {
  const q = useAsync(() => myClaims(), [uid]);
  if (q.error) return <LoadError error={q.error} onRetry={q.reload} />;
  return (
    <>
      {(q.data ?? []).map((c) => (
        <RequestCard
          key={c.id}
          request={c}
          onAnswered={(yes) => {
            q.reload();
            if (yes) onMerged();
          }}
        />
      ))}
    </>
  );
}

function RequestCard({
  request: c,
  onAnswered,
}: {
  request: ClaimRequest;
  onAnswered: (yes: boolean) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  async function answer(yes: boolean) {
    setBusy(true);
    setProblem(null);
    try {
      await answerClaim(c.id, yes);
      onAnswered(yes);
    } catch (e) {
      setProblem(errMsg(e));
      setBusy(false);
    }
  }
  return (
    <section className="space-y-3 rounded-2xl bg-surface-container-lowest p-4 shadow-sm">
      <div>
        <h2 className="font-display text-lg font-bold">Is this you?</h2>
        <p className="break-words text-sm text-on-surface-variant">
          {`${c.by ?? "An admin"} says you played as the guest "${c.guest}" in ${c.club}. Say yes to add ${
            c.matches ? count(c.matches) : "that guest"
          } to your account.`}
        </p>
      </div>
      {problem && (
        <p role="alert" className="text-sm text-error">
          {problem}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <button disabled={busy} onClick={() => void answer(true)} className={`${primaryBtn} flex-auto whitespace-nowrap`}>
          Yes, this is me
        </button>
        <button disabled={busy} onClick={() => void answer(false)} className={`${outlineBtn} flex-auto whitespace-nowrap`}>
          Not me
        </button>
      </div>
    </section>
  );
}
