# Hasil Sesi dan Gambar Berbagi Implementation Plan (tahap 6)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Sesi yang selesai dibuka dengan podiumnya, dan gambarnya sampai di chat atau Story dalam dua ketukan.

**Architecture:** Urutan dan nomor posisi satu sesi dihitung di satu modul murni (`session-result.ts`) yang dipakai tabel, podium, dan gambar. `share-data.ts` mengubah hasil, ranking, atau promosi menjadi `ShareCard`; `share-card.tsx` menggambarnya; `share-image.ts` menjadikannya PNG di HP; `share.tsx` tinggal lembar Share. Database tidak berubah.

**Tech Stack:** React 18, Vite, Tailwind 4, `html-to-image` (sudah terpasang), vitest.

**Spec:** [desain hasil sesi dan gambar berbagi](../specs/2026-12-30-gambar-berbagi-design.md)

## Global Constraints

- Dikerjakan setelah perbaikan review tahap 5 selesai, karena `share.tsx` dan `club-table.tsx` ikut disentuh di sana.
- Tidak ada dependensi baru dan tidak ada perubahan `schema.sql`.
- Teks layar bahasa Inggris dengan istilah Club, Session, Ranking, Matchday, Division (`terms.test.ts`). Tanpa emoji di layar dan di gambar. Komentar kode bahasa Indonesia.
- Ukuran gambar: Square 1080×1080, Story 1080×1920. Square terpilih pertama.
- Warna gambar: navy `#131b2e`, lime `#c3f400`, putih, dan biru lapangan dari token yang ada.
- Mobile dulu: 320 px tanpa geser samping, target sentuh minimal 44 px, tidak bergerak saat `prefers-reduced-motion`.
- Penanganan iPhone yang ada dipertahankan: tunggu font, satu render pemanasan, foto latar digambar langsung ke canvas, unduhan lewat blob URL.
- Commit tanpa trailer Claude. Push hanya ke `feature/divisi-liga` sebagai cadangan.

## Review Focus

1. Menekan **Share** saat gambar masih dibuat, atau setelah pilihan diganti: yang terkirim selalu gambar yang sedang terlihat (Task 3).
2. Foto profil gagal dimuat atau ditolak browser: gambar tetap jadi, dengan inisial (Task 3).
3. **Finish** gagal, atau sesi dibuka lagi dengan Reopen: tidak ada podium untuk sesi yang belum selesai (Task 2).
4. Semua seri, hanya satu pasangan bermain, atau tidak ada skor: tidak ada juara palsu (Task 1).
5. Nama sangat panjang, nama pasangan, dan nama beremoji: angka tetap terbaca (Task 3).

---

### Task 1: Hasil satu sesi di satu tempat

**Files:**
- Create: `apps/web/src/session-result.ts`, `apps/web/src/session-result.test.ts`
- Modify: `apps/web/src/session-screen.tsx` (`Leaderboard` dan `TeamLeaderboard` memakai modul ini; `sortStandings`, `sortTeamStandings`, `tieKey`, `teamTieKey`, `computeRanks`, `zeroTeamStanding` pindah)

**Interfaces — Produces:**

```ts
export type RankMode = "unique" | "allow" | "skip";
export interface ResultRow {
  key: string; name: string;      // tim: "Andi & Budi"
  players: string[];              // 1 nama, atau 2 untuk tim
  rank: number; played: number;
  wins: number; losses: number; ties: number;
  diff: number; plusM: number; points: number; // points = yang menentukan urutan
}
export function sessionResult(
  s: Pick<Session, "config" | "players" | "active" | "teams" | "results">,
  o: { sortBy: "points" | "wins"; rankMode: RankMode; compensate: boolean }
): ResultRow[];
/** Yang bermain saja, posisi 1 sampai 3. Kosong bila semua bernomor 1 atau belum ada skor. */
export function podium(rows: ResultRow[]): ResultRow[];
/** Null = tidak ikut main. partner = pasangan dengan match menang terbanyak; seri: poin terbanyak. */
export function myResult(
  rows: ResultRow[], results: readonly MatchResult[], name: string | null
): { row: ResultRow; of: number; partner: string | null } | null;
```

