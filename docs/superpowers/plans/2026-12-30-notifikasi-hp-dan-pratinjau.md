# Notifikasi HP, Pengingat, dan Pratinjau Link Implementation Plan (tahap 7B)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Kabar di lonceng juga sampai ke HP, yang ikut sesi diingatkan 2 jam sebelumnya, dan link di WhatsApp menyebut sesi atau club-nya.

**Architecture:** Baris `notifications` yang baru membuat satu baris antrean per HP. Database membangunkan fungsi server `push` lewat `pg_net`; fungsi itu mengambil antrean, mengenkripsi, mengirim, lalu melaporkan hasilnya. Satu tugas `pg_cron` per menit membuat pengingat dan mengulang yang gagal. Pratinjau link adalah fungsi SQL yang mengembalikan HTML; nginx meneruskan hanya permintaan perayap ke sana.

**Tech Stack:** Postgres (plpgsql, `pg_cron`, `pg_net`), Supabase Edge Function (Deno, `npm:web-push@3.6.7`), service worker, React 18, nginx, vitest.

**Spec:** [desain notifikasi dan skor live](../specs/2026-12-30-notifikasi-dan-live-design.md), bagian 7B dan "Perubahan setelah 7A".

## Yang sudah dibuktikan sebelum rencana ini

| Pertanyaan | Hasil |
|---|---|
| Bisakah fungsi server mengirim HTML? | Tidak di `*.supabase.co`: `text/html` diubah menjadi `text/plain` ([batas](https://supabase.com/docs/guides/functions/limits)) |
| Bisakah database? | Ya. Fungsi yang mengembalikan domain `"text/html"` menghasilkan HTML asli bila diminta dengan `Accept: text/html` (dicoba di PostgREST lokal) |
| Apakah nginx bisa memilih perayap, dan kembali ke halaman biasa saat database mati? | Ya, dengan `recursive_error_pages on` (dicoba dengan nginx 1.31) |
| Apakah `web-push` jalan di Deno? | Ya; isinya didekripsi kembali menurut RFC 8291 |
| Kuota gratis | 500.000 panggilan fungsi per bulan ([harga](https://supabase.com/docs/guides/functions/pricing)). Fungsi hanya dipanggil bila ada antrean |
| iPhone | iOS 16.4+, harus dari Home Screen, manifest `display: standalone`, izin hanya setelah ketukan, dan setiap push wajib menampilkan notifikasi ([WebKit](https://webkit.org/blog/13878/web-push-for-web-apps-on-ios-and-ipados/)) |

Belum terbukti, dan hanya bisa di project asli: `create extension pg_cron` dari SQL Editor di paket gratis, pengiriman ke Apple dan Google, dan perilaku WhatsApp.

## Global Constraints

- Tidak ada dependensi baru di `package.json`. `schema.sql` aman dijalankan ulang; bagian barunya nomor 17.
- `schema.sql` harus berhasil juga tanpa `pg_cron`, `pg_net`, atau fungsi `push`. Tanpa ketiganya aplikasi sama seperti 7A dan tidak menawarkan notifikasi HP.
- Mengantre atau membangunkan fungsi tidak boleh menggagalkan skor, Join, Finish, atau lonceng: `exception when others then raise warning`.
- Fungsi internal dicabut dari `public`, `anon`, dan `authenticated`. Kunci pribadi dan alamat HP tidak bisa dibaca klien mana pun.
- Service worker tidak punya handler `fetch` dan tidak menyimpan cache: aplikasi tetap selalu versi terbaru.
- Teks layar bahasa Inggris dengan istilah di `terms.test.ts`, tanpa emoji. Komentar kode bahasa Indonesia.
- Mobile dulu: 320 px tanpa geser samping, target sentuh minimal 44 px.
- Commit tanpa trailer Claude. Push hanya ke `feature/divisi-liga` sebagai cadangan. SQL hanya dijalankan di Postgres sementara. Image Docker tidak dibuat tanpa persetujuan.

## Yang diputuskan rencana ini

- **HP yang menyusun kalimat dan jamnya**, dengan `noticeText` yang sama dengan lonceng. Server tidak tahu zona waktu orangnya.
- **Kunci dibuat fungsi `push` sendiri** saat pertama dipanggil dan disimpan di tabel yang hanya terbaca server. Tidak ada yang disalin tangan.
- **Pemasangan lewat satu tombol** di `/admin`, bukan mengetik SQL: tombolnya mengirim alamat project dan kunci publiknya, lalu membangunkan fungsi.
- **Fungsi `push` tidak menerima isi apa pun.** Memanggilnya hanya mengosongkan antrean yang memang sudah waktunya, jadi tidak perlu rahasia tambahan.
- **Pilihan jenis notifikasi disimpan per HP**, bukan per akun.
- **"You're now a member"** ke HP hanya bila orangnya sendiri yang meminta masuk. Yang ditambahkan langsung oleh admin cukup di lonceng.
- **Pengingat** dibuat saat sesinya 1 jam 45 menit sampai 2 jam lagi. Jadi sesi yang dibuat atau dimajukan ke kurang dari itu tidak diingatkan, dan jam yang diundur diingatkan lagi.
- **Jam di pratinjau link memakai WIB dan ditulis "WIB"**, karena perayap tidak punya zona waktu.

## Review Focus

1. HP dipakai bergantian: setelah akun A keluar, tidak ada kabar A yang tampil lagi, juga bila keluarnya tanpa sinyal (Task 3).
2. Kabar dibaca, diperbarui, atau dihapus sebelum terkirim: yang basi tidak dikirim, dan yang diperbarui tidak menumpuk di layar kunci (Task 1, 3).
3. Fungsi mati berjam-jam lalu hidup lagi: tidak ada banjir kabar lama (Task 1).
4. Nama sesi berisi `<script>` atau tanda kutip di pratinjau link; link sesi yang tidak ada; kode undangan salah (Task 4).
5. Mengetuk notifikasi saat pencatat punya skor yang belum tersimpan: penjaga pindah halaman tetap bertanya (Task 3).

---

### Task 1: Antrean, pengingat, dan aturan "sesi selesai" di database

**Files:**
- Modify: `supabase/schema.sql` (bagian 17; `join_session`; cabang `finished` di `notify_event`), `supabase/tests/run.sh`, `supabase/tests/notify.sql`
- Create: `supabase/tests/push.sql` (setelah `notify.sql`)

**Interfaces — Produces:**

```sql
session_joins(event_id, user_id)               -- diisi join_session; tanpa hak klien
push_devices(id, user_id, endpoint unique, p256dh, auth, off text[], created_at)
push_jobs(notification_id, device_id, tries int default 0, next_at timestamptz default now(), primary key (notification_id, device_id))
push_config(one boolean primary key default true check (one), url, anon_key, public_key, private_key)

-- untuk akun yang masuk
save_push(endpoint text, p256dh text, auth text, off text[]) returns void
drop_push(endpoint text) returns void
push_key() returns text                        -- kunci publik; null = belum dipasang
setup_push(url text, anon_key text) returns void   -- superadmin
-- hanya service_role
push_take() returns table (notification_id uuid, device_id uuid, endpoint text, p256dh text, auth text, payload jsonb, ttl int)
push_done(sent jsonb) returns void             -- [{"n":uuid,"d":uuid,"r":"ok"|"gone"|"retry"}]
push_keys(public_key text, private_key text) returns table (public_key text, private_key text)
                                               -- menyimpan bila masih kosong; selalu mengembalikan yang tersimpan
-- tugas terjadwal 'sicopa', tiap menit
push_tick() returns void
```

`payload` = `{id, kind, ref, eventId, leagueId, data}`. `off` berisi kelompok yang dimatikan: `sessions` (`spot, changed, removed, cancelled, finished, reminder, claim, accepted, moved`), `clubs` (`new_session`), `admin` (`join_request`).

- [ ] **Step 1: Tes yang gagal** di `push.sql`, dengan `net.http_post` tiruan yang mencatat panggilannya:
  - kabar baru → satu baris antrean per HP penerima, satu panggilan `net.http_post` ke `<url>/functions/v1/push`; tanpa HP atau tanpa `push_config` → tidak ada
  - kelompok yang ada di `off` dilewati; `accepted` tanpa permintaan sebelumnya tidak mengantre, dengan permintaan mengantre
  - kabar yang diperbarui (Finish tidak, `changed` ya) mengantre lagi; pembaruan diam-diam `new_session`/`spot` tidak
  - `push_take`: menandai `tries + 1` dan `next_at` 2 menit lagi sehingga panggilan kedua kosong; melewati yang sudah dibaca, yang terhapus, dan yang kabarnya lebih tua dari 2 jam; paling banyak 100; tidak bisa dipanggil `authenticated`
  - `push_done`: `ok` menghapus baris, `gone` menghapus HP-nya, `retry` ketiga menghapus baris
  - `save_push`: endpoint yang sama pindah ke akun baru beserta antrean lama akun sebelumnya terhapus; hanya `https://` dengan nama host (bukan IP atau `localhost`); paling banyak 10 HP per akun, yang tertua terhapus
  - `push_config` dan `push_devices` tidak bisa dibaca `anon` maupun `authenticated`; `setup_push` ditolak untuk bukan superadmin dan untuk alamat selain `https://`
  - `push_tick`: sesi 1 jam 50 menit lagi → `reminder` untuk yang ikut termasuk pembuatnya, bukan antrean, sekali saja; 2 jam 5 menit dan 1 jam 30 menit → tidak; jam diundur → diingatkan lagi; sesi yang dibatalkan → tidak
  - `finished`: anggota satu club dengan pembuat sesi dan yang Join sendiri mendapat; orang asing yang dimasukkan tidak, juga bila `access` diisi langsung oleh kliennya
  - `net.http_post` yang gagal, tanpa skema `net`, tanpa `cron`: Join, `save_session`, dan Finish tetap berhasil
- [ ] **Step 2:** Run `bash supabase/tests/run.sh </dev/null`. Expected: FAIL.
- [ ] **Step 3: Implementasi.** `reminder` ditulis langsung (tanpa pengecualian `auth.uid()`), `ref` = sesi. Trigger antrean `after insert or update of created_at on notifications`. `pg_cron` dan `pg_net` dipasang dalam blok `do` yang menangkap error; `cron.schedule('sicopa', '* * * * *', 'select public.push_tick()')`. `push_tick` membangunkan fungsi hanya bila ada antrean yang waktunya tiba, dan menghapus `cron.job_run_details` lebih dari 7 hari.
- [ ] **Step 4:** Run lagi. Expected: `SQL tests: OK`, termasuk `schema.sql` dua kali.
- [ ] **Step 5:** Commit `feat(db): antrean notifikasi HP dan pengingat`.

### Task 2: Fungsi server `push`

**Files:**
- Create: `supabase/functions/push/index.ts` (satu file, supaya bisa ditempel di dashboard), `supabase/functions/push/test.ts`

**Interfaces:**
- Consumes: `push_take`, `push_done`, `push_keys`
- Produces: `export async function drain(rpc: (fn: string, args?: object) => Promise<any>, send: typeof fetch): Promise<number>` dan `Deno.serve` bila `import.meta.main`

- [ ] **Step 1: Tes yang gagal** (`npx deno@2 test -A supabase/functions/push/`), dengan `rpc` dan `fetch` tiruan: kunci dibuat sekali; isi yang dikirim bisa didekripsi dan sama dengan `payload`; `TTL` dan `Urgency: high` terkirim; 201 → `ok`; 404 dan 410 → `gone`; 429, 5xx, dan error jaringan → `retry`; 400, 401, 403, dan 413 → `retry`, dengan status dicatat di log tanpa endpoint; satu HP yang macet dihentikan setelah 10 detik dan tidak menahan yang lain; antrean lebih dari 100 dihabiskan berputar, paling lama 100 detik.
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3: Implementasi.** `webpush.generateRequestDetails(...)` lalu `fetch`. `subject` `https://sicopa.cloud`. Kunci layanan: `SUPABASE_SERVICE_ROLE_KEY`, atau `JSON.parse(SUPABASE_SECRET_KEYS).default`. CORS untuk tombol di `/admin`. Jawaban hanya `{sent: n}`.
- [ ] **Step 4:** Run. Expected: PASS.
- [ ] **Step 5:** Commit `feat: fungsi server pengirim notifikasi`.

### Task 3: Notifikasi HP di aplikasi

**Files:**
- Create: `apps/web/src/paths.ts` (`View`, `viewToPath`, `pathToView`, dipindah dari `routes.ts`, yang mengekspornya kembali), `when.ts` (`whenLabel`, dipindah dari `home.ts`), `push.ts`, `push.test.ts`, `push-card.tsx`, `push-card.test.tsx`, `sw.ts`, `sw.test.ts`, `apps/web/vite.sw.config.ts`, `apps/web/public/manifest.webmanifest`, `icon-192.png`, `icon-512.png`, `icon-maskable.png`
- Modify: `notices.ts` + tes (`reminder`: "Friday Night starts at 19:00", ikon `alarm`, → sesi), `auth.tsx` (`signOut`), `App.tsx` (kartu di Profile, tombol pemasangan di `/admin`, pesan `open` dari service worker), `plan-screen.tsx`, `db.ts`, `index.html`, `package.json` (skrip `build`)

**Interfaces — Produces:**

```ts
// push.ts
export type PushState = "hidden" | "install" | "blocked" | "off" | "on";
export function pushState(o: { key: string | null; supported: boolean; ios: boolean; standalone: boolean;
  permission: NotificationPermission; subscribed: boolean }): PushState;
export async function turnOn(off?: PushGroup[]): Promise<void>;   // dipanggil di dalam ketukan
export async function turnOff(): Promise<void>;                   // unsubscribe dulu, lalu drop_push
export async function resync(): Promise<void>;                    // saat masuk: endpoint bisa berganti
export type PushGroup = "sessions" | "clubs" | "admin";
// sw.ts
export function toNotification(payload: unknown, now: number): { title: string; body: string; tag: string; path: string };
```

- [ ] **Step 1: Tes yang gagal.**
  - `pushState`: tanpa kunci → `hidden`; iPhone di Safari → `install`; iPhone dari Home Screen → `off`; izin ditolak → `blocked`; browser tanpa dukungan → `hidden`
  - `toNotification`: kalimat sama dengan `noticeText`; `tag` = `kind:ref` supaya pembaruan mengganti yang lama; payload rusak → "Something changed" menuju `/notifications`
  - kartu: kelima keadaan; petunjuk iPhone ("Tap Share, then Add to Home Screen"); tiga pilihan dengan label "Sessions I'm in", "New sessions in my clubs", "Club admin"
  - semua tes rute dan `whenLabel` lama tetap lolos setelah dipindah
- [ ] **Step 2:** Run `npx vitest run push sw notices routes home` di `apps/web`. Expected: FAIL.
- [ ] **Step 3: Implementasi.**
  - Setelah **Join** atau masuk antrean, `PlanScreen` menampilkan tombol "Tell me if this changes" hanya bila keadaannya `off` atau `install`.
  - Service worker: `push` selalu menampilkan notifikasi; `notificationclick` mengirim pesan `open` ke jendela yang ada (dibuka lewat `go`, jadi penjaga skor tetap bertanya), atau `openWindow`. Dibuat sebagai satu file `dist/sw.js` tanpa hash, dan nginx menyajikannya `no-cache`.
  - `signOut` menjalankan `turnOff` paling lama 3 detik lalu tetap keluar. Kejadian `SIGNED_OUT` dari tab lain atau sesi kedaluwarsa juga menjalankan `unsubscribe`.
  - Angka di ikon aplikasi memakai `setAppBadge` bila ada, dari hitungan lonceng.
  - Tombol di `/admin`: "Turn on phone notifications" → `setup_push` → panggil fungsi → "Ready", atau alasan gagalnya dan "Send me a test".
- [ ] **Step 4:** Run semua tes web, `npx tsc --noEmit --noUnusedLocals`, dan build; `dist/sw.js` tidak memuat React. Expected: PASS.
- [ ] **Step 5:** Commit `feat(web): notifikasi HP dan ikon Home Screen`.

### Task 4: Pratinjau link

**Files:**
- Modify: `supabase/schema.sql`, `apps/web/nginx.conf`, `Dockerfile`, `docker-compose.yml` bila perlu
- Create: `supabase/tests/preview.sql`

**Interfaces — Produces:** domain `public."text/html"`; `link_preview(path text) returns "text/html"`, `stable security definer`, untuk `anon`.

- [ ] **Step 1: Tes yang gagal.** Sesi terencana: judul "Friday Night Padel", keterangan "Friday 2 January, 19:00 WIB · GOR · 3 spots left"; penuh → "Full, waitlist open"; berjalan, selesai, dibatalkan; club: nama, tempat, jumlah orang; undangan memakai `club_invite` dan tidak menyebut yang lain; tidak ada, kode salah, `/session/new` → pratinjau umum; `<`, `>`, `&`, `"` diloloskan sebagai entitas; `og:image` dan `og:url` alamat lengkap.
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3: Implementasi.** nginx: `map` user agent (facebookexternalhit, WhatsApp, TelegramBot, Twitterbot, Slackbot, Discordbot, LinkedInBot), `location ~ ^/(session|club|join)/[A-Za-z0-9-]+$`, `recursive_error_pages on`, batas 3 detik, `Content-Type` ditimpa. Bentuknya sudah dicoba; penerusannya memakai `resolver` karena alamat Supabase bisa berganti. Dockerfile mengisi alamat dan kunci publik dari build-arg yang sudah ada; `docker run` tidak berubah. Build-arg kosong → pratinjau umum.
- [ ] **Step 4:** Run SQL, lalu nginx lokal: perayap mendapat pratinjau, browser mendapat aplikasi, database mati → halaman biasa. Expected: PASS.
- [ ] **Step 5:** Commit `feat: pratinjau link untuk sesi, club, dan undangan`.

### Task 5: Uji alur, dokumen, dan review

- [ ] **Step 1:** Browser dengan hasil build dan database lokal, `PushManager` tiruan: Join → tombol → izin → `push_devices` terisi; mematikan; keluar akun; izin ditolak; petunjuk iPhone; pilihan jenis; mengetuk notifikasi saat ada skor yang belum tersimpan. Lebar 320, 390, dan 1280.
- [ ] **Step 2:** `docs/architecture.md`, `docs/deployment.md` (urutan pemasangan), dan `README.md`.
- [ ] **Step 3:** Run tes SQL, Deno, engine, web, tsc, dan build. Expected: semua lolos.
- [ ] **Step 4:** Commit, push cadangan, lalu satu review oleh agen terpisah. Perbaiki temuan Critical dan Important dalam satu putaran.
- [ ] **Step 5:** Serahkan urutan pemasangan untuk database uji coba: jalankan `schema.sql`; Edge Functions → Deploy a new function → Via Editor, nama `push`, tempel `index.ts`; buka `/admin` → **Turn on phone notifications** → **Send me a test**. Lalu uji di Android dan iPhone asli. Notifikasi HP dan pratinjau link butuh alamat `https`, jadi pratinjau di WhatsApp baru bisa dicek setelah rilis.
