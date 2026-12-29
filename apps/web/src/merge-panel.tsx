/** Menghubungkan tamu dengan orangnya: link klaim, permintaan, gabung tamu, dan Undo. */
import { useState } from "react";
import { claimUrl, mergeSummary } from "./claims";
import {
  countMatches,
  createClaim,
  mergeGuests,
  requestClaim,
  undoMerge,
  type League,
  type Merge,
} from "./db";
import { confirmDialog } from "./dialog";
import type { Person } from "./people";
import { errMsg, outlineBtn, primaryBtn, TeamAvatar } from "./ui";

const matches = (n: number) => `${n} ${n === 1 ? "match" : "matches"}`;

/** Buat link lalu tampilkan: menyalin butuh ketukan tersendiri di iPhone. */
export function ClaimLink({
  leagueId,
  playerId,
  name,
}: {
  leagueId: string | null;
  playerId: string;
  name: string;
}) {
  const [url, setUrl] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  async function make() {
    setBusy(true);
    setProblem(null);
    try {
      setUrl(claimUrl(await createClaim(leagueId, playerId)));
    } catch (e) {
      setProblem(errMsg(e));
    } finally {
      setBusy(false);
    }
  }
  async function copy() {
    try {
      await navigator.clipboard.writeText(url!);
      setNote("Link copied.");
    } catch {
      setNote("Couldn't copy. Select the link above and copy it yourself.");
    }
  }

  return (
    <div className="space-y-2">
      {!url ? (
        <button disabled={busy} onClick={() => void make()} className={`${outlineBtn} w-full`}>
          {busy ? "Making a link…" : "Invite to claim"}
        </button>
      ) : (
        <>
          <input
            readOnly
            value={url}
            aria-label={`Claim link for ${name}`}
            onFocus={(e) => e.target.select()}
            className="input min-h-11 w-full"
          />
          <div className="flex gap-2">
            <button onClick={() => void copy()} className={`${primaryBtn} flex-1`}>
              Copy link
            </button>
            {"share" in navigator && (
              <button
                onClick={() =>
                  // Menutup lembar berbagi juga dilaporkan sebagai error: abaikan.
                  void navigator
                    .share({ text: `${name}, is this you? Add your padel results to your account:`, url })
                    .catch(() => {})
                }
                className={`${outlineBtn} flex-1`}
              >
                Share
              </button>
            )}
          </div>
        </>
      )}
      <p role="status" className="text-xs text-on-surface-variant">
        {note ??
          (url
            ? `Works once, for 30 days. Only ${name} should get it.`
            : `${name} opens the link and signs in to get these results.${
                leagueId ? " They also join this club." : ""
              } A new link turns off the old one.`)}
      </p>
      {problem && (
        <p role="alert" className="text-sm text-error">
          {problem}
        </p>
      )}
    </div>
  );
}

type Run = (fn: () => Promise<unknown>) => Promise<boolean>;