- [ ] **Step 1: Tes yang gagal** di `session-result.test.ts`:
  - urutan dan nomor sama dengan tabel sekarang untuk ketiga `rankMode`, `sortBy` poin dan menang, dengan dan tanpa kompensasi
  - format tim: `name` = "Andi & Budi", `players` dua nama
  - pemain yang sudah diganti tetap ada bila punya hasil; yang belum main tetap di tabel dengan `played` 0
  - `podium`: 2 pemain, seri di posisi 1, tiga orang seri di posisi 2 (semuanya ikut), semua seri → kosong, tanpa skor → kosong, `played` 0 tidak pernah masuk
  - `myResult`: `of` = jumlah yang bermain; nama yang tidak ikut atau `played` 0 → null; tim menemukan saya lewat salah satu nama; `partner` null untuk tim
- [ ] **Step 2:** Run `npx vitest run session-result` di `apps/web`. Expected: FAIL modul tidak ada.
- [ ] **Step 3: Implementasi**, lalu tabel di `session-screen.tsx` memakai `sessionResult`.
- [ ] **Step 4:** Run `npx vitest run` dan `npx tsc --noEmit --noUnusedLocals`. Expected: PASS.
- [ ] **Step 5:** Commit `refactor(sesi): urutan hasil dihitung di satu tempat`.

### Task 2: Halaman sesi yang sudah selesai

**Files:**
- Create: `apps/web/src/session-podium.tsx`, `apps/web/src/session-podium.test.tsx`
- Modify: `apps/web/src/session-screen.tsx`, `apps/web/src/db.ts`, `apps/web/src/index.css`

**Interfaces:**
- Consumes: `sessionResult`, `podium`, `myResult`, `divisionTable` (`league-view.ts`)
- Produces:
  - `avatarsOf(playerIds: string[]): Promise<Record<string, string>>` di `db.ts` (ID pemain → URL; hanya pemain yang diminta)
  - `<SessionPodium rows me avatars rise action />`; `rise: boolean` menyalakan animasi

- [ ] **Step 1: Tes yang gagal** (`renderToStaticMarkup`): urutan DOM 1, 2, 3 supaya pembaca layar mendengar juara lebih dulu; seri menulis nomor yang sama; tim menulis dua nama; `rise` false tanpa kelas animasi; baris kosong → tidak menampilkan podium.
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3: Implementasi.**
  - Finish dan Reopen tidak lagi memanggil `onExit`: setelah `updateEvent` berhasil, muat ulang sesi di tempat. `SessionScreen` menyimpan "baru selesai" hanya setelah simpanan berhasil, dan menghapusnya setelah podium tampil.
  - Sesi `finished`: podium di atas, lalu "You finished #2 of 8", **Share**, klasemen, dan semua match. Podium kosong: "No scores were entered." atau "Everyone finished level."
  - Matchday: "Going up" dan "Going down" dari `divisionTable`, dengan "Final once an admin confirms." selama belum dikonfirmasi. Yang ditandai "admin decides" ditulis begitu.
  - Animasi: posisi 3, 2, lalu 1 naik berurutan memakai `transform` dan `opacity`. Isi tetap terlihat tanpa animasi.
- [ ] **Step 4:** Run semua tes web dan tsc. Expected: PASS.
- [ ] **Step 5:** Commit `feat(web): hasil sesi dengan podium setelah Finish`.

### Task 3: Gambar baru

**Files:**
- Create: `apps/web/src/share-data.ts`, `share-data.test.ts`, `share-card.tsx`, `share-card.test.tsx`, `share-image.ts`
- Modify: `apps/web/src/share.tsx` (ditulis ulang; template lama dihapus)

**Interfaces:**
- Consumes: `ResultRow`, `podium`, `myResult`, `ClubRank`, `Ranked`, `LeagueMove`
- Produces:

```ts
// share-data.ts
export interface CardRow { key: string; rank: number; name: string; photo?: string; value: string; note: string }
export type ShareCard =
  | { kind: "podium" | "table"; title: string; lines: string[]; rows: CardRow[] }
  | { kind: "me"; title: string; lines: string[]; name: string; photo?: string; rank: number; of: number; points: number; record: string; partner: string | null }
  | { kind: "moves"; title: string; lines: string[]; up: { name: string; to: string }[]; down: { name: string; to: string }[] };
export function sessionCards(...): ShareCard[];   // podium, table, me; yang tidak berlaku tidak ada
export function rankingCard(...): ShareCard;      // club, divisi, atau global; played = 0 tidak ikut
export function movesCard(club: string, stage: number, moves: LeagueMove[], names: Record<string, string>): ShareCard;
export function shareText(title: string, url: string): string;
// share-card.tsx
export type Shape = "square" | "story";
export type Look = "navy" | "court" | "none" | { photo: string; darkness: number };
export function ShareCardView(p: { card: ShareCard; shape: Shape; look: Look; from: number }): JSX.Element;
// share-image.ts
export const SIZE: Record<Shape, { w: number; h: number }>;
export function renderCard(node: HTMLElement, shape: Shape, look: Look, fileName: string): Promise<File>;
export function toDataUrl(url: string): Promise<string | null>; // null bila gagal; dipakai foto profil
// share.tsx
export function ShareButton(p: { cards: ShareCard[]; url: string; photo?: string | null; label?: string; className?: string }): JSX.Element | null;
```

