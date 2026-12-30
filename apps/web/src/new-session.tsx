/** Memulai sesi: 1) siapa yang main, 2) aturan pertandingan. */
import { pairUp } from "@pedal/engine";
import { useEffect, useRef, useState } from "react";
import { AddPeople } from "./add-people";
import {
  createEvent,
  getLeague,
  isConflict,
  leaguePeople,
  listEvents,
  listPlayers,
  playersByIds,
  setLeagueMembers,
  setPlayerGender,
  startPlan,
  updateLeaguePlayer,
  uploadImage,
  type DbEvent,
  type Division,
  type Gender,
  type League,
} from "./db";
import {
  Chip,
  Fold,
  FormatPicker,
  RankingFields,
  RulesSummary,
  ScoringFields,
} from "./match-fields";
import { LengthField } from "./length-field";
import { courtLimit, formatProblem, initialSettings, staleReason, startProblem } from "./match-rules";
import {
  FilterChips,
  GenderButtons,
  PersonText,
  pickGuest,
  RenameGuest,
} from "./people-panel";
import { filterPeople, sameName, type PeopleFilter, type Person } from "./people";
import { PlayerPicker } from "./player-picker";
import type { SessionKind } from "./league-view";
import { viewToPath } from "./routes";
import { isMixFormat, isTeamFormat } from "./session";
import { FULL, targetOf } from "./round-length";
import { SimulationModal } from "./simulation";
import { syncPicked } from "./plan";
import { stageEvent } from "./stage";
import { AutoTeamPreview, chunkPairs, ManualTeamEditor, shuffle } from "./team-pairing";
import {
  Card,
  errMsg,
  Field,
  RichText,
  Stepper,
  Toggle,
} from "./ui";
import { useAsync } from "./useAsync";

const btn =
  "min-h-12 rounded-xl px-4 text-sm font-semibold transition active:scale-95 disabled:cursor-not-allowed disabled:opacity-40";
const primary = `${btn} bg-primary-fixed text-on-primary-fixed hover:bg-primary-fixed-dim`;
const outline = `${btn} border border-outline-variant hover:bg-surface-container-low`;
const input =
  "min-h-11 w-full min-w-0 rounded-xl border border-outline-variant bg-surface-container-lowest px-3 text-base outline-none focus:border-primary focus:ring-2 focus:ring-primary/30 sm:text-sm";

interface Props {
  leagueId: string | null;
  divisionId?: string;
  /** Kosong di liga berdivisi = tanya dulu. */
  kind?: SessionKind;
  onKind: (kind: SessionKind, divisionId?: string) => void;
  onCreated: (eventId: string) => void;
  onCancel: () => void;
}

export function NewSessionScreen(props: Props) {
  const { leagueId, kind } = props;
  const divisionId = kind === "mixed" ? undefined : props.divisionId;
  const leagueQ = useAsync(
    () => (leagueId ? getLeague(leagueId) : Promise.resolve(undefined)),
    [leagueId]
  );
  const league = leagueQ.data;
  const peopleQ = useAsync(
    () => (league ? leaguePeople(league) : Promise.resolve(undefined)),
    [league]
  );
  const eventsQ = useAsync(
    () => (leagueId ? listEvents(leagueId) : Promise.resolve([])),
    [leagueId]
  );
  const division = league?.divisions.find((d) => d.id === divisionId);
  const error = leagueQ.error ?? peopleQ.error ?? eventsQ.error;
  const loaded = eventsQ.data && (!leagueId || (league && peopleQ.data));
  const reload = () => {
    leagueQ.reload();
    peopleQ.reload();
    eventsQ.reload();
  };

  return (
    <div className="mx-auto max-w-2xl space-y-4">
      {error && (
        <p role="alert" className="text-sm text-error">
          Couldn't load the club: {error}{" "}
          <button onClick={reload} className="min-h-11 font-semibold underline">
            Try again
          </button>
        </p>
      )}
      {loaded && league?.divisions.length && (!kind || (kind !== "mixed" && !divisionId)) ? (
        <KindChooser
          league={league}
          events={eventsQ.data!}
          only={divisionId}
          onKind={props.onKind}
          onOpen={props.onCreated}
          onCancel={props.onCancel}
        />
      ) : loaded && !(divisionId && !division) ? (
        <NewSession
          {...props}
          league={league}
          division={division}
          matchday={kind === "matchday" && !!division}
          people={peopleQ.data ?? []}
          events={eventsQ.data!}
          onLeagueChanged={leagueQ.reload}
        />
      ) : (
        <>
          <button onClick={props.onCancel} className={outline}>
            Back
          </button>
          {!error &&
            (leagueQ.loading || peopleQ.loading || eventsQ.loading ? (
              <p className="text-sm text-on-surface-variant">Loading…</p>
            ) : (
              // Jangan diam-diam membuat sesi biasa bila liga/divisinya terhapus.
              <p>{league ? "Division not found." : "Club not found."}</p>
            ))}
        </>
      )}
    </div>
  );
}

