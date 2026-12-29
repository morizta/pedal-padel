/** People: satu daftar akun + tamu di liga, dan semua aksi mengelolanya. */
import { useEffect, useState, type ReactNode } from "react";
import {
  approveMember,
  clubMerges,
  createPlayer,
  findMyGuest,
  inviteUser,
  leaguePeople,
  listLeagueMembers,
  movePlayers,
  myPlayerId,
  removeFromLeague,
  removeMember,
  searchAccounts,
  setLeagueMembers,
  setMemberRole,
  updateLeaguePlayer,
  type AccountUser,
  type League,
  type Player,
} from "./db";
import { confirmDialog } from "./dialog";
import { LinkGuest, MergedList } from "./merge-panel";
import {
  filterPeople,
  freeName,
  sameName,
  stillHere,
  type PeopleFilter,
  type Person,
} from "./people";
import { norm } from "./players";
import { Card, errMsg, Modal, TeamAvatar } from "./ui";
import { useAsync } from "./useAsync";

const btn =
  "min-h-11 rounded-xl px-4 text-sm font-semibold transition active:scale-95 disabled:cursor-not-allowed disabled:opacity-40";
const primary = `${btn} bg-primary-fixed text-on-primary-fixed hover:bg-primary-fixed-dim`;
const outline = `${btn} border border-outline-variant hover:bg-surface-container-low`;
const input =
  "min-h-11 w-full min-w-0 rounded-xl border border-outline-variant bg-surface-container-lowest px-3 text-base outline-none focus:border-primary focus:ring-2 focus:ring-primary/30 sm:text-sm";

/** Boleh ditambahkan (existing = tamu lama yang sama), atau alasan kenapa belum. */
export async function checkGuest(
  name: string,
  taken: readonly string[]
): Promise<{ existing: Player | null } | string> {
  const clean = name.trim();
  if (taken.some((t) => norm(t) === norm(clean)))
    return `"${clean}" is already here. Try "${freeName(clean, taken)}".`;
  const existing = await findMyGuest(clean);
  if (!existing) return { existing };
  const same = await confirmDialog(
    `You already have a guest named ${existing.name} from another club or session. Is this the same person? Their results will be counted together.`,
    { title: "Same person?", confirmText: "Same person", cancelText: "Someone else" }
  );
  return same
    ? { existing }
    : `Give the new guest a different name, such as "${freeName(clean, [...taken, clean])}".`;
}

/** Tamu yang siap ditambahkan, atau alasan (teks) kenapa belum bisa. */
export async function pickGuest(
  name: string,
  taken: readonly string[]
): Promise<Player | string> {
  const g = await checkGuest(name, taken);
  return typeof g === "string" ? g : g.existing ?? createPlayer(name);
}

export function FilterChips({
  league,
  value,
  onChange,
}: {
  league: Pick<League, "divisions">;
  value: PeopleFilter;
  onChange: (f: PeopleFilter) => void;
}) {
  const key = (f: PeopleFilter) => (typeof f === "string" ? f : f.division);
  const options: [PeopleFilter, string][] = [
    ["all", "All"],
    ...league.divisions.map(
      (d) => [{ division: d.id }, d.name] as [PeopleFilter, string]
    ),
    ...(league.divisions.length
      ? ([["none", "No division"]] as [PeopleFilter, string][])
      : []),
    ["guests", "Guests"],
  ];
  return (
    <div className="flex flex-wrap gap-2" role="group" aria-label="Filter people">
      {options.map(([f, label]) => (
        <button
          key={key(f)}
          type="button"
          onClick={() => onChange(f)}
          aria-pressed={key(f) === key(value)}
          className={`min-h-11 max-w-full truncate rounded-xl px-3 text-sm font-semibold transition ${
            key(f) === key(value)
              ? "bg-primary-fixed text-on-primary-fixed"
              : "border border-outline-variant text-on-surface-variant hover:bg-surface-container-low"
          }`}
        >
          {label}
        </button>
      ))}
    </div>
  );
}

