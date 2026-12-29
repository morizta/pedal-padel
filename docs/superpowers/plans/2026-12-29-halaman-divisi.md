# Halaman Liga & Divisi Implementation Plan (tahap 3)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Tiap divisi punya halaman sendiri, sesi khusus satu divisi bisa dibuat, dan semua orang bisa melihat riwayat naik/turun.

**Architecture:** `confirm_stage` mencatat perpindahan ke tabel baru `league_moves` dalam transaksi yang sama. Jenis sesi ditentukan dari kolom yang sudah ada (`division_id`, `stage`), tanpa kolom baru. Halaman liga menjadi empat tab, sedangkan pengaturan dan halaman divisi menjadi layar sendiri dengan URL sendiri.

**Tech Stack:** TypeScript, React 18, Vite, Tailwind 4, Supabase/Postgres, Vitest.

**Spec:** `docs/superpowers/specs/2026-12-29-manajemen-liga-sesi-design.md`, bagian 1, 2, 7, dan "Perubahan database".

## Global Constraints

- Naik/turun tetap hanya dari sesi Matchday, dan hanya setelah admin mengonfirmasi. Rumus klasemen dan promosi tidak berubah.
- Identitas pemain selalu ID. Riwayat menyimpan salinan nama hanya sebagai cadangan.
- Teks UI bahasa Inggris, komentar kode bahasa Indonesia, HP dulu, target sentuh minimal 44 piksel. Baca `craft-floor.md` milik Impeccable sebelum mengubah UI.
- Kegagalan simpan tampil di dekat aksinya; gagal memuat tidak boleh terlihat seperti daftar kosong; tiap daftar kosong menyebut langkah berikutnya.
- `supabase/schema.sql` aman dijalankan ulang dan hanya diuji di Postgres sementara, tidak pernah di Supabase. Skema dijalankan sebelum aplikasi dirilis.
- Liga biasa tetap bisa dipakai seperti sekarang; tab-nya Standings, Sessions, People.
- Kerja di `feature/divisi-liga`. Commit tanpa trailer Co-Authored-By, tanpa push.
- Di luar tahap ini: ganti pemain di tengah sesi, dan jumlah match di review promosi (tahap 4).

## Review Focus

1. Sesi divisi dibuat atau masih berjalan saat Matchday berjalan → tidak mengubah kesiapan review, usulan naik/turun, atau kunci hasil, dan tidak membekukan penempatan pemain (Task 1, 2).
2. Matchday sebelum fitur ini, tanpa riwayat → tidak ditampilkan sebagai "nobody moved" (Task 2, 4).
3. Pemain yang sudah naik ke Liga 1 → poinnya dari Liga 2 tetap ada di Division points Liga 2, dengan keterangan divisinya sekarang (Task 2, 4).
4. Kembali dari sesi, halaman divisi, atau pengaturan → ke tab dan halaman asal, dan tombol Back tidak membuka lagi formulir sesi yang sudah dikirim (Task 3).
5. Divisi dihapus atau tamu digabung ke akun → riwayat tetap terbaca dan pindah ke akunnya (Task 1).

## File

| File | Tanggung jawab |
|---|---|
| `supabase/schema.sql` (bagian 11 baru; `guard_stage_event` dan `confirm_stage` diubah), `supabase/tests/league-pages.sql` (baru), `run.sh` | Riwayat, sesi divisi, dan ujinya |
| `packages/engine/src/divisions.ts` + tes | `rankDivision` diekspor |
| `apps/web/src/league-view.ts` + `.test.ts` (baru) | Jenis sesi, klasemen satu divisi, pengelompokan riwayat |
| `apps/web/src/routes.ts` + `.test.ts` (baru) | `View`, `viewToPath`, `pathToView`, `useRoutedView` dipindah dari `App.tsx` |
| `apps/web/src/league-screen.tsx` (baru) | Halaman liga dan tab-nya; `LeagueScreen` pindah dari `App.tsx` |
| `apps/web/src/division-screen.tsx` (baru) | Halaman satu divisi |
| `apps/web/src/league-settings.tsx` (baru) | Detail liga, divisi, aturan Matchday, keluar/hapus; menggantikan `EditLeagueModal` dan jendela Manage divisions |
| `apps/web/src/session-list.tsx`, `standings-table.tsx` (baru) | `EventList` dan `StandingsTable` pindah dari `App.tsx`, dipakai dua layar |
| `apps/web/src/new-session.tsx` | Pilihan jenis sesi; sesi divisi |
| `apps/web/src/db.ts` | `leagueMoves`, riwayat saat merge tamu |

