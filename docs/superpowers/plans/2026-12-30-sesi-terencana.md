# Sesi Terencana Implementation Plan (tahap 4)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Orang bisa merencanakan sesi, membagikan satu link, dan pemain mengambil atau melepas tempatnya sendiri sampai sesi dimulai.

**Architecture:** Sesi terencana adalah baris `events` biasa berstatus `planned`, tanpa jadwal ronde. Semua perubahan peserta lewat RPC yang mengunci baris itu. Saat mulai, baris yang sama menjadi `live` dan layar sesi yang ada mengambil alih, jadi link-nya tidak berubah.

**Tech Stack:** Postgres (Supabase) RPC `security definer`, supabase-js, React 18, vitest, `supabase/tests/run.sh`.

**Spec:** [desain tahap 4](../specs/2026-12-30-sesi-terencana-design.md)

## Global Constraints

- Mulai setelah review tahap 3 selesai dan perbaikannya di-commit: Task 1 mengubah `check_merge`, `do_merge`, dan `undo_merge`.
- `schema.sql` aman dijalankan ulang. Sesi lama tidak berubah, termasuk yang punya `start_at` tanpa status `planned`.
- Kapasitas 4 sampai 32. Rencana hilang dari Home dan Explore 24 jam setelah `start_at`.
- RPC baru dicabut dari `public` dan `anon`; fungsi internal juga dari `authenticated`.
- Tidak ada SQL yang dijalankan ke project Supabase; pengguna menjalankannya sendiri.
- Teks layar Inggris dan lolos `terms.test.ts`, komentar kode Indonesia, mobile-first, target ≥ 44px, kontras ≥ 4,5:1, gerak dikurangi dihormati.
- Commit tanpa trailer Claude.

## Review Focus

- **Rebutan tempat terakhir**, dan Join yang bersamaan dengan batal, mulai, atau pembatalan sesi. (Task 1)
- **Pemain memanggil RPC atau PATCH langsung** untuk mengubah sesi, mengeluarkan orang, atau masuk ke sesi club tanpa jadi anggota. (Task 1)
- **Nama kembar**, termasuk ganti nama akun sesudah Join dan tamu bernama sama. (Task 1)
- **Tab lama atau tab yang sudah basi:** membuka sesi terencana lalu membuat jadwal, atau menekan Join saat sesi sudah dimulai. (Task 1, 4)
- **Pembuat menekan Start saat ada yang baru Join atau batal:** daftar yang ia periksa tidak boleh diam-diam berbeda. (Task 1, 5)

---

### Task 1: Peserta sesi terencana di database

**Files:**
- Modify: `supabase/schema.sql` (bagian 14, dan fungsi merge di bagian 13), `supabase/tests/run.sh`
- Create: `supabase/tests/planned.sql` (setelah `merge.sql`)

**Interfaces:**
- Produces, kolom `events`: `place text`, `end_at timestamptz`, `capacity int check (capacity between 4 and 32)`, `access text check (access in ('anyone','club'))`, `wait_ids uuid[] not null default '{}'`. `status` boleh `planned | live | finished | cancelled`.
- Produces, RPC untuk `authenticated`:
  - `join_session(eid uuid, waitlist boolean default false) returns jsonb` → `{"state": "in" | "waiting" | "full"}`
  - `leave_session(eid uuid) returns void`, untuk peserta dan antrean
  - `add_to_session(eid uuid, pid uuid) returns void`, `remove_from_session(eid uuid, pid uuid) returns void`, khusus pengelola
  - `edit_plan(eid uuid, patch jsonb) returns void`; kunci yang diterima: `name, start_at, end_at, place, capacity, access, format, notes`
  - `cancel_plan(eid uuid) returns void`
  - `start_plan(eid uuid, seen uuid[], final_ids uuid[], settings jsonb) returns void`; `settings`: `format, courts, scoring, randomize_start, standings_sort, tiebreak, compensate, teams`
- Pengelola = `owner_id`, admin club sesi itu, atau superadmin.

- [ ] **Step 1: Tulis `planned.sql` yang gagal.** Buktikan:
  - Join mengisi `player_ids` dan `player_names`; penuh tanpa `waitlist` → `full` dan tidak ada yang berubah; dengan `waitlist` → `waiting`; Join dua kali → keadaan yang sama, tanpa baris ganda;
  - batal → orang pertama di antrean masuk; batal dari antrean tidak menggeser peserta;
  - kapasitas dibesarkan → antrean naik berurutan; dikecilkan di bawah jumlah peserta → ditolak `already joined`;
  - `access = 'club'` dan bukan anggota (termasuk `pending`) → ditolak `club members`; `anyone` milik club tidak menambah `league_users`;
  - "Budi" kedua masuk sebagai "Budi 2", ketiga "Budi 3", juga bila yang pertama tamu; naik dari antrean memakai aturan yang sama;
  - bukan pengelola: `add`, `remove`, `edit`, `cancel`, `start` → ditolak `Only the host`;
  - `add_to_session`: tamu milik pengelola, tamu club itu, atau akun anggota club; akun lain → ditolak `need to join themselves`;
  - Join, batal, tambah, dan ubah setelah `live` atau `cancelled` → ditolak `already started` atau `was cancelled`;
  - `start_plan` dengan `seen` yang berbeda dari peserta sekarang → ditolak `PT409` `The players changed`; `final_ids` boleh kurang dari peserta (tidak datang) tetapi tidak boleh memuat orang di luar peserta; berhasil → `live`, antrean kosong, urutan nama sama dengan ID;
  - `final_ids` kurang dari 4 → ditolak;
  - PATCH langsung oleh pemilik yang mengisi `rounds` atau `scores` saat `planned`, atau mengubah `planned` ke `live`/`finished` dan sebaliknya → ditolak;
  - insert `planned` dengan `stage` atau `division_id` → ditolak;
  - merge tamu yang ada di `player_ids` dan yang ada di `wait_ids`, lalu undo → sama persis; tamu peserta dan akun di antrean sesi yang sama → ditolak `both`.
