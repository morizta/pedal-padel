# Notifikasi, Skor Live, dan Papan Skor Implementation Plan (tahap 7A)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Orang melihat apa yang berubah untuknya lewat lonceng di aplikasi, dan penonton melihat skor dalam hitungan detik, juga di layar besar.

**Architecture:** Trigger database menulis tabel `notifications` dalam transaksi kejadiannya; klien hanya membaca dan menyusun kalimatnya. Setiap perubahan `events` mengirim tanda kosong lewat Supabase Realtime (`session:<id>`), dan layar yang terbuka memakai jalur penyegaran yang sudah ada. Papan skor adalah halaman baca-saja di `/session/ID/board`.

**Tech Stack:** Postgres (plpgsql, RLS), Supabase Realtime Broadcast, `@supabase/supabase-js` 2.107 (sudah terpasang), React 18, Tailwind 4, vitest.

**Spec:** [desain notifikasi dan skor live](../specs/2026-12-30-notifikasi-dan-live-design.md), bagian 7A. Bagian 7B punya rencana sendiri.

## Global Constraints

- Tidak ada dependensi baru. `schema.sql` aman dijalankan ulang; bagian barunya nomor 16.
- Menulis notifikasi atau mengirim tanda tidak boleh menggagalkan skor, Join, atau Finish: isi trigger dibungkus `exception when others then raise warning`.
- Fungsi internal dicabut dari `public`, `anon`, dan `authenticated`. Tabel `notifications` hanya bisa dibaca pemiliknya; tidak ada tulis langsung dari klien.
- Pelakunya (`auth.uid()`) tidak pernah diberi tahu. Tamu tanpa akun dilewati.
- Tanda perubahan tidak membawa data. Salurannya publik, jadi siapa pun bisa mengirim tanda palsu: akibatnya paling banyak satu pengambilan data per detik.
- Teks layar bahasa Inggris dengan istilah di `terms.test.ts`, tanpa emoji. Komentar kode bahasa Indonesia.
- Mobile dulu: 320 px tanpa geser samping, target sentuh minimal 44 px, gerak dikurangi dihormati.
- Commit tanpa trailer Claude. Push hanya ke `feature/divisi-liga` sebagai cadangan. SQL hanya dijalankan di Postgres sementara.

## Yang diputuskan rencana ini

- **Lonceng tidak memakai sambungan live.** Paket gratis Supabase dibatasi 200 sambungan bersamaan, jadi itu disimpan untuk sesi yang sedang dibuka. Lonceng diperbarui saat pindah halaman, saat aplikasi dibuka lagi, dan tiap 60 detik.
- **Membuka `/notifications` menandai semuanya sudah dibaca.** Yang baru tetap ditandai selama halaman itu terbuka.
- **Pembersihan 60 hari** dilakukan saat ada notifikasi baru untuk orang itu, jadi tidak perlu tugas terjadwal.
- **Permintaan yang sudah dijawab** (masuk club, "Is this you?") hilang dari notifikasi yang belum dibaca milik semua admin.
- **Anggota yang diundang langsung oleh admin** juga mendapat "You're now a member".

## Review Focus

1. Satu orang mendapat tempat dari antrean pada saat yang sama jam sesinya diubah: ia mendapat "You're in" dengan jam baru, bukan dua kabar (Task 1).
2. Merge, Undo, atau `schema.sql` dijalankan ulang: tidak ada notifikasi massal atau palsu (Task 1).
3. Tanda datang saat pencatat sedang memasukkan skor yang belum tersimpan: ketikannya tidak hilang dan layar tidak berkedip (Task 3).
4. Sambungan live putus, ditolak karena kuota, atau diblokir jaringan: skor tetap diperbarui tiap 10 detik, tanpa pesan error (Task 3).
5. Ganti akun di HP yang sama: hitungan dan daftar milik akun sebelumnya langsung hilang (Task 2).

---

### Task 1: Notifikasi di database

**Files:**
- Modify: `supabase/schema.sql` (bagian 16), `supabase/tests/run.sh`
- Create: `supabase/tests/notify.sql` (setelah `club.sql`)

**Interfaces — Produces:**

```sql
notifications(id uuid, user_id uuid, kind text, ref text, event_id uuid, league_id uuid,
              data jsonb, created_at timestamptz, read_at timestamptz)
-- unik (user_id, kind, ref) where read_at is null
notify_users(uids uuid[], what text, about text, eid uuid, lid uuid, info jsonb) returns void  -- internal
users_of(pids uuid[]) returns uuid[]                                                          -- internal
read_notifications(ids uuid[]) returns void  -- authenticated; hanya miliknya
```

