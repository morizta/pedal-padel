# Istilah, Menu, dan Home Implementation Plan (tahap 1)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Satu istilah untuk satu hal, menu Home · Explore · + · Clubs · Profile, dan Home yang menjawab "kapan saya main lagi?".

**Architecture:** Hanya lapisan tampilan dan alamat. Nama `View`, tabel, dan kode internal (`league`, `event`) tetap; yang berganti hanya teks dan URL. Logika Home murni di `home.ts`, layarnya di `home-screen.tsx`, keluar dari `App.tsx`.

**Tech Stack:** React 18, Vite, Tailwind 4, vitest, View Transitions API (bawaan browser, tanpa dependensi).

**Spec:** [desain istilah, Home, dan data match](../specs/2026-12-29-istilah-home-dan-data-match-design.md), bagian Tahap 1. Acuan rupa: [mockup](../specs/2026-12-29-sicopa-produk-mockup.html).

## Global Constraints

- Teks UI bahasa Inggris, komentar kode bahasa Indonesia.
- Istilah: League→**Club**, Tournament/event→**Session**, Standings/Leaderboard/Rankings→**Ranking**, ELO→**Rating**. Tetap: Matchday, Extra session, Division, Round, People, Guest.
- Tidak ada perubahan struktur database. `schema.sql` hanya berganti kata di `raise exception`.
- Link lama tetap jalan.
- Target sentuh ≥ 44px, tanpa luapan di 320px, tanpa emoji di judul, warna dan font dari token `index.css`.
- `prefers-reduced-motion`: tanpa gerak.
- Commit per tugas, tanpa trailer co-author, tanpa push.

## Review Focus

- **Belum login:** Home, +, dan Clubs menawarkan Sign in, bukan daftar kosong atau error. (Task 3, 4)
- **Sesi lama tanpa ID, tanpa ronde, atau dengan pemain pengganti:** gambar lapangan tetap benar. (Task 3)
- **Pergantian hari:** "tomorrow" dihitung dari tanggal lokal, bukan selisih 24 jam. (Task 3)
- **Penjaga pindah halaman:** Back dengan skor belum tersimpan tetap bertanya, juga setelah transisi dipasang. (Task 5)
- **Link lama dari chat:** `/liga/X?tab=people` dan `/main/X` membuka halaman yang sama. (Task 1)

---

### Task 1: Alamat baru, alamat lama tetap jalan

**Files:** Modify `apps/web/src/routes.ts`, `apps/web/src/App.tsx`; Test `apps/web/src/routes.test.ts`

**Interfaces — Produces:** `View` `{ t: "leagues"; tab?: "sessions" | "clubs" }` (Explore); `myLeagues` = halaman Clubs; `discover` dihapus.

| View | Baru | Lama (hanya dibaca) |
|---|---|---|
| leagues | `/explore`, `?tab=clubs` | `/jelajah`; `/temukan` → tab clubs |
| myLeagues | `/clubs` | `/liga-saya`, `/liga`, `/club` |
| league, division, leagueSettings, createLeague | `/club/:id`, `/club/:id/division/:did`, `/club/:id/settings`, `/club/new` | `/liga/:id`, `…/divisi/:did`, `…/pengaturan`, `/liga/baru` |
| create | `/session/new?club=&division=&kind=` | `/main/baru?liga=&divisi=&jenis=` |
| session | `/session/:id` | `/main/:id` |
| myEvents, myMatches | `/sessions`, `/matches` | `/turnamen-saya`, `/pertandingan-saya` |
| player, profile | `/player/:id`, `/profile` | `/pemain/:id`, `/profil` |

`/`, `/admin`, `/ranking` tetap. Penanda "tanya jenis dulu": `kind=choose` (lama `jenis=pilih`). Divisi tanpa jenis di link lama tetap berarti Matchday.

- [ ] **Step 1: Tes gagal.** Tambah ke daftar bolak-balik: `{t:"leagues"}`, `{t:"leagues",tab:"clubs"}`, `{t:"myLeagues"}`, `{t:"myEvents"}`, `{t:"myMatches"}`, `{t:"profile"}`. Lalu:

```ts
it.each([
  ["/liga/L?tab=people", "/club/L?tab=people"],
  ["/liga/L/divisi/D", "/club/L/division/D"],
  ["/liga/L/pengaturan", "/club/L/settings"],
  ["/liga/baru", "/club/new"],
  ["/liga", "/clubs"],
  ["/liga-saya", "/clubs"],
  ["/jelajah", "/explore"],
  ["/temukan", "/explore?tab=clubs"],
  ["/main/S", "/session/S"],
  ["/main/baru?liga=L&divisi=D", "/session/new?club=L&division=D&kind=matchday"],
  ["/main/baru?liga=L&divisi=D&jenis=pilih", "/session/new?club=L&division=D&kind=choose"],
  ["/turnamen-saya", "/sessions"],
  ["/pertandingan-saya", "/matches"],
  ["/pemain/a%20b", "/player/a%20b"],
  ["/profil", "/profile"],
])("link lama %s", (old, now) => expect(viewToPath(open(old))).toBe(now));
```

- [ ] **Step 2:** `npm test -w @pedal/web -- routes` → FAIL, alamat masih bahasa Indonesia.
- [ ] **Step 3:** Ubah `viewToPath`; `pathToView` membaca nama lama dan baru lewat `case` berpasangan. Setelah Back/Forward ke entri lama, `onPop` juga menormalkan alamat dengan `replaceState`, seperti pembukaan pertama.
- [ ] **Step 4:** Hapus `DiscoverScreen` dan rutenya dari `App.tsx`.
- [ ] **Step 5:** Tes rute PASS, `npm run typecheck -w @pedal/web` bersih. Commit `feat(web): alamat halaman baru, link lama tetap jalan`.

### Task 2: Satu istilah di semua teks

**Files:** Create `apps/web/src/terms.test.ts`; Modify semua `apps/web/src/*.ts(x)` yang ditandai tes, `apps/web/index.html`, `supabase/schema.sql`, `supabase/tests/people.sql`, `supabase/tests/league-pages.sql`, `supabase/tests/divisions.sql`

- [ ] **Step 1: Tes gagal.** `terms.test.ts` membaca tiap `src/*.ts(x)` (tanpa `*.test.*`) dengan API `typescript`, mengumpulkan literal string, potongan template, dan teks JSX, lalu mengharapkan daftar pelanggaran `[]` (isi: `file:baris teks`).
  - Terlarang: `/\b(leagues?|tournaments?|standings|leaderboards?|rankings|elo)\b/i`, dan emoji `/\p{Extended_Pictographic}/u`.
  - Dilewati: spesifier import, atribut `className`, argumen `.select(…)`, dan literal satu kata huruf kecil tanpa spasi (`"league"`, `"league-photos"`, nama tab, ikon).
  - `index.html`: judul dan deskripsi tidak memuat istilah lama, termasuk "Liga".
  - `schema.sql`: tidak ada istilah lama di teks `raise exception`.
  - Uji pemeriksanya sendiri dengan satu potongan kode berisi `<p>My League</p>` → harus ditandai, dan `go({ t: "league" })` → tidak.
- [ ] **Step 2:** Jalankan → FAIL dengan daftar pelanggaran.
- [ ] **Step 3:** Ganti teksnya sampai daftar kosong. Teks yang tidak boleh sekadar cari-ganti:

| Tempat | Teks baru |
|---|---|
| Tab liga biasa, `league-screen.tsx` | `Ranking` |
| Kartu total liga | `Club ranking` |
| Kartu hasil sesi, `session-screen.tsx` | `Ranking`, `Team ranking` |
| Tab HP di sesi | `Rounds` / `Ranking` |
| Tab profil | `Matches` / `Sessions` |
| Sesi selesai | `Session finished. Results are locked.` |
| `MIXED_NOTE` | `Anyone in the club can play. Adds to the club ranking only, and nobody moves up or down.` |
| Halaman ranking | judul `Ranking`, kolom `Rating` |
| Judul situs | `SICOPA: padel sessions, clubs and ranking` |

  Emoji di judul kartu dihapus; bila perlu penanda, pakai ikon Material Symbols yang ada. Emoji yang ditulis pengguna tidak disentuh.
- [ ] **Step 4:** Samakan pola pesan di tes SQL (`not in this club`, `another club`, `Only club admins`, `not part of the club`).
- [ ] **Step 5:** `npm test -w @pedal/web`, `bash supabase/tests/run.sh` → PASS dan `SQL tests: OK`. Commit `copy: Club, Session, Ranking, Rating di semua layar`.

### Task 3: Home baru

**Files:** Create `apps/web/src/home.ts`, `home.test.ts`, `court.tsx`, `court.test.tsx`, `home-screen.tsx`; Modify `apps/web/src/App.tsx` (hapus `DashboardScreen` dan `Dash*`), `apps/web/src/db.ts`, `apps/web/src/auth.tsx`

**Interfaces — Produces:**

