# Arsitektur

Pedal Padel adalah **monorepo npm workspaces** dengan tiga bagian yang dipisah tegas: engine murni, UI web, dan database.

```
┌─────────────────────────────────────────────────────────────┐
│  apps/web  (Vite + React + Tailwind)                          │
│  ┌───────────────┐   ┌───────────────┐   ┌────────────────┐   │
│  │  UI komponen  │──▶│  db.ts /      │──▶│ supabase-js    │──▶ Supabase
│  │  (App.tsx)    │   │  session.ts   │   │ (auth + data)  │   │ (Postgres+Auth+RLS)
│  └───────┬───────┘   └───────────────┘   └────────────────┘   │
│          │ panggil fungsi murni                               │
│          ▼                                                     │
│  ┌──────────────────────────────────────────────────────┐    │
│  │  @pedal/engine  (TS murni — no UI, no DB)             │    │
│  │  matchmaking (americano/mexicano/teams) + ELO + std.  │    │
│  └──────────────────────────────────────────────────────┘    │
└─────────────────────────────────────────────────────────────┘
```

## Prinsip

1. **Engine bebas efek samping.** `@pedal/engine` tidak menyentuh DOM, jaringan, atau DB — hanya fungsi murni input→output. Karena itu mudah di-unit-test (39 test) dan dipakai ulang di web maupun mobile (Expo) nanti.
2. **Tidak ada server sendiri.** Backend penuh (DB, Auth, Realtime) ditangani Supabase. Satu-satunya kode server adalah Edge Function `push`, yang hanya mengirim antrean notifikasi HP. UI bicara langsung ke Supabase lewat `supabase-js`; keamanan akses diatur **RLS** di Postgres, bukan kode middleware.
3. **Engine = sumber kebenaran logika.** UI tidak mengulang aturan matchmaking/scoring; semua dihitung di engine agar konsisten lintas platform.

## Lapisan kode web

