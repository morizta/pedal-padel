# Divisi & Promosi/Degradasi Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Satu liga berisi beberapa divisi; hasil event tiap putaran menukar pemain antar divisi setelah admin mengonfirmasi.

**Architecture:** Divisi adalah tabel baru; penempatan pemain menempel di `league_members`, dan event ditandai divisi + putaran. Engine menghitung usulan pindah (murni, teruji). RPC Postgres menerapkannya secara atomik dan trigger mengunci hasil lama.

**Tech Stack:** TypeScript, React 18, Vite, Tailwind 4, Supabase/Postgres, Vitest.

**Spec:** `docs/superpowers/specs/2026-12-29-divisi-promosi-degradasi-design.md`

## Global Constraints

- Turun = naik di setiap batas; `swap_down` default 3, boleh 0, diatur saat menyiapkan divisi.
- Identitas pemain selalu ID, bukan nama. Nama hanya untuk tampilan dan snapshot event.
- Liga tanpa divisi harus berperilaku persis seperti sekarang.
- UI mobile dulu, teks UI bahasa Inggris, komentar kode bahasa Indonesia.
- `supabase/schema.sql` harus aman dijalankan ulang. Jangan menyentuh `schema-v2.sql`.
- Jangan menjalankan SQL ke project Supabase mana pun; uji hanya di Postgres sementara (Task 2).
- Commit tanpa trailer Co-Authored-By. Kerja di branch `feature/divisi-liga` dari HEAD sekarang
  (bergantung pada `events.compensate` yang belum ada di `main`).
- Pemeriksaan yang tidak saling bergantung (tes engine, tes web, typecheck, SQL) dijalankan bersamaan.

## Review Focus

1. Skor diubah admin lain saat layar review terbuka → konfirmasi berhenti dan review dimuat ulang (Task 6).
2. Tombol Confirm ditekan dua kali/dua admin → hanya satu putaran yang maju (Task 2).
3. Seri di divisi tengah membuat satu pemain terpilih naik sekaligus turun → tidak bisa dikonfirmasi (Task 2, 6).
4. Roster diubah setelah divisi diisi → penempatan pemain lain tidak hilang (Task 3).
5. Divisi tengah dihapus sehingga nomor level berlubang → batas dihitung dari urutan, bukan `level + 1` (Task 2).

## File

| File | Tanggung jawab |
|---|---|
| `packages/engine/src/divisions.ts` + `.test.ts` (baru) | Hitung usulan naik/turun |
| `supabase/schema.sql` (bagian 8 baru, di akhir) | Tabel, kolom, RLS, RPC, trigger |
| `supabase/tests/run.sh`, `stubs.sql`, `divisions.sql` (baru) | Uji SQL di Postgres sementara |
| `apps/web/src/players.ts` + `.test.ts` (baru) | Helper murni: nama ganda, ganti pemain di event |
| `apps/web/src/db.ts` | Baca/tulis divisi, perbaikan kode lama |
| `apps/web/src/divisions.tsx` (baru) | Panel divisi, atur divisi, review |
| `apps/web/src/App.tsx` | Rute, form event, kunci, klasemen total |

---

### Task 1: Perhitungan naik/turun di engine

**Files:** Create `packages/engine/src/divisions.ts`, `divisions.test.ts`; modify `standings.ts`, `index.ts`, `apps/web/src/App.tsx` (`sortStandings`).

**Interfaces — Produces:**
```ts
// standings.ts — 0 berarti seri sungguhan (tanpa pembanding nama)
export type StandingsSort = "points" | "wins";
export function compareStandings(by: StandingsSort): (a: Standing, b: Standing) => number;

// divisions.ts
export interface DivisionResult {
  id: string; swapDown: number; members: readonly PlayerId[];
  results: readonly MatchResult[]; sortBy: StandingsSort; compensate: boolean;
}
export interface DivisionBoundary {
  upperId: string; lowerId: string; swap: number;
  down: PlayerId[]; up: PlayerId[];         // usulan, panjang = swap
  tiedDown: PlayerId[]; tiedUp: PlayerId[]; // semua yang seri di garis batas; [] bila tidak seri
}
export interface DivisionPlan { boundaries: DivisionBoundary[]; shortDivisionIds: string[] }
export function planDivisionMoves(divisions: readonly DivisionResult[]): DivisionPlan; // urut teratas dulu
```

