# Halaman Club dan Ranking Implementation Plan (tahap 5)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Halaman club menjawab kapan main lagi, siapa yang di atas, dan cara bergabung; undangan club Private tidak bocor.

**Architecture:** Bagian 15 di `schema.sql`: tabel `club_codes` (hanya terbaca admin), kolom `leagues.place`, dan fungsi `club_ranking`. Web membaca ranking dari fungsi itu; halaman club disusun ulang menjadi Sessions, Ranking, Divisions, People. Halaman baru `/join/KODE` meniru halaman klaim.

**Tech Stack:** Postgres (Supabase), React 18, Vite, Tailwind 4, vitest.

**Spec:** [desain halaman club dan ranking](../specs/2026-12-30-halaman-club-dan-ranking-design.md)

## Global Constraints

- Teks layar bahasa Inggris dengan istilah Club, Session, Ranking, Matchday, Division, People, Guest (`terms.test.ts`). Komentar kode bahasa Indonesia.
- Mobile dulu: 320 px tanpa geser samping, target sentuh minimal 44 px, tidak bergerak saat `prefers-reduced-motion`.
- `schema.sql` aman dijalankan berulang. Tidak ada SQL yang dijalankan ke Supabase; hanya Postgres sementara.
- Identitas pemain selalu ID, bukan nama.
- Commit tanpa trailer Claude. Push hanya ke `feature/divisi-liga` sebagai cadangan.
- Kode undangan yang ada tetap berlaku sampai admin menekan Reset link.

## Review Focus

1. Tab aplikasi lama menyimpan Club settings atau membuat club Private: kode yang berlaku tidak berubah dan tidak kembali terbaca umum (Task 1).
2. Club diubah Public lalu Private lagi: link lama tidak hidup kembali (Task 1).
3. Orang yang sudah anggota atau admin membuka `/join/KODE`: perannya tidak turun, dan layar langsung menawarkan membuka club (Task 1 dan 4).
4. Kueri keanggotaan gagal: halaman tidak menampilkan "Ask to join" kepada anggota (Task 3).
5. Bulan ini belum ada match, atau pemain belum pernah main: tidak ada "#1 this month" palsu (Task 2).

---

### Task 1: Kode undangan dan tempat di database

**Files:**
- Modify: `supabase/schema.sql` (`join_with_code`; bagian 15 di akhir)
- Create: `supabase/tests/club.sql`; Modify: `supabase/tests/run.sh` (jalankan setelah `planned.sql`)

**Interfaces — Produces:**
- `leagues.place text` (maksimal 120 karakter)
- `club_codes(league_id uuid pk, code text unique)`; select hanya `is_league_admin`; tanpa hak tulis
- `club_invite(code text) returns table (id uuid, name text, photo_url text, members int, joined boolean)`; boleh tanpa login; kosong bila kode salah
- `reset_club_code(lid uuid) returns text`; `authenticated`, admin saja
- `join_with_code(code text) returns uuid`; tanda tangan tetap

- [ ] **Step 1: Tes yang gagal** di `club.sql`:
  - club Private baru punya kode 8 karakter; `leagues.join_code` selalu null, juga setelah `update leagues set join_code = 'TABLAMA'`
  - terbaca pemilik: 1 baris; anggota biasa, orang luar, dan `anon`: 0 baris
  - `insert`/`update` ke `club_codes` oleh `authenticated` ditolak (`permission denied`)
  - `reset_club_code`: anggota ditolak "Only club admins"; admin mendapat kode baru; kode lama ditolak "That code is not valid."
  - Private → Public → Private: kodenya berbeda dari semula
  - `join_with_code` oleh admin: perannya tetap `admin`; oleh yang `pending`: menjadi `member`
  - `club_invite` tanpa login: nama dan `members` = jumlah `league_users` berstatus `member`; kode salah: 0 baris
  - tempat 121 karakter ditolak
