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
2. **Tidak ada server sendiri.** Backend penuh (DB, Auth, Realtime) ditangani Supabase. UI bicara langsung ke Supabase lewat `supabase-js`; keamanan akses diatur **RLS** di Postgres, bukan kode middleware.
3. **Engine = sumber kebenaran logika.** UI tidak mengulang aturan matchmaking/scoring; semua dihitung di engine agar konsisten lintas platform.

## Lapisan kode web

| File | Tanggung jawab |
|---|---|
| `apps/web/src/App.tsx` | Komponen UI utama + routing. Navigasi = state machine `View` yang **tersinkron ke URL** via History API (`useRoutedView`: `pushState` + `popstate`); `viewToPath`/`pathToView` memetakan View ↔ path. |
| `apps/web/src/session.ts` | State sesi di sisi klien (ronde, draf skor); `addRound()` menambah satu ronde lewat `pickRound` (engine) |
| `apps/web/src/session-screen.tsx` | Layar satu sesi: ronde, pemilih skor, klasemen, Finish, ubah detail |
| `apps/web/src/scores.ts`, `autosave.ts` | Logika murni yang teruji: skor sah, draf skor yang belum tersimpan, antrean simpan |
| `apps/web/src/ui.tsx` | Komponen kecil yang dipakai lintas layar |
| `apps/web/src/db.ts` | Layer data — baca/tulis ke Supabase. Termasuk `listVisibleEvents`/`globalStats` (global), `latestLeagues`, `myInvolvedEvents` (turnamen yang dibuat/diikuti) |
| `apps/web/src/divisions.tsx` | Panel divisi: atur divisi, event per putaran, review promosi/degradasi |
| `apps/web/src/stage.ts`, `standings.ts`, `players.ts` | Logika murni yang teruji: satu putaran divisi, klasemen total per divisi, roster/merge pemain |
| `apps/web/src/auth.tsx` | Auth (login/daftar) + konteks user |
| `apps/web/src/supabase.ts` | Inisialisasi client supabase-js dari env |
| `apps/web/src/ratings.ts` | Glue antara hasil match dan `rateMatch` engine |

## Alur data satu sesi Americano

1. Admin pilih pemain & jumlah lapangan → `generateAmericano(players)` menghasilkan jadwal ronde.
2. Skor tiap match diinput → dikumpulkan jadi `MatchResult[]`.
3. `computeStandings(results)` → leaderboard event (poin → selisih game → menang).
4. Per match, `rateMatch(result, players)` → delta ELO 4 pemain → disimpan ke `RatingHistory` untuk leaderboard global.

Detail algoritma di [engine.md](engine.md). Model data lengkap di [../DESIGN.md §4 & §13](../DESIGN.md).

## Database (Supabase)

Skema didefinisikan di [`supabase/schema.sql`](../supabase/schema.sql). Tabel inti: `profiles`, `players` (akun atau tamu), `leagues`, `league_members` (roster pemain), `league_users` (keanggotaan user + status/role), `events`. Ronde/skor/tim disimpan sebagai **jsonb** di dalam `events` (`rounds`/`scores`/`teams`) + `player_ids`/`player_names` — bukan tabel `matches`/`event_players` terpisah.

Akses diatur per-baris lewat **Row Level Security**: baca **publik** (semua tabel `using (true)`) sehingga ranking/turnamen global ikut menghitung liga private — "private" hanya membatasi *gabung* (kode/undangan), bukan menyembunyikan; tulis hanya owner (`owner_id = auth.uid()`). Insert keanggotaan sensitif lewat RPC `security definer` (`request_join`/`join_with_code`/`invite_user`). Semua tabel punya kolom audit `created_at/by` + `updated_at/by` (trigger `stamp_audit`).

### Menyimpan skor

Skor dan ronde disimpan lewat RPC `save_session`: hanya match yang disentuh yang dikirim, jadi beberapa admin bisa mencatat bersamaan. `events.rounds_version` naik tiap `rounds` berubah; simpanan dengan versi lama ditolak (`PT409`) dan layar memuat ulang. Ronde yang sudah punya skor tidak bisa diubah, dan sesi `finished` terkunci sampai dibuka lagi (trigger `guard_stage_results`). `updateEvent` hanya untuk status dan detail.

### Divisi & promosi/degradasi

`league_divisions` = divisi dalam satu liga (`level` 1 = teratas, `swap_down` = jumlah yang ditukar dengan divisi di bawahnya). Divisi pemain disimpan di `league_members.division_id`; event divisi ditandai `events.division_id` + `events.stage`, dan putaran berjalan ada di `leagues.current_stage`. Klien menghitung usulan lewat `planDivisionMoves` (engine), lalu RPC `confirm_stage` menolak bila sesi berubah sejak direview (`seen` = `updated_at`), memvalidasi dan menerapkannya dalam satu transaksi. Trigger `guard_stage_event` mengunci hasil putaran yang sudah dikonfirmasi. Liga tanpa divisi tidak terpengaruh.

Uji SQL (Postgres sementara, tidak menyentuh Supabase; butuh `initdb`/`psql` lokal): `bash supabase/tests/run.sh`.