- [ ] **Step 1: Tulis tes yang gagal.** Helper tes `duel(a, b, sa, sb)` membuat match `[a, a+"x"]` vs `[b, b+"x"]`; `members` hanya memuat pemain yang diuji, jadi pasangan "x" berperan sebagai pengganti.
  - `"2 divisi: terbawah turun, teratas naik"`: U `a 20–4 b`, L `c 18–6 d`, swap 1 → `down ["b"]`, `up ["c"]`, `tiedDown []`, `tiedUp []`.
  - `"3 divisi: tengah naik dan turun dari posisi awal"`: M `c 20–4 d` → batas U/M `up ["c"]`, batas M/L `down ["d"]`.
  - `"seri di garis batas ditandai"`: U berisi `a`,`b`,`c` dengan `b` dan `c` berstatistik identik di bawah `a`, swap 1 → `tiedDown` berisi tepat `b` dan `c`.
  - `"seri di luar garis batas tidak ditandai"`: `b` dan `c` identik di bawah, swap 2 → `tiedDown []`.
  - `"poin sama, selisih beda bukan seri"`: skor non-komplemen, poin `b` = `c` = 10, selisih -2 dan -5, swap 1 → `down ["c"]`, `tiedDown []`.
  - `"absen dan pengganti tidak pindah"`: anggota `z` tanpa match dan semua pemain "x" tidak muncul di `down`/`up`.
  - `"pemain kurang"`: divisi tengah dengan 1 pemain bermain, swap atas 1 dan bawah 1 → `shortDivisionIds` berisi divisi itu.
  - `"swap 0"` → `down`, `up`, `tiedDown`, `tiedUp` semuanya `[]`.
- [ ] **Step 2:** `npm test` → FAIL, `planDivisionMoves` belum ada.
- [ ] **Step 3: Implementasi.** `compareStandings` = urutan `sortStandings` di App.tsx tanpa `localeCompare`; `sortStandings` di App.tsx menjadi `compareStandings(by)(a, b) || a.playerId.localeCompare(b.playerId)`. `computeStandings` dijalankan atas semua peserta, baru disaring ke `members`. `swapDown` divisi terakhir diabaikan.
- [ ] **Step 4:** Bersamaan: `npm test` dan `npm run typecheck -w @pedal/web` → PASS.
- [ ] **Step 5:** Commit `feat(engine): hitung promosi/degradasi antar divisi`.

### Task 2: Skema, RPC, dan kunci hasil

**Files:** Modify `supabase/schema.sql` (tambahkan "8. Divisi" di akhir, setelah `is_superadmin`); create `supabase/tests/run.sh`, `stubs.sql`, `divisions.sql`.

**Interfaces — Produces:**
- Tabel `league_divisions(id, league_id, name, level, swap_down)` + 4 kolom audit dan trigger `stamp_audit`; kolom `league_members.division_id`, `leagues.current_stage`, `events.division_id`, `events.stage`; indeks unik parsial `events(division_id, stage) where division_id is not null`.
- `confirm_stage(lid uuid, expected_stage int, moves jsonb) returns int` (putaran baru), `grant execute` ke `authenticated`. `moves` = `[{"player_id": "...", "to_division_id": "..."}]`.