- [ ] **Step 2:** `run.sh`: sebelum `schema.sql` pertama tidak ada data lama, jadi uji migrasi di akhir. Matikan trigger `hide_join_code` dan `sync_club_code`, hapus baris `club_codes` satu club, isi `join_code = 'LAMA22'`, jalankan `schema.sql`, lalu pastikan kode club itu `LAMA22` dan kolomnya null.
- [ ] **Step 3:** Run `bash supabase/tests/run.sh`. Expected: FAIL `relation "club_codes" does not exist`.
- [ ] **Step 4: Implementasi.** Urutan di bagian 15 penting: tabel dan RLS, salin kode lama, buat kode untuk club Private yang belum punya, kosongkan `join_code`, baru pasang trigger.
  - `new_club_code()`: 8 karakter dari `ABCDEFGHJKLMNPQRSTUVWXYZ23456789`, memakai `gen_random_uuid()` (byte 0-5, 10, 11 saja; byte 6 dan 8 sebagian tetap). Cabut dari `public, anon, authenticated`.
  - Trigger before insert/update: `new.join_code := null`. Trigger after insert/update of visibility: Private tanpa kode dibuatkan, Public dihapus kodenya.
  - `drop trigger if exists` sebelum tiap `create trigger`.
- [ ] **Step 5:** Run ulang. Expected: `SQL tests: OK`.
- [ ] **Step 6:** Commit `feat(db): kode undangan club hanya terbaca admin`.

### Task 2: Ranking club di database

**Files:**
- Modify: `supabase/schema.sql` (bagian 15), `supabase/tests/club.sql`
- Create: `supabase/tests/club-ranking-fixture.json`, `packages/engine/src/standings-fixture.test.ts`, `apps/web/src/club-ranking.ts`, `apps/web/src/club-ranking.test.ts`

**Interfaces — Produces:**
- `club_ranking(lid uuid, since timestamptz default null) returns table (division_id uuid, rank int, prev_rank int, player_id uuid, name text, points float8, diff float8, played int, wins int, losses int, ties int)`; `security invoker`, boleh tanpa login
- `club-ranking.ts`:

```ts
export interface ClubRank {
  divisionId: string | null; rank: number; prevRank: number | null;
  id: string; name: string; points: number; diff: number;
  played: number; wins: number; losses: number; ties: number;
}
export const monthStart: (now?: number) => string; // awal bulan menurut jam HP, ISO
/** Satu grup tanpa nama, atau satu per divisi menurut level, lalu "No division" bila ada isinya. */
export function rankGroups(rows: ClubRank[], divisions: { id: string; name: string }[]): { name: string | null; rows: ClubRank[] }[];
export function myPlace(rows: ClubRank[], me: string | null, divisions: { id: string; name: string }[]): { rank: number; division: string | null } | null; // null bila played = 0
export function movement(r: ClubRank): number; // + naik, - turun, 0 bila prevRank null
```

- [ ] **Step 1: Tes yang gagal.**
  - Fixture: sedikitnya 12 match, 7 pemain, skor seri, dan pasangan yang seri total. `standings-fixture.test.ts` membandingkannya dengan `computeStandings(results, { compensate: false })`; `club.sql` membandingkan fungsi database dengan angka yang sama.
  - `club.sql`: tamu ikut; tamu yang di-merge tampil sebagai akunnya; seri total mendapat nomor yang sama; `since` membatasi menurut `events.created_at`; `prev_rank` = urutan tanpa sesi terakhir dan null untuk pemain baru; anggota divisi yang belum main tampil dengan 0; pemain dengan ID kosong dilewati.
  - `club-ranking.test.ts`: `monthStart` pada tanggal 1 dan 31; `rankGroups` tanpa divisi, dengan divisi kosong, dan dengan "No division"; `myPlace` null untuk `played: 0`; `movement` 3→1 = 2, null = 0.
- [ ] **Step 2:** Run `bash supabase/tests/run.sh` dan `npx vitest run club-ranking` di `apps/web`. Expected: FAIL fungsi dan modul tidak ada.
- [ ] **Step 3: Implementasi.** Bentuk SQL yang sudah dicoba (10.000 match sekitar 34 ms di laptop):

```sql
with r as (
  select m.*, e.created_at as at, e.id as eid from match_results m join events e on e.id = m.event_id
  where e.league_id = lid and (since is null or e.created_at >= since)),
latest as (select eid from r order by at desc, eid desc limit 1),
side as (
  select x.pid, x.f, x.a, r.eid = (select eid from latest) as is_last
  from r cross join lateral (values (a1, score_a, score_b), (a2, score_a, score_b),
                                    (b1, score_b, score_a), (b2, score_b, score_a)) x(pid, f, a)
  where x.pid is not null)
-- lalu: gabung dengan anggota berdivisi, jumlahkan per pemain, dan
-- rank() over (partition by divisi order by poin desc, selisih desc, menang desc),
-- sekali untuk semua match dan sekali tanpa is_last (prev_rank).
```

