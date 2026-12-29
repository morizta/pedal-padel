/** Notifikasi HP: kartu di Profile, tombol di sesi, dan pemasangan di Admin Panel. */
import { useCallback, useEffect, useState } from "react";
import { pushKey, setupPush, testPush } from "./db";
import { readState, savedOff, turnOff, turnOn, type PushGroup, type PushState } from "./push";
import { Card, errMsg, outlineBtn, primaryBtn } from "./ui";
import { useAsync } from "./useAsync";

const GROUPS: { key: PushGroup; label: string; note: string }[] = [
  { key: "sessions", label: "Sessions I'm in", note: "Changes, spots and a reminder 2 hours before" },
  { key: "clubs", label: "New sessions in my clubs", note: "When someone plans one" },
  { key: "admin", label: "Club admin", note: "When someone asks to join a club you run" },
];

const INSTALL =
  "On iPhone, SICOPA has to be on your Home Screen first. Tap Share, then Add to Home Screen. Open SICOPA from there, sign in, and turn notifications on.";
const BLOCKED =
  "Notifications are blocked for SICOPA. Allow them in your phone or browser settings, then come back here.";

function usePush(uid: string) {
  const [state, setState] = useState<PushState>("hidden");
  const [off, setOff] = useState(savedOff);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const read = useCallback(async () => {
    setState(await readState());
    setOff(savedOff());
  }, []);
  useEffect(() => {
    const load = () => void read().catch(() => {});
    load();
    // Izinnya bisa diubah di setelan HP.
    document.addEventListener("visibilitychange", load);
    return () => document.removeEventListener("visibilitychange", load);
  }, [uid, read]);
  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setProblem(null);
    try {
      await fn();
    } catch (e) {
      setProblem(errMsg(e));
    }
    await read().catch(() => {});
    setBusy(false);
  };
  return { state, off, busy, problem, run };
}

const Problem = ({ text }: { text: string | null }) =>
  text && <p role="alert" className="text-sm text-error">{`Couldn't save that. ${text}`}</p>;

export function PushCardView({
  state,
  off,
  busy,
  problem,
  onTurnOn,
  onTurnOff,
  onOff,
}: {
  state: PushState;
  off: PushGroup[];
  busy: boolean;
  problem: string | null;
  onTurnOn: () => void;
  onTurnOff: () => void;
  onOff: (off: PushGroup[]) => void;
}) {
  if (state === "hidden") return null;
  return (
    <Card title="Notifications on this phone">
      <div className="space-y-3">
        {state === "install" && <p className="text-sm">{INSTALL}</p>}
        {state === "blocked" && <p className="text-sm">{BLOCKED}</p>}
        {state === "off" && (
          <>
            <p className="text-sm">Know right away when a session changes, a spot opens, or it's almost time to play.</p>
            <button disabled={busy} onClick={onTurnOn} className={`${primaryBtn} min-h-12 w-full`}>
              {busy ? "One moment…" : "Turn on"}
            </button>
          </>
        )}
        {state === "on" && (
          <>
            <ul className="divide-y divide-surface-container">
              {GROUPS.map((g) => (
                <li key={g.key}>
                  <label className="flex min-h-14 cursor-pointer items-center gap-3 py-2">
                    <input
                      type="checkbox"
                      checked={!off.includes(g.key)}
                      disabled={busy}
                      onChange={(e) =>
                        onOff(e.target.checked ? off.filter((k) => k !== g.key) : [...off, g.key])
                      }
                      className="h-5 w-5 shrink-0 accent-primary"
                    />
                    <span>
                      <span className="block font-semibold">{g.label}</span>
                      <span className="block text-sm text-on-surface-variant">{g.note}</span>
                    </span>
                  </label>
                </li>
              ))}
            </ul>
            <button disabled={busy} onClick={onTurnOff} className={`${outlineBtn} w-full`}>
              Turn off
            </button>
          </>
        )}
        <Problem text={problem} />
      </div>
    </Card>
  );
}

export function PushCard({ uid }: { uid: string }) {
  const { run, ...p } = usePush(uid);
  return (
    <PushCardView
      {...p}
      onTurnOn={() => void run(turnOn)}
      onTurnOff={() => void run(turnOff)}
      onOff={(off) => void run(() => turnOn(off))}
    />
  );
}

/** hint: tombolnya sudah diketuk, jadi hasil atau petunjuknya ditampilkan. */
export function TellMeView({
  state,
  hint,
  busy,
  problem,
  onTap,
}: {
  state: PushState;
  hint: boolean;
  busy: boolean;
  problem: string | null;
  onTap: () => void;
}) {
  const said = !hint ? null : state === "install" ? INSTALL : state === "blocked" ? BLOCKED
    : state === "on" ? "Done. Changes show up on this phone." : null;
  return (
    <>
      {said ? (
        <p role="status" className="text-sm">{said}</p>
      ) : (
        (state === "off" || state === "install") && (
          <button
            disabled={busy}
            onClick={onTap}
            className="flex min-h-11 w-full items-center justify-center gap-2 rounded-xl text-sm font-semibold hover:bg-surface-container"
          >
            <span aria-hidden className="material-symbols-outlined text-[20px]">notifications_active</span>
            {busy ? "One moment…" : "Tell me if this changes"}
          </button>
        )
      )}
      <Problem text={problem} />
    </>
  );
}

export function TellMe({ uid }: { uid: string }) {
  const { state, busy, problem, run } = usePush(uid);
  const [hint, setHint] = useState(false);
  return (
    <TellMeView
      state={state}
      hint={hint}
      busy={busy}
      problem={problem}
      onTap={() => {
        setHint(true);
        if (state === "off") void run(turnOn);
      }}
    />
  );
}

/** Superadmin: pasang pengirimnya sekali per database. */
export function PushSetup() {
  const keyQ = useAsync(pushKey, []);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const run = async (fn: () => Promise<void>, done: string) => {
    setBusy(true);
    setNote(null);
    setProblem(null);
    try {
      await fn();
      setNote(done);
    } catch (e) {
      setProblem(errMsg(e));
    }
    setBusy(false);
    keyQ.reload();
  };
  return (
    <Card title="Phone notifications">
      <div className="space-y-3">
        <p className="text-sm">
          {keyQ.data
            ? "Ready. People can turn them on in Profile."
            : keyQ.loading
              ? "Loading…"
              : 'Off. Deploy the "push" function in Supabase, then turn this on.'}
        </p>
        <div className="flex flex-wrap gap-2">
          <button
            disabled={busy}
            onClick={() => void run(setupPush, "Phone notifications are on.")}
            className={keyQ.data ? outlineBtn : primaryBtn}
          >
            {keyQ.data ? "Check again" : "Turn on phone notifications"}
          </button>
          {keyQ.data && (
            <button
              disabled={busy}
              onClick={() => void run(testPush, "Sent to every phone where you turned notifications on.")}
              className={primaryBtn}
            >
              Send me a test
            </button>
          )}
        </div>
        {note && <p role="status" className="text-sm font-semibold">{note}</p>}
        {(problem ?? keyQ.error) && (
          <p role="alert" className="text-sm text-error">{problem ?? keyQ.error}</p>
        )}
      </div>
    </Card>
  );
}