- [ ] **Step 2: Jalankan** `bash supabase/tests/run.sh` → gagal: `column "capacity" does not exist`.
- [ ] **Step 3: Implementasi.**
  - `plan_for_update(eid)` internal: `select … for update`, lalu melempar alasan bila statusnya bukan `planned`. Dipakai semua RPC.
  - `fill_spots(eid)` internal: memindahkan antrean ke peserta selama ada tempat. Dipanggil oleh batal, keluarkan, ubah kapasitas, dan merge yang mengosongkan tempat.
  - `free_session_name(names text[], wanted text)`: aturan yang sama dengan `freeName` di `people.ts` (abaikan kapital dan spasi tepi).
  - Trigger `guard_plan` di `events`: menolak jadwal, skor, dan perpindahan status di luar RPC, dengan tanda transaksi `sicopa.plan` seperti `sicopa.merge`.
  - `reject_merged` juga memeriksa `wait_ids`.
- [ ] **Step 4: Uji dua sambungan bersamaan** di `run.sh`: dua orang, satu tempat; tepat satu `in`, yang lain `full`.
- [ ] **Step 5: Jalankan** → `SQL tests: OK`. Commit `feat(db): sesi terencana dengan join, antrean, dan mulai`.

### Task 2: Data dan aturan tampilan

**Files:**
- Modify: `apps/web/src/db.ts`, `ui.tsx` (`eventStatus`, `StatusBadge`), `home.ts`, `home.test.ts`, `court.tsx`, `court.test.tsx`, `claims.ts`, `claims.test.ts`
- Create: `apps/web/src/plan.ts`, `plan.test.ts`

**Interfaces:**
- Produces:
  - `DbEvent` bertambah `place`, `endAt`, `capacity`, `access`, `waitIds`; `status` bertambah `"planned" | "cancelled"`
  - `eventStatus()` → `"planned" | "scheduled" | "live" | "finished" | "cancelled"`
  - `plan.ts`: `myPlace(e, myId): "in" | { waiting: number } | "out"`; `spotsLabel(e): string`; `openPlans(events, now): DbEvent[]`; `planAction(e, me): "join" | "waitlist" | "leave" | "start" | "none"`; `mapUrl(place): string`
  - `db.ts`: `planSession`, `joinSession`, `leaveSession`, `addToSession`, `removeFromSession`, `editPlan`, `cancelPlan`, `startPlan`, `upcomingPlans(limit)`
  - `claims.ts`: `keepClaim`/`takeClaim` menjadi `keepReturn(path)`/`takeReturn(): string | null`; hanya menerima path yang diawali satu `/`

- [ ] **Step 1: Tes yang gagal.** `spotsLabel`: "3 spots left", "1 spot left", "Full", "Full, 2 waiting". `courtSlots` untuk `planned`: kapasitas 8 dengan 5 peserta = 2 lapangan, 3 slot kosong. Home: rencana yang saya ikuti menjadi "You play tomorrow"; yang saya antre tidak menjadi judul; lewat 24 jam dan `cancelled` hilang. `takeReturn` menolak `//evil.com` dan `https://…`.
- [ ] **Step 2: Implementasi.** `upcomingPlans` menyaring di server: `status = planned`, `access = anyone`, `start_at` setelah 24 jam lalu, terdekat dulu.
- [ ] **Step 3: Periksa semua pemakai `status`** (`grep -n '"finished"\|"live"' apps/web/src`): rencana tidak dihitung sebagai "ongoing" yang bisa diisi skor, dan tidak menjadi contoh `initialSettings`. Tes, lalu commit bersama Task 3.

### Task 3: Merencanakan sesi

**Files:**
- Create: `apps/web/src/plan-form.tsx`, `apps/web/src/plus-sheet.tsx`
- Modify: `App.tsx`, `routes.ts`, `routes.test.ts`, `new-session.tsx`, `match-rules.ts` dan tesnya, `league-screen.tsx`

**Interfaces:**
- Produces: `View` baru `{ t: "plan"; leagueId: string | null }` ↔ `/session/plan?club=…`; `PlanFields` dipakai lagi untuk mengubah rencana di Task 4.