/** Bagian menu tamu di People. */
export function LinkGuest({
  league,
  guest,
  people,
  busy,
  run,
  onMerged,
}: {
  league: League;
  guest: Person;
  people: Person[];
  busy: boolean;
  run: Run;
  onMerged: () => void;
}) {
  const [pick, setPick] = useState<"member" | "guest" | null>(null);
  const [sent, setSent] = useState<string | null>(null);
  const others = people.filter((p) =>
    pick === "member" ? p.userId && p.role : !p.userId && p.playerId !== guest.playerId
  );

  async function choose(p: Person) {
    if (pick === "member") {
      const ok = await confirmDialog(
        `Ask ${p.name} to confirm they played as "${guest.name}"? They answer on their Home page.`,
        { title: "Send a request", confirmText: "Send request" }
      );
      if (ok && (await run(() => requestClaim(league.id, guest.playerId, p.userId!)))) {
        setSent(p.name);
        setPick(null);
      }
      return;
    }
    let ok = false;
    const ready = await run(async () => {
      const [mine, theirs] = await Promise.all([
        countMatches(guest.playerId),
        countMatches(p.playerId),
      ]);
      ok = await confirmDialog(
        `"${guest.name}" (${matches(mine)}) becomes part of "${p.name}" (${matches(theirs)}). The name "${p.name}" is kept. You can undo this in People.`,
        { title: "Same person?", confirmText: "Merge" }
      );
    });
    if (ready && ok && (await run(() => mergeGuests(league.id, guest.playerId, p.playerId))))
      onMerged();
  }

  const toggle = (what: "member" | "guest") => {
    setSent(null);
    setPick(pick === what ? null : what);
  };

  return (
    <section className="space-y-3">
      <h4 className="text-sm font-semibold">Who is this guest?</h4>
      <ClaimLink leagueId={league.id} playerId={guest.playerId} name={guest.name} />
      <button
        aria-expanded={pick === "member"}
        onClick={() => toggle("member")}
        className={`${outlineBtn} w-full`}
      >
        This is a member
      </button>
      <button
        aria-expanded={pick === "guest"}
        onClick={() => toggle("guest")}
        className={`${outlineBtn} w-full`}
      >
        Same person as another guest
      </button>
      {sent && (
        <p role="status" className="text-sm">
          Request sent. {sent} can accept it on Home.
        </p>
      )}
      {pick &&
        (others.length ? (
          <ul
            aria-label={pick === "member" ? "Members" : "Other guests"}
            className="max-h-60 divide-y divide-outline-variant/30 overflow-y-auto rounded-xl border border-outline-variant"
          >
            {others.map((p) => (
              <li key={p.playerId}>
                <button
                  disabled={busy}
                  onClick={() => void choose(p)}
                  className="flex min-h-12 w-full items-center gap-3 px-3 text-left text-sm font-semibold hover:bg-surface-container-low disabled:opacity-40"
                >
                  <TeamAvatar name={p.name} />
                  <span className="min-w-0 flex-1 truncate">
                    {p.name}
                    {p.username && (
                      <span className="font-normal text-on-surface-variant"> @{p.username}</span>
                    )}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-on-surface-variant">
            {pick === "member" ? "No members with an account yet." : "No other guests in this club."}
          </p>
        ))}
    </section>
  );
}

/** Daftar merge yang masih berlaku, dengan Undo. */
export function MergedList({
  merges,
  mine = false,
  onUndone,
}: {
  merges: Merge[];
  /** Di Profile sendiri: sebut hanya tamunya. */
  mine?: boolean;
  onUndone: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  async function undo(m: Merge) {
    const ok = await confirmDialog(
      `"${m.from}" becomes a separate guest again, with their sessions and place in the club. Sessions played since then stay with ${
        mine ? "you" : m.to
      }.${m.joined ? ` ${mine ? "You" : m.to} also ${mine ? "leave" : "leaves"} the club.` : ""}`,
      { title: "Undo this merge?", confirmText: "Undo merge", tone: "danger" }
    );
    if (!ok) return;
    setBusy(true);
    setProblem(null);
    try {
      await undoMerge(m.id);
      onUndone();
    } catch (e) {
      setProblem(errMsg(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      {problem && (
        <p role="alert" className="text-sm text-error">
          {problem}
        </p>
      )}
      <ul>
        {merges.map((m) => (
          <li
            key={m.id}
            className="flex min-h-14 items-center gap-3 border-b border-outline-variant/30 py-2 text-sm last:border-0"
          >
            <span className="min-w-0 flex-1">
              <span className="block break-words font-semibold">
                {mine ? `Added from guest ${m.from}` : `${m.from} → ${m.to}`}
              </span>
              <span className="block break-words text-xs text-on-surface-variant">
                {mergeSummary(m)}
                {!mine && m.by ? `, by ${m.by}` : ""}
              </span>
            </span>
            <button
              disabled={busy}
              onClick={() => void undo(m)}
              aria-label={`Undo merge of ${m.from}`}
              className={outlineBtn}
            >
              Undo
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