| File | Tanggung jawab |
|---|---|
| `apps/web/src/App.tsx` | Komponen UI utama: header dan menu, memilih layar menurut `View`, ranking, profil, admin, buat club |
| `apps/web/src/home-screen.tsx`, `home.ts` | Home: jadwal main berikutnya (`homeSessions`, `homeTitle` murni dan teruji), sesi terbaru, posisi ranking |
| `apps/web/src/court.tsx` | Kartu sesi bergambar lapangan (`CourtPreview`, `SessionCard`) |
| `apps/web/src/club-header.tsx`, `club-table.tsx`, `ranking-screen.tsx` | Kepala halaman club, ranking satu club, dan halaman Ranking (global atau club) |
| `apps/web/src/invite-sheet.tsx`, `join-screen.tsx` | Undangan club: lembar untuk admin dan halaman `/join/<kode>` |
| `apps/web/src/clubs-screen.tsx`, `explore-screen.tsx` | Club saya + gabung lewat kode; sesi dan club publik |
| `apps/web/src/routes.ts`, `paths.ts` | `View` yang **tersinkron ke URL** via History API: `viewToPath`/`pathToView` (di `paths.ts`, tanpa React, dipakai juga service worker), `useRoutedView` (`go`, `back`), `addLeaveGuard` untuk isian atau skor yang belum disimpan, `activeTab` untuk menu, dan `withTransition` untuk perpindahan halus. Alamat berbahasa Indonesia yang lama tetap dibaca |
| `apps/web/src/league-screen.tsx`, `division-screen.tsx`, `league-settings.tsx` | Halaman liga bertab, halaman satu divisi, dan League settings |
| `apps/web/src/league-view.ts` | Logika murni yang teruji: jenis sesi, klasemen satu divisi, pengelompokan riwayat |
| `apps/web/src/session.ts` | State sesi di sisi klien (ronde, draf skor); `addRound()` menambah satu ronde lewat `pickRound` (engine) |
| `apps/web/src/session-result.ts` | Urutan satu sesi untuk tabel, podium, dan gambar (`sessionResult`, `podium`, `myResult`) |
| `apps/web/src/session-podium.tsx` | Hasil sesi yang selesai: podium dan siapa yang naik/turun |
| `apps/web/src/share-data.ts` | Isi gambar berbagi: podium, ranking, hasilku, promosi |
| `apps/web/src/share-card.tsx` | Tampilan gambarnya, ukuran asli (1080×1080 atau 1080×1920) |
| `apps/web/src/share-image.ts` | Kartu → PNG di HP, termasuk penanganan khusus iPhone |
| `apps/web/src/share.tsx` | Tombol dan lembar Share |
| `apps/web/src/live.ts` | Tanda "sesi berubah": saluran Supabase, cadangan 10 detik, dan jeda |
| `apps/web/src/board.ts`, `board-screen.tsx` | Papan skor `/session/<id>/board` |
| `apps/web/src/notices.ts`, `notifications-screen.tsx` | Kalimat notifikasi, lonceng, dan halaman `/notifications` |
| `apps/web/src/push.ts`, `push-card.tsx` | Notifikasi HP: izin dan langganan, kartu di Profile, tombol di sesi, pemasangan di Admin Panel |
| `apps/web/src/sw.ts` | Service worker, hanya untuk notifikasi: tanpa cache dan tanpa `fetch`. Dibangun menjadi `dist/sw.js` oleh `vite.sw.config.ts`, jadi tidak ada di `npm run dev` |
| `supabase/functions/push/index.ts` | Edge Function pengirim notifikasi HP (Deno, satu file) |
| `apps/web/src/session-screen.tsx` | Layar satu sesi: ronde, pemilih skor, klasemen, Finish, ubah detail |
| `apps/web/src/scores.ts`, `autosave.ts` | Logika murni yang teruji: skor sah, draf skor yang belum tersimpan, antrean simpan |
| `apps/web/src/ui.tsx` | Komponen kecil yang dipakai lintas layar |
| `apps/web/src/db.ts` | Layer data — baca/tulis ke Supabase. Termasuk `globalRanking`/`playerRank`/`playerHistory` (dihitung di database), `listVisibleEvents` (admin), `latestLeagues`, `myInvolvedEvents` (turnamen yang dibuat/diikuti) |
| `apps/web/src/people-panel.tsx`, `people.ts` | People: akun + tamu dalam satu daftar, penempatan divisi, ganti nama, gender |
| `apps/web/src/new-session.tsx` | Memulai sesi: jenis sesi (liga berdivisi), siapa yang main, lalu aturan pertandingan |
| `apps/web/src/match-rules.ts`, `match-fields.tsx` | Aturan pertandingan: bawaan, syarat mulai, dan isiannya |
| `apps/web/src/replace.ts`, `replace-player.tsx` | Ganti pemain di tengah sesi: pratinjau, giliran istirahat, siapa yang main sebagian |
| `apps/web/src/divisions.tsx` | Status Matchday tiap divisi, pengaturan divisi, review promosi/degradasi |
| `apps/web/src/stage.ts`, `standings.ts`, `players.ts` | Logika murni yang teruji: satu putaran divisi, roster pemain |
| `apps/web/src/auth.tsx` | Auth (login/daftar) + konteks user |
| `apps/web/src/supabase.ts` | Inisialisasi client supabase-js dari env |
| `apps/web/src/ranking.ts`, `player-stats.tsx` | Bentuk data ranking dan riwayat match (murni, teruji), dan kartu Rating/Stats yang dipakai Profile dan halaman pemain |

## Istilah

Di layar hanya dipakai **Club, Session, Ranking, Rating**. Di kode dan database namanya tetap `league` dan `event`. `terms.test.ts` gagal kalau istilah lama muncul lagi di teks layar atau pesan database.

## Alur data satu sesi Americano

1. Admin pilih pemain & jumlah lapangan → `generateAmericano(players)` menghasilkan jadwal ronde.
2. Skor tiap match diinput → dikumpulkan jadi `MatchResult[]`.
3. `computeStandings(results)` → leaderboard event (poin → selisih game → menang).
4. Database menyalin tiap match berskor ke `match_results`, dan `global_ranking()` menghitung rating darinya.

Detail algoritma di [engine.md](engine.md). Model data lengkap di [../DESIGN.md §4 & §13](../DESIGN.md).

## Gambar berbagi

Semuanya dibuat di HP, tanpa server. Aturan yang perlu dijaga:

- `navigator.share()` dipanggil langsung di dalam ketukan. Karena itu gambar dibuat saat lembar terbuka dan setiap pilihan berubah, dan tombolnya nonaktif sampai gambar untuk pilihan yang sedang tampil siap.
- Foto profil diubah ke data URL lebih dulu. Yang gagal dimuat menjadi inisial, jadi satu foto rusak tidak menggagalkan gambarnya.
- Foto latar digambar langsung ke canvas, bukan lewat `html-to-image`: di HP, foto besar sering hilang di sana.
- Link Google Fonts di `index.html` wajib `crossorigin="anonymous"`. Tanpa itu PNG memakai font pengganti, tetapi hanya di hasil build, tidak di server dev.
- Gaya kartu ditulis inline dengan warna tetap, dan ikonnya SVG, bukan font ikon.

## Database (Supabase)

Skema didefinisikan di [`supabase/schema.sql`](../supabase/schema.sql). Tabel inti: `profiles`, `players` (akun atau tamu), `leagues`, `league_members` (roster pemain), `league_users` (keanggotaan user + status/role), `events`. Ronde/skor/tim disimpan sebagai **jsonb** di dalam `events` (`rounds`/`scores`/`teams`) + `player_ids`/`player_names` — bukan tabel `matches`/`event_players` terpisah.

Akses diatur per-baris lewat **Row Level Security**: baca **publik** (hampir semua tabel `using (true)`; pengecualian penting: `club_codes`) sehingga ranking/turnamen global ikut menghitung liga private — "private" hanya membatasi *gabung* (kode/undangan), bukan menyembunyikan; tulis hanya owner (`owner_id = auth.uid()`). Insert keanggotaan sensitif lewat RPC `security definer` (`request_join`/`join_with_code`/`invite_user`). Semua tabel punya kolom audit `created_at/by` + `updated_at/by` (trigger `stamp_audit`).

### Menyimpan skor

Skor dan ronde disimpan lewat RPC `save_session`: hanya match yang disentuh yang dikirim, jadi beberapa admin bisa mencatat bersamaan. `events.rounds_version` naik tiap `rounds` berubah; simpanan dengan versi lama ditolak (`PT409`) dan layar memuat ulang. Ronde yang sudah punya skor tidak bisa diubah, dan sesi `finished` terkunci sampai dibuka lagi (trigger `guard_stage_results`). `updateEvent` hanya untuk status dan detail.

Ganti pemain di tengah sesi lewat RPC `replace_player`: dalam satu transaksi, nama yang keluar ditukar di semua ronde **tanpa skor**, pengganti ditambahkan di akhir `player_ids`/`player_names`, dan yang keluar dicatat di `events.inactive_ids`. Pemain ke-k di `inactive_ids` digantikan oleh pemain ke-k dari akhir daftar (`subsOf` di `replace.ts`); dari situ ronde baru meneruskan giliran istirahatnya. Versi jadwal ikut naik, jadi layar lain memuat ulang. Format tim ditolak.

Pemain **main sebagian** bila punya hasil tetapi tidak ikut (main atau istirahat) di semua ronde berskor (`partialIds`). Di batas naik/turun ia tidak diusulkan otomatis: admin memilih antara dia dan calon berikutnya (`openUp`/`openDown` di `planDivisionMoves`).

### Hasil match dan ranking global

`match_results` = satu baris per match yang punya skor, dengan **ID pemain**. Isinya **salinan** dari `events`; sumbernya tetap sesi. Trigger `events_to_results` menulis ulang baris satu sesi setiap skor, jadwal, atau pemainnya berubah, dalam transaksi yang sama. Aplikasi hanya bisa membaca. Kolom pemain null = tidak dikenal atau sudah dihapus.

`global_ranking()` menghitung rating saat dibaca, dari match pertama ke terakhir, dengan rumus yang sama dengan `packages/engine/src/elo.ts`. Keduanya diuji dengan `supabase/tests/ranking-fixture.json`: kalau rumusnya diubah, ubah keduanya. Tamu ikut dihitung sebagai lawan dan pasangan, tetapi tidak tampil.

**Mengisi ulang:** jalankan `schema.sql` lagi. Sesi yang datanya rusak dilewati dan disebut di peringatan. Pemeriksaan setelah rilis:

```sql
-- Sesi berskor yang tidak punya hasil (skor 0–0 semua juga muncul di sini)
select id, name from events e where scores <> '{}'
  and not exists (select 1 from match_results where event_id = e.id);
-- Match dengan pemain yang tidak dikenal
select count(*) from match_results
where a1 is null or a2 is null or b1 is null or b2 is null;
```

### Ranking club

`club_ranking(club, since)` menjumlahkan poin tiap pemain dari `match_results`; `since` kosong berarti sepanjang waktu. Tamu ikut. Seri total bernomor sama. Club berdivisi mendapat satu urutan per divisi sekarang, dan anggota yang belum main bernilai 0. `prev_rank` adalah urutan tanpa sesi terakhir. Aturannya sama dengan `computeStandings` tanpa kompensasi; keduanya diuji dengan `supabase/tests/club-ranking-fixture.json`.

Hanya pemain yang punya ID yang dihitung. Sebelum rilis, hitung sesi club lama yang belum lengkap ID-nya. Hasilnya harus 0; kalau tidak, putuskan dulu cara menanganinya:

```sql
select count(*) from events e where league_id is not null
  and exists (select 1 from generate_subscripts(player_names, 1) i where e.player_ids[i] is null);
```

### Kode undangan club

Kode ada di `club_codes`, yang hanya terbaca admin club. Database membuatnya sendiri saat club menjadi Private dan menghapusnya saat menjadi Public. `leagues.join_code` tetap ada tetapi selalu null, supaya tab lama tidak rusak.

| Aksi | Lewat | Siapa |
|---|---|---|
| Lihat undangan `/join/<kode>` | `club_invite(kode)` | Siapa pun yang punya kodenya |
| Bergabung | `join_with_code(kode)` | Yang sudah login |
| Reset link | `reset_club_code(club)` | Admin club |

Sampai schema bagian 15 dijalankan, kode terbaca siapa pun. Setelah rilis, admin club Private sebaiknya menekan **Reset link** sekali.

### Orang di liga

`leaguePeople` menggabungkan akun aktif (`league_users`) dan roster (`league_members`) lewat ID pemain, jadi semua admin melihat isi yang sama. RLS `players` hanya mengizinkan pembuat tamu, karena itu admin lain memakai RPC `update_league_player` (nama tamu, gender) dan `remove_from_league`. Tamu yang ada di beberapa liga hanya bisa diubah pembuatnya atau admin semua liga itu. Trigger `guard_roster_insert` hanya menerima tamu milik sendiri atau akun yang sudah bergabung, supaya hak ini tidak bisa dicaplok. Ranking club dihitung lewat ID dengan nama terbaru.

### Tamu dan merge

Merge menukar **ID pemain** saja (`events.player_ids`, `inactive_ids`, `league_members`, `league_moves`). Jadwal, skor, dan nama di sesi tidak disentuh, jadi sesi lama tetap menulis nama tamunya. Tamunya tidak dihapus: `players.merged_into` menunjuk pemain tujuannya, dan `player_merges` mencatat apa yang berubah supaya `undo_merge()` bisa mengembalikannya.

| Cara | Fungsi | Yang boleh |
|---|---|---|
| Link `/claim/<kode>` | `create_claim(club, tamu)` lalu `claim_guest(kode)` | Admin club, atau penambah tamunya (tanpa club) |
| Permintaan ke akun anggota | `create_claim(club, tamu, akun)` lalu `answer_claim()` | Admin club; pemilik akun menyetujui |
| Dua tamu | `merge_guests()` | Admin club |
| Langsung | `admin_merge()` | Superadmin |

- Admin ditolak kalau tamunya juga ada di club lain yang tidak ia kelola.
- `guest_claims` tidak bisa dibaca lewat API; kodenya hanya diperiksa oleh fungsi di atas.
- Undo: pemilik akun, yang memulai, admin club yang roster-nya ikut berubah, atau superadmin. Dua tamu ke satu akun di club yang sama dibatalkan dari yang terakhir.
- Urutan kunci di semua fungsi: club, sesi, lalu pemain. Terbalik berarti deadlock dengan simpan skor.
- Fungsi baru harus dicabut dari `anon` dan `authenticated` satu per satu, karena Supabase memberi hak panggil ke semua orang secara bawaan. `supabase/tests/stubs.sql` meniru itu.