- [ ] **Step 1: Siapkan penguji.** `run.sh`: `initdb` di `mktemp -d`, server hanya lewat unix socket, muat `stubs.sql`, `schema.sql` **dua kali** (uji idempotent), lalu `divisions.sql` dengan `ON_ERROR_STOP=1`; `trap` menghentikan server itu dan menghapus foldernya. `stubs.sql`: role `anon`/`authenticated` dengan hak tabel, `auth.users(id, email, raw_user_meta_data)`, `auth.uid()` dari `current_setting('test.uid', true)`, `storage.buckets(id, name, public)`, `storage.objects(bucket_id)`.
- [ ] **Step 2: Tulis tes SQL yang gagal** (blok `do` dengan `assert`; penolakan diuji dengan menangkap exception). Data: 1 liga, 3 divisi level 1, 2, 4 (berlubang), swap 1, 3 pemain per divisi.
  - Berhasil: pindah U↔M dan M↔L sekaligus → divisi benar, ukuran tetap 3, `current_stage = 2`.
  - Ditolak, tanpa perubahan apa pun: `expected_stage` lama (panggilan kedua); bukan admin; ada event `live`; ada divisi tanpa event; pemain liga lain; pemain tidak ada di `player_ids` event; lompat U→L; pemain yang sama dua kali; jumlah tidak sama dengan `swap_down`.
  - Superadmin yang bukan anggota liga boleh konfirmasi.
  - Event terkunci: ubah `scores`, `status`, `stage`, `compensate`, atau hapus → ditolak; ubah `rounds` saja → ditolak; ubah `rounds` + `player_names` + `player_ids` → boleh.
  - Insert event dengan `stage <> current_stage`, atau `division_id` milik liga lain → ditolak. Event biasa (keduanya null) → boleh.
  - Hapus divisi, hapus liga, dan hapus akun pemilik yang punya event terkunci → berhasil.
  - Sebagai `authenticated` bukan admin: insert ke `league_divisions` ditolak RLS, select berhasil.
- [ ] **Step 3:** `bash supabase/tests/run.sh` → FAIL, `league_divisions` belum ada.
- [ ] **Step 4: Implementasi bagian 8** sesuai bagian "Skema" di spec. Batas divisi memakai `row_number() over (order by level)`. RPC mengunci baris liga dulu, lalu event putaran itu (`for update`), dan memvalidasi semua `moves` sebelum satu `update`. Trigger `before insert or update or delete` langsung meloloskan bila `pg_trigger_depth() > 1` (penghapusan berantai).
- [ ] **Step 5:** `bash supabase/tests/run.sh` → keluar 0.
- [ ] **Step 6:** Commit `feat(db): divisi liga, konfirmasi putaran, kunci hasil`.

### Task 3: Perbaikan kode lama yang menyentuh roster dan nama

**Files:** Create `apps/web/src/players.ts`, `players.test.ts`; modify `db.ts` (`setLeagueMembers`, `mergeGuestIntoAccount`, `createEvent`), `App.tsx` (`CreateScreen`), `apps/web/package.json` (script `test: vitest run`, devDependency vitest versi yang sama dengan engine), root `package.json` (`test` menjalankan engine dan web).

**Interfaces — Produces:**
```ts
// players.ts — tanpa impor runtime dari db.ts
export function duplicateName(names: readonly string[]): string | null; // abaikan kapital & spasi tepi
export function rosterDiff(current: readonly string[], next: readonly string[]): { add: string[]; remove: string[] };
type EventPlayers = Pick<DbEvent, "players" | "playerIds" | "teams" | "rounds">;
export function replacePlayer(e: EventPlayers, from: { id: string; name: string }, to: { id: string; name: string }): EventPlayers;
// db.ts
export async function playersByIds(ids: string[]): Promise<Player[]>;
```

- [ ] **Step 1: Tulis tes yang gagal.**
  - `duplicateName(["Budi", " budi "])` → `"budi"`; `duplicateName(["Budi", "Beni"])` → `null`.
  - `rosterDiff(["a","b"], ["b","c"])` → `{ add: ["c"], remove: ["a"] }`.
  - `replacePlayer`: tamu g1 "Budi" → akun u1 "Budi S" mengganti nama di `players`, `teams`, `rounds.matches`, `rounds.resting`, dan ID di `playerIds`.
  - Nama snapshot "Budi Lama" dengan ID g1 → tetap ditemukan lewat ID dan diganti.
  - Nama sama, ID beda → hanya `playerIds` yang berubah.
  - Event yang memuat pemain LAIN bernama "Budi" dengan ID terisi → tidak berubah. Event lama dengan `playerIds: []` → diganti lewat nama.
