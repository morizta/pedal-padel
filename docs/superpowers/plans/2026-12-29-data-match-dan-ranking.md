# Data Match dan Ranking Implementation Plan (tahap 2)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Hasil tiap match tersimpan dengan ID pemain, dan ranking global dihitung di database dengan urutan yang benar.

**Architecture:** Tabel `match_results` diisi trigger dari `events`; sesi tetap sumber aslinya dan tidak diubah. `global_ranking()` menghitung rating saat dibaca. Home, Ranking, Profile, dan halaman pemain berhenti mengunduh semua sesi.

**Tech Stack:** Postgres (Supabase), PostgREST lewat supabase-js, React 18, vitest, `supabase/tests/run.sh` (Postgres sementara).

**Spec:** [desain, bagian Tahap 2](../specs/2026-12-29-istilah-home-dan-data-match-design.md)

## Global Constraints

- `supabase/schema.sql` aman dijalankan ulang; tidak ada kolom atau data lama yang dihapus.
- Data sesi (`events`) tidak pernah ditulis oleh pengisian ini. `updated_at` sesi tidak berubah.
- Rumus rating tetap: awal 1000, rasio skor, K 40 untuk 20 match pertama lalu 20.
- Urutan: waktu sesi dibuat, ID sesi, ronde, lapangan.
- Tamu dihitung sebagai lawan dan pasangan, tetapi tidak tampil di ranking. Pemain tak dikenal dianggap 1000, namanya tidak ditebak.
- Tidak ada SQL yang dijalankan ke project Supabase; pengguna menjalankannya sendiri, database uji coba dulu, lalu prod.
- Teks layar Inggris (Club, Session, Ranking, Rating), komentar kode Indonesia, mobile-first, target ≥ 44px, kontras ≥ 4,5:1.
- Commit tanpa trailer Claude.

## Review Focus

- **Satu match tersimpan ganda atau tertinggal:** skor diubah, dihapus, ronde diacak, pemain diganti, tamu di-merge. (Task 1)
- **Data sesi lama yang rusak:** `schema.sql` tetap selesai; sesi itu dilewati dan disebutkan. (Task 1)
- **Angka berbeda antar layar:** Home, Ranking, dan Profile memakai sumber yang sama. (Task 4)
- **Halaman tamu dan pemain yang belum pernah main:** tampil dengan nama, bukan ID, dan tanpa peringkat palsu. (Task 4)
- **Aplikasi baru dengan skema lama:** bagian ranking menampilkan "Try again"; bagian lain tetap jalan. (Task 5)

---

### Task 1: Tabel `match_results`

**Files:**
- Modify: `supabase/schema.sql` (bagian 12, di akhir)
- Create: `supabase/tests/results.sql`; Modify: `supabase/tests/run.sh` (setelah `replace.sql`)

**Interfaces:**
- Produces: tabel `match_results(event_id, round, court, a1, a2, b1, b2, score_a, score_b)`, kunci `(event_id, round, court)`; `sync_match_results(ev events)`; trigger `events_to_results`.

- [ ] **Step 1: Tulis `results.sql` yang gagal.** Pakai `u`, `login`, `rejects`, `rnd`, `sc` yang ada. Yang dibuktikan, masing-masing satu `assert`:
  - skor ditambah lewat `save_session` → satu baris dengan empat ID yang benar; skor diubah → baris sama, angka baru; skor dihapus atau 0–0 → baris hilang;
  - jadwal diganti → tidak ada baris dari ronde lama;
  - `replace_player` → ronde lama memakai pemain lama, ronde baru memakai penggantinya;
  - `player_ids` tamu diganti akun (merge) → baris menunjuk akun;
  - pemain dihapus → kolomnya null, barisnya tetap; sesi dihapus → barisnya hilang;
  - sesi tanpa `player_ids` → baris ada, keempat ID null; dua pemain bernama sama → ID yang pertama;
  - `authenticated` boleh `select`, dan `insert`/`update`/`delete` ditolak dengan `permission denied`;
  - `events.updated_at` tidak berubah setelah `sync_match_results`.