```ts
// home.ts, murni; `now` selalu diberikan
export type HomeEvent = Pick<DbEvent, "id" | "name" | "status" | "startAt" | "createdAt" | "updatedAt">;
export function homeSessions<E extends HomeEvent>(events: readonly E[], now: number):
  { next: E | null; state: "live" | "upcoming" | "none"; later: E[] };
export function homeTitle(state: "live" | "upcoming" | "none" | "signedOut", startAt: number | null, now: number): string;
// court.tsx
export interface CourtSlots { court: number; names: (string | null)[] } // 4: A1 A2 B1 B2
export function courtSlots(e: Pick<DbEvent, "rounds" | "scores" | "players" | "playerIds" | "inactiveIds">): CourtSlots[];
export function CourtPreview(p: { courts: CourtSlots[]; me?: string | null; small?: boolean }): JSX.Element;
// db.ts
export function latestEvents(limit: number): Promise<DbEvent[]>; // created_at menurun, .limit(limit)
// auth.tsx
export function openSignIn(): void; // membuka AuthModal yang sama dengan tombol header
```

- [ ] **Step 1: Tes gagal `home.test.ts`** (waktu lokal dibuat dengan `new Date(2026, 11, 29, 22)`):
  - Sesi berjalan disentuh 23 jam lalu → `live`; 25 jam lalu → bukan `next` dan tidak ada di `later`.
  - Jadwal yang lewat 1 jam dan belum pernah disentuh sejak dibuat minggu lalu → `live` (acuan = yang terbaru dari `updatedAt` dan `startAt`).
  - Berjalan menang atas jadwal; dua jadwal → yang terdekat `next`, sisanya `later` urut waktu; sesi selesai diabaikan.
  - Judul: `You're playing now`; hari ini `You play today`; besok pukul 01.00 `You play tomorrow`; 2 sampai 6 hari `You play on Thursday`; ≥ 7 hari `You play on 12 Jan`; `none` `Ready for a game?`; `signedOut` `Play padel, keep score, see who's on top`.
- [ ] **Step 2: Tes gagal `court.test.tsx`:**
  - Memakai ronde pertama yang belum lengkap skornya (`firstOpenRound`); semua lengkap → ronde terakhir.
  - Tanpa ronde → pemain aktif dibagi berempat, sisa slot `null`; pemain di `inactiveIds` tidak tampil.
  - 6 lapangan → 4 digambar dan teks `+2 courts`.
  - `me` tampil sebagai `You`; gambar punya label baca-layar berisi nama tiap lapangan.
- [ ] **Step 3:** Jalankan → FAIL, modul belum ada. Tulis `home.ts` dan `court.tsx` sampai PASS. Garis lapangan SVG diambil dari mockup.
- [ ] **Step 4:** `home-screen.tsx`, urutan: judul; sesi berikutnya (kartu navy dengan `CourtPreview` dan satu tombol lime); `Also coming up`; `Your ranking`; `Your clubs` (maks 3, `See all` → Clubs); `Recent sessions` (5, `See all` → Explore).
  - Sesi saya dari `myInvolvedEvents()`, sesi terbaru dari `latestEvents(5)`.
  - Tombol utama: `Open session`, `Start a session`, atau `Sign in` menurut tabel di spec.
  - Bagian kosong tidak ditampilkan, kecuali `Your clubs`: `Play with the same people often? Create a club.` dengan tombol ke pembuatan club.
  - Tiap bagian punya kerangka saat memuat dan `LoadError` sendiri. `Your ranking` sementara memakai `globalStats()` dan tidak menahan bagian lain.
- [ ] **Step 5:** Hapus `DashboardScreen`, `DashCard`, `DashEmpty`, `DashTabCard`, `DashEventList`, `DashLeagueList`, dan `latestLeagues` bila tidak dipakai lagi.
- [ ] **Step 6:** Tes web, typecheck, build PASS. Commit `feat(home): jadwal main berikutnya dengan gambar lapangan`.

### Task 4: Menu, Clubs, Explore, Profile

**Files:** Create `apps/web/src/clubs-screen.tsx`, `apps/web/src/explore-screen.tsx`; Modify `apps/web/src/App.tsx`; Test `apps/web/src/nav.test.ts`

**Interfaces — Produces:** `activeTab(v: View): "home" | "explore" | "create" | "clubs" | "profile"` diekspor dari `routes.ts`.

