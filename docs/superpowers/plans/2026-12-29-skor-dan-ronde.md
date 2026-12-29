# Skor & Ronde Implementation Plan (tahap 1)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Dua admin bisa mencatat skor bersamaan tanpa saling menimpa, skor selalu sah, dan ronde bisa ditambah atau dihapus satu per satu.

**Architecture:** Layar menyimpan hanya match yang disentuh lewat satu RPC Postgres ber-versi (`save_session`); bentrok jadwal ditolak dan layar memuat ulang. Aturan skor dan pemilihan ronde adalah fungsi murni yang teruji. `createAutosave` (sudah ada) tetap mengatur jeda, urutan, dan percobaan ulang.

**Tech Stack:** TypeScript, React 18, Vite, Tailwind 4, Supabase/Postgres, Vitest.

**Spec:** `docs/superpowers/specs/2026-12-29-manajemen-liga-sesi-design.md`, bagian 5 dan "Perubahan database".

## Global Constraints

- Sistem tidak pernah menghapus ronde sendiri; pengguna yang menentukan kapan berhenti.
- Kuartet dan pasangan berulang dihindari saat menambah ronde.
- Skor lama yang tidak sah (misalnya 5-5 pada "First to 5") tetap tampil dan tetap dihitung.
- Teks UI bahasa Inggris, komentar kode bahasa Indonesia, HP dulu, target sentuh minimal 44 piksel.
- `supabase/schema.sql` aman dijalankan ulang. SQL hanya diuji di Postgres sementara, tidak pernah di Supabase.
- Skema harus dijalankan sebelum aplikasi dirilis. Aplikasi lama harus tetap bisa menyimpan skor sesi yang masih berjalan.
- Kerja di `feature/divisi-liga`. Commit tanpa trailer Co-Authored-By, tanpa push.

## Review Focus

1. Admin A mengisi court 1 dan B court 2 pada saat hampir sama → kedua skor ada di database dan di kedua layar (Task 2, 3).
2. Jadwal diacak admin lain saat layar lama terbuka → skor layar lama ditolak, bukan menempel ke pasangan baru (Task 2, 4).
3. Skor diubah lagi saat simpanan sebelumnya masih berjalan → nilai terbaru yang bertahan (Task 3).
4. Sesi diselesaikan dari HP lain → layar yang masih terbuka tidak bisa mengubah hasil (Task 2, 4).
5. Skor dihapus lalu ronde itu langsung dihapus sebelum jeda simpan habis → keduanya diterima dalam satu simpanan (Task 2).

## File

| File | Tanggung jawab |
|---|---|
| `packages/engine/src/pick-round.ts` + `.test.ts` (baru) | Pilih satu ronde tambahan terbaik |
| `supabase/schema.sql` (bagian 9 baru; `confirm_stage` diubah) | Versi ronde, `save_session`, kunci sesi selesai |
| `supabase/tests/sessions.sql` (baru), `run.sh`, `divisions.sql` | Uji SQL |
| `apps/web/src/scores.ts` + `.test.ts` (baru) | Aturan skor, draf skor, ronde aktif |
| `apps/web/src/session.ts` | State sesi memakai draf skor; tambah/hapus satu ronde |
| `apps/web/src/db.ts` | `saveSession`, kolom baru, ubah detail |
| `apps/web/src/session-screen.tsx` (baru) | `SessionScreen`, `SessionInner`, `MetaBar`, `RoundsPanel`, `ScorePicker` dipindah dari `App.tsx`, lalu diubah |

---

### Task 1: Memilih satu ronde tambahan

**Files:** Create `packages/engine/src/pick-round.ts`, `pick-round.test.ts`; modify `index.ts`.

**Interfaces — Produces:**
```ts
/** Ronde kandidat terbaik untuk ditambahkan setelah history. Seri = kandidat paling awal. */
export function pickRound(candidates: readonly Round[], history: readonly Round[]): Round;
```
Urutan prioritas, semuanya makin kecil makin baik: (1) selisih jumlah istirahat terbanyak dan tersedikit setelah ronde ditambah; (2) total berapa kali kuartet di ronde itu sudah bertemu; (3) total berapa kali pasangannya sudah terjadi. Hitungan memakai jumlah kejadian, bukan ya/tidak, supaya 4 pemain tetap bergiliran pasangan. `index` tidak diubah. Kandidat kosong melempar `Error("No candidate rounds.")`.

