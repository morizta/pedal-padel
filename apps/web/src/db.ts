/**
 * Data layer Supabase (async). Menggantikan store.ts (localStorage).
 *
 * Model: pemain & event punya ID (uuid). Identitas yang dipakai ENGINE tetap
 * NAMA pemain (disnapshot di event.player_names) supaya logika/standings tak
 * berubah; player_ids disimpan untuk relasi & history.
 */
import { FunctionsHttpError } from "@supabase/supabase-js";
import { playerMatch, type PlayerMatch, type Ranked, type ResultRow } from "./ranking";
import {
  type MatchResult,
  type Pair,
  type Round,
} from "@pedal/engine";
import type { Format, ScoringConfig, Scores } from "./session";
import { DEFAULT_RULES, type InitialSettings, type MatchRules } from "./match-rules";
import { planTimes, type PlanDraft } from "./plan";
import { mergePeople, type Person } from "./people";
import { scorePatch, type ScoreDraft } from "./scores";
import {
  duplicateName,
  duplicateNameMessage,
  rosterDiff,
} from "./players";
import type { ClubRank } from "./club-ranking";
import { supabase } from "./supabase";

function db() {
  if (!supabase) throw new Error("Supabase is not configured.");
  return supabase;
}

async function currentUserId(): Promise<string | null> {
  const { data } = await db().auth.getSession();
  return data.session?.user.id ?? null;
}

/* ---------- Superadmin (moderasi platform) ---------- */

/** Apakah user saat ini superadmin (baca baris sendiri di tabel superadmins). */
export async function amISuperadmin(): Promise<boolean> {
  const uid = await currentUserId();
  if (!uid) return false;
  const { data } = await db()
    .from("superadmins")
    .select("user_id")
    .eq("user_id", uid)
    .maybeSingle();
  return !!data;
}

/** Jumlah total akun terdaftar (untuk statistik panel admin). */
export async function countProfiles(): Promise<number> {
  const { count } = await db()
    .from("profiles")
    .select("id", { count: "exact", head: true });
  return count ?? 0;
}

/* ---------- Pemain ---------- */

export type Gender = "male" | "female";

export interface Player {
  id: string;
  name: string;
  isGuest: boolean;
  gender: Gender | null;
}

function mapPlayer(r: {
  id: string;
  display_name: string;
  user_id: string | null;
  gender?: string | null;
}): Player {
  return {
    id: r.id,
    name: r.display_name,
    isGuest: !r.user_id,
    gender: (r.gender as Gender | null) ?? null,
  };
}

const PLAYER_COLS = "id,display_name,user_id,gender";

export async function listPlayers(): Promise<Player[]> {
  const owner = await currentUserId();
  if (!owner) return [];
  const { data, error } = await db()
    .from("players")
    .select(PLAYER_COLS)
    .eq("owner_id", owner)
    .is("merged_into", null)
    .order("display_name");
  if (error) throw error;
  return (data ?? []).map(mapPlayer);
}

/** Pemain berdasarkan ID, siapa pun pemiliknya (roster liga lintas admin). */
export async function playersByIds(ids: string[]): Promise<Player[]> {
  if (!ids.length) return [];
  const { data, error } = await db()
    .from("players")
    .select(PLAYER_COLS)
    .in("id", ids)
    .order("display_name");
  if (error) throw error;
  return (data ?? []).map(mapPlayer);
}

/** Semua pemain (untuk panel superadmin). players_read = baca publik. */
export async function adminListPlayers(limit = 1000): Promise<Player[]> {
  const { data, error } = await db()
    .from("players")
    .select(PLAYER_COLS)
    .is("merged_into", null)
    .order("display_name")
    .limit(limit);
  if (error) throw error;
  return (data ?? []).map(mapPlayer);
}

/** Tamu milik user ini dengan nama persis itu (huruf besar/kecil diabaikan). */
export async function findMyGuest(name: string): Promise<Player | null> {
  const owner = await currentUserId();
  if (!owner) return null;
  const { data, error } = await db()
    .from("players")
    .select(PLAYER_COLS)
    .eq("owner_id", owner)
    .is("user_id", null)
    .is("merged_into", null)
    .ilike("display_name", name.trim().replace(/[\\%_]/g, "\\$&"))
    .limit(1);
  if (error) throw error;
  return data?.[0] ? mapPlayer(data[0]) : null;
}

/** Selalu orang baru; cek findMyGuest dulu supaya dua orang tidak menyatu. */
export async function createPlayer(name: string): Promise<Player> {
  const owner = await currentUserId();
  if (!owner) throw new Error("You must be signed in to add a player.");
  const { data, error } = await db()
    .from("players")
    .insert({ display_name: name.trim(), owner_id: owner })
    .select(PLAYER_COLS)
    .single();
  if (error) throw error;
  return mapPlayer(data!);
}

/** Set/ubah gender pemain (untuk format Mix). */
export async function setPlayerGender(
  id: string,
  gender: Gender | null
): Promise<void> {
  const { data, error } = await db()
    .from("players")
    .update({ gender })
    .eq("id", id)
    .select("id");
  if (error) throw error;
  // RLS menolak tanpa error: nol baris berarti bukan pemain milik user ini.
  if (!data?.length)
    throw new Error("Only the account owner can change this, in Profile.");
}

/* ---------- Upload foto ke Supabase Storage (ganti base64) ---------- */

/** Resize gambar → Blob JPEG (di browser, via canvas). */
function resizeToJpegBlob(file: File, max: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const scale = Math.min(1, max / Math.max(img.width, img.height));
        const canvas = document.createElement("canvas");
        canvas.width = Math.round(img.width * scale);
        canvas.height = Math.round(img.height * scale);
        canvas.getContext("2d")!.drawImage(img, 0, 0, canvas.width, canvas.height);
        canvas.toBlob(
          (b) => (b ? resolve(b) : reject(new Error("Resize failed"))),
          "image/jpeg",
          0.82
        );
      };
      img.onerror = reject;
      img.src = reader.result as string;
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

export type ImageBucket = "avatars" | "event-photos" | "league-photos";

/** Resize + unggah gambar ke Storage → kembalikan URL publik (bukan base64). */
export async function uploadImage(
  file: File,
  bucket: ImageBucket,
  max = 512
): Promise<string> {
  const blob = await resizeToJpegBlob(file, max);
  const uid = (await currentUserId()) ?? "anon";
  const path = `${uid}/${Date.now()}-${Math.random().toString(36).slice(2)}.jpg`;
  const { error } = await db()
    .storage.from(bucket)
    .upload(path, blob, { contentType: "image/jpeg", upsert: false });
  if (error) throw error;
  const { data } = db().storage.from(bucket).getPublicUrl(path);
  return data.publicUrl;
}

/** Peta playerId → foto profil (avatar) untuk pemain ber-akun (global). */
export const globalAvatars = () => avatarsOf();

/** ID pemain → foto profil. Tanpa argumen: semua pemain. */
export async function avatarsOf(playerIds?: string[]): Promise<Record<string, string>> {
  const q = db().from("players").select("id,user_id").not("user_id", "is", null);
  const { data: pls } = await (playerIds ? q.in("id", playerIds) : q);
  const userIds = [
    ...new Set((pls ?? []).map((p) => p.user_id).filter(Boolean)),
  ] as string[];
  if (!userIds.length) return {};
  const { data: profs } = await db()
    .from("profiles")
    .select("id,avatar_url")
    .in("id", userIds);
  const avByUser = new Map(
    (profs ?? []).map((p) => [p.id, p.avatar_url as string | null])
  );
  const out: Record<string, string> = {};
  for (const p of pls ?? []) {
    const av = p.user_id ? avByUser.get(p.user_id) : null;
    if (av) out[p.id] = av;
  }
  return out;
}