---

### Task 1: Database

**Files:** modify `supabase/schema.sql`, `supabase/tests/run.sh`; create `supabase/tests/league-pages.sql`.

**Interfaces — Produces:**
```sql
league_moves (
  id uuid primary key default gen_random_uuid(),
  league_id uuid not null references leagues on delete cascade,
  stage int not null,
  player_id uuid references players on delete set null,
  from_division_id uuid references league_divisions on delete set null,
  to_division_id   uuid references league_divisions on delete set null,
  direction text not null check (direction in ('up', 'down')),
  player_name text not null, from_name text not null, to_name text not null,
  created_at timestamptz not null default now(),
  created_by uuid references auth.users on delete set null
)
```
- RLS: baca untuk semua; tulis hanya superadmin. `confirm_stage` (security definer) mengisi baris sebelum memindahkan pemain, dalam transaksi yang sama. Tanda tangannya tetap.
- Tabel dibuat sebelum definisi `confirm_stage`, jadi skema bisa dijalankan di database kosong.
- `guard_stage_event`: `division_id` tanpa `stage` sah bila divisinya milik `league_id` itu dan pemanggilnya admin liga; tidak bergantung pada `current_stage`. `stage` tanpa `division_id` tetap ditolak. Hanya sesi ber-`stage` yang dikunci setelah konfirmasi.

- [ ] **Step 1: Tulis `league-pages.sql` yang gagal** dan daftarkan di `run.sh`. Kasus:
  - dua sesi divisi untuk divisi yang sama sekaligus → berhasil; divisi milik liga lain → ditolak; `stage` tanpa divisi → ditolak; bukan admin → ditolak;
  - sesi divisi masih `live` dan semua Matchday selesai → `confirm_stage` berhasil;
  - hanya ada sesi divisi → `league_members.division_id` dan `match_rules` masih bisa diubah;
  - setelah konfirmasi, skor sesi divisi yang `live` masih bisa disimpan dan sesinya bisa dihapus, sedangkan Matchday terkunci;
  - `league_moves` berisi tepat pemain yang pindah dengan arah, asal, tujuan, dan nama yang benar; konfirmasi yang ditolak tidak meninggalkan baris;
  - konfirmasi tanpa perpindahan (`swap_down` 0) → tidak ada baris;
  - divisi dan pemain dihapus → baris tetap ada dengan nama; liga dihapus → baris ikut hilang;
  - admin liga dan anonim tidak bisa insert/update/delete `league_moves`; superadmin bisa mengganti `player_id`.
- [ ] **Step 2:** `bash supabase/tests/run.sh` → gagal karena sesi divisi ditolak.
- [ ] **Step 3: Tulis skemanya.** Pesan bila divisi bukan milik liga: `This division is not part of the league. Reload and try again.`
- [ ] **Step 4:** jalankan lagi → `SQL tests: OK`.
- [ ] **Step 5: Commit** `feat(db): sesi divisi dan riwayat naik/turun`.

### Task 2: Data divisi dan riwayat

**Files:** modify `packages/engine/src/divisions.ts` + tes, `apps/web/src/db.ts`; create `apps/web/src/league-view.ts`, `league-view.test.ts`.