| kind | ref | Pemicu | data |
|---|---|---|---|
| `spot` | sesi | `planned`: pindah dari `wait_ids` ke `player_ids` | name, start_at, place, club |
| `changed` | sesi | `planned`: `start_at` atau `place` berubah; yang sudah ikut/menunggu dan tidak baru naik | + `time` (jamnya berubah) |
| `removed` | sesi | `planned`: hilang dari peserta dan antrean | sama |
| `cancelled` | sesi | `planned` → `cancelled` | sama |
| `new_session` | sesi | sesi `planned` baru di club; anggota berstatus `member` | sama |
| `finished` | sesi | `live` → `finished`, sekali per orang selamanya | sama |
| `join_request` | `club:akun` | `league_users` baru berstatus `pending`; pemilik dan admin | club, who |
| `accepted` | club | menjadi `member` oleh orang lain | club |
| `claim` | klaim | `guest_claims` baru dengan `for_user` | club, guest |
| `moved` | `club:stage` | baris baru `league_moves` | club, direction, to |

- [ ] **Step 1: Tes yang gagal** di `notify.sql`, memakai pembantu `rencana`, `login`, `pid` dari `planned.sql`:
  - tiap baris tabel di atas: penerimanya tepat, pelakunya tidak, tamu dan anggota `pending` tidak
  - ubah tempat dua kali → satu baris dengan data terakhir; setelah dibaca, perubahan berikutnya membuat baris baru
  - naik dari antrean bersamaan dengan jam berubah → hanya `spot`
  - Finish, Reopen, Finish → satu `finished`, juga bila yang pertama sudah dibaca
  - diterima atau ditolak → `join_request` yang belum dibaca hilang dari semua admin; `answer_claim` dan klaim yang diganti → `claim` hilang
  - `do_merge` dan `undo_merge` tidak menulis apa pun; menjalankan `schema.sql` lagi tidak menambah baris
  - akun lain tidak bisa membaca, menandai, atau menulis baris; `notify_users` ditolak untuk `authenticated`
  - constraint yang selalu gagal dipasang di `notifications`: Join, `save_session`, Finish, dan permintaan masuk club tetap berhasil
  - baris berumur 61 hari hilang saat ada notifikasi baru
- [ ] **Step 2:** Run `bash supabase/tests/run.sh`. Expected: FAIL `relation "notifications" does not exist`.
- [ ] **Step 3: Implementasi.** `notify_event` = trigger `after insert or update of status, player_ids, wait_ids, start_at, place`; keluar lebih awal saat `sicopa.merge` menyala. Trigger serupa untuk `league_users`, `guest_claims`, dan `league_moves`. Bentuk dasarnya sudah dicoba di Postgres sementara dan lolos bersama semua tes lama.
- [ ] **Step 4:** Run lagi. Expected: `SQL tests: OK`.
- [ ] **Step 5:** Commit `feat(db): notifikasi ditulis database`.

### Task 2: Lonceng dan halaman notifikasi

**Files:**
- Create: `apps/web/src/notices.ts`, `notices.test.ts`, `notifications-screen.tsx`, `notifications-screen.test.tsx`
- Modify: `apps/web/src/db.ts`, `routes.ts`, `routes.test.ts`, `App.tsx`

**Interfaces:**
- Consumes: tabel `notifications`, `read_notifications`
- Produces:

```ts
// db.ts
export interface Notice { id: string; kind: string; eventId: string | null; leagueId: string | null; data: Record<string, unknown>; at: number; read: boolean }
export async function myNotices(): Promise<Notice[]>;        // 50 terbaru
export async function countUnread(): Promise<number>;
export async function readNotices(ids: string[]): Promise<void>;
// notices.ts
export function noticeText(n: Notice, now: number): { title: string; note: string | null; icon: string };
export function noticeView(n: Notice): View | null;
export const badge = (n: number): string; // "" | "1".."9" | "9+"
// routes.ts
| { t: "notifications" }  // "/notifications"
```

- [ ] **Step 1: Tes yang gagal.**
  - `noticeText` untuk kesepuluh `kind`, dengan kalimat dari tabel desain; `changed` dengan `time` false menyebut tempat baru; `data` tidak lengkap tidak menulis "undefined"; `kind` tidak dikenal → "Something changed"
  - `noticeView`: sesi → `session`; `join_request` → club tab `people`; `claim` → `home` (kartu persetujuannya ada di sana); `accepted` → club; `moved` → club tab `divisions`
  - alamat `/notifications` bolak-balik; `badge`: 0, 9, 10
  - layar: kosong ("Nothing new yet."), belum masuk (tombol Sign in), yang belum dibaca ditandai dengan teks, bukan hanya warna
- [ ] **Step 2:** Run `npx vitest run notices notifications routes` di `apps/web`. Expected: FAIL.
- [ ] **Step 3: Implementasi.** Lonceng di header, hanya saat login, `aria-label` "Notifications, 3 unread". Hitungan dikunci ke ID akun. Kegagalan memuat hitungan didiamkan; di halamannya memakai `LoadError`.
- [ ] **Step 4:** Run semua tes web dan `npx tsc --noEmit --noUnusedLocals`. Expected: PASS.
- [ ] **Step 5:** Commit `feat(web): lonceng dan halaman notifikasi`.

### Task 3: Skor live

**Files:**
- Modify: `supabase/schema.sql`, `supabase/tests/notify.sql`, `apps/web/src/session-screen.tsx`, `plan-screen.tsx`
- Create: `apps/web/src/live.ts`, `live.test.ts`