/** Gender beberapa pemain by id → { id: gender|null } (untuk format Mix). */
export async function gendersForPlayers(
  ids: string[]
): Promise<Record<string, Gender | null>> {
  if (!ids.length) return {};
  const { data, error } = await db()
    .from("players")
    .select("id,gender")
    .in("id", ids);
  if (error) throw error;
  const out: Record<string, Gender | null> = {};
  for (const r of data ?? []) out[r.id] = (r.gender as Gender | null) ?? null;
  return out;
}

export async function deletePlayer(id: string): Promise<void> {
  const { error } = await db().from("players").delete().eq("id", id);
  if (error) throw error;
}

/**
 * Pastikan user yang login punya "self-player" (player tertaut akunnya).
 * Dipanggil saat login → user otomatis bisa dicari & ditambahkan sbg pemain.
 */
export async function ensureSelfPlayer(name: string): Promise<void> {
  const uid = await currentUserId();
  if (!uid) return;
  const { data, error } = await db()
    .from("players")
    .select("id")
    .eq("user_id", uid)
    .limit(1);
  if (error) throw error;
  if (data && data.length > 0) return; // sudah ada
  await db()
    .from("players")
    .insert({ display_name: name.trim() || "Player", user_id: uid, owner_id: uid });
}

export interface AccountHit {
  /** id PLAYER (self-player) untuk ditambahkan sbg peserta. */
  id: string;
  name: string;
  username: string | null;
  avatarUrl: string | null;
}

/** Cari USER akun by nama ATAU username. Hasil membawa username + avatar. */
export async function searchUsers(query: string): Promise<AccountHit[]> {
  const q = query.trim().replace(/^@|[%,]/g, "");
  if (!q) return [];
  const { data: profs, error } = await db()
    .from("profiles")
    .select("id,name,username,avatar_url")
    .or(`name.ilike.%${q}%,username.ilike.%${q}%`)
    .limit(15);
  if (error) throw error;
  if (!profs || profs.length === 0) return [];

  const ids = profs.map((p) => p.id);
  const { data: pls } = await db()
    .from("players")
    .select("id,user_id")
    .in("user_id", ids);
  const byUser = new Map((pls ?? []).map((p) => [p.user_id, p.id]));

  return profs
    .map((pr) => ({
      id: byUser.get(pr.id) ?? "",
      name: pr.name ?? pr.username ?? "Player",
      username: pr.username,
      avatarUrl: pr.avatar_url,
    }))
    .filter((r) => r.id);
}

/** Cek apakah username sudah dipakai (case-insensitive). */
export async function isUsernameTaken(username: string): Promise<boolean> {
  const u = username.trim().toLowerCase();
  if (!u) return false;
  const { data } = await db()
    .from("profiles")
    .select("id")
    .ilike("username", u)
    .limit(1);
  return (data?.length ?? 0) > 0;
}

/* ---------- Profil ---------- */

export interface MyProfile {
  name: string;
  username: string | null;
  avatarUrl: string | null;
}

export async function getMyProfile(): Promise<MyProfile | null> {
  const uid = await currentUserId();
  if (!uid) return null;
  const { data } = await db()
    .from("profiles")
    .select("name,username,avatar_url")
    .eq("id", uid)
    .maybeSingle();
  if (!data) return null;
  return {
    name: data.name ?? "",
    username: data.username,
    avatarUrl: data.avatar_url,
  };
}

export async function updateProfile(patch: {
  name?: string;
  username?: string;
  avatarUrl?: string | null;
}): Promise<void> {
  const uid = await currentUserId();
  if (!uid) throw new Error("You must be signed in.");
  const row: Record<string, unknown> = {};
  if (patch.name !== undefined) row.name = patch.name.trim();
  if (patch.username !== undefined) row.username = patch.username.trim().toLowerCase();
  if (patch.avatarUrl !== undefined) row.avatar_url = patch.avatarUrl;

  const { error } = await db().from("profiles").update(row).eq("id", uid);
  if (error) {
    if (error.code === "23505" || /duplicate|unique/i.test(error.message)) {
      throw new Error("Username is already taken. Try another.");
    }
    throw error;
  }
  // Sinkronkan nama self-player agar konsisten.
  if (patch.name !== undefined) {
    await db().from("players").update({ display_name: row.name }).eq("user_id", uid);
  }
}

/* ---------- Liga ---------- */

/** Divisi di dalam liga (Liga 1 / Liga 2 …), urut level: teratas dulu. */
export interface Division {
  id: string;
  name: string;
  level: number;
  /** Jumlah pemain yang ditukar dengan divisi tepat di bawahnya. */
  swapDown: number;
  memberIds: string[];
}

export interface League {
  id: string;
  name: string;
  description: string | null;
  notes: string | null;
  photoUrl: string | null;
  createdAt: number;
  memberIds: string[];
  visibility: "private" | "public";
  /** Tempat biasa main; mengisi tempat di Plan a session. */
  place: string | null;
  /** Permintaan bergabung yang belum dijawab = "pending". */
  myStatus: "member" | "pending" | null;
  /** Dimasukkan admin dan belum mengizinkan notifikasi HP; hanya diisi getLeague. */
  addedByAdmin?: boolean;
  /** Peran user saat ini di liga ini (null bila bukan anggota). */
  myRole: "owner" | "admin" | "member" | null;
  /** Kosong = liga biasa tanpa promosi/degradasi. */
  divisions: Division[];
  /** Putaran divisi yang sedang berjalan (mulai 1). */
  currentStage: number;
  /** Aturan semua sesi Matchday, supaya poin antar divisi sebanding. */
  matchRules: MatchRules;
}

const LEAGUE_COLS =
  "id,name,description,notes,photo_url,created_at,visibility,place,current_stage,match_rules,league_members(player_id,division_id),league_divisions!league_divisions_league_id_fkey(id,name,level,swap_down)";

function mapLeague(r: any, myRole: League["myRole"] = null): League {
  return {
    id: r.id,
    name: r.name,
    description: r.description ?? null,
    notes: r.notes ?? null,
    photoUrl: r.photo_url ?? null,
    createdAt: Date.parse(r.created_at),
    memberIds: (r.league_members ?? []).map((m: any) => m.player_id),
    visibility: r.visibility ?? "private",
    place: r.place ?? null,
    myStatus: myRole && "member",
    myRole,
    divisions: (r.league_divisions ?? [])
      .map((d: any) => ({
        id: d.id,
        name: d.name,
        level: d.level,
        swapDown: d.swap_down,
        memberIds: (r.league_members ?? [])
          .filter((m: any) => m.division_id === d.id)
          .map((m: any) => m.player_id),
      }))
      .sort((a: Division, b: Division) => a.level - b.level),
    currentStage: r.current_stage ?? 1,
    matchRules: { ...DEFAULT_RULES, ...r.match_rules },
  };
}

/** Liga yang user ikuti (sebagai anggota) — termasuk yang dibuat sendiri. */
/** Sesi terakhir dulu; club yang belum punya sesi memakai tanggal dibuatnya. */
export function recentFirst<T extends { leagues: any }>(rows: T[]): T[] {
  const at = ({ leagues: l }: T) => Date.parse(l.events?.[0]?.created_at ?? l.created_at);
  return [...rows].sort((a, b) => at(b) - at(a));
}

export async function listLeagues(): Promise<League[]> {
  const uid = await currentUserId();
  if (!uid) return [];
  const { data, error } = await db()
    .from("league_users")
    .select(`role, leagues(${LEAGUE_COLS},events!events_league_id_fkey(created_at))`)
    .eq("user_id", uid)
    .eq("status", "member")
    .order("created_at", { referencedTable: "leagues.events", ascending: false })
    .limit(1, { referencedTable: "leagues.events" });
  if (error) throw error;
  return recentFirst((data ?? []).filter((r: any) => r.leagues)).map((r: any) =>
    mapLeague(r.leagues, r.role)
  );
}

