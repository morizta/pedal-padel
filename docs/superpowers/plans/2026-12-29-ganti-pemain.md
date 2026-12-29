# Ganti Pemain di Tengah Sesi Implementation Plan (tahap 4)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Admin bisa mengganti pemain yang pulang atau batal datang tanpa mengubah hasil yang sudah tercatat, dan promosi tidak diam-diam ditentukan oleh orang yang hanya main sebagian.

**Architecture:** RPC baru `replace_player` mengunci baris sesi, mengganti nama di ronde yang belum punya skor, lalu menambah pengganti ke peserta dan pemain keluar ke `events.inactive_ids`, dalam satu transaksi. Klien hanya menampilkan pratinjau dan memuat ulang sesi. Siapa yang "main sebagian" dihitung dari ronde berskor, tidak disimpan.

**Tech Stack:** TypeScript, React 18, Vite, Tailwind 4, Supabase/Postgres, Vitest.

**Spec:** `docs/superpowers/specs/2026-12-29-manajemen-liga-sesi-design.md`, bagian 6 dan "Perubahan database". Satu perbedaan: spec menyebut penggantian lewat `save_session`; di sini RPC tersendiri. Tetap satu transaksi, tetapi server yang menghitung rondenya, jadi skor yang baru masuk dari HP lain tidak bisa tertimpa dan tanda tangan `save_session` tidak berubah.

## Global Constraints

- Hanya ronde **tanpa skor sama sekali** (`a + b > 0` tidak ada) yang berubah. Tidak ada ronde atau match yang dihapus.
- Pemain keluar tetap di klasemen dengan hasilnya, dan tidak masuk ronde berikutnya.
- Pengganti belum pernah ikut sesi ini, juga sebagai pemain yang sudah keluar, dan namanya berbeda dari semua peserta (abaikan kapital dan spasi tepi). Format Mix: gender harus sama. Format tim: tidak tersedia.
- Rumus klasemen, kompensasi, dan aturan `confirm_stage` tidak berubah. Pengganti dari luar divisi tidak ikut naik/turun.
- Identitas pemain selalu ID; ronde tetap menyimpan nama.
- Teks UI bahasa Inggris, komentar kode bahasa Indonesia, HP dulu, target sentuh minimal 44 piksel. Baca `craft-floor.md` milik Impeccable sebelum mengubah UI.
- `supabase/schema.sql` aman dijalankan ulang dan hanya diuji di Postgres sementara, tidak pernah di Supabase. Skema dijalankan sebelum aplikasi dirilis.
- Kerja di `feature/divisi-liga`. Commit tanpa trailer Co-Authored-By, tanpa push.

## Review Focus

1. Admin lain mengisi skor ronde 4 selagi jendela ganti pemain terbuka → ronde 4 tetap memakai pemain lama, dan pesan hasil menyebut ronde yang benar-benar berubah (Task 1, 4).
2. Semua ronde sudah berskor, atau Mexicano yang rondenya belum dibuat → tidak ada ronde yang berubah, tetapi HP lain tetap harus memuat ulang sebelum menambah ronde (Task 1).
3. Diganti sebelum ada skor sama sekali (batal datang) → penggantinya dianggap main penuh, dan yang batal tidak tampil di klasemen (Task 3, 5).
4. Orang yang baru masuk terangkat kompensasi ke zona naik → tidak tercentang; admin memilih antara dia dan pemain berikutnya (Task 2, 5).
5. Tamu yang sudah diganti lalu digabung ke akun → tetap berstatus keluar dan tidak masuk ronde baru (Task 3).

## File

| File | Tanggung jawab |
|---|---|
| `supabase/schema.sql` (bagian 12 baru; `guard_stage_results` diubah), `supabase/tests/replace.sql` (baru), `run.sh` | `inactive_ids`, `replace_player`, dan ujinya |
| `packages/engine/src/divisions.ts` + tes | Usulan naik/turun yang harus dipilih admin |
| `apps/web/src/replace.ts` + `.test.ts` (baru) | Pratinjau ronde, riwayat per tempat, siapa yang main sebagian |
| `apps/web/src/replace-player.tsx` (baru) | Jendela **Replace a player** |
| `apps/web/src/session.ts`, `session-screen.tsx` | Ronde baru tanpa pemain keluar; tombol dan klasemen sesi |
| `apps/web/src/db.ts`, `players.ts` + tes | `inactiveIds`, `replacePlayerInSession`, merge tamu |
| `apps/web/src/stage.ts`, `divisions.tsx`, `league-view.ts`, `division-screen.tsx`, `standings-table.tsx` + tes | Review promosi dan klasemen divisi |