- [ ] **Step 1: Tes alamat yang gagal**, lalu tambahkan rutenya. `/session/plan` harus dibaca sebelum `/session/:id`.
- [ ] **Step 2: Lembar +** dengan **Play now** ("Everyone is here") dan **Plan a session** ("Pick a day and share a link"). Fokus masuk ke lembar, Escape menutup.
- [ ] **Step 3: Formulir Plan:** nama, hari dan jam mulai, jam selesai (opsional), tempat, jumlah pemain (4, 8, 12, 16, atau angka lain), **Anyone**/**Club members** (hanya bila di club), format, "I'm playing" (bawaan: ya). Waktu yang sudah lewat → ditolak dengan pesan. Setelah disimpan, halaman sesi terbuka dengan lembar **Invite people** (Copy link, Share).
- [ ] **Step 4: New session** kehilangan pilihan "Pick date" dan `startMode`. Halaman club: admin mendapat **Plan a session** di samping **New session**.
- [ ] **Step 5: Tes dan build** → bersih. Commit `feat(web): rencanakan sesi dari tombol +`.

### Task 4: Halaman sesi terencana dan Join

**Files:**
- Create: `apps/web/src/plan-screen.tsx`
- Modify: `session-screen.tsx` (memilih layar menurut status sebelum `useSession`), `court.tsx`, `App.tsx`, `claim-screen.tsx`

- [ ] **Step 1: Layar rencana:** gambar lapangan dengan slot kosong bertombol **Join**, waktu, tempat dengan link peta, pembuat, catatan, peserta, dan daftar tunggu bernomor. `SessionInner` tidak pernah dipasang untuk `planned`, jadi tidak ada jadwal yang dibuat.
- [ ] **Step 2: Satu tombol utama** dari `planAction`, menempel di atas menu bawah. Belum login → `keepReturn` lalu Sign in; kembali ke halaman ini, dan orangnya menekan **Join** sendiri. Format Mix dan gender kosong → pilih gender dulu.
- [ ] **Step 3: Hasil `full`** → "That was the last spot." dengan **Join waitlist**. Sesi sudah dimulai → muat ulang ke layar sesi. Selama terbuka, daftar menyegarkan tiap 10 detik (pola `REFRESH_MS`).
- [ ] **Step 4: Animasi Join:** pemain melompat dari tombol ke slotnya, `transform` saja, ≤ 400 ms; gerak dikurangi → langsung muncul.
- [ ] **Step 5: Pengelola:** tambah tamu atau anggota, keluarkan orang, **Edit**, **Invite**, dan **Cancel session** dengan konfirmasi yang menyebut jumlah peserta. `cancelled` → "This session was cancelled" tanpa tombol Join.
- [ ] **Step 6: Tes dan build** → bersih. Commit `feat(web): halaman sesi terencana dengan Join dan antrean`.

### Task 5: Mulai, Home, dan Explore

**Files:**
- Modify: `new-session.tsx` (menerima `plan?: DbEvent`), `plan-screen.tsx`, `home-screen.tsx`, `explore-screen.tsx`, `session-list.tsx`

- [ ] **Step 1: Start session** membuka langkah "Who's here?" dengan peserta rencana sudah tercentang; yang tidak datang dilepas. Orang yang datang tanpa Join ditambahkan lewat `addToSession`. Lalu pengaturan pertandingan yang sudah ada, dan `startPlan`.
- [ ] **Step 2: `PT409`** → "The players changed while you were checking. Look again, then start." dan daftarnya dimuat ulang tanpa menghapus pengaturan yang sudah diisi.
- [ ] **Step 3: Home:** **Sessions you can join** (tiga terdekat, tanpa yang sudah saya ikuti) dan "You're number 2 on the waitlist". **Explore:** rencana terdekat dulu, filter **With open spots**, lalu sesi terbaru di bawahnya. **Club:** sesi mendatang di atas.
- [ ] **Step 4: Tes dan build** → bersih. Commit `feat(web): mulai sesi terencana, tampil di Home dan Explore`.

### Task 6: Uji alur, dokumentasi, review

- [ ] **Step 1: Browser** 320, 390, 1280 dengan database lokal: rencanakan → buka link tanpa login → masuk → Join → penuh → antrean → batal → antrean naik → ubah detail → mulai dengan satu orang tidak datang → isi skor → ranking benar. Lalu sesi yang dibatalkan, sesi club, nama kembar, dan gerak dikurangi.
- [ ] **Step 2: Regresi:** Play now, Matchday, ganti pemain, klaim tamu, dan sesi lama yang punya tanggal.
- [ ] **Step 3: Skema lama:** catat layar mana yang gagal bila aplikasi dirilis sebelum `schema.sql`.
- [ ] **Step 4: Dokumentasi** `docs/architecture.md`: status sesi, RPC, dan aturan izin.
- [ ] **Step 5: Commit**, satu review akhir oleh agen terpisah, perbaikan dengan tes yang gagal dulu, lalu push cadangan.