export async function getLeague(id: string): Promise<League | undefined> {
  const uid = await currentUserId();
  const { data, error } = await db()
    .from("leagues")
    .select(LEAGUE_COLS)
    .eq("id", id)
    .maybeSingle();
  if (error) throw error;
  if (!data) return undefined;
  if (!uid) return mapLeague(data);
  const { data: mem, error: memError } = await db()
    .from("league_users")
    .select("role,status,opted_in")
    .eq("league_id", id)
    .eq("user_id", uid)
    .maybeSingle();
  if (memError) throw memError; // jangan sampai admin tampak seperti orang luar
  return {
    ...mapLeague(data, mem?.status === "member" ? mem.role : null),
    myStatus: mem?.status ?? null,
    addedByAdmin: mem?.status === "member" && !mem.opted_in,
  };
}

export interface NewLeague {
  name: string;
  visibility?: "private" | "public";
  description?: string;
  notes?: string;
  photoUrl?: string | null;
}

export async function createLeague(input: NewLeague): Promise<League> {
  const owner = await currentUserId();
  if (!owner) throw new Error("You must be signed in to create a club.");
  const { data, error } = await db()
    .from("leagues")
    .insert({
      name: input.name.trim() || "Untitled Club",
      owner_id: owner,
      description: input.description?.trim() || null,
      notes: input.notes?.trim() || null,
      photo_url: input.photoUrl || null,
      visibility: input.visibility ?? "private", // kode undangannya dibuat database
    })
    .select(LEAGUE_COLS)
    .single();
  if (error) throw error;
  return mapLeague(data!);
}

export interface LeaguePatch {
  name?: string;
  description?: string | null;
  notes?: string | null;
  photoUrl?: string | null;
  visibility?: "private" | "public";
  place?: string | null;
  matchRules?: MatchRules;
}

/** Edit pengaturan liga (admin/owner; ditegakkan RLS leagues_update). */
export async function updateLeague(
  id: string,
  patch: LeaguePatch
): Promise<void> {
  const row: Record<string, unknown> = {};
  if (patch.name !== undefined)
    row.name = patch.name.trim() || "Untitled Club";
  if (patch.description !== undefined)
    row.description = patch.description?.trim() || null;
  if (patch.notes !== undefined) row.notes = patch.notes?.trim() || null;
  if (patch.photoUrl !== undefined) row.photo_url = patch.photoUrl || null;
  if (patch.matchRules !== undefined) row.match_rules = patch.matchRules;
  if (patch.visibility !== undefined) row.visibility = patch.visibility;
  if (patch.place !== undefined) row.place = patch.place?.trim() || null;
  const { error } = await db().from("leagues").update(row).eq("id", id);
  if (error) throw error;
}

export async function deleteLeague(id: string): Promise<void> {
  const { error } = await db().from("leagues").delete().eq("id", id);
  if (error) throw error;
}

/**
 * Ubah roster dari `current` (yang dilihat admin) ke `next`. Hanya selisihnya
 * yang ditulis: baris yang tetap menyimpan divisi pemain.
 */
export async function setLeagueMembers(
  leagueId: string,
  current: string[],
  next: string[]
): Promise<void> {
  const { add, remove } = rosterDiff(current, next);
  if (add.length) {
    const { error } = await db()
      .from("league_members")
      .upsert(
        add.map((player_id) => ({ league_id: leagueId, player_id })),
        { ignoreDuplicates: true }
      );
    if (error) throw error;
  }
  if (remove.length) {
    const { error } = await db()
      .from("league_members")
      .delete()
      .eq("league_id", leagueId)
      .in("player_id", remove);
    if (error) throw error;
  }
}

/* ---------- Divisi & promosi/degradasi ---------- */

/** Divisi baru selalu di posisi terbawah. */
export async function createDivision(
  league: League,
  name: string,
  swapDown: number
): Promise<void> {
  const { error } = await db()
    .from("league_divisions")
    .insert({
      league_id: league.id,
      name: name.trim(),
      level: Math.max(0, ...league.divisions.map((d) => d.level)) + 1,
      swap_down: swapDown,
    });
  if (error) throw error;
}

export async function updateDivision(
  id: string,
  patch: { name?: string; swapDown?: number }
): Promise<void> {
  const row: Record<string, unknown> = {};
  if (patch.name !== undefined) row.name = patch.name.trim();
  if (patch.swapDown !== undefined) row.swap_down = patch.swapDown;
  const { error } = await db().from("league_divisions").update(row).eq("id", id);
  if (error) throw error;
}

/** Simpan urutan baru dalam satu perintah (level unik dicek di akhir). */
export async function reorderDivisions(
  leagueId: string,
  rows: Pick<Division, "id" | "name" | "level" | "swapDown">[]
): Promise<void> {
  const { error } = await db()
    .from("league_divisions")
    .upsert(
      rows.map((d) => ({
        id: d.id,
        league_id: leagueId,
        name: d.name,
        level: d.level,
        swap_down: d.swapDown,
      }))
    );
  if (error) throw error;
}

export async function deleteDivision(id: string): Promise<void> {
  const { error } = await db().from("league_divisions").delete().eq("id", id);
  if (error) throw error;
}

/** Semua orang di liga (akun aktif + roster), sama untuk admin mana pun. */
export async function leaguePeople(league: League): Promise<Person[]> {
  const accounts = await listLeagueMembers(league.id);
  const { data, error } = await db()
    .from("players")
    .select(PLAYER_COLS)
    .or(
      [
        `user_id.in.(${accounts.map((a) => a.userId).join(",")})`,
        `id.in.(${league.memberIds.join(",")})`,
      ].join(",")
    );
  if (error) throw error;
  const rows = data ?? [];
  return mergePeople(
    accounts,
    rows.map(mapPlayer),
    Object.fromEntries(rows.map((r) => [r.id, r.user_id])),
    league
  );
}

/** Pindahkan beberapa orang sekaligus (sekaligus masuk roster bila belum). */
export async function movePlayers(
  leagueId: string,
  playerIds: string[],
  divisionId: string | null
): Promise<void> {
  const { error } = await db()
    .from("league_members")
    .upsert(
      playerIds.map((player_id) => ({
        league_id: leagueId,
        player_id,
        division_id: divisionId,
      }))
    );
  if (error) throw error;
}

/** Nama tamu / gender, juga untuk tamu yang dibuat admin lain. */
export async function updateLeaguePlayer(
  leagueId: string,
  playerId: string,
  patch: { name?: string; gender?: Gender }
): Promise<void> {
  const { error } = await db().rpc("update_league_player", {
    lid: leagueId,
    pid: playerId,
    new_name: patch.name ?? null,
    new_gender: patch.gender ?? null,
  });
  if (error) throw error;
}

/** Cabut akses dan tempat di roster sekaligus; hasil lama tetap ada. */
export async function removeFromLeague(
  leagueId: string,
  playerId: string
): Promise<void> {
  const { error } = await db().rpc("remove_from_league", {
    lid: leagueId,
    pid: playerId,
  });
  if (error) throw error;
}

/** Terapkan naik/turun putaran `stage` (atomik; ditolak bila sudah dikonfirmasi). */
/** Data di server sudah berubah sejak dimuat → muat ulang, jangan coba lagi. */
export const isConflict = (e: unknown): boolean =>
  (e as { code?: unknown } | null)?.code === "PT409";

export async function confirmStage(
  leagueId: string,
  stage: number,
  moves: { playerId: string; toDivisionId: string }[],
  reviewed: DbEvent[]
): Promise<void> {
  const { error } = await db().rpc("confirm_stage", {
    lid: leagueId,
    expected_stage: stage,
    moves: moves.map((m) => ({
      player_id: m.playerId,
      to_division_id: m.toDivisionId,
    })),
    seen: Object.fromEntries(reviewed.map((e) => [e.id, e.updatedAt])),
  });
  if (error) throw error;
}

