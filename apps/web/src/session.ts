/**
 * Logika sesi pertandingan (state machine) untuk UI.
 *
 * Mendukung 4 format dengan UX sama (main ronde-per-ronde):
 *  - americano       : individual, jadwal di-precompute.
 *  - mexicano        : individual, ronde dinamis dari klasemen pemain.
 *  - team_americano  : pasangan tetap, jadwal di-precompute (rotasi tim).
 *  - team_mexicano   : pasangan tetap, ronde dinamis dari klasemen tim.
 *
 * Engine (matchmaking + standings) tetap murni; di sini hanya orkestrasi state.
 */
import { useCallback, useMemo, useRef, useState } from "react";
import {
  addBalancedRounds,
  generateAmericano,
  nextMexicanoRound,
  generateTeamAmericano,
  nextTeamMexicanoRound,
  generateMixAmericano,
  nextMixicanoRound,
  pairUp,
  rankTeams,
  teamKey,
  computeStandings,
  pickRound,
  type Pair,
  type PlayerId,
  type Round,
  type MatchResult,
} from "@pedal/engine";
import {
  ackScores as ackDraft,
  isScored,
  roundDone,
  setScore,
  viewScores,
  type Score,
  type ScoreDraft,
} from "./scores";
import { bySlot, type Sub } from "./replace";

export type Format =
  | "americano"
  | "mexicano"
  | "team_americano"
  | "team_mexicano"
  | "mix_americano"
  | "mixicano";

export type Gender = "male" | "female";

export function isTeamFormat(f: Format): boolean {
  return f === "team_americano" || f === "team_mexicano";
}
export function isMixFormat(f: Format): boolean {
  return f === "mix_americano" || f === "mixicano";
}
/** Jadwal pasti di awal (semua ronde langsung dibuka). Lawannya: dinamis. */
export function isScheduledFormat(f: Format): boolean {
  return f === "americano" || f === "team_americano" || f === "mix_americano";
}

/** Pisahkan pemain per gender (untuk format Mix), pertahankan urutan. */
function splitByGender(
  players: readonly PlayerId[],
  genders: Record<PlayerId, Gender>
): { males: PlayerId[]; females: PlayerId[] } {
  const males = players.filter((p) => genders[p] === "male");
  const females = players.filter((p) => genders[p] === "female");
  return { males, females };
}

/** Konfigurasi sistem skor. */
export type ScoringConfig =
  | { type: "point"; points: number } // points=0 → jumlah bebas (Undefined)
  | { type: "normal"; mode: "first" | "total"; target: number };

/** Spesifikasi turunan untuk UI picker. */
export interface ScoreSpec {
  /** true → lawan otomatis = max − nilai (total tetap). */
  complement: boolean;
  /** Nilai tertinggi yang bisa dipilih. */
  max: number;
  /** Label ringkas untuk meta bar. */
  label: string;
}

export function scoreSpec(c: ScoringConfig): ScoreSpec {
  if (c.type === "point") {
    return c.points > 0
      ? { complement: true, max: c.points, label: `${c.points} points` }
      : { complement: false, max: 40, label: "free points" };
  }
  return c.mode === "total"
    ? { complement: true, max: c.target, label: `total ${c.target} games` }
    : { complement: false, max: c.target, label: `first to ${c.target}` };
}

export interface SessionConfig {
  name: string;
  format: Format;
  courts: number;
  scoring: ScoringConfig;
  randomizeStart: boolean;
  /** null = jadwal penuh / tanpa batas. */
  targetRounds: number | null;
}

type ScoreKey = string; // `${roundIndex}-${court}`
export type Scores = Record<ScoreKey, { a: number; b: number }>;

function shuffle<T>(arr: readonly T[]): T[] {
  const out = [...arr];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
}

/** Urutkan pemain berdasarkan klasemen; yang belum main ditaruh di akhir. */
export function rankPlayers(
  all: readonly PlayerId[],
  results: readonly MatchResult[]
): PlayerId[] {
  const standings = computeStandings(results);
  const rank = new Map(standings.map((s, i) => [s.playerId, i]));
  return [...all].sort((a, b) => {
    const ra = rank.get(a) ?? Number.POSITIVE_INFINITY;
    const rb = rank.get(b) ?? Number.POSITIVE_INFINITY;
    return ra - rb || a.localeCompare(b);
  });
}

/** Berapa kali tiap pemain sudah istirahat (untuk rotasi bye adil — DEF-3). */
function playerRestCount(rs: readonly Round[]): Record<string, number> {
  const rc: Record<string, number> = {};
  for (const r of rs)
    for (const id of r.resting) rc[id] = (rc[id] ?? 0) + 1;
  return rc;
}