- [ ] **Step 2: Uji data rusak di `run.sh`.** Sebelum `schema.sql` dijalankan terakhir kali: matikan trigger `events_to_results`, masukkan sesi dengan skor `{"a":"x","b":2}` dan satu sesi baik, nyalakan lagi. Setelah `schema.sql`: sesi baik terisi, sesi rusak tidak punya baris.
- [ ] **Step 3: Jalankan.** `bash supabase/tests/run.sh` → gagal: `relation "match_results" does not exist`.
- [ ] **Step 4: Implementasi.**
  - `event_id` → `events on delete cascade`; `a1..b2` → `players on delete set null`, masing-masing berindeks.
  - RLS aktif, `select using (true)`, dan `revoke insert, update, delete, truncate` dari `anon, authenticated`.
  - `sync_match_results`: `security definer`, hapus baris sesi itu lalu isi ulang; `execute` dicabut dari semua peran.
  - Trigger: `after insert or update of rounds, scores, player_ids, player_names`.
  - Pengisian awal: satu blok `do` yang memanggilnya per sesi, dengan `exception when others then raise warning 'Sesi % (%) dilewati: %'`. Menjalankan `schema.sql` lagi berarti mengisi ulang semuanya.

  Isi pokoknya (sudah dicoba di database sementara):

```sql
with ids as (  -- nama kembar: yang pertama menang, seperti di aplikasi
  select distinct on (n.name) n.name, p.id
  from unnest(ev.player_names) with ordinality n(name, i)
  join players p on p.id = ev.player_ids[n.i]
  order by n.name, n.i)
insert into match_results
select ev.id, (r ->> 'index')::int, (m ->> 'court')::int,
       (select id from ids where name = m -> 'teamA' ->> 0),
       (select id from ids where name = m -> 'teamA' ->> 1),
       (select id from ids where name = m -> 'teamB' ->> 0),
       (select id from ids where name = m -> 'teamB' ->> 1),
       (s ->> 'a')::numeric, (s ->> 'b')::numeric
from jsonb_array_elements(ev.rounds) r
cross join jsonb_array_elements(r -> 'matches') m
cross join lateral (select ev.scores -> ((r ->> 'index') || '-' || (m ->> 'court')) as s) x
where (s ->> 'a')::numeric + (s ->> 'b')::numeric > 0
on conflict do nothing;
```

- [ ] **Step 5: Jalankan lagi** → `SQL tests: OK`.
- [ ] **Step 6: Commit** `feat(db): hasil match dengan ID pemain`.

### Task 2: `global_ranking()`

**Files:**
- Modify: `supabase/schema.sql`, `supabase/tests/results.sql`
- Create: `supabase/tests/ranking-fixture.json`, `packages/engine/src/elo-fixture.test.ts`

**Interfaces:**
- Consumes: `match_results` (Task 1).
- Produces: `global_ranking()` → `rank int, total int, player_id uuid, name text, rating float8, matches int, wins int, losses int, ties int`, urut `rank`.

- [ ] **Step 1: Buat contoh data bersama.** `ranking-fixture.json` = `{ "matches": [[a1,a2,b1,b2,sa,sb], …], "ratings": { "1": …, … } }` untuk 6 pemain dan 30 match, dengan seri dan satu pemain melewati 20 match. Angka `ratings` berasal dari `rateMatch`.
- [ ] **Step 2: Tes engine.** `elo-fixture.test.ts`: memutar `matches` berurutan dengan `rateMatch` menghasilkan `ratings` (`toBeCloseTo(x, 6)`). Ini menjaga angka di berkas tetap milik rumus aplikasi.
- [ ] **Step 3: Tes SQL yang gagal**, membaca berkas yang sama:
  - rating tiap akun sama dengan `ratings` sampai 1e-6, walau sesinya dimasukkan terbalik (yang terbaru dulu);
  - pemain 6 tamu: tidak tampil, tetapi rating lawannya sama seperti kalau ia tampil;
  - jumlah menang, kalah, dan seri; `rank` 1..n tanpa lompatan; `total` = jumlah baris;
  - pemain tak dikenal (null) dihitung 1000 dan tidak menggagalkan;
  - tabel kosong → nol baris; `anon` boleh memanggil.
- [ ] **Step 4: Jalankan** → gagal: `function global_ranking() does not exist`.
- [ ] **Step 5: Implementasi**, plpgsql `stable`, hak pemanggil. Kumpulkan semua ID ke satu array, simpan rating/match/menang/kalah/seri di array dengan nomor yang sama, lalu satu putaran atas match yang sudah diurutkan. Hasilnya di-join ke `players` dengan `user_id is not null`, urut `rating desc, display_name, id`.
- [ ] **Step 6: Jalankan** `run.sh` dan `npm test -w @pedal/engine` → lolos.
- [ ] **Step 7: Commit** `feat(db): ranking global dihitung di database, urut dari match pertama`.

### Task 3: Lapisan data aplikasi

**Files:**
- Modify: `apps/web/src/db.ts`, `apps/web/src/ranking.ts`, `apps/web/src/ranking.test.ts`
- Delete: `apps/web/src/ratings.ts`