/** Satu perpindahan pemain saat Matchday dikonfirmasi. ID null = sudah dihapus. */
export interface LeagueMove {
  stage: number;
  playerId: string | null;
  playerName: string;
  fromId: string | null;
  toId: string | null;
  fromName: string;
  toName: string;
  direction: "up" | "down";
}

export async function leagueMoves(leagueId: string): Promise<LeagueMove[]> {
  const { data, error } = await db()
    .from("league_moves")
    .select(
      "stage,player_id,player_name,from_division_id,to_division_id,from_name,to_name,direction"
    )
    .eq("league_id", leagueId)
    .order("direction", { ascending: false }) // up dulu
    .order("player_name");
  if (error) throw error;
  return (data ?? []).map((r) => ({
    stage: r.stage,
    playerId: r.player_id,
    playerName: r.player_name,
    fromId: r.from_division_id,
    toId: r.to_division_id,
    fromName: r.from_name,
    toName: r.to_name,
    direction: r.direction,
  }));
}

/* ---------- Sosial: discover / join / anggota ---------- */

export interface DiscoverLeague {
  id: string;
  name: string;
  createdAt: number;
  memberCount: number;
  myStatus: "member" | "pending" | null;
  photoUrl: string | null;
}

/** Liga PUBLIC yang bisa ditemukan & di-request gabung. */
export async function discoverLeagues(q?: string): Promise<DiscoverLeague[]> {
  const uid = await currentUserId();
  let query = db()
    .from("leagues")
    .select("id,name,created_at,photo_url,league_users(user_id,status)")
    .eq("visibility", "public")
    .order("created_at", { ascending: false })
    .limit(50);
  if (q && q.trim()) query = query.ilike("name", `%${q.trim()}%`);
  const { data, error } = await query;
  if (error) throw error;
  return (data ?? []).map((r: any) => {
    const lu = r.league_users ?? [];
    return {
      id: r.id,
      name: r.name,
      createdAt: Date.parse(r.created_at),
      memberCount: lu.filter((m: any) => m.status === "member").length,
      myStatus: uid
        ? (lu.find((m: any) => m.user_id === uid)?.status ?? null)
        : null,
      photoUrl: r.photo_url ?? null,
    };
  });
}

export interface LatestLeague {
  id: string;
  name: string;
  createdAt: number;
  memberCount: number;
  visibility: "private" | "public";
  myStatus: "member" | "pending" | null;
  photoUrl: string | null;
}

/**
 * Liga terbaru GLOBAL (private + public) untuk Beranda. RLS leagues = baca
 * publik; "private" hanya membatasi bergabung, bukan menyembunyikan dari daftar.
 */
export async function latestLeagues(limit = 8): Promise<LatestLeague[]> {
  const uid = await currentUserId();
  const { data, error } = await db()
    .from("leagues")
    .select("id,name,created_at,visibility,photo_url,league_users(user_id,status)")
    .order("created_at", { ascending: false })
    .limit(limit);
  if (error) throw error;
  return (data ?? []).map((r: any) => {
    const lu = r.league_users ?? [];
    return {
      id: r.id,
      name: r.name,
      createdAt: Date.parse(r.created_at),
      memberCount: lu.filter((m: any) => m.status === "member").length,
      visibility: (r.visibility ?? "private") as "private" | "public",
      myStatus: uid
        ? (lu.find((m: any) => m.user_id === uid)?.status ?? null)
        : null,
      photoUrl: r.photo_url ?? null,
    };
  });
}

/** Turnamen publik (untuk halaman Jelajah). */
export async function discoverEvents(q?: string): Promise<DbEvent[]> {
  let query = db()
    .from("events")
    .select(EVENT_COLS)
    .eq("visibility", "public")
    .in("status", ["live", "finished"])
    .order("created_at", { ascending: false })
    .limit(50);
  if (q && q.trim()) query = query.ilike("name", `%${q.trim()}%`);
  const { data, error } = await query;
  if (error) throw error;
  return (data ?? []).map(mapEvent);
}

/** Request gabung liga public → status pending (perlu approval). */
export async function requestJoin(leagueId: string): Promise<void> {
  const { error } = await db().rpc("request_join", { lid: leagueId });
  if (error) throw error;
}

/** Gabung liga private via kode → langsung member. Mengembalikan id liga. */
/** Mengizinkan club yang dimasukkan admin untuk mengirim notifikasi ke HP. */
export async function acceptClub(leagueId: string): Promise<void> {
  const { error } = await db().rpc("accept_club", { lid: leagueId });
  if (error) throw error;
}

export async function joinWithCode(code: string): Promise<string> {
  const { data, error } = await db().rpc("join_with_code", {
    code: code.trim().toUpperCase(),
  });
  if (error) throw error;
  return data as string;
}

/** Undangan di /join/KODE; null = kodenya tidak berlaku. */
export async function clubInvite(
  code: string
): Promise<{ id: string; name: string; photoUrl: string | null; members: number; joined: boolean } | null> {
  const { data, error } = await db().rpc("club_invite", { code });
  if (error) throw error;
  const r = data?.[0];
  return r ? { id: r.id, name: r.name, photoUrl: r.photo_url, members: r.members, joined: r.joined } : null;
}

/** Kode undangan; RLS hanya memberikannya ke admin club. */
export async function clubCode(leagueId: string): Promise<string | null> {
  const { data, error } = await db()
    .from("club_codes")
    .select("code")
    .eq("league_id", leagueId)
    .maybeSingle();
  if (error) throw error;
  return data?.code ?? null;
}

export async function resetClubCode(leagueId: string): Promise<void> {
  const { error } = await db().rpc("reset_club_code", { lid: leagueId });
  if (error) throw error;
}

/** Undang user (oleh admin/owner) → langsung member. */
export async function inviteUser(
  leagueId: string,
  userId: string
): Promise<void> {
  const { error } = await db().rpc("invite_user", {
    lid: leagueId,
    uid: userId,
  });
  if (error) throw error;
}

export interface LeagueMember {
  userId: string;
  status: "pending" | "member";
  role: "owner" | "admin" | "member";
  name: string;
  username: string | null;
  avatarUrl: string | null;
}

/** Daftar anggota + permintaan pending sebuah liga (dengan profil). */
export async function listLeagueMembers(
  leagueId: string
): Promise<LeagueMember[]> {
  const { data: lus, error } = await db()
    .from("league_users")
    .select("user_id,status,role,created_at")
    .eq("league_id", leagueId)
    .order("created_at", { ascending: true });
  if (error) throw error;
  const ids = (lus ?? []).map((m: any) => m.user_id);
  const profs = new Map<string, any>();
  if (ids.length) {
    const { data: ps } = await db()
      .from("profiles")
      .select("id,name,username,avatar_url")
      .in("id", ids);
    for (const p of ps ?? []) profs.set(p.id, p);
  }
  return (lus ?? []).map((m: any) => {
    const p = profs.get(m.user_id);
    return {
      userId: m.user_id,
      status: m.status,
      role: m.role,
      name: p?.name ?? p?.username ?? "Player",
      username: p?.username ?? null,
      avatarUrl: p?.avatar_url ?? null,
    };
  });
}

/** Keluar dari liga (diri sendiri). */
export async function leaveLeague(leagueId: string): Promise<void> {
  const uid = await currentUserId();
  if (uid) await removeMember(leagueId, uid);
}

/** Setujui permintaan gabung (admin/owner). */
export async function approveMember(
  leagueId: string,
  userId: string
): Promise<void> {
  const { error } = await db()
    .from("league_users")
    .update({ status: "member" })
    .eq("league_id", leagueId)
    .eq("user_id", userId);
  if (error) throw error;
}

/** Tolak permintaan / keluarkan anggota (admin/owner) atau keluar sendiri. */
export async function removeMember(
  leagueId: string,
  userId: string
): Promise<void> {
  const { error } = await db()
    .from("league_users")
    .delete()
    .eq("league_id", leagueId)
    .eq("user_id", userId);
  if (error) throw error;
}

