# Tamu dan Merge Implementation Plan (tahap 3)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Tamu bisa mengklaim hasil lamanya ke akunnya, admin club bisa menggabungkan dua tamu, dan semua penggabungan bisa dibatalkan.

**Architecture:** Satu fungsi database menukar ID pemain di sesi, roster, dan riwayat naik/turun dalam satu transaksi, lalu mencatat apa yang berubah supaya bisa dibalik. Klaim lewat link dan lewat akun memakai fungsi yang sama dengan aturan izin masing-masing. Jadwal, skor, dan nama di sesi tidak disentuh.

**Tech Stack:** Postgres (Supabase) RPC `security definer`, supabase-js, React 18, vitest, `supabase/tests/run.sh`.

**Spec:** [desain tahap 3](../specs/2026-12-29-tamu-dan-merge-design.md)

## Global Constraints

- `schema.sql` aman dijalankan ulang; tidak ada data lama yang dihapus. Tamu yang digabung tidak dihapus.
- Merge hanya mengubah `events.player_ids`, `events.inactive_ids`, `league_members`, `league_users`, dan `league_moves`. `rounds`, `scores`, `teams`, dan `player_names` tidak pernah.
- Semua atau tidak sama sekali: satu panggilan RPC, satu transaksi.
- Kode link: 32 karakter acak, sekali pakai, 30 hari, tidak bisa dibaca lewat API.
- Tidak ada SQL yang dijalankan ke project Supabase; pengguna menjalankannya sendiri, database uji coba dulu.
- Teks layar Inggris, komentar kode Indonesia, mobile-first, target ≥ 44px, kontras ≥ 4,5:1.
- Commit tanpa trailer Claude.

## Review Focus

- **Orang yang tidak berhak** memanggil RPC langsung: admin club lain, anggota biasa, atau akun yang bukan tujuan permintaan. (Task 1, 2)
- **Dua orang menekan link yang sama bersamaan:** hanya satu yang berhasil, yang lain mendapat pesan. (Task 2)
- **Undo lama sesudahnya:** pemain sudah naik divisi, main sesi baru, atau hasilnya sudah digabung lagi. (Task 1)
- **Login di tengah klaim** dengan Google, email, atau verifikasi email: kembali ke halaman klaim. (Task 4)
- **Tab lama** yang masih menampilkan tamu yang sudah digabung lalu memakainya di sesi baru. (Task 1)

---

### Task 1: Inti merge dan pembatalan di database

**Files:**
- Modify: `supabase/schema.sql` (bagian 13); Create: `supabase/tests/merge.sql`; Modify: `supabase/tests/run.sh` (setelah `ranking.sql`)

**Interfaces:**
- Produces:
  - `players.merged_into uuid references players on delete set null`
  - tabel `player_merges(id, from_player, to_player, league_id, event_ids uuid[], roster jsonb, move_ids uuid[], joined boolean, started_by, merged_by, merged_at, undone_at, undone_by)`; semua boleh membaca, tidak ada yang boleh menulis
  - `do_merge(from_id uuid, to_id uuid, lid uuid, starter uuid, joined boolean) returns uuid`, `execute` dicabut dari semua peran
  - `undo_merge(mid uuid) returns void`, untuk `authenticated`
  - `admin_merge(from_id uuid, to_id uuid) returns uuid`, khusus superadmin

- [ ] **Step 1: Tulis `merge.sql` yang gagal.** Siapkan satu club berdivisi dengan tamu yang punya: sesi biasa, sesi selesai, Matchday terkunci, Matchday berjalan, sesi tempat ia sudah diganti (`inactive_ids`), dan satu baris `league_moves`. Buktikan:
  - `admin_merge` memindahkan semuanya; `match_results` hanya berisi ID tujuan; `rounds`, `scores`, `teams`, `player_names` tidak berubah;
  - `undo_merge` mengembalikan `events`, `match_results`, `league_members`, `league_moves` sama persis (`except` dua arah kosong);
  - akun yang belum ada di roster mengambil tempat dan divisi tamunya, juga saat Matchday berjalan;
  - akun yang sudah punya divisi mempertahankan divisinya; kalau Matchday club itu sedang berjalan → ditolak `This matchday has started`;
  - sesi yang sama → ditolak `both played in "<nama sesi>"`, dan tidak ada yang berubah;
  - tamu yang sudah digabung, tujuan yang sudah digabung, asal berupa akun, dan diri sendiri → ditolak;
  - undo setelah tujuan naik divisi: tamu mendapat tempat **yang sekarang**, dan sesi baru sesudah merge tetap milik tujuan;
  - A→B lalu B→C: undo A ditolak `Undo the merge into "C" first`; undo B lalu A berhasil;
  - undo dua kali → ditolak `already undone`;
  - undo oleh orang luar → ditolak; oleh pemilik akun, pemulai, admin club, superadmin → boleh;
  - `insert`/`update` sesi atau roster dengan tamu yang sudah digabung → ditolak `"A" is now "B". Reload and choose again.`