- [ ] **Step 1: Tulis tes yang gagal**
  - `istirahat tetap merata`: 5 pemain 1 lapangan; `history` = satu siklus `generateAmericano`; tambah 5 ronde satu per satu (kandidat = siklus baru dari urutan pemain yang diputar). Setelah tiap tambahan, selisih istirahat ≤ 1.
  - `kuartet baru didahulukan`: history berisi ABCD; kandidat [ABCD, ABEF], istirahat setara → ABEF.
  - `4 pemain bergiliran pasangan`: history AB–CD dan AC–BD; kandidat ketiga pasangan → AD–BC.
  - `history kosong → kandidat pertama`; `kandidat kosong → error`.
- [ ] **Step 2:** `npm test -w @pedal/engine` → FAIL, modul tidak ada.
- [ ] **Step 3:** Implementasi.
- [ ] **Step 4:** Tes yang sama → semua lolos.
- [ ] **Step 5:** Commit `feat(engine): pilih satu ronde tambahan`.

### Task 2: Database

**Files:** Modify `supabase/schema.sql`, `supabase/tests/run.sh`, `supabase/tests/divisions.sql`, `apps/web/src/db.ts` (`confirmStage`), `apps/web/src/divisions.tsx`; create `supabase/tests/sessions.sql`.

**Interfaces — Produces:**
```sql
events.rounds_version int not null default 0
save_session(eid uuid, version int, changed jsonb, removed text[],
             new_rounds jsonb default null, new_teams jsonb default null)
  returns jsonb  -- {"version": int, "scores": {...}}; security invoker
confirm_stage(lid uuid, expected_stage int, moves jsonb, seen jsonb) returns int
  -- seen = {"<event_id>": "<updated_at>"}
```
```ts
DbEvent.roundsVersion: number; DbEvent.updatedAt: string; // teks asli server, jangan lewat Date
confirmStage(leagueId, stage, moves, events: DbEvent[]): Promise<void>
```

Aturan `save_session`, dalam satu transaksi dengan baris event dikunci (`for update`):
1. Baris tidak terlihat → `You no longer have access to edit this session.`
2. `version` beda → `The schedule changed on another device.` dengan `errcode = 'PT409'`.
3. Buang kunci `removed` dari skor.
4. Bila `new_rounds` ada: ronde lama yang tidak ada lagi dalam bentuk identik tidak boleh punya skor (`a + b > 0`) → `A round with scores cannot change.` (PT409). Kunci 0-0 milik ronde itu dibuang.
5. Gabungkan `changed`. Setiap kuncinya harus cocok dengan `index`-`court` di ronde akhir → jika tidak, `Unknown match.`

Trigger baru `guard_stage_results` (before update on events). Postgres menjalankan trigger menurut abjad; nama ini membuatnya jalan setelah `guard_stage_event`, sehingga Matchday terkunci tetap memberi pesan "locked":
- `rounds` berubah → `rounds_version = old.rounds_version + 1`; selain itu nilainya dipaksa sama dengan yang lama.
- Status lama dan baru sama-sama `finished`, dan `scores`, `rounds`, atau `teams` berubah → `This session is finished. Reopen it to change scores.` (PT409). Kecuali `player_ids` ikut berubah (merge tamu).

`confirm_stage`: hapus fungsi bertanda tangan lama; tolak dengan `Results changed. Please review again.` (PT409) bila `updated_at` salah satu event divisi putaran itu tidak sama dengan `seen`. `EVENT_COLS` ditambah `updated_at,rounds_version`. Di `divisions.tsx`, PT409 saat konfirmasi memakai jalur "Review again" yang sudah ada.

- [ ] **Step 1:** Tulis `sessions.sql` (dijalankan `run.sh` setelah `divisions.sql`, memakai `u`, `login`, `rejects`) dan sesuaikan panggilan `confirm_stage` di `divisions.sql`. Kasus:
  - dua `save_session` berurutan dengan versi sama, kunci berbeda → kedua skor ada; hasil kedua memuat keduanya.
  - `removed` menghapus tepat satu kunci.
  - `new_rounds` → versi naik satu; simpanan berikutnya dengan versi lama ditolak `schedule changed`.
  - mengubah atau membuang ronde berskor ditolak; membuang ronde yang skornya ada di `removed` pada panggilan yang sama diterima.
  - kunci `9-9` ditolak `unknown match`.
  - sebagai `authenticated` bukan admin (user 2) ditolak `no longer have access`.
  - sesi selesai: `save_session` dan update langsung ditolak `finished`; setelah status `live` diterima; merge (ganti `player_ids` + `rounds`) diterima.
  - cara simpan lama (update langsung `rounds`, `scores`) pada sesi `live` diterima dan menaikkan versi.
  - `confirm_stage` dengan `seen` usang atau kurang satu event ditolak `results changed`.