- [ ] **Step 4:** Run semua tes SQL, engine, dan web. Expected: PASS.
- [ ] **Step 5:** Commit `feat(ranking): ranking club dihitung di database`.

### Task 3: Halaman club

**Files:**
- Modify: `apps/web/src/routes.ts`, `routes.test.ts`, `db.ts`, `league-screen.tsx`, `division-screen.tsx`, `league-settings.tsx`, `plan-form.tsx`, `standings-table.tsx` dan tesnya, `App.tsx` (tab bawaan)
- Create: `apps/web/src/club-header.tsx`, `apps/web/src/club-action.ts`, `apps/web/src/club-action.test.ts`
- Delete: `leagueStandings`, `groupByDivision`, `standings-by-id.ts`, beserta tesnya, bila tidak ada pemakai lain

**Interfaces:**
- Consumes: `club_ranking`, `ClubRank`, `rankGroups`, `myPlace`, `movement`, `leagues.place`
- Produces:
  - `type LeagueTab = "sessions" | "ranking" | "divisions" | "people"`; `leagueTabs(hasDivisions)` membuang `divisions` bila tidak ada
  - `clubRanking(id: string, since?: string): Promise<ClubRank[]>` dan `clubNames(league: League, events: DbEvent[]): Promise<Record<string, string>>` di `db.ts`
  - `League` mendapat `place: string | null` dan `myStatus: "member" | "pending" | null`; `joinCode` dihapus
  - `clubAction(c: { visibility: "private" | "public"; myRole: League["myRole"]; myStatus: League["myStatus"] }): "admin" | "member" | "ask" | "sent" | "private"`

- [ ] **Step 1: Tes yang gagal.**
  - `routes.test.ts`: `?tab=matchday` → `divisions`, `?tab=standings` → `ranking`, `?tab=divisions` di club tanpa divisi → `sessions`, tanpa `tab` → `sessions`
  - `club-action.test.ts`: lima hasil, satu per baris tabel di spec
  - `standings-table.test.tsx`: tanda naik/turun punya teks "up 2" / "down 1" untuk pembaca layar; nomor yang tampil memakai `rank`, jadi seri total bernomor sama
- [ ] **Step 2:** Run `npx vitest run`. Expected: FAIL di tes baru saja.
- [ ] **Step 3: Kepala** (`ClubHeader`): foto (`ClubMark`), nama, `N members`, Public/Private, tempat, deskripsi, lalu tombol menurut `clubAction`:
  - admin: **New session** membuka lembar Play now / Plan a session dengan club ini terpilih (pakai `plus-sheet.tsx`), dan **Invite** (Task 4)
  - member: tidak ada tombol
  - ask: **Ask to join**; belum login: `keepReturn` lalu `openSignIn`. sent: "Request sent" (`role="status"`)
  - private: "Ask an admin for an invite link"
- [ ] **Step 4: Tab.** Sessions: kartu Matchday yang sedang berjalan, daftar sesi, lalu catatan club. Ranking: pilihan **This month** / **All time**, posisimu di atas, tabel per grup, tombol Share. Divisions: panel Matchday, daftar divisi, promosi terakhir. This month kosong (semua `played` 0) → All time terpilih. Tanda naik/turun hanya di All time.
- [ ] **Step 5: Tempat.** Isian "Home court (optional)" di Club settings, dan nilai awal tempat di Plan a session. Tidak menimpa tempat yang sudah diketik.
- [ ] **Step 6:** Run `npx vitest run` dan `npx tsc --noEmit --noUnusedLocals`. Expected: PASS, tanpa galat.
- [ ] **Step 7:** Commit `feat(web): halaman club baru dengan Sessions di depan`.

### Task 4: Undangan