- [ ] **Step 2: Jalankan** `bash supabase/tests/run.sh` → gagal: `function admin_merge does not exist`.
- [ ] **Step 3: Implementasi `do_merge`.**
  - Kunci kedua baris `players` menurut urutan ID (`for update`), periksa syarat, lalu periksa sesi bersama.
  - Tukar dengan `array_replace` di `player_ids` dan `inactive_ids`; simpan ID sesinya.
  - Roster per club: kalau tujuan belum punya baris, `update league_members set player_id`. Kalau sudah punya, simpan baris tamu di `roster`, hapus, dan isi divisi tujuan hanya bila kosong.
  - `set_config('sicopa.merge', 'on', true)` selama transaksi. `guard_division_member` dan `guard_roster_insert` melewatkan perubahan bila tanda ini menyala, karena susunan divisinya tidak berubah. Tolak sendiri kasus dua divisi saat Matchday berjalan. Matikan lagi di akhir fungsi.
  - `merged_into` diisi terakhir.
- [ ] **Step 4: Implementasi `undo_merge`.** Balikkan hanya baris yang tercatat. Kalau tujuan tidak punya tempat di roster sebelum merge, baris yang sekarang dikembalikan ke tamu beserta divisinya sekarang. `joined` → hapus `league_users` tujuan bila perannya masih `member`.
- [ ] **Step 5: Trigger `guard_merged_player`** di `events` (insert, atau `player_ids` berubah) dan `league_members`.
- [ ] **Step 6: Jalankan** → `SQL tests: OK`. Commit `feat(db): merge pemain dalam satu langkah dan bisa dibatalkan`.

### Task 2: Klaim dan izin

**Files:**
- Modify: `supabase/schema.sql`, `supabase/tests/merge.sql`

**Interfaces:**
- Consumes: `do_merge` (Task 1).
- Produces:
  - tabel `guest_claims(id, code unique, player_id, league_id, for_user, created_by, created_at, expires_at, closed_at, merge_id)`; RLS aktif tanpa policy, semua hak dicabut
  - `can_manage_guest(lid uuid, pid uuid) returns boolean`
  - `create_claim(lid uuid, pid uuid, for_user uuid default null) returns text` (kode; null bila untuk akun)
  - `claim_info(code text) returns jsonb` → `{name, club, matches, recent: [{session, date, partner, opponents, for, against}]}`, juga untuk `anon`
  - `claim_guest(code text) returns uuid`; `my_claims() returns jsonb`; `answer_claim(claim_id uuid, yes boolean) returns uuid`
  - `merge_guests(lid uuid, from_id uuid, to_id uuid) returns uuid`

- [ ] **Step 1: Tes yang gagal:**
  - `can_manage_guest`: admin club dengan tamu di rosternya; penambah tamunya; ditolak untuk anggota biasa, admin club lain, dan tamu yang juga ada di club yang tidak ia kelola;
  - klaim lewat link: hasil pindah, akun menjadi anggota club, `joined` true; yang sudah anggota `joined` false dan tetap anggota setelah undo;
  - link: terpakai, lewat 30 hari, diganti link baru, dan salah → empat pesan berbeda;
  - `create_claim` untuk akun yang bukan anggota club → ditolak; `answer_claim` oleh orang lain → ditolak; `yes = false` menutup permintaan tanpa mengubah apa pun;
  - `merge_guests` dengan tujuan akun → ditolak `needs their approval`;
  - `authenticated` dan `anon` tidak bisa `select` dari `guest_claims`;
  - `claim_info` oleh `anon` tidak memuat ID pemain, akun, atau email.
- [ ] **Step 2: Jalankan** → gagal: `function create_claim does not exist`.
- [ ] **Step 3: Implementasi.** Kode = `replace(gen_random_uuid()::text, '-', '')`. `claim_guest` mengunci baris klaim (`for update`) sebelum memeriksa, jadi penekan kedua melihat klaim yang sudah tertutup. Klaim tanpa club (`lid` null) hanya untuk penambah tamunya, dan tidak menambahkan ke club mana pun.
- [ ] **Step 4: Uji dua sambungan bersamaan** di `run.sh`: dua `psql` memanggil `claim_guest` dengan kode yang sama; tepat satu berhasil.
- [ ] **Step 5: Jalankan** → lolos. Commit `feat(db): klaim tamu lewat link atau permintaan`.

### Task 3: Lapisan data dan alamat

**Files:**
- Modify: `apps/web/src/db.ts`, `routes.ts`, `routes.test.ts`, `players.ts`, `players.test.ts`
- Create: `apps/web/src/claims.ts`, `claims.test.ts`