/** Berapa kali tiap TIM (teamKey) sudah istirahat — kedua pemainnya beristirahat. */
function teamRestCount(
  rs: readonly Round[],
  teams: readonly Pair[]
): Record<string, number> {
  const rc: Record<string, number> = {};
  for (const r of rs) {
    const set = new Set(r.resting);
    for (const t of teams)
      if (set.has(t[0]) && set.has(t[1])) {
        const k = teamKey(t);
        rc[k] = (rc[k] ?? 0) + 1;
      }
  }
  return rc;
}

/** Yang menentukan isi ronde baru. */
export interface RoundContext {
  format: Format;
  courts: number;
  /** Tanpa pemain yang sudah diganti. */
  active: PlayerId[];
  teams: Pair[];
  genders: Record<PlayerId, Gender>;
  subs: readonly Sub[];
}

/** Jadwal format terjadwal: penuh, atau tepat `target` ronde yang tetap merata. */
export function scheduledRounds(
  { format, courts, active, teams, genders }: Omit<RoundContext, "subs">,
  target: number | null
): Round[] {
  const { males, females } = splitByGender(active, genders);
  const full =
    format === "team_americano"
      ? generateTeamAmericano(teams, { courts })
      : format === "americano"
        ? generateAmericano(active, { courts })
        : generateMixAmericano(males, females, { courts });
  if (target === null || target === full.length) return full;
  const from = target < full.length ? [] : full;
  return addBalancedRounds(
    format === "team_americano"
      ? { kind: "teams", teams }
      : format === "americano"
        ? { kind: "players", players: active }
        : { kind: "mix", males, females },
    from,
    target - from.length,
    courts
  );
}

const shuffled = (ctx: RoundContext): RoundContext => ({
  ...ctx,
  active: shuffle(ctx.active),
  teams: shuffle(ctx.teams),
});

/** Satu ronde tambahan format terjadwal. */
export function extraRound(ctx: RoundContext, rounds: readonly Round[]): Round {
  const candidates = Array.from({ length: 20 }, () => scheduledRounds(shuffled(ctx), null)).flat();
  const index = Math.max(-1, ...rounds.map((r) => r.index)) + 1;
  return { ...pickRound(candidates, bySlot(rounds, ctx.subs)), index };
}

/** Ronde setelah `before` untuk format dinamis; ronde pertama diacak. */
export function dynamicRound(
  { format, courts, active, teams, genders, subs }: RoundContext,
  before: readonly Round[],
  results: readonly MatchResult[]
): Round {
  const idx = before.length;
  const order = (ids: PlayerId[]) =>
    idx === 0 ? shuffle(ids) : rankPlayers(ids, results);
  if (format === "team_mexicano")
    return nextTeamMexicanoRound(
      idx === 0 ? shuffle(teams) : rankTeams(teams, results),
      idx,
      { courts, restCount: teamRestCount(before, teams) }
    );
  const opts = { courts, restCount: playerRestCount(bySlot(before, subs)) };
  if (format === "mexicano") return nextMexicanoRound(order(active), idx, opts);
  const { males, females } = splitByGender(active, genders);
  return nextMixicanoRound(order(males), order(females), idx, opts);
}

export interface Session {
  config: SessionConfig;
  /** Semua peserta, termasuk yang sudah diganti. */
  players: PlayerId[];
  active: PlayerId[];
  /** Tim tetap (hanya untuk format tim; [] selain itu). */
  teams: Pair[];
  rounds: Round[];
  scores: Scores;
  results: MatchResult[];
  /** null = hapus skor match itu. */
  setMatchScore: (roundIndex: number, court: number, score: Score | null) => void;
  /** Skor server + perubahan yang belum tersimpan. */
  draft: ScoreDraft;
  ackScores: (sent: ScoreDraft["dirty"], remote: Scores) => void;
  /** Semua match di ronde terakhir sudah terisi skor. */
  lastRoundComplete: boolean;
  /** Format terjadwal: selalu; format dinamis: setelah ronde terakhir lengkap. */
  canAddRound: boolean;
  addRound: () => void;
  /** Ronde terakhir tanpa skor dan bukan satu-satunya. */
  canRemoveRound: boolean;
  removeLastRound: () => void;
  reshuffle: () => void;
  reset: () => void;
}

export interface SessionRestore {
  rounds: Round[];
  scores: Scores;
  teams: Pair[];
  /** Skor lokal yang dipertahankan setelah sesi dimuat ulang. */
  dirty?: ScoreDraft["dirty"];
}