export function GenderButtons({
  value,
  onChange,
  disabled,
  label = "Gender",
}: {
  value: Player["gender"];
  onChange: (g: "male" | "female") => void;
  disabled?: boolean;
  label?: string;
}) {
  return (
    <div className="flex gap-2" role="group" aria-label={label}>
      {(["male", "female"] as const).map((g) => (
        <button
          key={g}
          type="button"
          disabled={disabled}
          aria-pressed={value === g}
          onClick={() => onChange(g)}
          className={`min-h-11 rounded-xl px-3 text-sm font-semibold transition disabled:opacity-40 ${
            value === g
              ? "bg-primary-fixed text-on-primary-fixed"
              : "border border-outline-variant hover:bg-surface-container-low"
          }`}
        >
          {g === "male" ? "Male" : "Female"}
        </button>
      ))}
    </div>
  );
}

export function PeoplePanel({
  league,
  isAdmin,
  locked,
  onChanged,
}: {
  league: League;
  isAdmin: boolean;
  /** Matchday berjalan sudah punya sesi → susunan divisi dibekukan. */
  locked: boolean;
  onChanged: () => void;
}) {
  const peopleQ = useAsync(() => leaguePeople(league), [league]);
  const accountsQ = useAsync(() => listLeagueMembers(league.id), [league]);
  const mergesQ = useAsync(
    () => (isAdmin ? clubMerges(league.id) : Promise.resolve([])),
    [league, isAdmin]
  );
  const people = peopleQ.data ?? [];
  const loadError = peopleQ.error ?? accountsQ.error;
  const pending = (accountsQ.data ?? []).filter((a) => a.status === "pending");

  const [filter, setFilter] = useState<PeopleFilter>("all");
  const [query, setQuery] = useState("");
  const [openId, setOpenId] = useState<string | null>(null);
  const [ticked, setPicked] = useState<string[]>([]);
  const picked = stillHere(ticked, people);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const shown = filterPeople(people, filter, query);
  const twins = sameName(people);
  const open = people.find((p) => p.playerId === openId);
  const divided = league.divisions.length > 0;
  const canPlace = isAdmin && divided;
  const divisionName = (id: string | null) =>
    league.divisions.find((d) => d.id === id)?.name;

  /** true bila berhasil; kegagalan tampil di dekat aksinya. */
  async function act(
    fn: () => Promise<unknown>,
    show: (m: string | null) => void = setProblem
  ): Promise<boolean> {
    setBusy(true);
    show(null);
    try {
      await fn();
      onChanged();
      return true;
    } catch (e) {
      show(errMsg(e));
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function move(divisionId: string | null) {
    if (divisionId) {
      // Nama dibandingkan di semua divisi: naik/turun bisa mempertemukannya.
      const placed = people.filter(
        (p) => picked.includes(p.playerId) || p.divisionId
      );
      const clash = sameName(placed);
      const who = placed.find(
        (p) => picked.includes(p.playerId) && clash[p.playerId]
      );
      if (who) {
        setProblem(
          `Two players named "${who.name}" can't both be in divisions. Rename one first.`
        );
        return;
      }
    }
    if (await act(() => movePlayers(league.id, picked, divisionId))) setPicked([]);
  }

  return (
    <Card title={`People${peopleQ.data ? ` (${people.length})` : ""}`}>
      <div className="space-y-4">
        {isAdmin && pending.length > 0 && (
          <section>
            <h4 className="mb-1 text-sm font-semibold">
              Join requests ({pending.length})
            </h4>
            <ul>
              {pending.map((m) => (
                <li
                  key={m.userId}
                  className="flex flex-wrap items-center gap-2 border-b border-outline-variant/30 py-2 text-sm"
                >
                  <span className="min-w-0 flex-1 basis-32 truncate font-semibold">
                    {m.name}
                    {m.username && (
                      <span className="font-normal text-on-surface-variant">
                        {" "}
                        @{m.username}
                      </span>
                    )}
                  </span>
                  <button
                    disabled={busy}
                    onClick={() => void act(() => removeMember(league.id, m.userId))}
                    className={outline}
                  >
                    Decline
                  </button>
                  <button
                    disabled={busy}
                    onClick={() => void act(() => approveMember(league.id, m.userId))}
                    className={primary}
                  >
                    Approve
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}

        {isAdmin && peopleQ.data && accountsQ.data && (
          <AddBox
            league={league}
            people={people}
            knownUsers={(accountsQ.data ?? []).map((a) => a.userId)}
            onAdded={onChanged}
          />
        )}

        <div className="space-y-2">
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Find someone in this club"
            aria-label="Find someone in this club"
            className={input}
          />
          <FilterChips league={league} value={filter} onChange={setFilter} />
        </div>

        {canPlace && locked && (
          <p className="rounded-xl bg-surface-container-low px-3 py-2 text-sm text-on-surface-variant">
            Matchday {league.currentStage} has started. Players can move after you
            confirm promotion.
          </p>
        )}

        {problem && (
          <p role="alert" className="text-sm text-error">
            {problem}
          </p>
        )}

        {loadError ? (
          <p role="alert" className="text-sm text-error">
            Couldn't load people: {loadError}{" "}
            <button
              onClick={() => {
                peopleQ.reload();
                accountsQ.reload();
              }}
              className="min-h-11 font-semibold underline"
            >
              Try again
            </button>
          </p>
        ) : !peopleQ.data ? (
          <p className="text-sm text-on-surface-variant">Loading…</p>
        ) : shown.length === 0 ? (
          <p className="text-sm text-on-surface-variant">
            {people.length === 0
              ? "No people yet."
              : "Nobody matches. Try another filter or name."}
          </p>
        ) : (
          <ul>
            {shown.map((p) => (
              <li
                key={p.playerId}
                className="flex items-center gap-1 border-b border-outline-variant/30"
              >
                <label
                  className={`flex min-h-14 min-w-0 flex-1 items-center gap-3 py-2 ${
                    canPlace && !locked ? "cursor-pointer" : ""
                  }`}
                >
                  {canPlace && !locked && (
                    <input
                      type="checkbox"
                      checked={picked.includes(p.playerId)}
                      onChange={() =>
                        setPicked((cur) =>
                          cur.includes(p.playerId)
                            ? cur.filter((x) => x !== p.playerId)
                            : [...cur, p.playerId]
                        )
                      }
                      className="h-5 w-5 shrink-0"
                    />
                  )}
                  <TeamAvatar name={p.name} />
                  <PersonText
                    person={p}
                    division={divided ? divisionName(p.divisionId) ?? "No division" : null}
                    note={
                      twins[p.playerId] &&
                      "Same name as another player. They can't play in the same session."
                    }
                  />
                </label>
                {isAdmin && (
                  <button
                    onClick={() => setOpenId(p.playerId)}
                    aria-label={`Manage ${p.name}`}
                    className="grid h-11 w-11 shrink-0 place-items-center rounded-xl text-on-surface-variant hover:bg-surface-container"
                  >
                    <span className="material-symbols-outlined text-[20px]">more_vert</span>
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}

        {picked.length > 0 && !locked && (
          <div className="sticky bottom-20 z-10 space-y-2 rounded-2xl border border-outline-variant bg-surface-container-lowest p-3 shadow-lg lg:bottom-4">
            <div className="flex items-center justify-between gap-2 text-sm font-semibold">
              <span>{picked.length} selected. Move to:</span>
              <button onClick={() => setPicked([])} className="min-h-11 px-2 text-primary">
                Clear
              </button>
            </div>
            <div className="flex flex-wrap gap-2">
              {league.divisions.map((d) => (
                <button
                  key={d.id}
                  disabled={busy}
                  onClick={() => void move(d.id)}
                  className={`${primary} max-w-full truncate`}
                >
                  {d.name}
                </button>
              ))}
              <button disabled={busy} onClick={() => void move(null)} className={outline}>
                No division
              </button>
            </div>
            {problem && <p className="text-sm text-error">{problem}</p>}
          </div>
        )}

        {mergesQ.error ? (
          <p role="alert" className="text-sm text-error">
            Couldn't load merged guests: {mergesQ.error}{" "}
            <button onClick={mergesQ.reload} className="min-h-11 font-semibold underline">
              Try again
            </button>
          </p>
        ) : (
          !!mergesQ.data?.length && (
            <section>
              <h4 className="mb-1 text-sm font-semibold">Merged ({mergesQ.data.length})</h4>
              <MergedList merges={mergesQ.data} onUndone={onChanged} />
            </section>
          )
        )}
      </div>

      {open && (
        <PersonMenu
          key={open.playerId}
          league={league}
          person={open}
          people={people}
          division={divisionName(open.divisionId)}
          busy={busy}
          act={act}
          onClose={() => setOpenId(null)}
        />
      )}
    </Card>
  );
}

export function PersonText({
  person: p,
  division,
  note,
}: {
  person: Person;
  division: string | null;
  note?: ReactNode;
}) {
  const role =
    p.role === "owner" ? "Owner" : p.role === "admin" ? "Admin" : null;
  return (
    <span className="min-w-0 flex-1 text-sm">
      <span className="block truncate font-semibold">{p.name}</span>
      <span className="block truncate text-xs text-on-surface-variant">
        {[
          !p.userId ? "Guest" : p.role ? `@${p.username ?? "account"}` : "Left the club",
          role,
          division,
        ]
          .filter(Boolean)
          .join(" · ")}
      </span>
      {note && <span className="block text-xs text-error">{note}</span>}
    </span>
  );
}

function AddBox({
  league,
  people,
  knownUsers,
  onAdded,
}: {
  league: League;
  people: Person[];
  knownUsers: string[];
  onAdded: () => void;
}) {
  const [text, setText] = useState("");
  const [hits, setHits] = useState<AccountUser[]>([]);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [searching, setSearching] = useState(false);
  const term = text.trim();
  const isHandle = term.startsWith("@");
  const found = hits.filter((u) => !knownUsers.includes(u.userId));

  useEffect(() => {
    setHits([]);
    setSearching(term.length >= 3);
    if (term.length < 3) return;
    let stale = false;
    const t = setTimeout(() => {
      searchAccounts(term)
        .then((r) => !stale && setHits(r))
        .catch((e) => !stale && setProblem("Couldn't search accounts: " + errMsg(e)))
        .finally(() => !stale && setSearching(false));
    }, 300);
    return () => {
      stale = true;
      clearTimeout(t);
    };
  }, [term]);

  async function add(fn: () => Promise<string | void>) {
    setBusy(true);
    setProblem(null);
    try {
      const why = await fn();
      if (why) setProblem(why);
      else {
        setText("");
        onAdded();
      }
    } catch (e) {
      setProblem(errMsg(e));
    } finally {
      setBusy(false);
    }
  }
  const addGuest = () =>
    add(async () => {
      const g = await pickGuest(term, people.map((p) => p.name));
      if (typeof g === "string") return g;
      await setLeagueMembers(league.id, [], [g.id]);
    });

  return (
    <form
      className="space-y-2"
      onSubmit={(e) => {
        e.preventDefault();
        // Tunggu hasil pencarian: jangan membuat tamu bila akunnya ada.
        if (term && !busy && !searching && !isHandle) void addGuest();
      }}
    >
      <label className="block text-sm font-semibold" htmlFor="add-person">
        Add someone
      </label>
      <input
        id="add-person"
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          setProblem(null);
        }}
        placeholder="Name or @username"
        autoComplete="off"
        className={input}
      />
      {problem && (
        <p role="alert" className="text-sm text-error">
          {problem}
        </p>
      )}
      {term && (
        <ul className="space-y-2">
          {found.map((u) => (
              <li key={u.userId}>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void add(() => inviteUser(league.id, u.userId))}
                  className={`${outline} flex w-full items-center gap-2 text-left`}
                >
                  <TeamAvatar name={u.name} src={u.avatarUrl} />
                  <span className="min-w-0 flex-1 truncate">
                    {u.name}
                    {u.username && (
                      <span className="font-normal text-on-surface-variant">
                        {" "}
                        @{u.username}
                      </span>
                    )}
                  </span>
                  <span className="shrink-0 text-primary">Add account</span>
                </button>
              </li>
          ))}
          <li>
            {isHandle ? (
              !found.length && (
                <p className="text-sm text-on-surface-variant">
                  {searching
                    ? "Searching…"
                    : term.length < 3
                      ? "Keep typing the username."
                      : "No other account has that username."}
                </p>
              )
            ) : (
              <button
                type="submit"
                disabled={busy || searching}
                className={`${outline} w-full truncate text-left`}
              >
                {searching ? "Searching accounts…" : `Add “${term}” as a guest`}
              </button>
            )}
          </li>
        </ul>
      )}
    </form>
  );
}

/** Ganti nama tamu di tempat; dipakai juga di "Who's playing?". */
export function RenameGuest({
  league,
  person,
  onRenamed,
}: {
  league: League;
  person: Pick<Person, "playerId" | "name">;
  onRenamed: (name: string) => void;
}) {
  const [name, setName] = useState(person.name);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  return (
    <form
      className="space-y-2"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        setProblem(null);
        try {
          await updateLeaguePlayer(league.id, person.playerId, { name });
          onRenamed(name.trim());
        } catch (err) {
          setProblem(errMsg(err));
        } finally {
          setBusy(false);
        }
      }}
    >
      <div className="flex gap-2">
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          aria-label="Guest name"
          className={input}
        />
        <button
          type="submit"
          disabled={busy || !name.trim() || name.trim() === person.name}
          className={primary}
        >
          Save
        </button>
      </div>
      {problem && (
        <p role="alert" className="text-sm text-error">
          {problem}
        </p>
      )}
    </form>
  );
}

function PersonMenu({
  league,
  person: p,
  people,
  division,
  busy,
  act,
  onClose,
}: {
  league: League;
  person: Person;
  people: Person[];
  division: string | undefined;
  busy: boolean;
  act: (
    fn: () => Promise<unknown>,
    show: (m: string | null) => void
  ) => Promise<boolean>;
  onClose: () => void;
}) {
  const [problem, setProblem] = useState<string | null>(null);
  const meQ = useAsync(() => myPlayerId(), []);
  const run = (fn: () => Promise<unknown>) => act(fn, setProblem);
  const isMe = meQ.data === p.playerId;

  async function toggleAdmin() {
    const up = p.role !== "admin";
    const ok = await confirmDialog(
      up
        ? `Make ${p.name} a club admin? Admins manage people, divisions and sessions.`
        : `Remove ${p.name} as admin? They stay in the club as a member.`,
      { title: up ? "Make admin" : "Remove admin", confirmText: up ? "Make admin" : "Remove admin" }
    );
    if (ok)
      await run(() => setMemberRole(league.id, p.userId!, up ? "admin" : "member"));
  }

  async function remove() {
    const ok = await confirmDialog(
      `Remove ${p.name} from the club?${
        division ? ` They lose their place in ${division}.` : ""
      } Past results stay.`,
      { title: "Remove from club", confirmText: "Remove", tone: "danger" }
    );
    if (ok && (await run(() => removeFromLeague(league.id, p.playerId)))) onClose();
  }

  return (
    <Modal
      title={p.name}
      subtitle={[p.userId ? "Account" : "Guest", division].filter(Boolean).join(" · ")}
      onClose={onClose}
    >
      {problem && (
        <p role="alert" className="text-sm text-error">
          {problem}
        </p>
      )}
      {!p.userId && (
        <section className="space-y-2">
          <h4 className="text-sm font-semibold">Name</h4>
          <RenameGuest league={league} person={p} onRenamed={() => void run(async () => {})} />
          <p className="text-xs text-on-surface-variant">
            The ranking shows the new name. Past sessions keep the old one.
          </p>
        </section>
      )}
      <section className="space-y-2">
        <h4 className="text-sm font-semibold">Gender</h4>
        {!p.userId || (p.role && !p.gender) ? (
          <GenderButtons
            value={p.gender}
            disabled={busy}
            onChange={(gender) =>
              void run(() => updateLeaguePlayer(league.id, p.playerId, { gender }))
            }
          />
        ) : (
          <p className="text-sm">
            {p.gender === "male" ? "Male" : p.gender ? "Female" : "Not set"}
          </p>
        )}
        {p.userId && (
          <p className="text-xs text-on-surface-variant">
            {p.gender ? "Only" : "Once set, only"} {p.name} can change this, in Profile.
          </p>
        )}
      </section>
      {!p.userId && (
        <LinkGuest
          league={league}
          guest={p}
          people={people}
          busy={busy}
          run={run}
          onMerged={onClose}
        />
      )}
      <div className="space-y-2">
        {p.role && p.role !== "owner" && (
          <button disabled={busy} onClick={() => void toggleAdmin()} className={`${outline} w-full`}>
            {p.role === "admin" ? "Remove admin" : "Make admin"}
          </button>
        )}
        {p.role !== "owner" && meQ.data !== undefined && !isMe && (
          <button
            disabled={busy}
            onClick={() => void remove()}
            className={`${outline} w-full text-error`}
          >
            Remove from club
          </button>
        )}
      </div>
    </Modal>
  );
}