---

### Task 1: Database

**Files:** modify `supabase/schema.sql`, `supabase/tests/run.sh`; create `supabase/tests/replace.sql` (setelah `league-pages.sql`; pakai pembantu `rnd`, `sc`, `rejects`, `login`).

**Interfaces — Produces:**
```sql
events.inactive_ids uuid[] not null default '{}'
replace_player(eid uuid, version int, out_id uuid, in_id uuid) returns jsonb  -- {"changed": [indeks ronde]}
```
- Security invoker: RLS `events` tetap menentukan siapa yang boleh mengubah.
- Pengganti ditambahkan di **akhir** `player_ids` dan `player_names`, dan pemain keluar di akhir `inactive_ids`. Jadi pengganti ke-k selalu berpasangan dengan pemain keluar ke-k; Task 3 bergantung pada urutan ini.
- Nama pengganti diambil dari `players.display_name`, bukan dari klien.
- `guard_stage_results`: `rounds_version` juga naik bila `inactive_ids` berubah. Hak akses dan urutan trigger tetap.

Pemeriksaan berurutan dan pesannya:

| Keadaan | Pesan | Kode |
|---|---|---|
| Baris tidak terlihat | `You no longer have access to edit this session.` | |
| Versi berbeda | `The schedule changed on another device.` | `PT409` |
| `status = 'finished'` | `This session is finished. Reopen it to replace a player.` | `PT409` |
| Format tim | `Team formats keep fixed partners, so players can't be replaced.` | |
| `out_id` bukan peserta aktif | `This player isn't playing anymore.` | |
| `in_id` sudah ada di `player_ids` | `<nama> is already in this session.` | |
| Nama sama dengan peserta mana pun | `Someone named "<nama>" is already in this session.` | |
| Mix, gender beda atau kosong | `The substitute needs the same gender as the player who leaves.` | |

- [ ] **Step 1: Tulis `replace.sql` yang gagal.** Kasus:
  - 3 ronde, ronde 0 berskor, ronde 1 bernilai 0-0, ronde 2 kosong → `changed` = `[1, 2]`; ronde 0 identik; nama terganti di `teamA`, `teamB`, dan `resting`; `index`, `court`, dan urutan ronde tetap; versi naik satu;
  - ronde dengan dua lapangan dan satu yang berskor → tidak berubah;
  - semua ronde berskor → `changed` kosong, tetapi versi naik dan simpanan dengan versi lama ditolak;
  - berantai A → X → Y: `inactive_ids` = `[A, X]`, akhir `player_ids` = `[X, Y]`;
  - tiap baris tabel pesan di atas, termasuk pemain keluar yang mau dimasukkan lagi dan nama dengan kapital berbeda;
  - Matchday: pemain keluar yang anggota divisi masih boleh dipindahkan `confirm_stage`; pengganti dari luar divisi ditolak;
  - admin liga yang bukan pembuat sesi → berhasil; anggota biasa → ditolak; anonim tidak punya hak execute.
- [ ] **Step 2:** `bash supabase/tests/run.sh` → gagal karena `replace_player` belum ada.
- [ ] **Step 3: Tulis skemanya**, dengan `for update` pada baris sesi.
- [ ] **Step 4:** jalankan lagi → `SQL tests: OK`.
- [ ] **Step 5: Commit** `feat(db): ganti pemain di tengah sesi`.

### Task 2: Usulan yang harus dipilih admin

**Files:** modify `packages/engine/src/divisions.ts` + tes; sesuaikan pemakainya di `stage.ts`, `divisions.tsx`, dan `stage.test.ts`.

**Interfaces — Produces:**
```ts
interface DivisionResult { /* + */ partial?: readonly PlayerId[] } // hanya main sebagian sesi
interface DivisionBoundary { /* tiedDown → */ openDown: PlayerId[]; /* tiedUp → */ openUp: PlayerId[] }
```
Untuk tiap sisi, baca klasemen dari ujung yang pindah; `zona` = `swap` baris pertama:
1. Tidak ada pemain `partial` di zona atau di antara yang seri pada garisnya → persis seperti sekarang (`open` = yang seri).
2. Ada → `open` berisi: pemain `partial` itu; pemain penuh yang akan menggantikan bila semuanya dilewati, yaitu dari `swap` pemain penuh pertama yang berada di luar zona; dan semua yang seri di salah satu garis itu.
3. Sisa zona (pemain penuh, tidak seri) tetap usulan pasti. `down` dan `up` tidak berubah isinya.