### Sesi terencana

Baris `events` biasa berstatus `planned`, tanpa jadwal ronde. Saat dimulai baris yang sama menjadi `live`, jadi link-nya tidak berubah.

`planned` → `live` → `finished`, atau `planned` → `cancelled`. Tidak ada jalan kembali ke `planned`.

| Fungsi | Yang boleh |
|---|---|
| `join_session(sesi, antre)`, `leave_session(sesi)` | Akun mana pun; `access = 'club'` hanya anggota club |
| `add_to_session`, `remove_from_session`, `edit_plan`, `cancel_plan`, `start_plan` | Pembuat sesi, admin club, superadmin |

- Semua fungsi mengunci barisnya dulu lewat `plan_for_update()`. Trigger `guard_plan` menolak perubahan peserta, jadwal, dan status dari luar fungsi ini, termasuk dari tab lama.
- `plan_save()` mengisi tempat kosong dari `wait_ids` (urut), jadi antrean naik apa pun sebab tempatnya kosong.
- Jadwal menulis nama, maka nama kembar menjadi "Budi 2" di sesi itu (`free_session_name`, aturan yang sama dengan `freeName` di `people.ts`).
- Antrean sesi `club` hanya memuat anggota (dan tamu); yang keluar dari club dilepas saat antrean diproses.
- `start_plan` menerima peserta yang dilihat pembuatnya. Bila berbeda dari sekarang: `PT409`, dan layarnya meminta memeriksa ulang.
- `SessionScreen` memilih `PlanScreen` untuk `planned` dan `cancelled`. `SessionInner` tidak boleh dipasang untuk keduanya karena langsung membuat jadwal.
- `access` menentukan siapa yang bisa Join, bukan siapa yang bisa melihat.
- Aplikasi ini membaca kolom baru `events`, jadi tanpa `schema.sql` terbaru semua daftar dan halaman sesi gagal dimuat.

### Notifikasi

Tabel `notifications`, ditulis hanya oleh trigger dalam transaksi kejadiannya (`notify_event`, `notify_member`, `notify_claim`, `notify_move`). Klien hanya membaca miliknya dan memanggil `read_notifications(ids)`.

| `kind` | Untuk | `ref` |
|---|---|---|
| `spot`, `changed`, `removed`, `cancelled` | Yang ikut dan menunggu di sesi terencana | sesi |
| `new_session` | Anggota club | sesi |
| `finished` | Semua yang ikut | sesi |
| `join_request` | Pemilik dan admin club | `club:akun` |
| `accepted` | Orang yang diterima atau ditambahkan | club |
| `claim` | Akun yang ditanya "Is this you?" | klaim |
| `moved` | Pemain yang naik atau turun | `club:putaran` |

- Paling banyak satu baris belum dibaca per `(user_id, kind, ref)`; kejadian berikutnya memperbaruinya. Saat jadwal berubah, `new_session` dan `spot` yang belum dibaca ikut memuat jadwal baru.
- Pelakunya (`auth.uid()`) dan tamu tanpa akun dilewati. Merge dan Undo tidak menulis apa pun.
- Tiap trigger menangkap errornya sendiri: notifikasi yang gagal hanya menjadi `warning` di log, dan skor atau Join tetap tersimpan.
- Baris lebih dari 60 hari dihapus saat orangnya mendapat kabar baru.
- Lonceng tidak live: dihitung saat pindah halaman, saat aplikasi dibuka lagi, dan tiap 60 detik.

### Notifikasi HP dan pengingat

`notifications` → trigger `queue_push` → `push_jobs` (satu baris per HP) → `kick_push` membangunkan Edge Function `push` lewat `pg_net` → fungsi mengambil antrean dengan `push_take`, mengirim ke layanan push HP, lalu melapor dengan `push_done`.