- [ ] **Step 2:** `bash supabase/tests/run.sh` → FAIL, `save_session` belum ada.
- [ ] **Step 3:** Implementasi SQL dan perubahan TypeScript.
- [ ] **Step 4:** `bash supabase/tests/run.sh` → `SQL tests: OK`; `npm run typecheck -w @pedal/web` bersih.
- [ ] **Step 5:** Commit `feat(db): simpan skor per match, versi ronde, kunci sesi selesai`.

### Task 3: Aturan dan draf skor

**Files:** Create `apps/web/src/scores.ts`, `scores.test.ts`.

**Interfaces — Consumes:** `ScoringConfig`, `Scores` dari `session.ts`. **Produces:**
```ts
export type Score = { a: number; b: number };
export type PartialScore = { a?: number; b?: number };
/** Pilih angka n untuk satu sisi; isi sisi lain bila sudah pasti. */
export function enterScore(c: ScoringConfig, cur: PartialScore, side: "a" | "b", n: number): PartialScore;
/** null = sah dan boleh disimpan. */
export function scoreProblem(c: ScoringConfig, s: PartialScore): string | null;

/** Skor server + perubahan lokal yang belum diakui. null = dihapus. */
export interface ScoreDraft { remote: Scores; dirty: Record<string, Score | null> }
export function viewScores(d: ScoreDraft): Scores;
export function setScore(d: ScoreDraft, key: string, s: Score | null): ScoreDraft;
export function ackScores(d: ScoreDraft, sent: ScoreDraft["dirty"], remote: Scores): ScoreDraft;

export function isScored(scores: Scores, key: string): boolean;        // a + b > 0
export function firstOpenRound(rounds: Round[], scores: Scores): number; // posisi array; semua lengkap → terakhir
export function unscoredCount(rounds: Round[], scores: Scores): number;
```

- [ ] **Step 1: Tulis tes yang gagal**
  - 24 poin: `enterScore({}, "a", 15)` → `{a:15,b:9}`. `total 5`: sama dengan pola 5.
  - First to 5: pilih a=3 → `{a:3,b:5}`; pilih a=5 → `{a:5}` dan `scoreProblem` tidak null; lalu b=4 → `{a:5,b:4}` sah; dari `{a:5,b:4}` pilih b=5 → `{b:5}`; `5-5` dan `3-2` tidak sah.
  - Bebas: `{a:21}` tidak sah; `{a:21,b:0}` sah; `0-0` tidak sah.
  - Draf: `setScore` lalu `viewScores` menampilkan nilai lokal; null menghilangkan kunci dari server.
  - `ackScores`: skor admin lain dari `remote` muncul; kunci yang berubah lagi sejak dikirim tetap `dirty` dengan nilai terbaru; kunci terkirim yang tidak berubah hilang dari `dirty`.
  - `firstOpenRound`: ronde 1 lengkap, 2 belum → 1; semua lengkap → terakhir; tidak ada skor → 0. `unscoredCount` menganggap 0-0 belum ada skor.
- [ ] **Step 2:** `npm test -w @pedal/web` → FAIL, modul tidak ada.
- [ ] **Step 3:** Implementasi.
- [ ] **Step 4:** Tes yang sama → semua lolos.
- [ ] **Step 5:** Commit `feat(sesi): aturan skor sah dan draf skor`.

### Task 4: Menyambungkan simpanan ke layar sesi

**Files:** Create `apps/web/src/session-screen.tsx`; modify `App.tsx`, `session.ts`, `db.ts`.

**Interfaces — Consumes:** Task 1–3, `createAutosave`. **Produces:**
```ts
// db.ts
export function isConflict(e: unknown): boolean; // code === "PT409"
export async function saveSession(id: string, version: number, dirty: ScoreDraft["dirty"],
  schedule?: { rounds: Round[]; teams: Pair[] }): Promise<{ version: number; scores: Scores }>;
// updateEvent tidak lagi menerima rounds/scores/teams; ditambah name, description, notes, photoUrl

// session.ts — Session
setMatchScore(roundIndex: number, court: number, score: Score | null): void;
draft: ScoreDraft;
ackScores(sent: ScoreDraft["dirty"], remote: Scores): void;
addRound(): void;          // format terjadwal: pickRound; format dinamis: ronde berikutnya
canRemoveRound: boolean;   // ronde terakhir tanpa skor dan bukan satu-satunya
removeLastRound(): void;
```
`extendSchedule`, `canExtend`, dan `hasMoreRounds` dihapus. Kandidat `pickRound`: seluruh ronde dari 20 jadwal acak format itu. `index` ronde baru = indeks terbesar + 1.