- [ ] **Step 2:** `npm test -w @pedal/web` → FAIL.
- [ ] **Step 3: Implementasi helper, lalu pakai:**
  - `setLeagueMembers`: baca roster, terapkan `rosterDiff` (insert dulu, baru delete), lempar semua error.
  - `mergeGuestIntoAccount`: hapus jalan pintas "nama sama"; semua kasus lewat `replacePlayer`. Bentrok bila event memuat `accountId`, atau nama akun dipakai peserta selain tamu itu. Sebelum `deletePlayer`, salin baris `league_members` tamu ke akun; divisi akun yang sudah ada dipertahankan. Error di langkah mana pun membatalkan `deletePlayer`.
  - `createEvent`: lempar `Two players are both named "<name>". Rename one of them first.`
  - `CreateScreen`: `canStart` false dan `startLabel` menampilkan pesan itu bila ada nama ganda; peserta liga dimuat dari `playersByIds(memberIds)` dan digabung ke `registeredList`.
- [ ] **Step 4:** Bersamaan: `npm test -w @pedal/engine`, `npm test -w @pedal/web`, `npm run typecheck -w @pedal/web` → PASS.
- [ ] **Step 5:** Commit `fix(roster): ubah roster & merge tamu tak lagi menghapus data keanggotaan`.

### Task 4: Lapisan data divisi

**Files:** Modify `apps/web/src/db.ts`.

**Interfaces — Consumes:** Task 1–3. **Produces:**
```ts
export interface Division { id: string; name: string; level: number; swapDown: number; memberIds: string[] }
// League bertambah: divisions: Division[] (urut level); currentStage: number
// DbEvent bertambah: divisionId: string | null; stage: number | null; locked: boolean
// NewEvent bertambah: divisionId?: string; stage?: number
export async function createDivision(leagueId: string, name: string, swapDown: number): Promise<void>; // level = maks + 1
export async function updateDivision(id: string, patch: { name?: string; swapDown?: number }): Promise<void>;
export async function deleteDivision(id: string): Promise<void>;
export interface PlaceablePlayer { id: string; name: string; divisionId: string | null }
export async function placeablePlayers(league: League): Promise<PlaceablePlayer[]>; // roster ∪ pemain milik akun berstatus member
export async function placePlayer(leagueId: string, playerId: string, divisionId: string | null): Promise<void>; // upsert league_members
export async function confirmStage(leagueId: string, stage: number, moves: { playerId: string; toDivisionId: string }[]): Promise<void>;
export async function leagueStandings(leagueId: string): Promise<{
  standings: Standing[]; eventCount: number;
  groups: { name: string; standings: Standing[] }[] | null; // null bila tanpa divisi
  names: Record<string, string>;                            // id → nama tampilan
}>;
```

- [ ] **Step 1: Implementasi.** Embed memakai nama FK eksplisit supaya tidak ambigu: `league_divisions!league_divisions_league_id_fkey(...)` dan `leagues!events_league_id_fkey(current_stage)`. `locked` = `stage < current_stage`. Untuk liga berdivisi, `groups` memakai `eventResultsById`, `compensate: false`, urutan `compareStandings("points")`; anggota yang belum bermain tampil dengan nol; kelompok terakhir "No division" hanya bila ada isinya. Nama dari `playersByIds`, cadangan `buildNameById`. Jalur tanpa divisi tidak diubah.
- [ ] **Step 2:** `npm run typecheck -w @pedal/web` → PASS.
- [ ] **Step 3:** Commit `feat(liga): lapisan data divisi`.

### Task 5: Event per divisi, kunci, dan klasemen total

**Files:** Modify `apps/web/src/App.tsx` (`View`, `viewToPath`, `pathToView`, `CreateScreen`, `SessionInner`, `EventList` dan daftar lain yang memanggil `deleteEvent`, `LeagueScreen`).

**Interfaces — Consumes:** Task 4. **Produces:** `View` `{ t: "create"; leagueId: string | null; divisionId?: string }` ↔ `/main/baru?liga=<id>&divisi=<id>`.

