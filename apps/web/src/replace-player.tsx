/** Jendela "Replace a player" di layar sesi. */
import { useState } from "react";
import {
  leaguePeople,
  listPlayers,
  playersByIds,
  setLeagueMembers,
  setPlayerGender,
  updateLeaguePlayer,
  type DbEvent,
  type Gender,
  type League,
} from "./db";
import { filterPeople, type PeopleFilter, type Person } from "./people";
import { FilterChips, GenderButtons, PersonText, pickGuest } from "./people-panel";
import { PlayerPicker } from "./player-picker";
import { blockedReason, previewLines } from "./replace";
import { isMixFormat, type Session } from "./session";
import { errMsg, Field, Modal, outlineBtn, primaryBtn } from "./ui";
import { useAsync } from "./useAsync";

export interface Swap {
  id: string;
  name: string;
}

export function ReplacePlayer({
  event,
  league,
  session,
  genders,
  onPeopleChanged,
  onClose,
  onSubmit,
}: {
  event: DbEvent;
  league: League | undefined;
  session: Session;
  /** Nama → gender peserta (format Mix). */
  genders: Record<string, Gender>;
  onPeopleChanged: () => void;
  onClose: () => void;
  onSubmit: (leaving: Swap, coming: Swap) => Promise<void>;
}) {
  const [outId, setOutId] = useState("");
  const [inId, setInId] = useState<string | null>(null);
  const [outside, setOutside] = useState<Person[]>([]); // sesi di luar liga
  const [known, setKnown] = useState<Record<string, Gender>>({}); // baru diisi di sini
  const [filter, setFilter] = useState<PeopleFilter>("all");
  const [query, setQuery] = useState("");
  const [guest, setGuest] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const peopleQ = useAsync(
    () => (league ? leaguePeople(league) : Promise.resolve([])),
    [league]
  );
  const mineQ = useAsync(
    () => (league ? Promise.resolve([]) : listPlayers()),
    [!league]
  );

  const playing = event.playerIds
    .map((id, i) => ({ id, name: event.players[i]! }))
    .filter((p) => !event.inactiveIds.includes(p.id));
  const leaving = playing.find((p) => p.id === outId);
  const need = leaving && isMixFormat(event.format) ? genders[leaving.name] : undefined;

  const pool = (league ? peopleQ.data ?? [] : outside)
    .filter((p) => !playing.some((x) => x.id === p.playerId))
    .map((p) => ({ ...p, gender: known[p.playerId] ?? p.gender }));
  const coming = pool.find((p) => p.playerId === inId);
  const reason = coming && blockedReason(coming, event, need);
  const isAdmin = league?.myRole === "owner" || league?.myRole === "admin";
  const shown = coming ? [coming] : league ? filterPeople(pool, filter, query) : [];

  /** Jalankan satu tindakan; kegagalannya tampil di jendela. */
  async function run(action: () => Promise<void>) {
    setBusy(true);
    setProblem(null);
    try {
      await action();
    } catch (e) {
      setProblem(errMsg(e));
    } finally {
      setBusy(false);
    }
  }

  async function addOutside(id: string) {
    const [p] = await playersByIds([id]); // hasil pencarian tidak memuat gender
    if (!p) throw new Error("Player not found.");
    setOutside([
      {
        playerId: p.id,
        userId: p.isGuest ? null : p.id, // hanya penanda "punya akun"
        name: p.name,
        username: null,
        role: null,
        gender: p.gender,
        divisionId: null,
      },
    ]);
    setInId(p.id);
  }

  async function addGuest(name: string): Promise<boolean> {
    let added = false;
    await run(async () => {
      const g = await pickGuest(name, [...event.players, ...pool.map((p) => p.name)]);
      if (typeof g === "string") return setProblem(g);
      if (league) {
        await setLeagueMembers(league.id, [], [g.id]);
        onPeopleChanged();
        setInId(g.id);
      } else await addOutside(g.id);
      added = true;
    });
    return added;
  }

  const setGender = (p: Person, g: Gender) =>
    run(async () => {
      await (league
        ? updateLeaguePlayer(league.id, p.playerId, { gender: g })
        : setPlayerGender(p.playerId, g));
      setKnown((cur) => ({ ...cur, [p.playerId]: g }));
    });

  return (
    <Modal
      title="Replace a player"
      subtitle="Rounds that already have scores stay as they are."
      // Ditutup saat menyimpan: skor yang diisi sesudahnya hilang ketika sesi dimuat ulang.
      onClose={() => busy || onClose()}
    >
      <Field label="Who's leaving?">
        <select
          value={outId}
          onChange={(e) => {
            setOutId(e.target.value);
            setProblem(null);
          }}
          aria-label="Who's leaving?"
          className="input min-h-11"
        >
          <option value="">Choose a player</option>
          {playing.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
      </Field>

      <Field label="Who's coming in?">
        <div className="space-y-3">
          {!coming && !league && (
            <PlayerPicker
              registered={mineQ.data ?? []}
              selectedIds={event.playerIds}
              onToggle={(p) => void run(() => addOutside(p.id))}
              onAddGuest={addGuest}
            />
          )}
          {!coming && league && (
            <>
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Find someone"
                aria-label="Find someone"
                className="input min-h-11"
              />
              {league.divisions.length > 0 && (
                <FilterChips league={league} value={filter} onChange={setFilter} />
              )}
              {peopleQ.error ? (
                <p role="alert" className="text-sm text-error">
                  Couldn't load the people in this club. {peopleQ.error}{" "}
                  <button
                    onClick={peopleQ.reload}
                    className="min-h-11 font-semibold underline"
                  >
                    Try again
                  </button>
                </p>
              ) : (
                !shown.length && (
                  <p className="text-sm text-on-surface-variant">
                    {peopleQ.loading
                      ? "Loading people…"
                      : pool.length
                        ? "Nobody here. Try another search or filter."
                        : isAdmin
                          ? "Everyone in this club is already playing. Add a guest below."
                          : "Everyone in this club is already playing. Ask a club admin to add someone."}
                  </p>
                )
              )}
            </>
          )}
          <ul>
            {shown.map((p) => {
              const why = blockedReason(p, event, need);
              const noGender = why === "Set their gender first";
              return (
                <li
                  key={p.playerId}
                  className="border-b border-outline-variant/30 last:border-0"
                >
                  <div className="flex min-h-14 items-center gap-3 py-2">
                    <span className="min-w-0 flex-1">
                      <PersonText
                        person={league || !p.userId ? p : { ...p, role: "member" }}
                        division={
                          league?.divisions.find((d) => d.id === p.divisionId)?.name ??
                          (league?.divisions.length ? "No division" : null)
                        }
                        note={why}
                      />
                      {!why && event.stage !== null && p.divisionId !== event.divisionId && (
                        <span className="block text-xs text-on-warning-container">
                          Substitute, can't go up or down
                        </span>
                      )}
                    </span>
                    {coming ? (
                      <button onClick={() => setInId(null)} className={outlineBtn}>
                        Change
                      </button>
                    ) : (
                      (!why || noGender) && (
                        <button
                          onClick={() => setInId(p.playerId)}
                          aria-label={`Choose ${p.name}`}
                          className={outlineBtn}
                        >
                          Choose
                        </button>
                      )
                    )}
                  </div>
                  {coming && noGender && (
                    <div className="pb-3">
                      <GenderButtons
                        label={`Gender of ${p.name}`}
                        value={p.gender}
                        disabled={busy}
                        onChange={(g) => void setGender(p, g)}
                      />
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
          {!coming && isAdmin && (
            <form
              className="flex gap-2"
              onSubmit={async (e) => {
                e.preventDefault();
                if (await addGuest(guest)) setGuest("");
              }}
            >
              <input
                value={guest}
                onChange={(e) => setGuest(e.target.value)}
                placeholder="New guest's name"
                aria-label="New guest's name"
                className="input min-h-11 min-w-0"
              />
              <button
                type="submit"
                disabled={busy || !guest.trim()}
                className={`${outlineBtn} shrink-0`}
              >
                Add guest
              </button>
            </form>
          )}
        </div>
      </Field>

      {leaving && coming && !reason && (
        <div className="space-y-2 rounded-xl bg-surface-container-low p-3 text-sm">
          {previewLines(session.rounds, session.scores, leaving.name, coming.name).map(
            (line) => (
              <p key={line}>{line}</p>
            )
          )}
        </div>
      )}
      {problem && (
        <p role="alert" className="text-sm text-error">
          {problem}
        </p>
      )}
      <button
        onClick={() =>
          void run(() =>
            onSubmit(leaving!, { id: coming!.playerId, name: coming!.name })
          )}
        disabled={busy || !leaving || !coming || !!reason}
        className={`${primaryBtn} w-full`}
      >
        {busy
          ? "Saving…"
          : leaving && coming
            ? `Replace ${leaving.name} with ${coming.name}`
            : "Replace player"}
      </button>
    </Modal>
  );
}