/** Angkat/turunkan role anggota (admin/owner; ditegakkan RLS lu_admin_update). */
export async function setMemberRole(
  leagueId: string,
  userId: string,
  role: "admin" | "member"
): Promise<void> {
  const { error } = await db()
    .from("league_users")
    .update({ role })
    .eq("league_id", leagueId)
    .eq("user_id", userId);
  if (error) throw error;
}

export interface AccountUser {
  userId: string;
  name: string;
  username: string | null;
  avatarUrl: string | null;
}

/** Cari user akun (untuk invite) — mengembalikan user_id (= auth/profile id). */
export async function searchAccounts(query: string): Promise<AccountUser[]> {
  const q = query.trim().replace(/^@|[%,]/g, "");
  if (!q) return [];
  const { data, error } = await db()
    .from("profiles")
    .select("id,name,username,avatar_url")
    .or(`name.ilike.%${q}%,username.ilike.%${q}%`)
    .limit(15);
  if (error) throw error;
  return (data ?? []).map((p: any) => ({
    userId: p.id,
    name: p.name ?? p.username ?? "Player",
    username: p.username,
    avatarUrl: p.avatar_url,
  }));
}

/* ---------- Event ---------- */

export interface DbEvent {
  id: string;
  ownerId: string;
  leagueId: string | null;
  name: string;
  format: Format;
  courts: number;
  scoring: ScoringConfig;
  randomizeStart: boolean;
  /** planned dan cancelled: lihat bagian "sesi terencana" di docs/architecture.md. */
  status: "planned" | "live" | "finished" | "cancelled";
  place: string | null;
  endAt: number | null;
  /** Hanya terisi untuk sesi yang direncanakan. */
  capacity: number | null;
  access: "anyone" | "club" | null;
  /** Daftar tunggu, urut; ID pemain. */
  waitIds: string[];
  visibility: "inherit" | "private" | "public";
  description: string | null;
  /** Catatan (HTML dari editor WYSIWYG). */
  notes: string | null;
  /** Foto turnamen (data URL / link). */
  photoUrl: string | null;
  /** Jadwal mulai (ms). null = mulai sekarang/segera. */
  startAt: number | null;
  /** Pengaturan leaderboard sesi (diatur saat buat sesi). */
  standingsSort: "points" | "wins";
  tiebreak: "unique" | "allow" | "skip";
  /** Poin kompensasi (+M) untuk pemain yang main lebih sedikit. */
  compensate: boolean;
  playerIds: string[];
  /** Peserta yang sudah diganti; tetap ada di playerIds. */
  inactiveIds: string[];
  /** Nama peserta (identitas engine). */
  players: string[];
  teams: Pair[];
  rounds: Round[];
  scores: Scores;
  createdAt: number;
  /** Event divisi: divisi & putarannya. null = event biasa. */
  divisionId: string | null;
  stage: number | null;
  /** Jumlah ronde yang dipilih; null = jadwal penuh / tanpa batas. */
  targetRounds: number | null;
  /** Naik tiap jadwal berubah; dikirim balik saat menyimpan. */
  roundsVersion: number;
  /** Teks asli server (mikrodetik): jangan lewat Date. */
  updatedAt: string;
  /** Putarannya sudah dikonfirmasi → hasil terkunci permanen. */
  locked: boolean;
}

const EVENT_COLS =
  "id,league_id,owner_id,name,format,courts,scoring,randomize_start,status,visibility,description,notes,photo_url,start_at,standings_sort,tiebreak,compensate,player_ids,inactive_ids,player_names,teams,rounds,scores,created_at,updated_at,rounds_version,division_id,stage,target_rounds,place,end_at,capacity,access,wait_ids,leagues!events_league_id_fkey(current_stage)";

function mapEvent(r: any): DbEvent {
  return {
    id: r.id,
    ownerId: r.owner_id,
    leagueId: r.league_id,
    name: r.name,
    format: r.format,
    courts: r.courts,
    scoring: r.scoring,
    randomizeStart: r.randomize_start,
    status: r.status,
    place: r.place ?? null,
    endAt: r.end_at ? Date.parse(r.end_at) : null,
    capacity: r.capacity ?? null,
    access: r.access ?? null,
    waitIds: r.wait_ids ?? [],
    visibility: r.visibility ?? "inherit",
    description: r.description ?? null,
    notes: r.notes ?? null,
    photoUrl: r.photo_url ?? null,
    startAt: r.start_at ? Date.parse(r.start_at) : null,
    standingsSort: r.standings_sort ?? "points",
    tiebreak: r.tiebreak ?? "unique",
    compensate: r.compensate ?? true,
    playerIds: r.player_ids ?? [],
    inactiveIds: r.inactive_ids ?? [],
    players: r.player_names ?? [],
    teams: r.teams ?? [],
    rounds: r.rounds ?? [],
    scores: r.scores ?? {},
    createdAt: Date.parse(r.created_at),
    divisionId: r.division_id ?? null,
    stage: r.stage ?? null,
    targetRounds: r.target_rounds ?? null,
    roundsVersion: r.rounds_version,
    updatedAt: r.updated_at,
    locked: r.stage != null && !!r.leagues && r.stage < r.leagues.current_stage,
  };
}

export async function listEvents(
  leagueId?: string | null
): Promise<DbEvent[]> {
  const owner = await currentUserId();
  // Sesi club terbuka untuk siapa pun, juga yang belum masuk.
  if (!owner && typeof leagueId !== "string") return [];
  let q = db()
    .from("events")
    .select(EVENT_COLS)
    .order("created_at", { ascending: false });
  if (leagueId === null) {
    // Turnamen lepas milikku.
    q = q.eq("owner_id", owner).is("league_id", null);
  } else if (typeof leagueId === "string") {
    // Semua sesi liga yang boleh kulihat (RLS yang menyaring).
    q = q.eq("league_id", leagueId);
  } else {
    // Tanpa argumen: semua sesiku (untuk leaderboard/profil).
    q = q.eq("owner_id", owner);
  }
  const { data, error } = await q;
  if (error) throw error;
  return (data ?? []).map(mapEvent);
}

/**
 * Semua sesi yang BOLEH dilihat user (RLS yang menyaring): sesi sendiri +
 * sesi publik + sesi club yang diikuti. Dipakai panel admin dan merge tamu;
 * beda dari listEvents() tanpa arg yang hanya sesi sendiri.
 */
export async function listVisibleEvents(): Promise<DbEvent[]> {
  const { data, error } = await db()
    .from("events")
    .select(EVENT_COLS)
    .order("created_at", { ascending: false });
  if (error) throw error;
  return (data ?? []).map(mapEvent);
}

/** Sesi terbaru siapa pun, untuk Home. */
export async function latestEvents(limit: number): Promise<DbEvent[]> {
  const { data, error } = await db()
    .from("events")
    .select(EVENT_COLS)
    .in("status", ["live", "finished"])
    .order("created_at", { ascending: false })
    .limit(limit);
  if (error) throw error;
  return (data ?? []).map(mapEvent);
}

/**
 * Turnamen yang KUIKUTI: yang kubuat (owner) ATAU yang menyertakan aku sebagai
 * peserta (self-player-ku ada di player_ids). Untuk halaman "Kelola turnamen".
 * Dua query lalu digabung — overlap array via .or() rawan salah-parse koma.
 */
export async function myInvolvedEvents(): Promise<DbEvent[]> {
  const uid = await currentUserId();
  if (!uid) return [];
  const { data: pl, error: plErr } = await db().from("players").select("id").eq("user_id", uid);
  if (plErr) throw plErr;
  const myPlayerIds = (pl ?? []).map((p: any) => p.id as string);

  const queries = [db().from("events").select(EVENT_COLS).eq("owner_id", uid)];
  if (myPlayerIds.length)
    queries.push(
      db().from("events").select(EVENT_COLS).overlaps("player_ids", myPlayerIds),
      db().from("events").select(EVENT_COLS).overlaps("wait_ids", myPlayerIds)
    );

  const byId = new Map<string, DbEvent>();
  for (const { data, error } of await Promise.all(queries)) {
    if (error) throw error;
    for (const row of data ?? []) byId.set(row.id, mapEvent(row));
  }
  return [...byId.values()].sort((a, b) => b.createdAt - a.createdAt);
}

