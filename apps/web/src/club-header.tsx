/** Kepala halaman club: siapa, di mana, dan satu tombol utama. */
import { useState } from "react";
import { openSignIn, useAuth } from "./auth";
import { keepReturn } from "./claims";
import { clubAction } from "./club-action";
import { acceptClub, requestJoin, type League } from "./db";
import { countPlayers } from "./divisions";
import { ClubMark } from "./home-screen";
import { InviteSheet } from "./invite-sheet";
import { PlusSheet } from "./plus-sheet";
import type { View } from "./routes";
import { errMsg, primaryBtn } from "./ui";

export function ClubHeader({
  league,
  onNavigate,
  onChanged,
}: {
  league: League;
  onNavigate: (v: View) => void;
  onChanged: () => void;
}) {
  const { user } = useAuth();
  const [open, setOpen] = useState<"new" | "invite" | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const action = clubAction(league);

  async function ask() {
    if (!user) {
      keepReturn(`/club/${league.id}`);
      openSignIn();
      return;
    }
    setBusy(true);
    setProblem(null);
    try {
      await requestJoin(league.id);
      onChanged();
    } catch (e) {
      setProblem("Couldn't send the request: " + errMsg(e));
    }
    setBusy(false);
  }

  async function allow() {
    setBusy(true);
    setProblem(null);
    try {
      await acceptClub(league.id);
      onChanged();
    } catch (e) {
      setProblem("Couldn't allow notifications: " + errMsg(e));
    }
    setBusy(false);
  }

  return (
    <section className="rounded-3xl bg-navy p-5 text-white md:p-6">
      <div className="flex items-start gap-3">
        <ClubMark name={league.name} photo={league.photoUrl} />
        <div className="min-w-0 flex-1">
          <h1 className="break-words font-display text-2xl font-extrabold leading-tight">{league.name}</h1>
          <p className="mt-0.5 text-sm text-white/75">
            {`${league.visibility === "private" ? "Private" : "Public"} club, ${countPlayers(league.memberIds.length)}`}
          </p>
        </div>
        {league.myRole && (
          <button
            onClick={() => onNavigate({ t: "leagueSettings", id: league.id })}
            aria-label="Club settings"
            className="-mr-2 -mt-1 grid h-11 w-11 shrink-0 place-items-center rounded-xl text-white/80 transition hover:bg-white/10 hover:text-white"
          >
            <span aria-hidden className="material-symbols-outlined text-[22px]">settings</span>
          </button>
        )}
      </div>
      {league.place && (
        <p className="mt-3 flex items-start gap-1.5 text-sm text-white/75">
          <span aria-hidden className="material-symbols-outlined text-[18px]">location_on</span>
          <span className="min-w-0 break-words">{league.place}</span>
        </p>
      )}
      {league.description && (
        <p className="mt-2 break-words text-sm text-white/75">{league.description}</p>
      )}

      {action === "admin" && (
        <div className="mt-4 flex gap-2">
          <button onClick={() => setOpen("new")} className={`${primaryBtn} min-h-12 flex-1 md:flex-none md:px-10`}>
            New session
          </button>
          <button
            onClick={() => setOpen("invite")}
            className="min-h-12 rounded-xl border border-white/30 px-5 text-sm font-semibold transition hover:bg-white/10 active:scale-[.98]"
          >
            Invite
          </button>
        </div>
      )}
      {action === "ask" && (
        <button disabled={busy} onClick={() => void ask()} className={`${primaryBtn} mt-4 min-h-12 w-full md:w-auto md:px-10`}>
          {busy ? "Sending…" : "Ask to join"}
        </button>
      )}
      {action === "sent" && (
        <p role="status" className="mt-4 text-sm font-semibold text-primary-fixed">
          Request sent. An admin will let you in.
        </p>
      )}
      {action === "private" && (
        <p className="mt-4 text-sm text-white/75">Want to join? Ask an admin for an invite link.</p>
      )}
      {league.addedByAdmin && (
        <div className="mt-4 flex items-center gap-3 border-t border-white/15 pt-4">
          <p className="min-w-0 flex-1 text-sm text-white/75">
            An admin added you to this club. Let it send notifications to your phone?
          </p>
          <button
            disabled={busy}
            onClick={() => void allow()}
            className="min-h-11 shrink-0 rounded-xl border border-white/30 px-5 text-sm font-semibold transition hover:bg-white/10 active:scale-[.98] disabled:opacity-60"
          >
            Allow
          </button>
        </div>
      )}
      {problem && (
        <p role="alert" className="mt-2 text-sm text-white">
          {problem}
        </p>
      )}

      {open === "new" && (
        <PlusSheet
          leagueId={league.id}
          onClose={() => setOpen(null)}
          onPick={(v) => {
            setOpen(null);
            onNavigate(v);
          }}
        />
      )}
      {open === "invite" && <InviteSheet league={league} onClose={() => setOpen(null)} />}
    </section>
  );
}