- [ ] **Step 1: Tulis tes yang gagal:** `swap` 1 dengan `partial` di urutan pertama → `openUp` = dia dan urutan kedua; `swap` 2 dengan `[penuh, partial, penuh, penuh]` → urutan 1 pasti, `open` = urutan 2 dan 3; urutan 3 dan 4 seri → keempatnya kecuali urutan 1; `partial` di luar zona → `open` kosong; semua anggota `partial` → semua zona masuk `open`; sisi turun simetris; tanpa `partial` → semua tes lama lolos.
- [ ] **Step 2:** `npm test -w @pedal/engine` → gagal. **Step 3:** implementasi dan ganti nama di pemakai.
- [ ] **Step 4:** tes engine, tes web, dan typecheck lolos. **Step 5: Commit** `feat(engine): pemain yang main sebagian dipilih admin saat promosi`.

### Task 3: Data sesi dan ronde berikutnya

**Files:** create `replace.ts`, `replace.test.ts`; modify `db.ts`, `players.ts` + tes, `session.ts`, `session-screen.tsx`.

**Interfaces:**
- Consumes: `replace_player`, `events.inactive_ids`.
- Produces:
```ts
// db.ts
DbEvent.inactiveIds: string[]
replacePlayerInSession(id: string, version: number, outId: string, inId: string): Promise<{ changed: number[] }>
// replace.ts
type Sub = [out: string, in: string]; // nama
subsOf(e: Pick<DbEvent, "players" | "playerIds" | "inactiveIds">): Sub[]
bySlot(rounds: readonly Round[], subs: readonly Sub[]): Round[]   // riwayat bila pengganti dianggap mengisi tempat itu sejak awal
roundsFor(rounds: readonly Round[], scores: Scores, name: string): { changes: number[]; keeps: number[] } // indeks ronde yang memuat nama itu
partialIds(e: DbEvent): string[]
```
- `partialIds`: peserta yang punya hasil, tetapi tidak ada di `matches` maupun `resting` pada sedikitnya satu ronde berskor. Ronde lama tanpa `resting` dianggap lengkap. Pemain yang keluar setelah ronde berskor terakhir berarti main penuh.
- `useSession` menerima `inactive: PlayerId[]` dan `subs: Sub[]`. Jadwal, ronde tambahan, ronde dinamis, dan acak ulang hanya memakai pemain aktif. Hitungan istirahat dan `pickRound` memakai `bySlot(rounds, subs)`, supaya pengganti tidak langsung disuruh istirahat. `players` tetap berisi semua peserta untuk klasemen.
- Di Mexicano, pengganti yang belum punya hasil masuk dari urutan terbawah, seperti pemain tanpa hasil sekarang.
- `replacePlayer` (merge tamu) juga mengganti `inactiveIds`, dan `mergeGuestIntoAccount` menyimpannya.

- [ ] **Step 1: Tulis tes yang gagal** untuk semua fungsi di atas: penggantian berantai, ronde 0-0, ronde setengah berskor, diganti sebelum ada skor, dan merge pemain yang sudah keluar. Untuk ronde berikutnya, uji fungsi murni yang dipakai `useSession`: pemain keluar tidak pernah muncul, dan pengganti yang mewarisi istirahat terbanyak tidak dipilih istirahat lagi.
- [ ] **Step 2:** `npm test -w @pedal/web` → gagal. **Step 3:** implementasi.
- [ ] **Step 4:** tes, typecheck, dan build lolos. **Step 5: Commit** `feat(sesi): ronde berikutnya tanpa pemain yang keluar`.

### Task 4: Jendela Replace a player

**Files:** create `replace-player.tsx`; modify `session-screen.tsx`.

**Interfaces — Produces:** `ReplacePlayer({ event, league, session, onClose, onSubmit })`, dengan `onSubmit(outId, inId): Promise<void>`.