- Fungsinya tidak menerima isi apa pun, jadi memanggilnya dari luar hanya mengirim yang memang sudah waktunya.
- Antrean diambil dengan "sewa" 2 menit dan dicoba paling banyak 3 kali. Yang sudah dibaca atau lebih dari 2 jam dibuang. HP yang ditolak permanen (404/410) dihapus.
- `push_tick` berjalan tiap menit lewat `pg_cron`: membuat `reminder` 2 jam sebelum sesi, dan mengulang antrean yang tertinggal.
- Kunci pengirim dibuat fungsi pada panggilan pertama dan disimpan di `push_config`. `push_key()` mengembalikan `null` sebelum dipasang, dan aplikasi tidak menawarkan apa pun.
- `finished` hanya untuk orang yang satu club dengan pembuat sesi atau yang menekan Join sendiri (`session_joins`).
- HP hanya berbunyi untuk club yang dimasuki sendiri (`league_users.opted_in`: membuat, meminta, kode, atau **Allow** di halaman club), sesi yang di-Join sendiri, dan sesi buatannya. Orang yang dimasukkan admin mendapat kabarnya di lonceng saja. `opted_in` diisi trigger, jadi admin tidak bisa mengisinya untuk orang lain.
- Pilihan jenis (`off`) milik HP, bukan akun: `sessions`, `clubs` (sesi baru), `admin` (permintaan masuk). Keluar akun melepas langganannya di HP lebih dulu dan menutup kabar yang masih tampil, jadi tetap berhenti walau tanpa sinyal.
- iPhone hanya mendukungnya dari Home Screen (iOS 16.4 ke atas).
- Tanpa `pg_net`, `pg_cron`, atau fungsinya, skema tetap terpasang dan bagian lain tetap jalan.

Tes fungsinya: `cd supabase/functions/push && deno test -A`.

### Pratinjau link

Perayap (WhatsApp, Facebook, Telegram, dan lainnya) yang membuka `/session/<id>`, `/club/<id>`, atau `/join/<kode>` diteruskan nginx ke RPC `link_preview(path)`. PostgREST menyajikannya sebagai halaman karena tipe hasilnya domain bernama `"text/html"`. Jam ditulis dalam WIB. Kalau database gagal menjawab dalam 3 detik, perayap mendapat `index.html` biasa.

### Skor live

Trigger `ping_event` mengirim tanda kosong lewat `realtime.send` ke saluran publik `session:<id>`; layar lalu mengambil datanya sendiri. Skor tidak ikut dikirim, jadi aturan skor bentrok tetap di `save_session`.

- Saluran publik butuh setelan **Allow public access to channels** di Realtime Supabase (bawaannya menyala). Bila mati, layar tetap diperbarui tiap 10 detik.
- Paket gratis dibatasi 200 sambungan bersamaan. Karena itu hanya layar sesi, rencana, dan papan skor yang berlangganan.
- Siapa pun yang punya alamat sesi bisa mengirim tanda palsu. Akibatnya hanya pengambilan data tambahan, paling banyak sekali per detik.

### Divisi & promosi/degradasi

`league_divisions` = divisi dalam satu liga (`level` 1 = teratas, `swap_down` = jumlah yang ditukar dengan divisi di bawahnya). Divisi pemain disimpan di `league_members.division_id`; putaran berjalan ada di `leagues.current_stage`. Klien menghitung usulan lewat `planDivisionMoves` (engine), lalu RPC `confirm_stage` menolak bila sesi berubah sejak direview (`seen` = `updated_at`), memvalidasi dan menerapkannya dalam satu transaksi. Trigger `guard_stage_event` mengunci hasil putaran yang sudah dikonfirmasi. Aturan Matchday ada di `leagues.match_rules` (null = bawaan) dan dibekukan trigger `guard_match_rules` selama Matchday berjalan sudah punya sesi. Liga tanpa divisi tidak terpengaruh.

Jenis sesi dibedakan dari `events.division_id` dan `events.stage`:

| Jenis | `division_id` | `stage` | Naik/turun | Poin masuk ke |
|---|---|---|---|---|
| Matchday | ada | ada | Ya | Divisi dan total liga |
| Sesi divisi | ada | null | Tidak | Divisi dan total liga |
| Sesi campuran | null | null | Tidak | Total liga |

`confirm_stage` juga mencatat tiap perpindahan ke `league_moves`, lengkap dengan salinan nama pemain dan divisi supaya tetap terbaca setelah dihapus. Matchday yang dikonfirmasi sebelum tabel ini ada tidak punya riwayat.

Uji SQL (Postgres sementara, tidak menyentuh Supabase; butuh `initdb`/`psql` lokal): `bash supabase/tests/run.sh`.