- [ ] **Step 1: Tes yang gagal.**
  - `sessionCards`: tanggal, tempat, dan club masuk `lines`, yang kosong dilewati; tanpa podium hanya `table`; bukan peserta tanpa `me`
  - `rankingCard`: seri total punya `key` berbeda dan `rank` sama; `played` 0 tidak ikut
  - `movesCard`: nama terbaru dipakai, pemain yang dihapus memakai salinan namanya
  - `ShareCardView`: 10 baris paling banyak mulai dari `from`; tidak ada emoji; foto kosong → inisial, termasuk nama beremoji dan nama satu huruf
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3: Implementasi gambar dan `renderCard`.** Pindahkan `waitForImages`, `loadImage`, `compose`, `shrinkPhoto`, dan `download` ke `share-image.ts`, dengan ukuran dari `SIZE`. Foto profil diubah ke data URL sebelum digambar.
- [ ] **Step 4: Lembar Share.** `<dialog>` bawaan seperti `plus-sheet.tsx`. Pilihan jenis gambar, pratinjau, **Share** dan **Save**, lalu **Customize** (bentuk, latar, foto, baris).
  - Gambar dibuat saat lembar terbuka dan setiap pilihan berubah (tunda 300 ms). Hasil yang kedaluwarsa dibuang. Tombol nonaktif bertulis "Preparing…" sampai gambar untuk pilihan sekarang siap, jadi `navigator.share` dipanggil langsung setelah ketukan.
  - Gagal membuat gambar: pesan dan "Try again". HP tanpa berbagi file: **Save** menjadi tombol utama.
  - Bentuk dan latar terakhir disimpan di `localStorage` (`sicopa-share`); foto tidak disimpan.
- [ ] **Step 5:** Run semua tes web dan tsc. Expected: PASS.
- [ ] **Step 6:** Commit `feat(web): gambar berbagi baru`.

### Task 4: Tombol Share di semua tempatnya

**Files:**
- Modify: `apps/web/src/session-screen.tsx`, `club-table.tsx`, `league-screen.tsx`, `division-screen.tsx`, `App.tsx` (`LeaderboardScreen`)

**Interfaces:**
- Consumes: `ShareButton`, `sessionCards`, `rankingCard`, `movesCard`

- [ ] **Step 1:** Pasang: hasil sesi (termasuk tim), ranking club dan divisi, ranking global, promosi terakhir, dan riwayat divisi. Link yang dibagikan: `/session/ID`, `/club/ID?tab=ranking`, `/ranking`, `/club/ID?tab=divisions`.
- [ ] **Step 2:** Sesi yang belum selesai tetap bisa dibagikan sebagai **Full ranking** dengan keterangan "So far". Podium dan My result baru ada setelah selesai.
- [ ] **Step 3:** Run semua tes web, tsc, dan build. Expected: PASS.
- [ ] **Step 4:** Commit `feat(web): bagikan hasil, ranking, dan promosi`.

### Task 5: Uji alur, dokumen, dan review

- [ ] **Step 1:** Browser dengan database lokal di 390: isi skor → Finish → podium → Share → Save untuk keempat jenis, dua bentuk, dan semua latar. Buka tiap PNG: ukurannya tepat dan tidak kosong. Coba juga foto profil gagal, nama panjang, tim, Matchday, Finish gagal, Reopen, dan sesi tanpa skor. Layout di 320 dan 1280, gerak dikurangi, dan pemakaian dengan keyboard.
- [ ] **Step 2:** `docs/architecture.md` dan `README.md`.
- [ ] **Step 3:** Run tes engine, web, tsc, dan build. Expected: semua lolos.
- [ ] **Step 4:** Commit, push cadangan, lalu satu review oleh agen terpisah. Perbaiki temuan Critical dan Important dalam satu putaran.
- [ ] **Step 5:** Minta pengguna mencoba Share di iPhone dan Android asli.
