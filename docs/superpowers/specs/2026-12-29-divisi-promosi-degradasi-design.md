# Divisi liga dengan promosi & degradasi

Status: disetujui pemilik produk, dengan koreksi yang sudah dimasukkan. Tanggal: 2026-12-29.

## Tujuan

Satu liga induk berisi dua divisi atau lebih (mis. Liga 1 / Liga 2). Tiap putaran, setiap
divisi memainkan satu event. Hasil event menentukan siapa turun dan siapa naik, dan susunan
baru itu menjadi peserta putaran berikutnya. Ada klasemen per event dan klasemen total.

Keputusan pemilik produk:
- Pembagian awal pemain ke divisi ditentukan manual.
- Jumlah yang turun/naik diatur saat menyiapkan divisi (contoh 3 dan 3); turun dan naik harus sama.
- Dua peserta bernama sama tidak diperbolehkan.
- Setiap event wajib diselesaikan/dikonfirmasi sebelum perpindahan terjadi.
- Klasemen total hanya informasi di halaman liga induk; tidak memengaruhi naik/turun.
- Arsitektur diserahkan ke pembuat, asal tujuan tercapai.

Tidak boleh terjadi: pemain hilang dari divisi, naik/turun diterapkan dua kali, atau hasil yang
sudah dipakai untuk naik/turun berubah diam-diam.

Di luar lingkup: musim, playoff, bobot poin antar divisi, undo otomatis, halaman/kode gabung
sendiri per divisi, menyalin pengaturan event dari putaran sebelumnya, dan `schema-v2.sql`
(belum dipakai aplikasi).

## Pendekatan

| Pilihan | Untung | Rugi |
|---|---|---|
| **A. Divisi di dalam satu liga (dipilih)** | Anggota, admin, dan kode gabung tetap satu; event dan klasemen dipakai ulang | Halaman liga perlu tampilan divisi |
| B. Tiap divisi = liga anak | Tiap divisi punya halaman sendiri | Anggota/admin terpecah; pindah divisi = pindah liga |
| C. Satu event berisi semua divisi | Satu event per putaran | Engine, skor, dan klasemen event dirombak |

Pemilik produk menyerahkan pilihan arsitektur; A diambil karena perubahan skemanya paling kecil dan
satu pemain tidak mungkin berada di dua divisi.

## Skema (`supabase/schema.sql`, idempotent)

- Tabel baru `league_divisions`: `id`, `league_id` (cascade), `name`, `level int` (1 = teratas),
  `swap_down int not null default 3 check (swap_down >= 0)`, unik `(league_id, level)`.
  `swap_down` = jumlah yang ditukar dengan divisi tepat di bawahnya; diabaikan di divisi terbawah.
  Jumlah turun selalu sama dengan jumlah naik, jadi ukuran divisi tetap.
- `league_members.division_id` → `league_divisions`, `on delete set null`. Primary key
  `(league_id, player_id)` yang ada menjamin satu pemain hanya punya satu divisi per liga.
- `leagues.current_stage int not null default 1` = putaran yang sedang berjalan.
- `events.division_id` (`on delete set null`) dan `events.stage int`. Keduanya null untuk event
  biasa. Indeks unik parsial `(division_id, stage)`: satu event per divisi per putaran.
- RLS `league_divisions`: baca publik, tulis `is_league_admin`, plus policy superadmin, mengikuti
  pola `league_members`. Tabel ini juga masuk daftar kolom audit/trigger `stamp_audit`.

Liga tanpa baris di `league_divisions` berperilaku persis seperti sekarang.

### RPC `confirm_stage(lid, expected_stage, moves)`

`moves` = daftar `{player_id, to_division_id}`. SECURITY DEFINER, satu transaksi:
1. Tolak jika pemanggil bukan admin liga atau superadmin.
2. Kunci baris liga (`for update`); tolak jika `current_stage <> expected_stage`. Ini mencegah
   konfirmasi ganda.
3. Tolak jika ada divisi tanpa event berstatus `finished` di putaran ini.
4. Tolak jika pemain/divisi bukan milik liga ini, pemain tidak ikut event divisinya di putaran ini,
   tujuan bukan divisi yang bersebelahan, pemain muncul dua kali, atau jumlah turun dan naik di
   suatu batas tidak sama dengan `swap_down`.
5. Terapkan semua perpindahan sekaligus, lalu `current_stage + 1`.

### Kunci hasil

Trigger pada `events`: bila `stage < leagues.current_stage`, tolak penghapusan langsung dan
perubahan `scores`, `status`, `stage`, `division_id`, `league_id`, `standings_sort`, atau
`compensate`. `rounds`, `teams`, dan `player_names` hanya boleh berubah bersama `player_ids`, yaitu
saat merge tamu; tab lama yang masih terbuka tidak pernah mengirim `player_ids`. Perubahan akibat
penghapusan berantai (hapus liga, divisi, atau akun) tetap boleh. Batasnya: admin yang sengaja
mengubah data lewat API dengan meniru merge tidak dicegah. UI menyembunyikan Reopen dan Delete untuk event terkunci.

## Aturan naik/turun

- Fungsi murni di `packages/engine`, diuji unit: menerima divisi urut level beserta peringkat
  pemainnya, mengembalikan daftar pindah dan tanda seri di garis batas.