export async function getEvent(id: string): Promise<DbEvent | undefined> {
  const { data, error } = await db()
    .from("events")
    .select(EVENT_COLS)
    .eq("id", id)
    .maybeSingle();
  if (error) throw error;
  return data ? mapEvent(data) : undefined;
}

export interface NewEvent {
  leagueId: string | null;
  name: string;
  format: Format;
  courts: number;
  scoring: ScoringConfig;
  randomizeStart: boolean;
  /** Peserta {id, name}. */
  participants: { id: string; name: string }[];
  /** Tim manual (format tim). Kosong/undefined = auto-pairing. */
  teams?: Pair[];
  /** Visibilitas: inherit (ikut liga) | private | public. Default inherit. */
  visibility?: "inherit" | "private" | "public";
  description?: string;
  /** Catatan (HTML dari editor WYSIWYG). */
  notes?: string;
  /** Foto turnamen (data URL / link). */
  photoUrl?: string | null;
  /** Pengaturan leaderboard sesi. Default points / unique. */
  standingsSort?: "points" | "wins";
  tiebreak?: "unique" | "allow" | "skip";
  /** Poin kompensasi (+M). Default true. */
  compensate?: boolean;
  /** Matchday: keduanya diisi, stage = putaran berjalan. Sesi divisi: tanpa stage. */
  divisionId?: string;
  stage?: number;
  targetRounds: number | null;
}

export async function createEvent(input: NewEvent): Promise<DbEvent> {
  const owner = await currentUserId();
  if (!owner) throw new Error("You must be signed in to create a session.");
  // Ronde menyimpan nama, jadi nama kembar membuat hasil dua orang tertukar.
  const dup = duplicateName(input.participants.map((p) => p.name));
  if (dup) throw new Error(duplicateNameMessage(dup));
  const { data, error } = await db()
    .from("events")
    .insert({
      league_id: input.leagueId,
      owner_id: owner,
      name: input.name.trim() || "Untitled Session",
      format: input.format,
      courts: input.courts,
      scoring: input.scoring,
      randomize_start: input.randomizeStart,
      status: "live",
      visibility: input.visibility ?? "inherit",
      description: input.description?.trim() || null,
      notes: input.notes?.trim() || null,
      photo_url: input.photoUrl || null,
      standings_sort: input.standingsSort ?? "points",
      tiebreak: input.tiebreak ?? "unique",
      compensate: input.compensate ?? true,
      player_ids: input.participants.map((p) => p.id),
      player_names: input.participants.map((p) => p.name),
      teams: input.teams ?? [],
      rounds: [],
      scores: {},
      division_id: input.divisionId ?? null,
      stage: input.stage ?? null,
      target_rounds: input.targetRounds,
    })
    .select(EVENT_COLS)
    .single();
  if (error) throw error;
  return mapEvent(data!);
}

/** Keadaan ringkas sesi untuk menyegarkan layar yang sedang terbuka. */
export async function sessionState(
  id: string
): Promise<{ version: number; status: string; scores: Scores } | null> {
  const { data, error } = await db()
    .from("events")
    .select("rounds_version,status,scores")
    .eq("id", id)
    .maybeSingle();
  if (error) throw error;
  return (
    data && {
      version: data.rounds_version,
      status: data.status,
      scores: data.scores ?? {},
    }
  );
}

/**
 * Simpan skor yang disentuh dan (opsional) jadwal baru dalam satu transaksi.
 * Mengembalikan skor terbaru, termasuk dari pencatat lain.
 */
export async function saveSession(
  id: string,
  version: number,
  dirty: ScoreDraft["dirty"],
  schedule?: { rounds: Round[]; teams: Pair[] }
): Promise<{ version: number; scores: Scores }> {
  const { data, error } = await db().rpc("save_session", {
    eid: id,
    version,
    ...scorePatch(dirty),
    new_rounds: schedule?.rounds ?? null,
    new_teams: schedule?.teams ?? null,
  });
  if (error) throw error;
  return data;
}

/** changed = `index` ronde yang benar-benar berubah menurut server. */
export async function replacePlayerInSession(
  id: string,
  version: number,
  outId: string,
  inId: string
): Promise<{ changed: number[] }> {
  const { data, error } = await db().rpc("replace_player", {
    eid: id,
    version,
    out_id: outId,
    in_id: inId,
  });
  if (error) throw error;
  return data;
}

export async function updateEvent(
  id: string,
  patch: {
    name?: string;
    description?: string;
    notes?: string;
    photoUrl?: string | null;
    status?: string;
    startAt?: number | null;
  }
): Promise<void> {
  const row: Record<string, unknown> = {};
  if (patch.name !== undefined) row.name = patch.name.trim();
  if (patch.description !== undefined)
    row.description = patch.description.trim() || null;
  if (patch.notes !== undefined) row.notes = patch.notes.trim() || null;
  if (patch.photoUrl !== undefined) row.photo_url = patch.photoUrl;
  if (patch.status !== undefined) row.status = patch.status;
  if (patch.startAt !== undefined)
    row.start_at = patch.startAt ? new Date(patch.startAt).toISOString() : null;
  // RLS menolak tanpa error (0 baris), jadi hitung baris yang benar berubah.
  const { data, error } = await db()
    .from("events")
    .update(row)
    .eq("id", id)
    .select("id");
  if (error) throw error;
  if (!data?.length)
    throw new Error("You no longer have access to edit this session.");
}

export async function deleteEvent(id: string): Promise<void> {
  const { error } = await db().from("events").delete().eq("id", id);
  if (error) throw error;
}

// ── Identitas berbasis ID (terjemah saat baca; data tetap simpan nama) ──
// Peta nama→id untuk satu event (player_names[i] ↔ player_ids[i]).
function nameToId(e: DbEvent): Map<string, string> {
  const m = new Map<string, string>();
  e.players.forEach((nm, i) => {
    const id = e.playerIds[i];
    if (id && !m.has(nm)) m.set(nm, id);
  });
  return m;
}

/** Hasil match yang sudah berskor; tim memakai ID pemain (fallback: nama). */
export function eventResultsById(event: DbEvent): MatchResult[] {
  const map = nameToId(event);
  const toId = (nm: string) => map.get(nm) ?? nm; // fallback nama (event lama)
  const out: MatchResult[] = [];
  for (const r of event.rounds) {
    for (const m of r.matches) {
      const s = event.scores[`${r.index}-${m.court}`];
      if (s && s.a + s.b > 0)
        out.push({
          match: {
            court: m.court,
            teamA: [toId(m.teamA[0]!), toId(m.teamA[1]!)] as [string, string],
            teamB: [toId(m.teamB[0]!), toId(m.teamB[1]!)] as [string, string],
          },
          scoreA: s.a,
          scoreB: s.b,
        });
    }
  }
  return out;
}

/** Peta id→nama tampilan (nama terbaru menang; events urut terbaru dulu). */
function buildNameById(events: DbEvent[]): Record<string, string> {
  const nameById: Record<string, string> = {};
  for (const e of events)
    e.playerIds.forEach((id, i) => {
      if (id && !(id in nameById)) nameById[id] = e.players[i] ?? id;
    });
  return nameById;
}

/** Nama pemain milik sebuah akun, mis. pembuat sesi. */
export async function accountName(userId: string): Promise<string | null> {
  const { data, error } = await db()
    .from("players")
    .select("display_name")
    .eq("user_id", userId)
    .limit(1)
    .maybeSingle();
  if (error) throw error;
  return data?.display_name ?? null;
}