- [ ] **Step 1:** Pindahkan lima komponen ke `session-screen.tsx` tanpa mengubah perilaku; helper yang dipakai bersama diekspor dari tempatnya sekarang atau pindah ke `ui.tsx`, tanpa impor melingkar. Typecheck dan build lolos. Commit `refactor(sesi): layar sesi ke file sendiri`.
- [ ] **Step 2:** Ganti isi autosave: simpanan selalu membaca draf dan ronde **terbaru** lewat ref, bukan nilai saat `push`; satu panggilan `saveSession` memuat skor dan, bila rondenya berubah sejak simpanan terakhir, jadwalnya. Hasilnya masuk `ackScores` dan versi disimpan. Tidak ada perubahan → tidak ada permintaan.
- [ ] **Step 3:** Bentrok (`isConflict`): buang draf, muat ulang sesi, tampilkan "This session changed on another device. Check your last score and enter it again if it's missing." Kegagalan lain tetap memakai peringatan **Try again** yang ada.
- [ ] **Step 4:** Orang yang tidak bisa mengedit dan membuka sesi tanpa ronde melihat "Schedule not ready yet"; selama hak aksesnya masih dimuat, tampil "Loading session…".
- [ ] **Step 5:** `npm test -w @pedal/web`, typecheck, dan build lolos.
- [ ] **Step 6:** Commit `feat(sesi): dua admin bisa mencatat skor bersamaan`.

### Task 5: Layar ronde dan skor

**Files:** Modify `apps/web/src/session-screen.tsx`. Baca `reference/craft-floor.md` dari skill impeccable sebelum mengubah UI.

- [ ] **Step 1: Pemilih skor.** Memakai `enterScore`. Bila skor sudah sah, simpan dan tutup; bila belum, pindah ke sisi lain dan tetap terbuka. "Reset 0:0" menjadi **Clear score**. Menutup sebelum lengkap tidak menyimpan apa pun.
- [ ] **Step 2: Ronde.** Buka di `firstOpenRound`. Ronde lengkap diberi tanda centang. Setelah menambah, pindah ke ronde baru; setelah menghapus, ke ronde terakhir. Judul "Round 2 of 7".
- [ ] **Step 3: Tombol.** Terjadwal: **Add 1 round**. Dinamis: **Next round**, dengan syarat yang ada sekarang. **Remove last round** hanya tampil saat `canRemoveRound`.
- [ ] **Step 4: Finish.** Isi konfirmasi: `6 of 7 matches have no score. They won't count.` bila ada yang kosong, selain itu `Every match has a score.` Matchday tanpa skor: tidak bisa diselesaikan, pesan `Enter at least one score first.`
- [ ] **Step 5: Edit details** untuk pengelola: nama (wajib), mulai, foto, deskripsi, catatan, memakai `Modal` dari `divisions.tsx` (diekspor) dan editor yang ada. Tanggal hanya bisa diubah selama belum ada skor. Tersedia juga saat sesi selesai, kecuali Matchday yang sudah dikonfirmasi.
- [ ] **Step 6:** Typecheck, tes, dan build lolos. Commit `feat(sesi): pemilih skor sah, tambah/hapus satu ronde, ubah detail`.

### Task 6: Uji alur lengkap dan dokumentasi

**Files:** Modify `docs/architecture.md`, `docs/deployment.md`, spec (satu RPC `save_session` menggantikan `patch_event_scores` dan `save_event_rounds`).

- [ ] **Step 1:** Browser dengan Postgres dan PostgREST lokal sementara, lebar 360 piksel, dua sesi login (pemilik dan admin kedua):
  - keduanya membuka sesi yang sama, masing-masing mengisi court berbeda → kedua skor ada di database.
  - pemilik mengacak jadwal, admin kedua yang layarnya lama mengisi skor → pesan bentrok, jadwal baru tampil, tidak ada skor salah.
  - pemilik menyelesaikan sesi, admin kedua mengisi skor → ditolak, hasil tetap.
  - koneksi putus lalu pulih → skor tersimpan.
  - Americano 8 pemain: tambah 1 ronde menjadi tepat +1, hapus lagi, isi "First to 5", bebas, dan hapus skor.
  - keenam format bisa dimulai, diisi, dan ditambah satu ronde.
  - Matchday penuh dari mulai sampai konfirmasi.
- [ ] **Step 2:** Tidak ada geseran horizontal di 320, 360, dan 1280 piksel; konsol tanpa error baru.
- [ ] **Step 3:** Jalankan bersamaan: `npm test`, typecheck, build, `bash supabase/tests/run.sh` → semua lolos.
- [ ] **Step 4:** Perbarui dokumen. Commit `docs: skor dan ronde`.
