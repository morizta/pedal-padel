/** Papan skor layar penuh untuk TV, tablet, atau HP penonton. Hanya untuk dilihat. */
import { useEffect, useRef, useState } from "react";
import { boardRows, boardState } from "./board";
import { avatarsOf, getEvent, type DbEvent } from "./db";
import { watchSession } from "./live";
import { SessionPodium } from "./session-podium";
import { useAsync } from "./useAsync";

/** Layar tetap menyala selama papan terbuka. Tidak didukung atau ditolak: didiamkan. */
function useWakeLock() {
  useEffect(() => {
    let lock: WakeLockSentinel | undefined;
    let stop = false;
    const ask = () => {
      if (document.visibilityState !== "visible") return;
      navigator.wakeLock?.request("screen").then(
        (l) => (stop ? void l.release() : (lock = l)),
        () => {}
      );
    };
    ask(); // browser melepasnya saat halaman tersembunyi
    document.addEventListener("visibilitychange", ask);
    return () => {
      stop = true;
      document.removeEventListener("visibilitychange", ask);
      void lock?.release();
    };
  }, []);
}

const Message = ({ children }: { children: string }) => (
  <p className="grid flex-1 place-items-center text-center font-display text-[clamp(1.5rem,4vw,3.5rem)] font-bold">
    {children}
  </p>
);

export function Board({
  event: e,
  failed,
  avatars,
  onClose,
}: {
  /** null = tidak ada, atau tidak boleh dilihat. */
  event: DbEvent | null;
  failed: boolean;
  /** Nama → foto profil. */
  avatars: Record<string, string>;
  onClose: () => void;
}) {
  const s = e && boardState(e);
  const many = !!s && s.matches.length > 2; // TV tidak bisa digulir: dua kolom, huruf lebih kecil
  return (
    <main className="fixed inset-0 z-50 flex flex-col gap-[clamp(1rem,2.5vw,2.5rem)] overflow-y-auto bg-navy p-[clamp(1rem,2.5vw,3rem)] text-white">
      <header className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <h1 className="break-words font-display text-[clamp(1.25rem,2.6vw,3rem)] font-bold leading-tight">
            {e?.name ?? "Scoreboard"}
          </h1>
          {e?.status === "live" && s!.round > 0 && (
            <p className="text-[clamp(1rem,1.6vw,1.75rem)] text-white/75">
              {`Round ${s!.round} of ${s!.rounds}`}
            </p>
          )}
          <p role="status" className="text-[clamp(0.875rem,1.2vw,1.25rem)] text-primary-fixed">
            {failed ? "Reconnecting…" : ""}
          </p>
        </div>
        <button
          onClick={onClose}
          className="min-h-11 shrink-0 rounded-xl border border-white/25 px-4 text-sm font-semibold transition hover:bg-white/10"
        >
          Close
        </button>
      </header>
      {!e || !s ? (
        <Message>We can't find this session.</Message>
      ) : e.status === "planned" ? (
        <Message>This session hasn't started yet.</Message>
      ) : e.status === "cancelled" ? (
        <Message>This session was cancelled.</Message>
      ) : e.status === "finished" ? (
        <div className="grid flex-1 place-items-center">
          <div className="w-full max-w-md md:[zoom:1.5] xl:[zoom:1.9]">
            <SessionPodium rows={boardRows(e)} me={null} avatars={avatars} rise={false} />
          </div>
        </div>
      ) : !s.round ? (
        <Message>The first round isn't ready yet.</Message>
      ) : (
        <div className="grid flex-1 content-start gap-[clamp(1rem,2.5vw,2.5rem)] md:grid-cols-[2fr_1fr]">
          {/* Untuk pembaca layar: match yang skornya berubah dibacakan utuh. */}
          <div aria-live="polite" className="sr-only">
            {s.matches.map((m) => (
              <p key={m.court}>
                {`Court ${m.court}: ` +
                  (m.score ? `${m.a} ${m.score.a}, ${m.b} ${m.score.b}` : `${m.a} against ${m.b}`)}
              </p>
            ))}
          </div>
          <div
            className={`grid min-w-0 content-start gap-[clamp(0.75rem,1.5vw,1.5rem)] ${many ? "md:grid-cols-2" : ""}`}
          >
            {s.matches.map((m) => (
              <div key={m.court} aria-hidden className="rounded-2xl bg-white/10 p-[clamp(0.75rem,1.6vw,2rem)]">
                <p className="text-[clamp(0.875rem,1.2vw,1.25rem)] font-semibold text-white/75">
                  Court {m.court}
                </p>
                {(["a", "b"] as const).map((side) => (
                  <div key={side} className="flex items-center justify-between gap-4">
                    <span 
                      className={`min-w-0 break-words font-semibold leading-tight ${
                        many ? "text-[clamp(1.125rem,1.4vw,1.75rem)]" : "text-[clamp(1.125rem,2.2vw,2.5rem)]"
                      }`}
                    >
                      {m[side]}
                    </span>
                    <span
                      className={`font-display ${many ? "text-[clamp(2.5rem,3.8vw,4.5rem)]" : "text-[clamp(2.5rem,5.5vw,6.5rem)]"} font-extrabold leading-none tabular-nums ${
                        m.score && m.score[side] > m.score[side === "a" ? "b" : "a"]
                          ? "text-primary-fixed"
                          : ""
                      }`}
                    >
                      {m.score ? m.score[side] : "–"}
                    </span>
                  </div>
                ))}
              </div>
            ))}
            {s.resting.length > 0 && (
              <p className={`break-words text-[clamp(0.875rem,1.4vw,1.5rem)] text-white/75 ${many ? "md:col-span-2" : ""}`}>
                Resting: {s.resting.join(", ")}
              </p>
            )}
          </div>
          {s.top.length > 0 && (
            <section className="min-w-0">
              <h2 className="font-display text-[clamp(1.125rem,1.8vw,2rem)] font-bold">Top {s.top.length}</h2>
              <ol className="mt-2 divide-y divide-white/15">
                {s.top.map((r) => (
                  <li
                    key={r.key}
                    className="flex items-baseline gap-3 py-[clamp(0.5rem,1vw,1.25rem)] text-[clamp(1rem,1.7vw,2rem)]"
                  >
                    <span className="w-[1.5em] shrink-0 font-bold tabular-nums text-primary-fixed">{r.rank}</span>
                    <span className="min-w-0 flex-1 break-words font-semibold">{r.name}</span>
                    <span className="tabular-nums">{r.points}</span>
                  </li>
                ))}
              </ol>
            </section>
          )}
        </div>
      )}
    </main>
  );
}