- [ ] **Step 1: Tes gagal `nav.test.ts`:** `league`, `division`, `leagueSettings`, `createLeague`, `myLeagues` → `clubs`; `leagues` → `explore`; `create` → `create`; `leaderboard`, `player`, `myEvents`, `myMatches`, `admin`, `profile` → `profile`; `home`, `session` → `home`.
- [ ] **Step 2:** FAIL, lalu pindahkan `activeTab` ke `routes.ts` dan PASS.
- [ ] **Step 3: Menu.** HP dan laptop memakai urutan yang sama. **+** tanpa teks, `aria-label="New session"`; belum login → `openSignIn()`. Menu aktif memakai `aria-current="page"`.
- [ ] **Step 4: `clubs-screen.tsx`** (dari `MyLeaguesScreen`): `Your clubs`, tombol `Create a club`, kolom kode undangan `Have an invite code?`, dan tautan `Find a club` ke Explore. Belum login → penjelasan singkat dan `Sign in`.
- [ ] **Step 5: `explore-screen.tsx`:** tab `Sessions` dan `Clubs` dari alamat, satu pencarian. Tab pemain, kolom kode, dan tombol buat dihapus karena sudah ada di tempat lain. Kartu sesi memakai `CourtPreview small`.
- [ ] **Step 6: Profile:** baris `Your ranking` ke halaman Ranking, dan `Your sessions` ke `/sessions`. Judul halaman itu `Your sessions`. Tombol hapus sesi di sana tetap ada.
- [ ] **Step 7:** Ganti semua "Sign in first (top right)" dengan `openSignIn()`.
- [ ] **Step 8:** Tes web, typecheck, build PASS. Commit `feat(web): menu baru, halaman Clubs, Explore lebih ringkas`.

### Task 5: Perpindahan halaman yang halus

**Files:** Modify `apps/web/src/routes.ts`, `apps/web/src/index.css`, `apps/web/src/home-screen.tsx`, `apps/web/src/explore-screen.tsx`, `apps/web/src/session-screen.tsx`; Test `apps/web/src/routes.test.ts`

**Interfaces — Produces:** `withTransition(update: () => void): void` di `routes.ts`.

- [ ] **Step 1: Tes gagal:** tanpa `document.startViewTransition` → `update` dipanggil sekali, langsung; dengan gerak dikurangi → `startViewTransition` tidak dipanggil; selain itu dipanggil sekali.
- [ ] **Step 2:** FAIL, lalu tulis; di dalam transisi `setView` dibungkus `flushSync`. Dipakai oleh `go` dan `onPop`, **setelah** penjaga halaman mengizinkan. Pergantian tab dalam halaman yang sama (`replace`) tanpa transisi.
- [ ] **Step 3:** Kartu yang ditekan dan kepala halaman sesi memakai `view-transition-name: session`. Hanya satu elemen yang memilikinya pada satu waktu. Saat sesi masih memuat, `SessionScreen` menampilkan kerangka kepala navy dengan nama yang sama, supaya kartunya punya tujuan membesar.
- [ ] **Step 4:** Durasi 180ms halaman, 320ms kartu, tanpa pantulan. Tes PASS. Commit `feat(web): perpindahan halaman halus`.

### Task 6: Uji alur, dokumentasi, review

**Files:** Modify `docs/architecture.md`, `README.md`

- [ ] **Step 1:** Database lokal sementara. Di 320, 390, dan 1280 piksel:
  1. Belum login: Home → Sign in; **+** dan Clubs menawarkan Sign in.
  2. Akun baru tanpa sesi: `Ready for a game?` → buat sesi → Home berubah menjadi `You're playing now` dengan pemain yang benar.
  3. Sesi dengan tanggal besok → `You play tomorrow`.
  4. Pemain yang bukan pembuat sesi melihat sesi itu di Home.
  5. Club: buat, buka, masuk lewat kode, kembali dengan Back.
  6. Buka semua link lama dari Task 1.
  7. Skor belum tersimpan, lalu Back dan menu bawah → tetap bertanya.
  8. Satu bagian Home gagal dimuat → bagian lain tetap tampil, `Try again` bekerja.
- [ ] **Step 2:** Pada tiap layar yang berubah: tanpa luapan, target ≥ 44px, kontras teks ≥ 4,5:1, bisa dipakai dengan keyboard, dan tanpa gerak saat gerak dikurangi. Lihat tangkapan layarnya, bandingkan dengan mockup.
- [ ] **Step 3:** Perbarui daftar file dan alamat di `docs/architecture.md`, alamat di `README.md`. Commit `docs: menu dan alamat baru`.
- [ ] **Step 4:** Satu review akhir oleh agen terpisah untuk seluruh tahap, perbaiki temuan Critical dan Important dengan tes gagal lebih dulu, lalu bersihkan server dan file sementara.