export function useSession(
  initial: {
    config: SessionConfig;
    players: PlayerId[];
    restore?: SessionRestore;
    /** Tim ditentukan manual (format tim). Kosong = auto-pairing. */
    initialTeams?: Pair[];
    /** Gender per pemain (untuk format Mix/Mixicano). */
    genders?: Record<PlayerId, Gender>;
    /** Yang sudah diganti: tetap di `players` (klasemen), tidak masuk ronde baru. */
    subs?: readonly Sub[];
  },
  onReset: () => void
): Session {
  const { config, players, restore, initialTeams, genders = {}, subs = [] } = initial;
  const courts = config.courts;
  const active = players.filter((p) => !subs.some(([out]) => out === p));

  // Inisialisasi sekali dari SATU urutan, agar jadwal & ronde-1 konsisten.
  const initRef = useRef<{
    teams: Pair[];
    first: Round[];
  } | null>(null);
  if (!initRef.current) {
    if (restore) {
      // Lanjutkan dari state tersimpan (tanpa generate ulang).
      initRef.current = {
        teams: restore.teams,
        first: restore.rounds,
      };
    } else {
    const ordered = config.randomizeStart ? shuffle(active) : active;
    if (isScheduledFormat(config.format)) {
      // Jadwal pasti → buka SEMUA ronde sekaligus. Tim manual jika initialTeams diisi.
      const teams = !isTeamFormat(config.format)
        ? []
        : initialTeams?.length
          ? initialTeams
          : pairUp(ordered);
      initRef.current = {
        teams,
        first: scheduledRounds(
          { format: config.format, courts, active: ordered, teams, genders },
          config.targetRounds
        ),
      };
    } else if (config.format === "mexicano") {
      initRef.current = {
        teams: [],
        first: [nextMexicanoRound(ordered, 0, { courts })],
      };
    } else if (config.format === "mixicano") {
      const { males, females } = splitByGender(ordered, genders);
      initRef.current = {
        teams: [],
        first: [nextMixicanoRound(males, females, 0, { courts })],
      };
    } else {
      const teams =
        initialTeams && initialTeams.length ? initialTeams : pairUp(ordered);
      initRef.current = {
        teams,
        first: [nextTeamMexicanoRound(teams, 0, { courts })],
      };
    }
    }
  }

  const [rounds, setRounds] = useState<Round[]>(initRef.current.first);
  const [draft, setDraft] = useState<ScoreDraft>({
    remote: restore?.scores ?? {},
    dirty: restore?.dirty ?? {},
  });
  const scores = useMemo(() => viewScores(draft), [draft]);
  const teamsRef = useRef<Pair[]>(initRef.current.teams);

  const setMatchScore = useCallback(
    (roundIndex: number, court: number, score: Score | null) =>
      setDraft((d) => setScore(d, `${roundIndex}-${court}`, score)),
    []
  );
  const ackScores = useCallback(
    (sent: ScoreDraft["dirty"], remote: Scores) =>
      setDraft((d) => ackDraft(d, sent, remote)),
    []
  );
  /** Buang sisa skor (mis. 0-0) milik ronde yang diganti atau dihapus. */
  const clearScores = (gone: readonly Round[]) =>
    setDraft((d) =>
      gone
        .flatMap((r) => r.matches.map((m) => `${r.index}-${m.court}`))
        .filter((key) => viewScores(d)[key])
        .reduce((acc, key) => setScore(acc, key, null), d)
    );

  const results = useMemo<MatchResult[]>(() => {
    const out: MatchResult[] = [];
    for (const r of rounds) {
      for (const m of r.matches) {
        const s = scores[`${r.index}-${m.court}`];
        if (s && s.a + s.b > 0) out.push({ match: m, scoreA: s.a, scoreB: s.b });
      }
    }
    return out;
  }, [rounds, scores]);

  const last = rounds[rounds.length - 1];
  const lastRoundComplete = !!last && roundDone(last, scores);
  const canAddRound = isScheduledFormat(config.format) || lastRoundComplete;
  const canRemoveRound =
    rounds.length > 1 &&
    !last!.matches.some((m) => isScored(scores, `${last!.index}-${m.court}`));

  const ctx: RoundContext = {
    format: config.format,
    courts,
    active,
    teams: teamsRef.current,
    genders,
    subs,
  };

  const addRound = () => {
    if (!canAddRound) return;
    setRounds([
      ...rounds,
      isScheduledFormat(config.format)
        ? extraRound(ctx, rounds)
        : dynamicRound(ctx, rounds, results),
    ]);
  };

  const removeLastRound = () => {
    if (!canRemoveRound) return;
    clearScores([last!]);
    setRounds(rounds.slice(0, -1));
  };

  const reshuffle = () => {
    // Format terjadwal: susun ulang SELURUH jadwal.
    if (isScheduledFormat(config.format)) {
      clearScores(rounds);
      setRounds(scheduledRounds(shuffled(ctx), config.targetRounds));
      return;
    }
    // Format dinamis: acak ulang ronde TERAKHIR saja.
    if (!last) return;
    clearScores([last]);
    const before = rounds.slice(0, -1);
    setRounds([...before, dynamicRound(ctx, before, results)]);
  };

  return {
    config,
    players,
    active,
    teams: teamsRef.current,
    rounds,
    scores,
    results,
    setMatchScore,
    draft,
    ackScores,
    lastRoundComplete,
    canAddRound,
    addRound,
    canRemoveRound,
    removeLastRound,
    reshuffle,
    reset: onReset,
  };
}