- Urutan = klasemen event itu sendiri, mengikuti `standings_sort` dan `compensate` event. Format tim
  dihitung per pemain tanpa kompensasi, sama seperti klasemen tim yang tampil; dua pemain satu
  tim yang terbelah garis batas dianggap seri.
- Semua perpindahan dihitung dari posisi sebelum pindah. Tidak ada yang melompati dua divisi.
- Hanya anggota divisi yang bermain minimal satu match yang diperingkat. Anggota yang absen tetap
  di divisinya (aturan sementara, bisa ditinjau lagi). Pemain pengganti dari luar divisi masuk klasemen event, tetapi tidak naik/turun.
- Jika pemain yang diperingkat lebih sedikit daripada jumlah naik + turun divisi itu, konfirmasi
  ditahan dan admin diminta menurunkan `swap_down`.
- Seri berarti semua pembanding sama: poin, selisih, dan menang (untuk urutan `wins`: menang, selisih
  menang-kalah, poin). Hanya seri seperti itu di garis batas yang ditandai; admin memilih siapa yang
  pindah sebelum konfirmasi. Urutan abjad tidak pernah menentukan naik/turun.

## Tampilan (mobile dulu, teks UI berbahasa Inggris seperti aplikasi sekarang)

```
[ Liga induk ]                        Round 2
┌ Liga 1 ──────────── 10 players ┐
│ Event: Live            [Open]  │
└────────────────────────────────┘
┌ Liga 2 ──────────── 10 players ┐
│ No event yet   [Create event]  │
└────────────────────────────────┘
[ Review promotion ]  aktif setelah semua event selesai

Review: ▼ Dodi, Eka, Fani → Liga 2
        ▲ Citra, Gita, Hadi → Liga 1     [Confirm]
```

- **Atur divisi (admin):** tambah, ganti nama, hapus divisi, atur `swap_down`, dan tentukan divisi
  tiap pemain. Divisi baru ditambahkan di posisi terbawah. Susunan divisi dan pemain terkunci
  selama putaran berjalan sudah punya event. Pemain baru berstatus "No division" sampai ditempatkan.
- **Siapa yang bisa ditempatkan:** pemain di roster (`league_members`) dan akun yang sudah
  bergabung (`league_users`, status member). Bergabung lewat kode saat ini tidak memasukkan akun ke
  roster; menempatkannya ke divisi otomatis memasukkan pemain milik akun itu ke roster. Tidak ada
  sinkron otomatis, jadi admin yang tidak bermain cukup dibiarkan tanpa divisi. Akun yang keluar
  dari liga tetap di divisinya sampai admin mengeluarkannya.
- **Buat event:** form Add Session yang ada, dibuka dengan divisi tertentu
  (`/main/baru?liga=…&divisi=…`). Peserta terisi dari divisi dan masih bisa diubah.
  Nama awal "Round N – <divisi>".
- **Klasemen total:** untuk liga berdivisi, dikelompokkan menurut divisi saat ini lalu diurutkan
  total poin mentah, selisih, menang. Semua event liga dihitung. Pemain tanpa divisi di
  kelompok terakhir. Liga tanpa divisi tidak berubah.

## Kode lama yang harus ikut diperbaiki

1. `setLeagueMembers` menghapus semua anggota lalu memasukkan ulang, sehingga `division_id` akan
   hilang setiap kali roster diubah. Ganti menjadi hanya menambah/menghapus selisihnya.
2. `mergeGuestIntoAccount` menghapus tamu, dan keanggotaan liganya ikut terhapus. Pindahkan
   keanggotaan beserta divisinya ke akun lebih dulu; jika akun sudah punya divisi, itu yang dipakai.
   Cabang "nama sama" juga hanya menghapus tamu dan meninggalkan ID lama di `player_ids`; ID itu
   harus ikut diganti. Nama yang diganti dicari dari ID pemain di event tersebut, dengan nama
   sebagai cadangan untuk event lama.
3. `CreateScreen` mencari anggota liga lewat `listPlayers()`, yang hanya memuat pemain milik
   pengguna itu. Admin lain akan mendapat peserta tidak lengkap. Muat pemain berdasarkan ID anggota.
4. `leagueStandings` menggabungkan pemain berdasarkan nama. Untuk liga berdivisi pakai
   `eventResultsById` supaya dua nama yang sama tidak tercampur antar event.
5. Ronde menyimpan nama, bukan ID, sehingga dua peserta bernama sama dalam satu event akan
   tertukar. Tolak nama yang sama (abaikan huruf besar/kecil dan spasi tepi) di `createEvent`
   dan form buat event untuk semua event, serta saat menempatkan pemain ke divisi. Pesannya
   menyebut nama yang bentrok dan meminta salah satunya diganti.

## Pengujian & rilis

- Unit test engine: 2 divisi, 3 divisi (divisi tengah naik dan turun), seri, absen, pemain kurang.
- SQL diuji di project dev: merge tamu pada event terkunci, konfirmasi ganda, bukan admin, event belum selesai, ubah skor terkunci,
  hapus liga.
- Skema harus dijalankan di **kedua** project Supabase sebelum aplikasi baru dirilis, karena query
  event akan gagal bila kolom barunya belum ada.

## Diserahkan ke pembuat

Susunan komponen, nama fungsi, teks UI, dan isi pesan error.