**Interfaces — Produces:**
```ts
// engine
/** Urutan yang dipakai untuk naik/turun; planDivisionMoves memakainya juga. */
export function rankDivision(d: DivisionResult): Standing[];

// league-view.ts
export type SessionKind = "matchday" | "division" | "mixed";
export function sessionKind(e: Pick<DbEvent, "divisionId" | "stage">): SessionKind;
/** "Matchday 2 · Liga 1", "Liga 1 session", "All divisions"; "" di liga biasa. */
export function sessionLabel(e: DbEvent, league: League): string;
export interface DivisionTable {
  stage: number; event: DbEvent; standings: Standing[];
  /** Banyaknya baris teratas yang naik dan terbawah yang turun. */
  up: number; down: number;
}
/** Matchday berjalan bila sudah ada sesinya, kalau tidak yang terakhir. */
export function divisionTable(league: League, events: DbEvent[], divisionId: string): DivisionTable | null;
export function divisionPoints(events: DbEvent[], divisionId: string): Standing[];
export interface MatchdayMoves { stage: number; moves: LeagueMove[] }
export function groupMoves(moves: LeagueMove[], divisionId?: string): MatchdayMoves[]; // terbaru dulu

// db.ts
export interface LeagueMove {
  stage: number; playerId: string | null; playerName: string;
  fromId: string | null; toId: string | null; fromName: string; toName: string;
  direction: "up" | "down";
}
export async function leagueMoves(leagueId: string): Promise<LeagueMove[]>;
```
- `divisionTable` memakai `standingsSort` dan `compensate` sesi itu, sama seperti `divisionResults` di `stage.ts`. `up` = `swapDown` divisi di atasnya, `down` = `swapDown` divisi itu sendiri; divisi teratas `up` 0, terbawah `down` 0. Untuk Matchday yang sudah dikonfirmasi `up` dan `down` 0, karena hasil pastinya ada di riwayat.
- `divisionPoints`: poin mentah dari semua sesi dengan `divisionId` itu (Matchday dan sesi divisi), tanpa kompensasi.
- Sesi ber-`stage` yang divisinya sudah dihapus: `sessionKind` tetap `"matchday"`, labelnya `Matchday N`.
- `mergeGuestIntoAccount` memindahkan `league_moves.player_id` dari tamu ke akun sebelum tamu dihapus.

- [ ] **Step 1: Tulis tes yang gagal**
  - engine: `rankDivision` memberi urutan yang sama dengan `planDivisionMoves`, dan pengganti dari luar divisi tidak masuk;
  - `sessionKind` dan `sessionLabel` untuk ketiga jenis, divisi terhapus, dan liga biasa;
  - `divisionTable`: Matchday berjalan didahulukan; bila belum ada, Matchday terakhir dengan garis 0; belum pernah main → null; sesi divisi diabaikan; divisi tengah punya `up` dan `down`;
  - `divisionPoints`: Matchday + sesi divisi dijumlah; sesi campuran dan divisi lain tidak ikut; pemain yang sudah pindah divisi tetap ada;
  - `groupMoves`: terbaru dulu; filter divisi memuat yang masuk dan yang keluar; Matchday tanpa baris tidak muncul.
- [ ] **Step 2:** `npm test` engine dan web → gagal. **Step 3:** implementasikan → lolos, typecheck bersih.
- [ ] **Step 4: Commit** `feat(liga): klasemen divisi dan riwayat naik/turun`.

### Task 3: Alamat dan jalan kembali

**Files:** create `apps/web/src/routes.ts`, `routes.test.ts`; modify `App.tsx`.