- [ ] **Step 1:** `CreateScreen` menerima `divisionId`: peserta awal = anggota divisi, nama awal `Round <currentStage> – <nama divisi>`, dan `createEvent` menerima `divisionId` + `stage`. ID divisi yang tidak ada di liga menampilkan "Division not found." dan tidak membuat event biasa.
- [ ] **Step 2:** Event `locked`: tombol Reopen dan Delete tidak tampil di semua daftar, skor tidak bisa diedit, teksnya "Round confirmed — results are locked."
- [ ] **Step 3:** Klasemen total: bila `groups` ada, satu bagian per divisi dengan penomoran mulai dari 1; tabel dan kartu Share memakai `names`. Tabel yang sudah ada diekstrak menjadi komponen yang dipakai kedua mode.
- [ ] **Step 4:** Bersamaan: typecheck dan `npm run build -w @pedal/web` → PASS.
- [ ] **Step 5:** Commit `feat(liga): event per divisi & klasemen total per divisi`.

### Task 6: Panel divisi, pengaturan, dan review

**Files:** Create `apps/web/src/divisions.tsx`; modify `App.tsx` (`LeagueScreen`: `<Card title="Divisions">` di atas tab; tampil bila liga punya divisi atau pengguna admin).

**Interfaces — Produces:**
```ts
export function DivisionsPanel(props: {
  league: League; events: DbEvent[]; isAdmin: boolean;
  onOpenEvent: (id: string) => void; onCreateEvent: (divisionId: string) => void; onChanged: () => void;
}): JSX.Element;
```

- [ ] **Step 1: Panel** sesuai sketsa spec: `Round N`, tiap divisi dengan jumlah pemain dan status event. Admin melihat "Create event" dan "Manage divisions"; "Review promotion" aktif bila ada ≥2 divisi dan semua event putaran ini selesai.
- [ ] **Step 2: Atur divisi:** tambah, ganti nama, hapus (dengan konfirmasi), stepper "Move up/down" per batas dengan nama divisi di bawahnya, dan pilihan divisi per pemain dari `placeablePlayers`. Menempatkan pemain dengan `duplicateName` di divisi tujuan ditolak dengan pesan Task 3. Bila putaran ini sudah punya event, penempatan serta tambah/hapus divisi nonaktif dengan alasan; nama dan `swapDown` tetap bisa diubah.
- [ ] **Step 3: Review:** bangun `DivisionResult` dari event (`eventResultsById`, `standingsSort`, `compensate`; format tim → `compensate: false`), panggil `planDivisionMoves`, tampilkan ▼/▲ per batas. Untuk `tiedDown`/`tiedUp`, admin memilih dari pemain yang seri. Confirm nonaktif bila jumlah terpilih ≠ `swap`, satu pemain terpilih dua kali, atau `shortDivisionIds` tidak kosong (sebut divisinya dan minta angka naik/turun diturunkan).
- [ ] **Step 4: Konfirmasi:** muat ulang liga dan event; bila `currentStage`, `status`, `scores`, `rounds`, `swapDown`, atau anggota divisi berbeda dari yang direview, tampilkan "Results changed. Please review again." dan hitung ulang. Bila sama, `confirmDialog` lalu `confirmStage`; tombol nonaktif selama proses.
- [ ] **Step 5:** Bersamaan: semua tes, typecheck, build, dan `bash supabase/tests/run.sh` → PASS.
- [ ] **Step 6:** Commit `feat(liga): panel divisi & review promosi/degradasi`.

### Task 7: Dokumentasi dan uji alur nyata

**Files:** Modify `docs/architecture.md`, `docs/deployment.md`, `README.md`.

- [ ] **Step 1:** Catat tabel/kolom baru, perintah `bash supabase/tests/run.sh`, dan urutan rilis: skema di **kedua** project Supabase dulu, baru aplikasi.
- [ ] **Step 2:** Setelah pemilik menjalankan skema di project **dev**, uji di lebar 390px dan desktop: 2 divisi × 4 pemain, swap 1, dua putaran penuh. Periksa peserta putaran 2, event terkunci, klasemen total, liga lama tanpa divisi, dan admin kedua. Data uji dihapus sesudahnya.
- [ ] **Step 3:** Commit `docs: divisi liga`.