/** ID self-player user saat ini (untuk deteksi "saya" di ranking). */
export async function myPlayerId(): Promise<string | null> {
  const uid = await currentUserId();
  if (!uid) return null;
  const { data, error } = await db()
    .from("players")
    .select("id")
    .eq("user_id", uid)
    .limit(1)
    .maybeSingle();
  if (error) throw error;
  return data?.id ?? null;
}

/** ID → nama terbaru; pemain yang sudah dihapus memakai nama terakhirnya di sesi. */
export async function clubNames(league: League, events: DbEvent[]): Promise<Record<string, string>> {
  const names = buildNameById(events);
  const current = await playersByIds([...new Set([...Object.keys(names), ...league.memberIds])]);
  for (const p of current) names[p.id] = p.name;
  return names;
}

/** `since`: ISO, mis. awal bulan; kosong = sepanjang waktu. */
export async function clubRanking(leagueId: string, since?: string): Promise<ClubRank[]> {
  const { data, error } = await db().rpc("club_ranking", { lid: leagueId, since: since ?? null });
  if (error) throw error;
  return (data ?? []).map((r: any) => ({
    divisionId: r.division_id,
    rank: r.rank,
    prevRank: r.prev_rank,
    id: r.player_id,
    name: r.name,
    points: r.points,
    diff: r.diff,
    played: r.played,
    wins: r.wins,
    losses: r.losses,
    ties: r.ties,
  }));
}

// shortcut: Supabase mengirim paling banyak 1.000 baris per permintaan, jadi ranking
// berisi 1.000 teratas dan riwayat 1.000 match terbaru. Muat per halaman bila terlampaui.
const mapRanked = ({ player_id, ...r }: any): Ranked => ({ ...r, id: player_id });

/** Ranking global, peringkat 1 dulu. Hanya akun; tamu tidak tampil. */
export async function globalRanking(): Promise<Ranked[]> {
  const { data, error } = await db().rpc("global_ranking");
  if (error) throw error;
  return (data ?? []).map(mapRanked);
}

/** Posisi satu pemain; null = belum pernah main, atau tamu. */
export async function playerRank(playerId: string): Promise<Ranked | null> {
  const { data, error } = await db()
    .rpc("global_ranking")
    .eq("player_id", playerId)
    .maybeSingle();
  if (error) throw error;
  return data ? mapRanked(data) : null;
}

export async function countSessions(): Promise<number> {
  const { count, error } = await db()
    .from("events")
    .select("id", { count: "exact", head: true });
  if (error) throw error;
  return count ?? 0;
}

const NAMED = (["a1", "a2", "b1", "b2"] as const)
  .map((c) => `${c}:players!match_results_${c}_fkey(id,display_name)`)
  .join(",");

/** Riwayat match seorang pemain (by ID) lintas semua sesi, terbaru dulu. */
export async function playerHistory(playerId: string): Promise<PlayerMatch[]> {
  const { data, error } = await db()
    .from("match_results")
    .select(`event_id,round,score_a,score_b,events!inner(name,format,created_at),${NAMED}`)
    .or(["a1", "a2", "b1", "b2"].map((c) => `${c}.eq.${playerId}`).join(","))
    .order("events(created_at)", { ascending: false })
    .order("event_id")
    .order("round", { ascending: false });
  if (error) throw error;
  return (data ?? []).map((r) => playerMatch(r as unknown as ResultRow, playerId));
}

/** Posisi dan riwayat saya; null dan kosong bila akun ini belum punya pemain. */
export async function myRank(): Promise<Ranked | null> {
  const id = await myPlayerId();
  return id ? playerRank(id) : null;
}

export async function myHistory(): Promise<PlayerMatch[]> {
  const id = await myPlayerId();
  return id ? playerHistory(id) : [];
}

/* ---------- Tamu: klaim dan merge ---------- */

async function rpc<T>(fn: string, args: Record<string, unknown> = {}): Promise<T> {
  const { data, error } = await db().rpc(fn, args);
  if (error) throw error;
  return data as T;
}

export interface ClaimInfo {
  name: string;
  club: string | null;
  matches: number;
  recent: {
    session: string;
    date: string;
    partner: string | null;
    opponents: string[] | null;
    for: number;
    against: number;
  }[];
}

/** Link untuk mengklaim tamu. Tanpa club: hanya untuk penambah tamunya. */
export const createClaim = (leagueId: string | null, playerId: string) =>
  rpc<string>("create_claim", { lid: leagueId, pid: playerId });

/** Minta pemilik akun menyetujui bahwa tamu ini dia. */
export const requestClaim = (leagueId: string, playerId: string, userId: string) =>
  rpc<null>("create_claim", { lid: leagueId, pid: playerId, for_user: userId });

/** Isi halaman klaim, atau alasan linknya tidak berlaku (bukan gangguan jaringan). */
export async function claimInfo(code: string): Promise<ClaimInfo | string> {
  const { data, error } = await db().rpc("claim_info", { code });
  if (error?.code === "P0001") return error.message;
  if (error) throw error;
  return data as ClaimInfo;
}

export const claimGuest = (code: string) => rpc<string>("claim_guest", { code });

export interface ClaimRequest {
  id: string;
  guest: string;
  club: string;
  by: string | null;
  matches: number;
}

export const myClaims = () => rpc<ClaimRequest[]>("my_claims");

export const answerClaim = (id: string, yes: boolean) =>
  rpc<string | null>("answer_claim", { claim_id: id, yes });

export const mergeGuests = (leagueId: string, fromId: string, toId: string) =>
  rpc<string>("merge_guests", { lid: leagueId, from_id: fromId, to_id: toId });

export const adminMerge = (fromId: string, toId: string) =>
  rpc<string>("admin_merge", { from_id: fromId, to_id: toId });

export const undoMerge = (id: string) => rpc<null>("undo_merge", { mid: id });

export interface Merge {
  id: string;
  from: string;
  to: string;
  sessions: number;
  at: number;
  by: string | null;
  joined: boolean;
}

/** Merge yang masih berlaku di satu club, atau ke satu pemain. */
async function merges(of: "club" | "player", id: string): Promise<Merge[]> {
  const { data, error } = await db()
    .from("player_merges")
    .select(
      "id,event_ids,merged_at,merged_by,joined," +
        "from:players!player_merges_from_player_fkey(display_name)," +
        "to:players!player_merges_to_player_fkey(display_name)"
    )
    .or(
      of === "player"
        ? `to_player.eq.${id}`
        : `league_id.eq.${id},roster.cs.[{"league":"${id}"}]`
    )
    .is("undone_at", null)
    .order("merged_at", { ascending: false });
  if (error) throw error;
  const rows = (data ?? []) as any[];
  const who = [...new Set(rows.map((r) => r.merged_by).filter(Boolean))];
  const names = who.length
    ? await db().from("profiles").select("id,name").in("id", who)
    : { data: [], error: null };
  if (names.error) throw names.error;
  const nameOf = new Map((names.data ?? []).map((p) => [p.id, p.name as string | null]));
  return rows.map((r) => ({
    id: r.id,
    from: r.from?.display_name ?? "Deleted player",
    to: r.to?.display_name ?? "Deleted player",
    sessions: r.event_ids.length,
    at: new Date(r.merged_at).getTime(),
    by: nameOf.get(r.merged_by) ?? null,
    joined: r.joined,
  }));
}

/** Juga yang diklaim lewat link tanpa club, bila tempatnya di club ini ikut berubah. */
export const clubMerges = (leagueId: string) =>
  merges("club", leagueId);
export const mergesInto = (playerId: string) => merges("player", playerId);