**Interfaces — Produces:**
```ts
export type LeagueTab = "matchday" | "divisions" | "standings" | "sessions" | "people";
// View yang berubah:
//   { t: "league"; id: string; tab?: LeagueTab }                 /liga/:id?tab=
//   { t: "division"; id: string; divisionId: string }            /liga/:id/divisi/:divisiId
//   { t: "leagueSettings"; id: string }                          /liga/:id/pengaturan
//   { t: "create"; leagueId; divisionId?; kind?: SessionKind }   /main/baru?liga=&divisi=&jenis=
export function useRoutedView(): {
  view: View;
  go: (v: View, opts?: { replace?: boolean }) => void;
  back: (fallback: View) => void;
};
```
- `go` menandai entri buatan aplikasi di `history.state`. `back` memakai `history.back()` bila entri sekarang bertanda, selain itu `go(fallback, { replace: true })`, misalnya saat halaman dibuka dari tautan.
- Ganti tab memakai `replace`. Setelah sesi atau liga dibuat, formulirnya diganti (`replace`), jadi Back tidak membukanya lagi.
- Tautan lama `/main/baru?liga=&divisi=` tanpa `jenis` berarti Matchday. Tab yang tidak dikenal, atau tidak ada di jenis liga itu, jatuh ke tab pertama.

- [ ] **Step 1: Tulis tes yang gagal:** bolak-balik `viewToPath` → `pathToView` untuk semua View baru; tautan lama; tab ngawur.
- [ ] **Step 2:** jalankan → gagal. **Step 3:** pindahkan dan ubah routing, lalu sambungkan semua `onBack`, `onExit`, `onCancel` liga dan sesi ke `back`.
- [ ] **Step 4:** tes, typecheck, dan build lolos. **Step 5: Commit** `refactor(web): routing ke file sendiri; kembali ke halaman asal`.

### Task 4: Halaman liga dan divisi

**Files:** create `league-screen.tsx`, `division-screen.tsx`, `session-list.tsx`, `standings-table.tsx`; modify `App.tsx`, `divisions.tsx`.

**Interfaces — Produces:** `LeagueScreen({ leagueId, tab, onTab, onNavigate })`, `DivisionScreen({ leagueId, divisionId, onNavigate, onBack })`.

- [ ] **Step 1: Pindahkan** `LeagueScreen`, `EventList`, dan `StandingsTable` tanpa mengubah perilaku; typecheck dan build lolos; commit `refactor(liga): halaman liga ke file sendiri`.
- [ ] **Step 2: Kepala dan tab.** Nama, visibilitas, kode gabung, tombol **New session** (admin), dan ikon gerigi **League settings**. Tab yang sama di HP dan desktop; pakai `role="tablist"`.
  - **Matchday:** status tiap divisi dengan **Start** atau **Open**, **Review promotion** beserta siapa yang ditunggu, **Last promotion** (Matchday terbaru dari `groupMoves`), lalu klasemen total per divisi dengan Share.
  - **Divisions:** kartu tiap divisi berurutan, berisi tingkat, jumlah pemain, status Matchday, dan membuka halamannya.
  - **Sessions:** `EventList` dengan `sessionLabel` dan filter per divisi.
  - **People:** `PeoplePanel`. **Standings** (liga biasa): klasemen sekarang.
- [ ] **Step 3: Halaman divisi.** Kepala berisi nama, tingkat, jumlah pemain, dan **New session** untuk admin yang langsung menawarkan Matchday atau sesi divisi ini. Isinya:
  - **Matchday N** dengan garis naik dan turun pada tabel: `Top 3 go up` / `Bottom 3 go down`. Bila sesinya masih berjalan: `So far`. Bila sudah dikonfirmasi, tanpa garis.
  - **Division points**, dengan keterangan `From Matchdays and Liga 1 sessions. Doesn't affect promotion.` Pemain yang sudah pindah ditandai `Now in Liga 1`, yang tanpa divisi `Not in a division`.
  - **Sessions** divisi itu dan **History**: `Matchday 1 · ▲ Citra from Liga 2 · ▼ Dodi to Liga 2`. Bagian History tidak tampil bila belum ada riwayat.
  - Nama dipakai dari pemain sekarang, dan salinan nama bila pemainnya sudah dihapus. Divisi tidak ditemukan → pesan dan tautan ke liga.