**Files:**
- Create: `apps/web/src/join-screen.tsx`, `apps/web/src/invite-sheet.tsx`
- Modify: `routes.ts`, `routes.test.ts`, `db.ts`, `db.test.ts`, `App.tsx`, `clubs-screen.tsx`, `league-settings.tsx` (teks "join code")

**Interfaces:**
- Consumes: `club_invite`, `reset_club_code`, `club_codes`, `joinWithCode`, `keepReturn`, `ShareLink`
- Produces: `View` `{ t: "join"; code: string }` ↔ `/join/KODE`; `clubInvite(code)`, `clubCode(id)`, `resetClubCode(id)` di `db.ts`; `createLeague`/`updateLeague` tidak lagi menulis `join_code`, dan `genJoinCode` dihapus

- [ ] **Step 1: Tes yang gagal:** `/join/ab12cd34` bolak-balik lewat `pathToView`/`viewToPath`; `/join` tanpa kode → `myLeagues`; `db.ts` tidak lagi memuat `join_code`.
- [ ] **Step 2:** Run `npx vitest run routes db`. Expected: FAIL.
- [ ] **Step 3: Implementasi.**
  - `/join/KODE`: foto, nama, jumlah anggota, **Join club**. Sudah anggota: **Open club**. Kode salah: "This invite link doesn't work anymore. Ask the club for a new one." Gagal memuat: `LoadError`, bukan pesan kode salah. Kode dijadikan huruf besar.
  - Lembar **Invite**: link publik `/club/ID` atau `/join/KODE`, `ShareLink`, dan untuk Private kodenya serta **Reset link** dengan konfirmasi "The old link and code stop working right away."
- [ ] **Step 4:** Run semua tes web dan tsc. Expected: PASS.
- [ ] **Step 5:** Commit `feat(web): undangan club lewat satu link`.

### Task 5: Halaman Ranking dan Home

**Files:**
- Modify: `apps/web/src/App.tsx` (`LeaderboardScreen` pindah ke `ranking-screen.tsx`), `home-screen.tsx`, `routes.ts`, `routes.test.ts`
- Create: `apps/web/src/ranking-screen.tsx`, `apps/web/src/club-table.tsx` (tabel ranking club dari Task 3, dipakai dua layar)

**Interfaces:**
- Consumes: `clubRanking`, `rankGroups`, `myPlace`, `monthStart`
- Produces: `View` `{ t: "leaderboard"; club?: string }` ↔ `/ranking?club=ID`

- [ ] **Step 1: Tes yang gagal:** `/ranking?club=x` bolak-balik; `/ranking` tetap Global.
- [ ] **Step 2:** Run `npx vitest run routes`. Expected: FAIL.
- [ ] **Step 3: Implementasi.** Chip **Global** dan tiap club saya (tanpa login: hanya Global, chip disembunyikan). Your clubs di Home: "#3 this month", atau "#2 in Upper this month"; tidak ditulis bila belum main bulan ini atau gagal dimuat. Satu panggilan per club yang tampil, paling banyak 3.
- [ ] **Step 4:** Run semua tes web dan tsc. Expected: PASS.
- [ ] **Step 5:** Commit `feat(web): ranking club di halaman Ranking dan Home`.

### Task 6: Uji alur, dokumen, dan review

- [ ] **Step 1:** Browser dengan database lokal di 390: undang → buka link tanpa login → masuk → Join club; Ask to join → disetujui; Reset link → link lama ditolak; semua tab; alamat tab lama; Plan a session terisi tempat; club berdivisi dengan Matchday berjalan; Ranking Global dan club; Home. Layout di 320 dan 1280, dan gerak dikurangi.
- [ ] **Step 2:** `docs/architecture.md`, `README.md`, `PRODUCT.md` bila menyebut kode atau tab lama. Tambah kueri hitung sesi club tanpa ID lengkap (di database uji coba 30 Desember 2026: 0 dari 5) untuk dijalankan di prod sebelum rilis:

```sql
select count(*) from events e where league_id is not null
  and exists (select 1 from generate_subscripts(player_names, 1) i where e.player_ids[i] is null);
```

- [ ] **Step 3:** Run tes SQL, engine, web, tsc, dan build. Expected: semua lolos.
- [ ] **Step 4:** Commit, push cadangan, lalu satu review oleh agen terpisah. Perbaiki temuan Critical dan Important dalam satu putaran.