export function BoardScreen({ id, onClose }: { id: string; onClose: () => void }) {
  useWakeLock();
  // Gagal mengambil: skor terakhir tetap tampil.
  const [s, setS] = useState<{ event?: DbEvent | null; failed: boolean }>({ failed: false });
  const asked = useRef(0);
  useEffect(() => {
    const load = () => {
      const n = ++asked.current; // jawaban lama yang datang belakangan dibuang
      getEvent(id).then(
        (event) => n === asked.current && setS({ event: event ?? null, failed: false }),
        () => n === asked.current && setS((old) => ({ ...old, failed: true }))
      );
    };
    load();
    const stop = watchSession(id, load);
    return () => {
      stop();
      asked.current++;
    };
  }, [id]);
  const e = s.event;
  const done = e?.status === "finished" ? e.playerIds.filter(Boolean) : [];
  const facesQ = useAsync(
    () => (done.length ? avatarsOf(done) : Promise.resolve({} as Record<string, string>)),
    [done.join()]
  );
  if (e === undefined)
    return (
      <main className="fixed inset-0 z-50 grid place-items-center bg-navy text-white">
        <p role="status">{s.failed ? "Reconnecting…" : "Loading…"}</p>
      </main>
    );
  const avatars: Record<string, string> = {};
  for (const [pid, url] of Object.entries(facesQ.data ?? {}))
    avatars[e?.players[e.playerIds.indexOf(pid)] ?? ""] = url;
  return <Board event={e} failed={s.failed} avatars={avatars} onClose={onClose} />;
}