- [ ] **Step 4:** tes, typecheck, dan build lolos. **Step 5: Commit** `feat(liga): halaman liga bertab dan halaman tiap divisi`.

### Task 5: League settings

**Files:** create `league-settings.tsx`; modify `divisions.tsx`, `App.tsx`, `new-session.tsx`.

- [ ] **Step 1: Satu halaman** dengan bagian **League details** (isi `EditLeagueModal`), **Divisions** (isi Manage divisions: urutan, nama, jumlah naik/turun, **Place players** ke tab People), **Matchday rules**, dan **Leave** atau **Delete league**. Isi, penyimpanan langsung, dan kunci selama Matchday berjalan tetap seperti sekarang.
  - Anggota biasa hanya melihat **Leave league**. Orang yang bukan anggota tidak melihat ikon gerigi dan mendapat pesan bila membuka alamatnya.
  - League details disimpan dengan tombol Save. Pergi dengan perubahan yang belum disimpan menanyakan dulu.
- [ ] **Step 2: Buat liga:** pilihan **Regular** atau **With divisions**. Pilihan kedua membuka League settings setelah liga dibuat, dengan petunjuk menambah divisi teratas dulu, lalu menempatkan pemain.
- [ ] **Step 3:** di Match settings, "Manage divisions" menjadi tautan **League settings** yang dibuka di tab browser baru, supaya isian sesi tidak hilang.
- [ ] **Step 4:** tes, typecheck, dan build lolos. **Step 5: Commit** `feat(liga): League settings`.

### Task 6: Jenis sesi

**Files:** modify `new-session.tsx`, `match-rules.ts` + tes, `App.tsx`.

- [ ] **Step 1: Pilihan jenis** untuk liga berdivisi bila `kind` kosong:
  - tiap divisi: **Matchday N** (`Counts for promotion`), atau `Already started` dengan **Open** bila sesinya sudah ada;
  - tiap divisi: **Division session** (`Liga 1 only. Counts for division points, not promotion.`);
  - **Mixed session** (`Anyone can play. Counts only in the league totals.`).
  - Dari halaman divisi hanya pilihan divisi itu yang tampil. Liga biasa langsung ke "Who's playing?".
- [ ] **Step 2: Sesi divisi:** anggota divisi sudah tercentang, boleh mengajak orang luar, tanpa keterangan absen atau pengganti. Aturan bebas dengan isian dari `initialSettings`. Nama bawaan `Liga 1 session`. `createEvent` menerima `divisionId` tanpa `stage`.
- [ ] **Step 3:** tes `initialSettings`: sesi divisi ikut menjadi sumber isian awal, Matchday tidak. Tes, typecheck, dan build lolos.
- [ ] **Step 4: Commit** `feat(sesi): sesi khusus satu divisi`.

### Task 7: Uji alur dan dokumentasi

**Files:** modify `docs/architecture.md`, `README.md`.

- [ ] **Step 1: Browser** dengan Postgres dan API lokal sementara, pada 320, 360, dan 1280 piksel, sebagai pemilik, admin kedua, dan anggota biasa:
  - buat liga **With divisions** dari nol sampai Matchday 1 dikonfirmasi lewat tombol **Confirm**, lalu cek riwayat di tab Matchday dan kedua halaman divisi;
  - sesi divisi dibuat saat Matchday berjalan: review tetap siap dan hasilnya sama;
  - tiap jenis sesi muncul di tempat yang benar: Division points, klasemen total, dan daftar sesi;
  - jalan kembali dari sesi, divisi, dan pengaturan, juga dengan tombol Back browser dan dari tautan langsung;
  - liga biasa dan Matchday lama tanpa riwayat;
  - permintaan gagal di tiap tab.
- [ ] **Step 2:** perbarui dokumentasi (halaman, jenis sesi, `league_moves`).
- [ ] **Step 3:** seluruh tes engine, web, SQL, typecheck, dan build lolos.
- [ ] **Step 4: Commit** `docs: halaman divisi dan riwayat`, lalu satu review akhir.