**Interfaces:**
- Produces:
  - `View` baru `{ t: "claim"; code: string }` ↔ `/claim/:code`
  - di `claims.ts`: `claimUrl(code): string`; `keepClaim(code)`, `takeClaim(now): string | null` (localStorage, berlaku 24 jam, sekali ambil); `mergeSummary(m): string`
  - di `db.ts`: `createClaim`, `claimInfo`, `claimGuest`, `myClaims`, `answerClaim`, `mergeGuests`, `adminMerge`, `undoMerge`, `clubMerges(leagueId)`, `mergesInto(playerId)`

- [ ] **Step 1: Tes yang gagal:** alamat bolak-balik; `takeClaim` sekali ambil, kedaluwarsa, dan aman saat localStorage ditolak; `mergeSummary` untuk 1 dan banyak sesi.
- [ ] **Step 2: Implementasi.** `listPlayers`, `findMyGuest`, dan `adminListPlayers` menyaring `merged_into is null`.
- [ ] **Step 3: Hapus** `mergeGuestIntoAccount` di `db.ts`, serta `mergeConflict`, `playerIndex`, dan `replacePlayer` di `players.ts` bila tidak dipakai lagi. Pemakainya dipindah di Task 5, jadi `tsc` baru bersih setelah itu; Task 3 di-commit bersama Task 4.

### Task 4: Halaman klaim dan kartu di Home

**Files:**
- Create: `apps/web/src/claim-screen.tsx`; Modify: `App.tsx`, `home-screen.tsx`

- [ ] **Step 1: Halaman `/claim/:code`.** Judul "Is this you?", nama tamu, club, jumlah match, tiga match terakhir, **Yes, this is me**, **Not me**. Link tidak berlaku → pesannya dari database dan tombol ke Home.
- [ ] **Step 2: Belum login.** **Yes** menyimpan kodenya (`keepClaim`) lalu membuka Sign in. Setelah login, `App` mengambilnya (`takeClaim`) dan membuka halaman klaim lagi. Penggabungan tidak pernah terjadi otomatis: orangnya tetap menekan **Yes**.
- [ ] **Step 3: Berhasil** → "Done. 12 matches are now yours." dengan tombol ke Profile dan club.
- [ ] **Step 4: Kartu di Home** dari `myClaims()`: siapa yang meminta, tamu dan club mana, **Yes, this is me** dan **Not me**. Gagal memuat: bagian lain Home tetap tampil.
- [ ] **Step 5: Jalankan** tes dan build. Commit `feat(web): halaman "Is this you?"`.

### Task 5: Mengelola tamu

**Files:**
- Modify: `apps/web/src/people-panel.tsx`, `App.tsx` (`ProfileScreen`, `PlayerProfileScreen`, `MergePlayerModal`)
- Create: `apps/web/src/merge-panel.tsx` (pilihan tujuan, daftar **Merged**, Undo)

- [ ] **Step 1: Menu tamu di People:** **Invite to claim** (salin atau bagikan link, dengan "Works once, for 30 days"), **This is a member** (pilih akun anggota), **Same person as another guest** (pilih tamu). Konfirmasi dua tamu menampilkan jumlah match keduanya dan nama yang dipertahankan.
- [ ] **Step 2: Daftar Merged** di bawah People untuk admin: "Dika P. → Dika Pratama, 3 sessions, 30 Dec", siapa yang menekan, dan **Undo** dengan konfirmasi yang menyebut akibatnya.
- [ ] **Step 3: Halaman tamu:** **Invite to claim** untuk orang yang menambahkannya. **Profile:** "Added from guest Dika P., 3 sessions" dengan **Undo**.
- [ ] **Step 4: Panel superadmin** memakai `adminMerge`; hitungan di HP dan teks "CANNOT be undone" dihapus.
- [ ] **Step 5: Jalankan** `npm test`, `tsc --noUnusedLocals`, build → bersih. Commit `feat(web): gabung tamu dari People, dengan Undo`.

### Task 6: Uji alur, dokumentasi, review

- [ ] **Step 1: Browser** 320, 390, 1280 dengan database lokal: buat link → buka tanpa login → login → klaim → ranking, Profile, dan club benar → Undo → semuanya kembali. Lalu permintaan ke akun (Yes dan Not me), gabung dua tamu, link terpakai, dan sesi bersama.
- [ ] **Step 2: Skema lama:** aplikasi baru di atas skema sebelum tahap ini. Sesi, club, dan Home tetap jalan. Kalau saringan `merged_into` membuat pilihan pemain gagal, catat di urutan rilis.
- [ ] **Step 3: Dokumentasi** `docs/architecture.md`: tabel, aturan izin, dan cara membatalkan.
- [ ] **Step 4: Commit**, satu review akhir oleh agen terpisah, perbaikan dengan tes yang gagal dulu, lalu push cadangan.