/** Memulai sesi terencana: periksa siapa yang datang, lalu aturan pertandingan. */
export function StartPlan({
  plan,
  league,
  loadError,
  onReload,
  onCancel,
}: {
  plan: DbEvent;
  league: League | undefined;
  loadError: string | null;
  /** Muat ulang sesinya: sudah dimulai, atau pesertanya berubah. */
  onReload: () => void;
  onCancel: () => void;
}) {
  const eventsQ = useAsync(() => listEvents(plan.leagueId), [plan.leagueId]);
  const playersQ = useAsync(() => playersByIds(plan.playerIds), [plan.playerIds.join()]);
  const error = eventsQ.error ?? playersQ.error;
  const reload = () => {
    eventsQ.reload();
    playersQ.reload();
  };
  // Nama mengikuti sesinya ("Budi 2"), bukan akunnya: jadwal memakai nama itu.
  const people: Person[] = plan.playerIds.map((id, i) => {
    const p = playersQ.data?.find((x) => x.id === id);
    return {
      playerId: id,
      userId: p && !p.isGuest ? id : null, // hanya penanda "punya akun"
      name: plan.players[i]!,
      username: null,
      role: null,
      gender: p?.gender ?? null,
      divisionId: null,
    };
  });
  return (
    <div className="mx-auto max-w-2xl space-y-4">
      {error && (
        <p role="alert" className="text-sm text-error">
          Couldn't load the players: {error}{" "}
          <button onClick={reload} className="min-h-11 font-semibold underline">
            Try again
          </button>
        </p>
      )}
      {loadError && (
        <p role="alert" className="text-sm text-error">
          {`Couldn't load the session. ${loadError} `}
          <button onClick={onReload} className="min-h-11 font-semibold underline">
            Try again
          </button>
        </p>
      )}
      {eventsQ.data && playersQ.data ? (
        <NewSession
          leagueId={plan.leagueId}
          league={league}
          division={undefined}
          matchday={false}
          people={people}
          events={eventsQ.data}
          plan={plan}
          onLeagueChanged={onReload}
          onCreated={onReload}
          onCancel={onCancel}
        />
      ) : (
        <>
          <button onClick={onCancel} className={outline}>
            Back
          </button>
          {!error && <p role="status" className="text-sm text-on-surface-variant">Loading…</p>}
        </>
      )}
    </div>
  );
}

const divisionNote = (name: string) =>
  `Just for ${name}. Adds points, but nobody moves up or down.`;
const MIXED_NOTE = "Anyone in the club can play. Adds to the club ranking only, and nobody moves up or down.";

function KindChooser({
  league,
  events,
  only,
  onKind,
  onOpen,
  onCancel,
}: {
  league: League;
  events: DbEvent[];
  /** Dari halaman divisi: hanya pilihan divisi ini. */
  only: string | undefined;
  onKind: Props["onKind"];
  onOpen: (eventId: string) => void;
  onCancel: () => void;
}) {
  const divisions = league.divisions.filter((d) => !only || d.id === only);
  const stage = league.currentStage;
  const row = (title: string, note: string, action: string, run: () => void) => (
    <li>
      <button
        onClick={run}
        className="-mx-3 flex min-h-16 w-[calc(100%+1.5rem)] items-center gap-3 rounded-xl p-3 text-left transition hover:bg-surface-container-low"
      >
        <span className="min-w-0 flex-1">
          <span className="block break-words font-semibold">{title}</span>
          <span className="block text-sm text-on-surface-variant">{note}</span>
        </span>
        <span className="shrink-0 text-sm font-semibold text-primary">{action}</span>
      </button>
    </li>
  );
  return (
    <>
      <button onClick={onCancel} className={outline}>
        Cancel
      </button>
      <h2 className="font-display text-2xl font-bold">New session</h2>
      {!divisions.length && <p>Division not found.</p>}
      {divisions.map((d) => {
        const running = stageEvent(league, events, d.id);
        return (
          <Card key={d.id} title={d.name}>
            <ul className="divide-y divide-outline-variant/30">
              {running
                ? row(`Matchday ${stage}`, "Already started", "Open", () =>
                    onOpen(running.id)
                  )
                : row(`Matchday ${stage}`, "Official match. Decides who moves up or down.", "Choose", () =>
                    onKind("matchday", d.id)
                  )}
              {row("Extra session", divisionNote(d.name), "Choose", () =>
                onKind("division", d.id)
              )}
            </ul>
          </Card>
        );
      })}
      {!only && (
        <Card title="All divisions">
          <ul>
            {row("Everyone together", MIXED_NOTE, "Choose", () => onKind("mixed"))}
          </ul>
        </Card>
      )}
    </>
  );
}