**Interfaces:**
- Produces, di `ranking.ts`:
  - `interface Ranked { rank: number; total: number; id: string; name: string; rating: number; matches: number; wins: number; losses: number; ties: number }`
  - `playerMatch(row, playerId): PlayerMatch` (murni)
  - `searchRanking(rows: readonly Ranked[], term: string): Ranked[]`
- Produces, di `db.ts`: `globalRanking(): Promise<Ranked[]>`, `playerRank(id): Promise<Ranked | null>`, `playerHistory(id): Promise<PlayerMatch[]>`, `countSessions(): Promise<number>`.

- [ ] **Step 1: Tes yang gagal.** `playerMatch`: dari sisi tim A dan tim B, skor terbalik benar, `win`/`loss`/`tie`; pasangan atau lawan null → `"Unknown player"`. `searchRanking`: mencari di semua pemain dan mempertahankan peringkat asli.
- [ ] **Step 2: Implementasi.**
  - `playerRank` = `rpc("global_ranking").eq("player_id", id).maybeSingle()`: satu baris yang dikirim, bukan seluruh ranking.
  - `playerHistory` membaca `match_results` dengan `or(a1.eq…,a2.eq…,b1.eq…,b2.eq…)`, nama pemain lewat keempat relasi, `events(name, format, created_at)`, urut sesi terbaru.
  - `shortcut:` Supabase mengirim paling banyak 1.000 baris per permintaan, jadi ranking menampilkan 1.000 teratas dan riwayat 1.000 match terbaru. Tambah halaman kalau terlampaui.
  - Semua error dilempar.
- [ ] **Step 3: Hapus** `globalStats`, `computeRatings`, dan `discoverPlayers` (tidak dipakai lagi sejak tahap 1). Pemakainya dipindah di Task 4, jadi Task 3 dan 4 satu commit.

### Task 4: Layar

**Files:**
- Modify: `apps/web/src/App.tsx` (`LeaderboardScreen`, `PodiumCard`, `ProfileScreen`, `PlayerProfileScreen`, `MyMatchesScreen`), `apps/web/src/home-screen.tsx`

**Interfaces:**
- Consumes: semua dari Task 3.

- [ ] **Step 1: Home.** "Your ranking" memakai `playerRank(myId)`; null = bagian itu tidak tampil.
- [ ] **Step 2: Ranking.** Daftar dari `globalRanking()`, podium tiga teratas, pencarian tetap. Label "guest" dan daftar "Not played / unranked" dihapus. Pengguna yang belum punya peringkat melihat "You're not ranked yet. Play a match with a score to join." Jumlah sesi dari `countSessions()`.
- [ ] **Step 3: Profile dan halaman pemain.** Peringkat, rating, menang, dan persentase dari `playerRank`. Nama dari `playersByIds`. Untuk tamu: jumlah match dan kemenangan dihitung dari riwayatnya, peringkat dan rating "–", dengan keterangan "Guests aren't ranked." Error ranking menampilkan "Try again" tanpa menyembunyikan riwayat.
- [ ] **Step 4: Jalankan** `npm test`, `npx tsc -p . --noEmit --noUnusedLocals`, `npm run build -w @pedal/web` → lolos; `grep -rn "globalStats\|computeRatings" apps/web/src` kosong.
- [ ] **Step 5: Commit** `feat(web): ranking dan riwayat dari database`.

### Task 5: Uji alur, dokumentasi, review

- [ ] **Step 1: Browser** dengan database lokal, 320, 390, dan 1280 piksel: isi skor → Ranking, Home, dan Profile menunjukkan angka yang sama; ubah lalu hapus skor → ikut berubah; ganti pemain; halaman tamu, pemain yang belum main, dan pemain yang lawannya sudah dihapus.
- [ ] **Step 2: Skema lama.** Jalankan aplikasi baru di atas `schema.sql` sebelum tahap ini: Home, sesi, dan club tetap jalan; ranking menampilkan "Try again".
- [ ] **Step 3: Bandingkan jumlah permintaan.** Home tidak lagi memuat semua sesi.
- [ ] **Step 4: Dokumentasi.** `docs/architecture.md`: tabel baru, siapa yang mengisinya, dan cara mengisi ulang. Tulis juga pemeriksaan setelah rilis: `select count(*) from events e where scores <> '{}' and not exists (select 1 from match_results where event_id = e.id)`, dan `select count(*) from match_results where a1 is null or a2 is null or b1 is null or b2 is null`.
- [ ] **Step 5: Commit**, satu review akhir oleh agen terpisah, perbaikan dengan tes yang gagal dulu, lalu push cadangan.