**Interfaces — Produces:**

```ts
/** Panggil cb saat sesi berubah: tanda live, tiap 10 detik, dan saat aplikasi dibuka lagi. Hasil: pelepasnya. */
export function watchSession(id: string, cb: () => void): () => void;
/** Paling banyak sekali per detik; tanda selama jeda dijalankan sekali di akhir. */
export function throttle(cb: () => void, ms: number): (() => void) & { cancel(): void };
```

- [ ] **Step 1: Tes yang gagal.**
  - SQL, dengan `realtime.send(jsonb, text, text, boolean)` tiruan: `save_session`, Join, dan Finish mengirim `session:<id>` dengan `private` false; tanpa skema `realtime`, atau bila `send` gagal, simpanan tetap berhasil
  - `throttle`: tanda pertama langsung, tanda beruntun menjadi satu di akhir, `cancel` menghentikan yang tertunda
- [ ] **Step 2:** Run keduanya. Expected: FAIL.
- [ ] **Step 3: Implementasi.** Trigger `ping_event` `after update on events`: `realtime.send(payload => '{}', event => 'changed', topic => 'session:' || new.id, private => false)`. `watchSession` berlangganan `supabase.channel("session:" + id)`, memanggil `cb` juga setiap status `SUBSCRIBED` supaya yang terlewat saat putus terambil, dan melepas salurannya. `SessionInner` dan `PlanScreen` mengganti `setInterval` masing-masing dengan `watchSession`; `refresh()` dan syarat `starting` tidak berubah. Halaman yang tersembunyi tidak mengambil data.
- [ ] **Step 4:** Run SQL, web, tsc. Expected: PASS.
- [ ] **Step 5:** Commit `feat: skor live lewat tanda perubahan`.

### Task 4: Papan skor

**Files:**
- Create: `apps/web/src/board.ts`, `board.test.ts`, `board-screen.tsx`, `board-screen.test.tsx`
- Modify: `routes.ts`, `routes.test.ts`, `App.tsx`, `session-screen.tsx` (tombol **Scoreboard** di sesi `live`)

**Interfaces:**
- Consumes: `watchSession`, `getEvent`, `sessionResult`, `firstOpenRound`, `SessionPodium`
- Produces:

```ts
// routes.ts: | { t: "board"; id: string }  →  "/session/ID/board"
export function boardState(e: DbEvent): {
  round: number; rounds: number;                    // mulai dari 1
  matches: { court: number; a: string; b: string; score: { a: number; b: number } | null }[];
  resting: string[];
  top: ResultRow[];                                 // 5 teratas yang sudah main
};
```

- [ ] **Step 1: Tes yang gagal.** `boardState`: ronde pertama yang belum penuh; ronde terakhir bila semua penuh; `top` kosong tanpa skor dan memakai aturan urut sesi itu; format tim; tanpa ronde. Layar: `planned` ("This session hasn't started yet."), `cancelled`, `finished` → podium, sesi tidak ada.
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3: Implementasi.** Tanpa header dan menu bawah, latar navy, ukuran huruf mengikuti lebar layar. Satu tombol kecil "Close" kembali ke sesi. `navigator.wakeLock` diminta bila ada dan diminta lagi saat halaman terlihat kembali; penolakan didiamkan. Data gagal diambil: skor terakhir tetap tampil dengan "Reconnecting…". Skor yang berubah diumumkan lewat `aria-live="polite"`.
- [ ] **Step 4:** Run semua tes web, tsc, dan build. Expected: PASS.
- [ ] **Step 5:** Commit `feat(web): papan skor layar penuh`.

### Task 5: Uji alur, dokumen, dan review

- [ ] **Step 1:** Browser dengan database lokal dan hasil build, bukan server dev. `proxy.mjs` lokal tidak punya Realtime, jadi yang diuji: jalur cadangan 10 detik, dan tanda yang dikirim lewat WebSocket tiruan Playwright. Alur: antre → naik → lonceng → buka sesi; ubah jam; batalkan; minta masuk club → terima; Finish; konfirmasi Matchday; ganti akun. Papan skor di 1920, 1024, 390, dan 320, juga gerak dikurangi. Dua pencatat skor bersamaan dengan skor belum tersimpan.
- [ ] **Step 2:** `docs/architecture.md` (tabel `kind`, tanda perubahan, batas 200 sambungan, setelan "Allow public access to channels" harus menyala) dan `README.md`.
- [ ] **Step 3:** Run tes SQL, engine, web, tsc, dan build. Expected: semua lolos.
- [ ] **Step 4:** Commit, push cadangan, lalu satu review oleh agen terpisah. Perbaiki temuan Critical dan Important dalam satu putaran.
- [ ] **Step 5:** Minta pengguna menjalankan `schema.sql` di database uji coba, memeriksa setelan Realtime itu, lalu membuka satu sesi di dua HP. Realtime yang sebenarnya hanya bisa dibuktikan di sana.