const PLAYERS_CHANGED =
  "The players changed while you were checking. Look again, then start.";

function NewSession({
  leagueId,
  league,
  division,
  matchday,
  people,
  events,
  plan,
  onLeagueChanged,
  onCreated,
  onCancel,
}: Pick<Props, "leagueId" | "onCreated" | "onCancel"> & {
  league: League | undefined;
  /** Pesertanya terisi dari divisi ini. */
  division: Division | undefined;
  /** Menentukan naik/turun: memakai aturan liga dan putaran berjalan. */
  matchday: boolean;
  people: Person[];
  events: DbEvent[];
  /** Sesi terencana yang dimulai; pesertanya hanya dari sini. */
  plan?: DbEvent;
  onLeagueChanged: () => void;
}) {
  const [step, setStep] = useState<1 | 2>(1);
  // Liga saat layar dibuka: putaran berikutnya tidak boleh dimulai dari sini.
  const [opened, setOpened] = useState(league);
  const moved = matchday && league!.currentStage !== opened!.currentStage;
  const stage = opened?.currentStage;
  const [initial] = useState(() => ({
    ...initialSettings(events),
    ...(plan && { format: plan.format, courts: plan.courts }),
  }));
  // Matchday & sesi divisi: anggota divisi sudah tercentang. Selain itu mulai dari kosong.
  const [picked, setPicked] = useState<string[]>(() =>
    division
      ? people.filter((p) => p.divisionId === division.id).map((p) => p.playerId)
      : (plan?.playerIds ?? [])
  );
  // Peserta berubah sejak diperiksa: yang baru tercentang, yang sudah dilepas tetap lepas.
  const known = useRef(plan?.playerIds ?? []);
  useEffect(() => {
    if (!plan) return;
    const before = known.current;
    known.current = plan.playerIds;
    const { changed } = syncPicked([], before, plan.playerIds);
    if (!changed) return;
    setPicked((cur) => syncPicked(cur, before, plan.playerIds).picked);
    // Muat ulang yang datang terlambat: jangan mulai dengan daftar yang belum dilihat.
    if (step === 2) {
      go(1);
      setProblem(PLAYERS_CHANGED);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [plan?.playerIds]);
  const [outside, setOutside] = useState<Person[]>([]); // sesi di luar liga
  const [genders, setGenders] = useState<Record<string, Gender>>({});
  const [genderProblem, setGenderProblem] = useState<string | null>(null);

  const [own, setOwn] = useState(initial);
  const [override, setOverride] = useState<typeof own.format | null>(null);
  const [courts, setCourts] = useState(initial.courts);
  const [length, setLength] = useState(FULL);
  const [randomize, setRandomize] = useState(initial.randomize);
  const [pairing, setPairing] = useState<"auto" | "manual">("auto");
  const [manualTeams, setManualTeams] = useState<{ id: string; name: string }[][]>([]);
  const [autoTeams, setAutoTeams] = useState<{ id: string; name: string }[][]>([]);

  const [name, setName] = useState(
    !division
      ? ""
      : matchday
        ? `Matchday ${stage} – ${division.name}`
        : `Extra session – ${division.name}`
  );
  const [description, setDescription] = useState("");
  const [notes, setNotes] = useState("");
  const [photo, setPhoto] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const photoRef = useRef<HTMLInputElement>(null);
  const [visibility, setVisibility] = useState<"inherit" | "private" | "public">(
    leagueId ? "inherit" : "public"
  );
  const [showSim, setShowSim] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const pool = league || plan ? people : outside;
  const players = picked
    .map((id) => pool.find((p) => p.playerId === id))
    .filter((p): p is Person => !!p)
    .map((p) => ({ ...p, gender: genders[p.playerId] ?? p.gender }));
  const refs = players.map((p) => ({ id: p.playerId, name: p.name }));

  // Matchday memakai aturan liga; format boleh diganti hanya bila tidak cocok.
  const leagueMisfit = matchday
    ? formatProblem(league!.matchRules.format, players)
    : null;
  const rules = matchday
    ? {
        ...league!.matchRules,
        format: (leagueMisfit && override) || league!.matchRules.format,
      }
    : own;
  const { format } = rules;
  const isTeam = isTeamFormat(format);
  const isMix = isMixFormat(format);
  const maxCourts = courtLimit(format, players);
  const names = players.map((p) => p.name);
  const ctx = formatProblem(format, players)
    ? null
    : {
        format,
        courts: Math.min(courts, maxCourts),
        active: names,
        teams: isTeam ? pairUp(names) : [],
        genders: Object.fromEntries(
          players.flatMap((p) => (p.gender ? [[p.name, p.gender]] : []))
        ),
      };
  // Matchday selalu penuh, supaya poin antar divisi sebanding.
  const targetRounds = matchday ? null : targetOf(length);

  const order = refs.map((r) => r.id).join(",");
  useEffect(() => {
    if (isTeam && pairing === "auto")
      setAutoTeams(chunkPairs(randomize ? shuffle(refs) : refs));
    // Susun ulang hanya bila peserta, urutan, atau cara acak berubah.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isTeam, pairing, order, randomize]);
  const inSession = (t: { id: string }[]) =>
    t.length === 2 && t.every((p) => picked.includes(p.id));
  // Nama diambil ulang dari peserta: tamu bisa saja baru diganti namanya.
  const teams = (pairing === "auto" ? autoTeams : manualTeams)
    .filter(inSession)
    .map((t) => t.map((p) => refs.find((r) => r.id === p.id) ?? p));
  const cannotStart = startProblem({
    players,
    format,
    teamsReady: teams.length * 2 === players.length,
  });

  const title = plan
    ? plan.name
    : !division
    ? league?.divisions.length
      ? "Everyone together"
      : "New session"
    : matchday
      ? `Matchday ${stage} · ${division.name}`
      : `Extra session · ${division.name}`;
  const startLabel = matchday
    ? `Start Matchday ${stage}`
    : "Start session";

  function go(to: 1 | 2) {
    setStep(to);
    setProblem(null);
    window.scrollTo({ top: 0 });
  }

  async function setGender(p: Person, g: Gender) {
    const before = genders[p.playerId];
    setGenderProblem(null);
    setGenders((cur) => ({ ...cur, [p.playerId]: g }));
    try {
      // Tamu di sesi terbuka belum tentu ada di club.
      await (league && (!plan || league.memberIds.includes(p.playerId))
        ? updateLeaguePlayer(league.id, p.playerId, { gender: g })
        : setPlayerGender(p.playerId, g));
    } catch (e) {
      setGenders(({ [p.playerId]: _, ...rest }) =>
        before ? { ...rest, [p.playerId]: before } : rest
      );
      setGenderProblem(`${p.name}: ${errMsg(e)}`);
    }
  }

  async function start() {
    setBusy(true);
    setProblem(null);
    try {
      if (matchday) {
        // Liga bisa berubah dari HP lain sejak layar ini dibuka.
        const now = await getLeague(league!.id);
        const stale = staleReason(opened!, now, division!.id);
        if (stale) {
          if (now?.currentStage === opened!.currentStage) setOpened(now);
          onLeagueChanged();
          setProblem(stale);
          setBusy(false);
          return;
        }
      }
      const teamNames = isTeam
        ? teams.map((t) => [t[0]!.name, t[1]!.name] as [string, string])
        : [];
      if (plan) {
        await startPlan(plan.id, plan.playerIds, picked, {
          ...own,
          courts: Math.min(courts, maxCourts),
          randomize,
          targetRounds,
          teams: teamNames,
        });
        onCreated(plan.id);
        return;
      }
      const event = await createEvent({
        leagueId,
        divisionId: division?.id,
        stage: matchday ? stage : undefined,
        name: name.trim() || "Untitled Session",
        ...rules,
        courts: Math.min(courts, maxCourts),
        randomizeStart: randomize,
        targetRounds,
        participants: refs,
        teams: teamNames,
        visibility,
        description,
        notes,
        photoUrl: photo,
      });
      onCreated(event.id);
    } catch (e) {
      if (plan) {
        if (isConflict(e)) go(1);
        setProblem(isConflict(e) ? PLAYERS_CHANGED : "Couldn't start the session: " + errMsg(e));
        onLeagueChanged(); // mungkin sebenarnya sudah dimulai, hanya jawabannya yang hilang
        setBusy(false);
        return;
      }
      setProblem(
        (e as { code?: string }).code === "23505"
          ? "This division already has a session for this matchday. Go back and open it."
          : "Couldn't start the session: " + errMsg(e)
      );
      setBusy(false);
    }
  }

  return (
    <>
      <button
        onClick={step === 1 ? onCancel : () => go(1)}
        className="flex min-h-11 items-center gap-1 text-sm font-semibold text-on-surface-variant hover:text-on-surface"
      >
        <span className="material-symbols-outlined text-[18px]">arrow_back</span>
        {step === 1 ? (plan ? "Back" : "Cancel") : plan ? "Who's here?" : "Who's playing?"}
      </button>
      <div>
        <h2 className="break-words font-display text-2xl font-bold">{title}</h2>
        {league && !matchday && league.divisions.length > 0 && (
          <p className="mt-1 text-sm text-on-surface-variant">
            {division ? divisionNote(division.name) : MIXED_NOTE}
          </p>
        )}
      </div>

      {step === 1 && plan ? (
        <WhoIsHere
          plan={plan}
          league={league}
          picked={picked}
          problem={problem}
          onPick={setPicked}
          onAdded={onLeagueChanged}
          onNext={() => go(2)}
        />
      ) : step === 1 ? (
        <WhoIsPlaying
          league={league}
          division={division}
          matchday={matchday}
          pool={pool}
          picked={picked}
          onPick={setPicked}
          onOutside={setOutside}
          onPeopleChanged={onLeagueChanged}
          onNext={() => go(2)}
        />
      ) : (
        <Card title={`Match settings (${players.length} players)`}>
          {matchday ? (
            <div className="mb-4 space-y-3">
              <RulesSummary rules={rules} />
              <p className="text-xs text-on-surface-variant">
                Set for all divisions in{" "}
                <a
                  href={viewToPath({ t: "leagueSettings", id: league!.id })}
                  target="_blank"
                  rel="noreferrer"
                  className="font-semibold text-primary underline"
                >
                  Club settings
                </a>{" "}
                (opens in a new tab).
              </p>
              {leagueMisfit && (
                <div className="space-y-2 rounded-xl bg-surface-container-low p-3">
                  <p className="text-sm">
                    {leagueMisfit} You can fix that, or use another format for this
                    session only.
                  </p>
                  <FormatPicker value={format} onChange={setOverride} />
                </div>
              )}
            </div>
          ) : (
            <>
              <Field label="Format">
                <FormatPicker
                  value={format}
                  onChange={(f) => setOwn({ ...own, format: f })}
                />
              </Field>
              <Field label="Scoring">
                <ScoringFields
                  value={own.scoring}
                  onChange={(scoring) => setOwn({ ...own, scoring })}
                />
              </Field>
            </>
          )}

          <Field label="Courts">
            <Stepper
              value={Math.min(courts, maxCourts)}
              min={1}
              max={maxCourts}
              onChange={setCourts}
            />
            <p className="mt-1 text-xs text-on-surface-variant">
              Up to {maxCourts} with {players.length} players.
            </p>
          </Field>

          {!matchday && <LengthField ctx={ctx} value={length} onChange={setLength} />}

          {isMix && (
            <Field label="Gender">
              {genderProblem && (
                <p role="alert" className="mb-2 text-sm text-error">
                  {genderProblem}
                </p>
              )}
              <ul>
                {players.map((p) => (
                  <li
                    key={p.playerId}
                    className="flex min-h-14 items-center gap-3 border-b border-outline-variant/30 text-sm"
                  >
                    <span className="min-w-0 flex-1 truncate font-semibold">
                      {p.name}
                    </span>
                    {p.userId && pool.find((x) => x.playerId === p.playerId)?.gender ? (
                      <span>{p.gender === "male" ? "Male" : "Female"}</span>
                    ) : (
                      <GenderButtons
                        label={`Gender of ${p.name}`}
                        value={p.gender}
                        onChange={(g) => void setGender(p, g)}
                      />
                    )}
                  </li>
                ))}
              </ul>
            </Field>
          )}

          {isTeam && (
            <Field label="Teams">
              <Toggle
                value={pairing === "auto"}
                onChange={(v) => setPairing(v ? "auto" : "manual")}
                onLabel="Auto"
                offLabel="Manual"
              />
              <div className="mt-3">
                {pairing === "manual" ? (
                  <ManualTeamEditor
                    players={refs}
                    teams={manualTeams}
                    onChange={setManualTeams}
                  />
                ) : (
                  <AutoTeamPreview
                    teams={autoTeams}
                    leftover={refs.filter(
                      (r) => !autoTeams.some((t) => t.some((p) => p.id === r.id))
                    )}
                    onReshuffle={() => setAutoTeams(chunkPairs(shuffle(refs)))}
                  />
                )}
              </div>
            </Field>
          )}

          <div className="space-y-3">
            {!matchday && (
              <RankingFields
                value={own}
                onChange={(patch) => setOwn({ ...own, ...patch })}
              />
            )}
            {plan ? (
              <Field label="Player order">
                <Toggle
                  value={randomize}
                  onChange={setRandomize}
                  onLabel="Shuffle"
                  offLabel="As joined"
                />
              </Field>
            ) : (
            <Fold
              title="Name and details"
              summary={name.trim() || "Untitled Session"}
            >
              <Field label="Session name">
                <input
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. Friday Night Games"
                  aria-label="Session name"
                  className={input}
                />
              </Field>
              <Field label="Photo (optional)">
                <div className="flex flex-wrap items-center gap-3">
                  {photo && (
                    <img src={photo} alt="" className="h-14 w-14 rounded-xl object-cover" />
                  )}
                  <button
                    type="button"
                    disabled={uploading}
                    onClick={() => photoRef.current?.click()}
                    className={outline}
                  >
                    {uploading ? "Uploading…" : photo ? "Change photo" : "Upload photo"}
                  </button>
                  {photo && (
                    <button type="button" onClick={() => setPhoto(null)} className={outline}>
                      Remove photo
                    </button>
                  )}
                </div>
                <input
                  ref={photoRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={async (e) => {
                    const f = e.target.files?.[0];
                    if (!f) return;
                    setUploading(true);
                    setProblem(null);
                    try {
                      setPhoto(await uploadImage(f, "event-photos", 800));
                    } catch (err) {
                      setProblem("Couldn't upload the photo: " + errMsg(err));
                    } finally {
                      setUploading(false);
                    }
                  }}
                />
              </Field>
              <Field label="Description (optional)">
                <input
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  aria-label="Description"
                  className={input}
                />
              </Field>
              <Field label="Notes (optional)">
                <RichText
                  value={notes}
                  onChange={setNotes}
                  placeholder="Rules, schedule, extra info…"
                />
              </Field>
              <Field label="Player order">
                <Toggle
                  value={randomize}
                  onChange={setRandomize}
                  onLabel="Shuffle"
                  offLabel="As picked"
                />
              </Field>
              <Field label="Who can see it">
                <div className="flex flex-wrap gap-1.5">
                  {(
                    [
                      ...(league
                        ? [["inherit", `Same as club (${league.visibility})`]]
                        : []),
                      ["public", "Public"],
                      ["private", "Private"],
                    ] as [typeof visibility, string][]
                  ).map(([key, label]) => (
                    <Chip
                      key={key}
                      active={visibility === key}
                      onClick={() => setVisibility(key)}
                      label={label}
                    />
                  ))}
                </div>
              </Field>
            </Fold>
            )}
          </div>

          <div className="mt-5 space-y-2">
            {problem && (
              <p role="alert" className="text-sm text-error">
                {problem}
              </p>
            )}
            {cannotStart && (
              <p className="text-sm text-on-surface-variant">{cannotStart}</p>
            )}
            <div className="flex gap-2">
              <button
                onClick={() => setShowSim(true)}
                disabled={!ctx}
                className={outline}
              >
                Simulate
              </button>
              <button
                onClick={() => void start()}
                disabled={busy || uploading || moved || !!cannotStart}
                className={`${primary} flex-1`}
              >
                {busy ? (plan ? "Starting…" : "Creating…") : startLabel}
              </button>
            </div>
          </div>
        </Card>
      )}

      {showSim && ctx && (
        <SimulationModal
          names={names}
          format={format}
          courts={ctx.courts}
          genders={ctx.genders}
          target={targetRounds}
          onClose={() => setShowSim(false)}
        />
      )}
    </>
  );
}

/** Peserta rencana; yang tidak datang dilepas centangnya. */
function WhoIsHere({
  plan,
  league,
  picked,
  problem,
  onPick,
  onAdded,
  onNext,
}: {
  plan: DbEvent;
  league: League | undefined;
  picked: string[];
  problem: string | null;
  onPick: (fn: (cur: string[]) => string[]) => void;
  onAdded: () => void;
  onNext: () => void;
}) {
  return (
    <>
      {problem && (
        <p role="alert" className="rounded-xl bg-error-container p-3 text-sm text-on-error-container">
          {problem}
        </p>
      )}
      <Card title="Who's here?">
        <p className="mb-2 text-sm text-on-surface-variant">Untick anyone who didn't come.</p>
        <ul>
          {plan.playerIds.map((id, i) => (
            <li key={id} className="border-b border-outline-variant/30">
              <label className="flex min-h-14 cursor-pointer items-center gap-3 py-2">
                <input
                  type="checkbox"
                  checked={picked.includes(id)}
                  onChange={() =>
                    onPick((cur) =>
                      cur.includes(id)
                        ? cur.filter((x) => x !== id)
                        : plan.playerIds.filter((x) => x === id || cur.includes(x))
                    )
                  }
                  className="h-5 w-5 shrink-0"
                />
                <span className="min-w-0 break-words font-semibold">{plan.players[i]}</span>
              </label>
            </li>
          ))}
        </ul>
      </Card>
      <Card title="Someone else came?">
        <AddPeople event={plan} league={league} onAdded={onAdded} />
      </Card>
      <div className="sticky bottom-20 z-10 rounded-2xl border border-outline-variant/60 bg-surface-container-lowest p-3 shadow-lg md:bottom-4">
        {picked.length < 4 && (
          <p className="mb-2 text-sm text-on-surface-variant">
            {`You need at least 4 players (${picked.length} so far).`}
          </p>
        )}
        <button onClick={onNext} disabled={picked.length < 4} className={`${primary} w-full`}>
          Next: match settings ({picked.length})
        </button>
      </div>
    </>
  );
}

function WhoIsPlaying({
  league,
  division,
  matchday,
  pool,
  picked,
  onPick,
  onOutside,
  onPeopleChanged,
  onNext,
}: {
  league: League | undefined;
  division: Division | undefined;
  matchday: boolean;
  pool: Person[];
  picked: string[];
  onPick: (fn: (cur: string[]) => string[]) => void;
  onOutside: (fn: (cur: Person[]) => Person[]) => void;
  onPeopleChanged: () => void;
  onNext: () => void;
}) {
  const [filter, setFilter] = useState<PeopleFilter>(
    division ? { division: division.id } : "all"
  );
  const [query, setQuery] = useState("");
  const [guest, setGuest] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [renaming, setRenaming] = useState<string | null>(null);

  const mineQ = useAsync(
    () => (league ? Promise.resolve([]) : listPlayers()),
    [!league]
  );

  const chosen = pool.filter((p) => picked.includes(p.playerId));
  const twins = sameName(chosen);
  // Pengganti dari luar divisi tetap terlihat di bawah filter divisinya.
  const shown = league
    ? filterPeople(pool, filter, query).concat(
        division && typeof filter === "object" && filter.division === division.id && !query
          ? chosen.filter((p) => p.divisionId !== division.id)
          : []
      )
    : chosen;
  const blocked =
    chosen.length < 4
      ? `Pick at least 4 players (${chosen.length} so far).`
      : Object.keys(twins).length
        ? "Two players have the same name. Rename one or leave one out."
        : null;

  const toggle = (id: string) =>
    onPick((cur) => (cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id]));
  const add = (ids: string[]) => onPick((cur) => [...new Set([...cur, ...ids])]);

  /** true bila tamu berhasil masuk sesi. */
  async function addGuest(name: string): Promise<boolean> {
    setBusy(true);
    setProblem(null);
    try {
      const g = await pickGuest(
        name,
        (league ? pool : chosen).map((p) => p.name)
      );
      if (typeof g === "string") {
        setProblem(g);
        return false;
      }
      if (league) {
        await setLeagueMembers(league.id, [], [g.id]);
        onPeopleChanged();
      } else {
        addOutside({ ...g, isGuest: true });
      }
      add([g.id]);
      // Tamu baru belum berdivisi: jangan tersembunyi oleh filter lain.
      setFilter(division ? { division: division.id } : "all");
      setQuery("");
      return true;
    } catch (e) {
      setProblem(errMsg(e));
      return false;
    } finally {
      setBusy(false);
    }
  }

  function addOutside(p: {
    id: string;
    name: string;
    isGuest: boolean;
    gender: Gender | null;
  }) {
    onOutside((cur) => [
      ...cur.filter((x) => x.playerId !== p.id),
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
  }

  async function pickOutside(id: string) {
    setProblem(null);
    try {
      const [p] = await playersByIds([id]); // hasil pencarian tidak memuat gender
      if (!p) throw new Error("Player not found.");
      addOutside(p);
      add([id]);
    } catch (e) {
      setProblem("Couldn't add this player: " + errMsg(e));
    }
  }

  return (
    <Card title="Who's playing?">
      <div className="space-y-3">
        {league ? (
          <>
            {pool.length > 8 && (
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Find someone"
                aria-label="Find someone"
                className={input}
              />
            )}
            <FilterChips league={league} value={filter} onChange={setFilter} />
            <div className="flex flex-wrap gap-2">
              <button
                onClick={() => add(shown.map((p) => p.playerId))}
                disabled={!shown.length}
                className={outline}
              >
                Select all shown
              </button>
              <button
                onClick={() => onPick(() => [])}
                disabled={!picked.length}
                className={outline}
              >
                Clear
              </button>
            </div>
          </>
        ) : (
          <PlayerPicker
            registered={mineQ.data ?? []}
            selectedIds={picked}
            onToggle={(p) => void pickOutside(p.id)}
            onAddGuest={addGuest}
          />
        )}

        {shown.length === 0 && (
          <p className="text-sm text-on-surface-variant">
            {!league
              ? "Search for a player above, or add a guest."
              : pool.length
                ? "Nobody here. Try another filter."
                : "This club has no people yet. Add a guest below."}
          </p>
        )}
        <ul>
          {shown.map((p) => {
            const on = picked.includes(p.playerId);
            const home = division && p.divisionId === division.id;
            return (
              <li key={p.playerId} className="border-b border-outline-variant/30">
                <label className="flex min-h-14 cursor-pointer items-center gap-3 py-2">
                  <input
                    type="checkbox"
                    checked={on}
                    onChange={() => toggle(p.playerId)}
                    className="h-5 w-5 shrink-0"
                  />
                  <span className="min-w-0 flex-1">
                    {league ? (
                      <PersonText
                        person={p}
                        division={
                          league.divisions.find((d) => d.id === p.divisionId)?.name ??
                          (league.divisions.length ? "No division" : null)
                        }
                        note={on && twins[p.playerId] && "Same name as another player"}
                      />
                    ) : (
                      <span className="block text-sm">
                        <span className="block truncate font-semibold">{p.name}</span>
                        <span className="block text-xs text-on-surface-variant">
                          {p.userId ? "Account" : "Guest"}
                        </span>
                        {twins[p.playerId] && (
                          <span className="block text-xs text-error">
                            Same name as another player
                          </span>
                        )}
                      </span>
                    )}
                    {matchday && on !== !!home && (
                      <span className="block text-xs text-on-warning-container">
                        {home
                          ? "Absent, stays in the division"
                          : "Substitute, can't go up or down"}
                      </span>
                    )}
                  </span>
                </label>
                {league && on && twins[p.playerId] && !p.userId && (
                  <div className="pb-3 pl-8">
                    {renaming === p.playerId ? (
                      <RenameGuest
                        league={league}
                        person={p}
                        onRenamed={() => {
                          setRenaming(null);
                          onPeopleChanged();
                        }}
                      />
                    ) : (
                      <button onClick={() => setRenaming(p.playerId)} className={outline}>
                        Rename this guest
                      </button>
                    )}
                  </div>
                )}
              </li>
            );
          })}
        </ul>

        {league && (
          <form
            className="flex gap-2"
            onSubmit={async (e) => {
              e.preventDefault();
              if (await addGuest(guest)) setGuest("");
            }}
          >
            <input
              value={guest}
              onChange={(e) => {
                setGuest(e.target.value);
                setProblem(null);
              }}
              placeholder="New guest's name"
              aria-label="New guest's name"
              className={input}
            />
            <button type="submit" disabled={busy || !guest.trim()} className={`${outline} shrink-0`}>
              Add guest
            </button>
          </form>
        )}
        {problem && (
          <p role="alert" className="text-sm text-error">
            {problem}
          </p>
        )}

        <div className="sticky bottom-20 z-10 -mx-2 rounded-2xl border border-outline-variant/60 bg-surface-container-lowest p-3 shadow-lg lg:bottom-4">
          {blocked && (
            <p className="mb-2 text-sm text-on-surface-variant">{blocked}</p>
          )}
          <button onClick={onNext} disabled={!!blocked} className={`${primary} w-full`}>
            Next: match settings ({chosen.length})
          </button>
        </div>
      </div>
    </Card>
  );
}