/** Tamu yang saya tambahkan, dan ke mana ia digabung. */
export async function guestStatus(
  playerId: string
): Promise<{
  mine: boolean;
  /** Club tamu ini yang saya kelola: linknya sekaligus memasukkan ke club itu. */
  clubId: string | null;
  now: { id: string; name: string } | null;
}> {
  const uid = await currentUserId();
  const { data, error } = await db()
    .from("players")
    .select("owner_id,user_id,merged_into")
    .eq("id", playerId)
    .maybeSingle();
  if (error) throw error;
  const now = data?.merged_into ? (await playersByIds([data.merged_into]))[0] : undefined;
  const mine = !!uid && !!data && !data.user_id && data.owner_id === uid;
  let clubId: string | null = null;
  if (mine) {
    const [seats, roles] = await Promise.all([
      db().from("league_members").select("league_id").eq("player_id", playerId),
      db()
        .from("league_users")
        .select("league_id")
        .eq("user_id", uid)
        .eq("status", "member")
        .in("role", ["owner", "admin"]),
    ]);
    if (seats.error ?? roles.error) throw seats.error ?? roles.error;
    const managed = new Set(roles.data!.map((r) => r.league_id));
    clubId = seats.data!.find((s) => managed.has(s.league_id))?.league_id ?? null;
  }
  return {
    mine,
    clubId,
    now: now ? { id: now.id, name: now.name } : null,
  };
}

export async function countMatches(playerId: string): Promise<number> {
  const { count, error } = await db()
    .from("match_results")
    .select("event_id", { count: "exact", head: true })
    .or(["a1", "a2", "b1", "b2"].map((c) => `${c}.eq.${playerId}`).join(","));
  if (error) throw error;
  return count ?? 0;
}

/* ---------- Sesi terencana (bagian 14 di schema.sql) ---------- */

const planRow = (d: PlanDraft) => {
  const { startAt, endAt } = planTimes(d);
  return {
    name: d.name.trim() || "Padel session",
    start_at: new Date(startAt).toISOString(),
    end_at: endAt ? new Date(endAt).toISOString() : null,
    place: d.place.trim() || null,
    capacity: d.capacity,
    access: d.access,
    format: d.format,
    notes: d.notes.trim() || null,
  };
};

/** Simpan rencana baru; hasilnya ID sesi, yang tidak berubah saat dimulai. */
export async function planSession(
  leagueId: string | null,
  d: PlanDraft,
  playing: boolean
): Promise<string> {
  const owner = await currentUserId();
  if (!owner) throw new Error("You must be signed in to plan a session.");
  const myId = playing ? await myPlayerId() : null;
  const me = myId ? await playersByIds([myId]) : [];
  if (playing && !me.length) throw new Error("Couldn't find your player profile. Try again.");
  const { data, error } = await db()
    .from("events")
    .insert({
      ...planRow(d),
      league_id: leagueId,
      owner_id: owner,
      status: "planned",
      // Sesi terbuka tetap tampil di Explore setelah dimulai.
      visibility: d.access === "anyone" ? "public" : "private",
      courts: Math.floor(d.capacity / 4),
      scoring: DEFAULT_RULES.scoring,
      player_ids: me.map((p) => p.id),
      player_names: me.map((p) => p.name),
    })
    .select("id")
    .single();
  if (error) throw error;
  return data.id;
}

export const joinSession = (id: string, waitlist: boolean) =>
  rpc<{ state: "in" | "waiting" | "full" }>("join_session", { eid: id, waitlist });
export const leaveSession = (id: string) => rpc<null>("leave_session", { eid: id });
export const addToSession = (id: string, playerId: string) =>
  rpc<null>("add_to_session", { eid: id, pid: playerId });
export const removeFromSession = (id: string, playerId: string) =>
  rpc<null>("remove_from_session", { eid: id, pid: playerId });
export const editPlan = (id: string, d: PlanDraft) =>
  rpc<null>("edit_plan", { eid: id, patch: planRow(d) });
export const cancelPlan = (id: string) => rpc<null>("cancel_plan", { eid: id });

/** `seen` = peserta yang dilihat pembuatnya; berbeda dari sekarang → PT409. */
export const startPlan = (
  id: string,
  seen: string[],
  finalIds: string[],
  s: InitialSettings & { teams: Pair[]; targetRounds: number | null }
) =>
  rpc<null>("start_plan", {
    eid: id,
    seen,
    final_ids: finalIds,
    settings: {
      format: s.format,
      courts: s.courts,
      scoring: s.scoring,
      randomize_start: s.randomize,
      standings_sort: s.standingsSort,
      tiebreak: s.tiebreak,
      compensate: s.compensate,
      teams: s.teams,
      target_rounds: s.targetRounds,
    },
  });

/** Rencana yang terbuka untuk siapa pun, terdekat dulu. */
export async function upcomingPlans(limit: number): Promise<DbEvent[]> {
  const { data, error } = await db()
    .from("events")
    .select(EVENT_COLS)
    .eq("status", "planned")
    .eq("access", "anyone")
    .gt("start_at", new Date(Date.now() - 24 * 3600_000).toISOString())
    .order("start_at")
    .limit(limit);
  if (error) throw error;
  return (data ?? []).map(mapEvent);
}

/* ---------- Notifikasi (ditulis trigger; klien hanya membaca) ---------- */

export interface Notice {
  id: string;
  kind: string;
  eventId: string | null;
  leagueId: string | null;
  data: Record<string, unknown>;
  at: number;
  read: boolean;
}

/** 50 milik akun ini, yang belum dibaca lebih dulu; terurut dari yang terbaru. */
export async function myNotices(): Promise<Notice[]> {
  const { data, error } = await db()
    .from("notifications")
    .select("id,kind,event_id,league_id,data,created_at,read_at")
    .order("read_at", { ascending: false, nullsFirst: true }) // yang belum dibaca selalu ikut
    .order("created_at", { ascending: false })
    .limit(50);
  if (error) throw error;
  const list = (data ?? []).map((r) => ({
    id: r.id,
    kind: r.kind,
    eventId: r.event_id,
    leagueId: r.league_id,
    data: r.data ?? {},
    at: Date.parse(r.created_at),
    read: r.read_at !== null,
  }));
  return list.sort((a, b) => b.at - a.at);
}

export async function countUnread(): Promise<number> {
  const { count, error } = await db()
    .from("notifications")
    .select("id", { count: "exact", head: true })
    .is("read_at", null);
  if (error) throw error;
  return count ?? 0;
}

export async function readNotices(ids: string[]): Promise<void> {
  const { error } = await db().rpc("read_notifications", { ids });
  if (error) throw error;
}

/* ---------- Notifikasi HP ---------- */

/** Kunci pengirim; null = belum dipasang di server. */
export async function pushKey(): Promise<string | null> {
  const { data, error } = await db().rpc("push_key");
  if (error) throw error;
  return data;
}

export async function savePush(endpoint: string, p256dh: string, auth: string, off: string[]): Promise<void> {
  const { error } = await db().rpc("save_push", { endpoint, p256dh, auth, off });
  if (error) throw error;
}

export async function dropPush(endpoint: string): Promise<void> {
  const { error } = await db().rpc("drop_push", { endpoint });
  if (error) throw error;
}

/** Superadmin: beri tahu database alamat fungsinya, lalu jalankan sekali supaya kuncinya dibuat. */
export async function setupPush(): Promise<void> {
  const { error } = await db().rpc("setup_push", {
    url: import.meta.env.VITE_SUPABASE_URL,
    anon_key: import.meta.env.VITE_SUPABASE_ANON_KEY,
  });
  if (error) throw error;
  const { error: failed } = await db().functions.invoke("push", { body: {} });
  if (failed)
    throw new Error(
      failed instanceof FunctionsHttpError && failed.context.status !== 404
        ? 'The "push" function failed. See its logs in Supabase.'
        : 'Couldn\'t reach the "push" function. Deploy it in Supabase first, then try again.'
    );
}

export async function testPush(): Promise<void> {
  const { error } = await db().rpc("push_test");
  if (error) throw error;
}