- [ ] **Step 1: Tombol** **Replace a player** di samping **Edit details**, hanya bila `canEdit`, bukan format tim, dan semua peserta punya ID.
- [ ] **Step 2: Isi jendela:**
  - **Who's leaving?** daftar pemain aktif. **Who's coming in?** orang di liga yang belum ikut, dengan pencarian, divisinya, dan **Add guest** untuk admin liga; di luar liga memakai `PlayerPicker`.
  - Yang tidak bisa dipilih tetap terlihat dengan alasannya: `Already played in this session`, `Same name as another player`, `This format needs a woman here` / `a man here`. Gender kosong di format Mix bisa diisi di tempat dengan `GenderButtons`.
  - Matchday, orang dari luar divisi: `Substitute, can't go up or down`.
  - Pratinjau dari `roundsFor`: `Changes rounds 4, 5 and 6.` dan `Andi stays in rounds 1 to 3, which already have scores.` Tanpa ronde yang berubah: `No open rounds to change. Citra joins from the next round you add.`
  - Ronde yang baru sebagian berskor: `Round 3 already has a score, so Andi stays in it. Clear that score first if Citra should play it.`
- [ ] **Step 3: Simpan:** `autosave.flush()`, lalu `replacePlayerInSession` dengan versi terbaru, lalu muat ulang sesi. Pesan hasil memakai `changed` dari server: `Citra replaced Andi in rounds 5 and 6.` Bentrok (`PT409`) → sesi dimuat ulang dan admin diminta memilih lagi. Kegagalan lain tampil di jendela dan pilihannya tetap ada.
- [ ] **Step 4:** tes, typecheck, dan build lolos. **Step 5: Commit** `feat(sesi): ganti pemain di tengah sesi`.

### Task 5: Klasemen dan review promosi

**Files:** modify `session-screen.tsx`, `stage.ts` + tes, `divisions.tsx`, `league-view.ts` + tes, `division-screen.tsx`, `standings-table.tsx` + tes.

- [ ] **Step 1: Tes yang gagal:** `divisionResult` mengisi `partial` dari `partialIds`; `stageKey` berubah bila `inactiveIds` berubah; `divisionTable` memberi `undecidedUp` dan `undecidedDown` dari `openUp`/`openDown`; `StandingsTable` menulis `Top 1 goes up, admin decides` bila belum pasti.
- [ ] **Step 2: Klasemen sesi:** pemain keluar diberi keterangan `Left`; yang keluar tanpa satu pun hasil tidak tampil. Jumlah pemain di kepala sesi hanya yang aktif.
- [ ] **Step 3: Review promosi:** tiap calon menampilkan jumlah match, misalnya `Citra, 3 matches`, ditambah `left midway` atau `joined midway`. Judul pilihannya `Exact tie: pick 1`, atau `Not everyone played the whole session: pick 1` bila ada pemain yang main sebagian. Yang belum pasti tidak tercentang.
- [ ] **Step 4: Halaman divisi:** keterangan `Left midway` / `Joined midway` di bawah nama, dan garis naik/turun menyebut `admin decides` bila seri atau ada yang main sebagian.
- [ ] **Step 5:** tes, typecheck, dan build lolos. **Step 6: Commit** `feat(liga): review promosi menandai pemain yang main sebagian`.

### Task 6: Uji alur dan dokumentasi

**Files:** modify `docs/architecture.md`, `README.md`.

- [ ] **Step 1: Browser** dengan Postgres dan API lokal sementara, pada 320, 360, dan 1280 piksel, sebagai pemilik dan admin kedua. Skor dan penempatan pemain diisi lewat layar, bukan SQL:
  - Matchday: isi dua ronde, ganti satu anggota dengan orang luar divisi, tambah satu ronde, selesaikan, lalu review dan **Confirm**;
  - ganti pemain sebelum ada skor; ganti pengganti yang sama sekali lagi;
  - Mexicano setelah ronde terakhir lengkap: ronde baru memuat pengganti, bukan yang keluar;
  - Mix dengan gender kosong; format tim tanpa tombol; sesi di luar liga;
  - dua perangkat: skor masuk selagi jendela terbuka, dan perangkat kedua memuat ulang setelah penggantian;
  - koneksi gagal saat menyimpan.
- [ ] **Step 2:** perbarui dokumentasi (`inactive_ids`, `replace_player`, aturan "main sebagian").
- [ ] **Step 3:** seluruh tes engine, web, SQL, typecheck, dan build lolos.
- [ ] **Step 4: Commit** `docs: ganti pemain di tengah sesi`, lalu satu review akhir.
