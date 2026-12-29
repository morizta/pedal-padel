/** Pengelola menambah orang ke sesi terencana: anggota club, tamu lama, atau tamu baru. */
import { useState } from "react";
import {
  addToSession,
  leaguePeople,
  listPlayers,
  setLeagueMembers,
  type DbEvent,
  type League,
} from "./db";
import { pickGuest } from "./people-panel";
import { norm } from "./players";
import { errMsg, outlineBtn } from "./ui";
import { useAsync } from "./useAsync";

const SHOWN = 6;

export function AddPeople({
  event,
  league,
  onAdded,
}: {
  event: DbEvent;
  league: League | undefined;
  onAdded: () => void;
}) {
  const [query, setQuery] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const poolQ = useAsync<{ id: string; name: string; guest: boolean }[]>(
    async () =>
      league
        ? (await leaguePeople(league)).map((p) => ({ id: p.playerId, name: p.name, guest: !p.userId }))
        : (await listPlayers()).filter((p) => p.isGuest).map((p) => ({ id: p.id, name: p.name, guest: true })),
    [league?.id]
  );
  const term = norm(query);
  const here = [...event.playerIds, ...event.waitIds];
  const found = (poolQ.data ?? []).filter((p) => !here.includes(p.id) && norm(p.name).includes(term));
  const exact = found.some((p) => norm(p.name) === term);

  async function run(name: string, id: () => Promise<string | null>) {
    setBusy(true);
    setProblem(null);
    setNote(null);
    try {
      const pid = await id();
      if (!pid) return;
      await addToSession(event.id, pid);
      setNote(`${name} added.`);
      setQuery("");
      onAdded();
    } catch (e) {
      setProblem(errMsg(e));
    } finally {
      setBusy(false);
    }
  }
  const newGuest = (name: string) =>
    run(name, async () => {
      const g = await pickGuest(name, [...event.players, ...(poolQ.data ?? []).map((p) => p.name)]);
      if (typeof g === "string") {
        setProblem(g);
        return null;
      }
      if (league) await setLeagueMembers(league.id, [], [g.id]);
      poolQ.reload();
      return g.id;
    });

  return (
    <div className="space-y-3">
      <input
        type="search"
        value={query}
        onChange={(e) => {
          setQuery(e.target.value);
          setProblem(null);
        }}
        placeholder={league ? "Name of a member or guest" : "Guest's name"}
        aria-label="Find or add someone"
        className="input min-h-12 text-base"
      />
      {poolQ.error && <p className="text-sm text-error">{`Couldn't load people. ${poolQ.error}`}</p>}
      <ul className="divide-y divide-surface-container">
        {found.slice(0, SHOWN).map((p) => (
          <li key={p.id} className="flex min-h-14 items-center gap-3">
            <span className="min-w-0 flex-1 break-words">
              <span className="font-semibold">{p.name}</span>
              {p.guest && <span className="text-sm text-on-surface-variant"> Guest</span>}
            </span>
            <button
              disabled={busy}
              onClick={() => void run(p.name, async () => p.id)}
              aria-label={`Add ${p.name}`}
              className={outlineBtn}
            >
              Add
            </button>
          </li>
        ))}
      </ul>
      {found.length > SHOWN && (
        <p className="text-sm text-on-surface-variant">{`${found.length - SHOWN} more. Type a name to find them.`}</p>
      )}
      {term && !exact && (
        <button
          disabled={busy}
          onClick={() => void newGuest(query.trim())}
          className={`${outlineBtn} w-full break-words`}
        >
          {`Add "${query.trim()}" as a guest`}
        </button>
      )}
      <p role="status" className="text-sm text-on-surface-variant">{note}</p>
      {problem && <p role="alert" className="text-sm text-error">{problem}</p>}
    </div>
  );
}
