# Desain: manajemen liga, pemain, dan sesi

Tanggal: 2026-12-29. Status: menunggu persetujuan.
Mockup: [2026-12-29-liga-sesi-mockup.html](2026-12-29-liga-sesi-mockup.html).
Lanjutan dari: [divisi promosi/degradasi](2026-12-29-divisi-promosi-degradasi-design.md). Aturan di dokumen itu tetap berlaku kecuali disebut di sini.
Bila mockup dan dokumen ini berbeda, dokumen ini yang berlaku.

## Tujuan

Admin liga mengatur divisi, pemain (akun dan tamu), dan sesi tanpa bolak-balik, terutama dari HP di pinggir lapangan. Akar masalah sekarang: "orang di liga" dan "yang main hari ini" tidak dibedakan, dan divisi tidak punya halaman sendiri.

**Berhasil bila:**
- Admin mana pun melihat orang yang sama.
- Memulai Matchday dengan satu orang absen cukup satu ketukan untuk menghapus centangnya.
- Skor tidak pernah hilang tanpa pemberitahuan, juga saat dua admin mencatat bersamaan.

**Bukan tujuan:** jadwal/kalender liga, notifikasi, mode offline penuh, realtime untuk penonton, dan mengubah rumus klasemen atau promosi.

## Pendekatan

| | Isi | Pertimbangan |
|---|---|---|
| **A. Rapikan alur di atas skema sekarang (dipilih)** | Layar baru, tambahan kecil di database | Data lama tetap sah; bisa dirilis bertahap |
| B. Satu tabel anggota menggantikan `league_users` dan `league_members` | Model paling bersih | Migrasi dua database plus semua RLS, untuk hasil yang sama di layar |
| C. Tambal layar lama | Paling murah | Divisi tetap tanpa tempat sendiri; keluhan utama tidak selesai |

## 1. Halaman liga

- Liga berdivisi: tab **Matchday, Divisions, Sessions, People**. Liga biasa: **Standings, Sessions, People**. Tab terbuka tersimpan di URL (`?tab=`), sehingga tombol Back kembali ke tab yang sama. Desktop memakai tab yang sama.
- Satu tombol **New session** untuk admin. Edit, hapus liga, urutan divisi, dan jumlah naik/turun pindah ke **League settings** (ikon gerigi). Keluar dari liga juga di sana, untuk anggota biasa.
- **Matchday:** status tiap divisi, **Start** atau **Open**, **Review promotion**, promosi terakhir, lalu klasemen total per divisi.
- **Halaman divisi** (`/liga/:id/divisi/:divisiId`):
  - Hasil Matchday berjalan, atau yang terakhir bila belum mulai, dengan garis naik/turun.
  - **Division points:** total dari Matchday dan sesi divisi itu. Hanya info.
  - Daftar sesi divisi itu dan riwayat naik/turunnya.
- **Buat liga:** pilih **Regular** atau **With divisions**. Pilihan kedua langsung membuka League settings untuk menambah divisi, lalu People untuk penempatan. Liga biasa bisa menambah divisi kapan saja dari settings.

## 2. Jenis sesi

| Jenis | `division_id` | `stage` | Naik/turun | Division points | Klasemen total |
|---|---|---|---|---|---|
| Matchday | ada | ada | Ya | Ya | Ya |
| Sesi divisi | ada | kosong | Tidak | Ya | Ya |
| Sesi campuran | kosong | kosong | Tidak | Tidak | Ya |

- Sesi divisi boleh lebih dari satu dan kapan saja, juga saat Matchday berjalan. Hanya admin liga yang boleh membuatnya.
- `guard_stage_event` diubah: `division_id` tanpa `stage` sah bila divisinya milik liga itu. `stage` tanpa `division_id` tetap ditolak. Hanya sesi ber-`stage` yang dikunci setelah konfirmasi.

## 3. People

Satu daftar gabungan akun aktif dan pemain roster, **digabung lewat ID pemain** (`players.user_id`), bukan nama. Dimuat lewat ID, bukan `listPlayers()`, sehingga semua admin melihat isi yang sama.

- Tiap baris: nama, @username atau "Guest", peran, divisi. Pencarian dan filter: All, tiap divisi, No division, Guests.
- **Pilih beberapa → pindah ke divisi**, dalam satu permintaan. Selama Matchday berjalan sudah punya sesi, tombolnya mati dan alasannya tampil di dekatnya.
- **Menu orang:** ganti nama tamu, isi gender, jadikan/turunkan admin, keluarkan dari liga.
- **Keluarkan dari liga** menghapus akses dan tempat di roster sekaligus (RPC `remove_from_league`); hasil lama tetap ada. Selama Matchday berjalan sudah punya sesi, orang yang berada di divisi tidak bisa dikeluarkan, dan alasannya tampil. Akun yang keluar sendiri tetap di roster sampai admin menghapusnya.
- **Add:** satu kotak untuk akun (undang) dan tamu.
  - Tamu baru dengan nama yang sudah ada di liga ditolak di tempat, dengan saran nama lain. Huruf besar/kecil tidak dibedakan.
  - Bila admin punya tamu bernama sama dari liga lain, aplikasi **bertanya**: pakai orang yang sama, atau buat orang baru dengan nama lain. Sekarang `createPlayer` diam-diam memakai yang lama, sehingga hasil dua orang bisa menyatu.
- **Akun yang gabung dengan nama yang sama dengan tamu** tetap boleh masuk. Keduanya diberi tanda "Same name as …" di People. Mereka tidak bisa main di sesi yang sama sampai tamunya diganti nama atau dihubungkan ke akun itu.
- Permintaan gabung yang menunggu tampil di atas daftar.
- **Ganti nama tamu:** hanya nama di profil pemain. Sesi lama tetap menampilkan nama saat itu. Karena itu klasemen semua liga dihitung **lewat ID**, dengan nama terbaru; liga biasa sekarang masih lewat nama.
- **Menghubungkan tamu ke akun** tetap khusus superadmin seperti sekarang, karena memindahkan hasil di semua liga, bukan hanya liga ini. Tidak tampil di menu admin liga (berbeda dari mockup).

RPC `update_league_player(lid, pid, new_name, new_gender)`, diperlukan karena RLS `players` hanya mengizinkan pembuat tamu:
- **Nama** hanya untuk tamu. Tamu bisa berada di beberapa liga, jadi pemanggil harus pembuatnya atau admin di **semua** liga tempat tamu itu terdaftar, dan nama baru tidak boleh kembar di satu pun liga itu.
- **Gender** tamu mengikuti aturan yang sama. Gender akun boleh diisi admin liga hanya bila masih kosong; pemiliknya bisa mengubahnya di Profile (isian baru).
- Penolakan selalu tampil. Sekarang gender yang gagal disimpan tidak memberi pesan, dan pemain itu bisa tertinggal dari jadwal Mix.

## 4. Memulai sesi

**Langkah 1, Who's playing?**
- Sumbernya sama dengan People, jadi akun yang gabung ikut muncul.
- Matchday dan sesi divisi: anggota divisi sudah tercentang. Sesi campuran dan liga biasa: kosong.
- Filter divisi, **Select all shown**, **Clear**, dan tambah tamu di tempat. Baris yang tidak dicentang tetap terlihat.
- Matchday memberi keterangan "Absent, stays in the division" dan "Substitute, can't go up or down".
- Minimal 4 orang. Nama kembar ditandai pada barisnya, dengan jalan pintas ganti nama bila tamu.
- Kembali dari langkah 2 tidak menghapus pilihan.

**Langkah 2, Match settings**
- Tampil langsung: format, lapangan, dan sistem skor. Untuk format tim juga susunan pasangan; untuk format Mix juga gender.
- Dilipat dengan ringkasan: **Ranking rules** (urutan, seri, kompensasi) dan **Name, date and details** (nama, mulai, foto, deskripsi, catatan, visibilitas, urutan pemain). **Simulate** tetap ada.
- Isian awal mengikuti sesi non-Matchday terakhir di liga itu; bila belum ada, bawaan sekarang.
- Memilih "Pick date" tanpa tanggal menahan tombol Start. Sekarang sesi diam-diam langsung dimulai.

**Matchday memakai aturan liga.** Format, sistem skor, urutan, seri, dan kompensasi disimpan di `leagues.match_rules` (jsonb; kosong berarti bawaan) dan diatur di League settings. Di langkah 2 nilainya hanya tampil, dengan tautan ke settings. Pengecualian: bila format liga tidak bisa dipakai karena jumlah atau gender pemain yang hadir, format boleh diganti untuk sesi itu saja; aturan skor tetap. Lapangan dan detail tetap bebas. Aturan tidak bisa diubah selama Matchday berjalan sudah punya sesi. Format tim boleh, dengan peringatan bahwa pasangan selalu seri.

Sesi di luar liga memakai dua langkah yang sama, dengan pencarian pemain yang ada sekarang di langkah 1.

## 5. Skor dan ronde

**Sudah selesai (commit `fa999be`):** skor disimpan saat keluar cepat; gagal simpan terlihat dan bisa dicoba lagi; membuka sesi tidak menulis apa pun; penolakan akses tidak dianggap berhasil.

**Berikutnya:**
- **Versi ronde.** Kolom baru `events.rounds_version` naik lewat trigger setiap `rounds` berubah. Kedua RPC di bawah menerima versi yang dimuat layar dan menolak bila sudah berbeda; layar lalu memuat ulang dan memberi tahu. Ini mencegah skor menempel ke pasangan yang salah setelah jadwal diacak.
- **Dua pencatat skor.** Sekarang seluruh skor ditulis ulang, sehingga yang terakhir menimpa. RPC `patch_event_scores(eid, version, changed, removed)` hanya mengubah match yang disentuh dan mengembalikan skor terbaru untuk digabung ke layar. Match yang sama diubah berdua: yang terakhir menang.
- **Perubahan ronde** (jadwal awal, tambah, hapus, acak, ganti pemain) lewat RPC `save_event_rounds(eid, version, …)` dalam satu transaksi. Server menolak bila ronde yang diubah atau dihapus sudah punya skor.
- Kedua RPC memakai security invoker, jadi RLS dan trigger tetap berlaku.
- **Sesi selesai tidak menerima perubahan skor atau ronde** sampai dibuka lagi lewat Reopen, ditegakkan trigger. Merge tamu dikecualikan. `confirm_stage` juga menerima waktu ubah tiap sesi yang ditinjau dan menolak bila ada yang berubah, sehingga hasil terkunci selalu sama dengan yang dilihat admin.
- **Skor sah:** "First to N" berarti tepat satu sisi N dan sisi lain di bawah N. Skor bebas dan "First to" baru tersimpan setelah kedua sisi dipilih. "Clear score" menghapus skor. Skor lama yang tidak sah tetap dihitung seperti sekarang.
- **Buka di ronde pertama yang belum lengkap**; bila semua lengkap, ronde terakhir.
- **Add 1 round** menambah tepat satu ronde pada format terjadwal. Dari beberapa jadwal acak, pilih ronde dengan prioritas: giliran istirahat paling merata, lalu kuartet yang belum pernah bertemu, lalu pasangan yang belum pernah terjadi.
- **Remove last round** hanya bila ronde itu tanpa skor dan bukan satu-satunya. Sistem tidak pernah menghapus ronde sendiri.
- **Finish** menyebut jumlah match tanpa skor. Berhenti lebih awal selalu boleh, tetapi Matchday tanpa satu pun skor ditolak.
- Penonton yang membuka sesi sebelum jadwalnya tersimpan melihat "Schedule not ready yet", bukan jadwal acak buatan perangkatnya sendiri.
- Nama, tanggal, foto, deskripsi, dan catatan bisa diubah setelah sesi dibuat. Format, lapangan, dan aturan skor tidak.

## 6. Ganti pemain di tengah sesi

- Pilih pemain keluar dan penggantinya. Hanya ronde **tanpa skor sama sekali** yang berubah; ronde lain tetap.
- Pemain keluar tetap di klasemen dengan hasilnya. Kolom baru `events.inactive_ids` membuat ronde berikutnya tidak memasukkannya lagi.
- Pengganti tidak boleh sudah ikut sesi atau bernama sama. Format Mix: gender harus sama. Format tim: tidak tersedia, karena pasangannya tetap.
- Pada Matchday, pengganti dari luar divisi tidak ikut naik/turun.
- Kompensasi bisa mengangkat orang yang baru main sedikit. Rumusnya tidak diubah, tetapi **review promosi** menampilkan jumlah match tiap calon, dan anggota divisi yang keluar atau masuk di tengah sesi tidak dicentang otomatis. Admin yang memilih, sama seperti saat seri.

## 7. Riwayat naik/turun

Tabel `league_moves` berisi liga, stage, pemain, divisi asal dan tujuan, arah, serta salinan nama pemain dan divisi. `confirm_stage` mengisinya dalam transaksi yang sama. Halaman divisi mencari lewat ID, jadi ganti nama divisi aman; salinan nama dipakai bila divisi atau pemainnya sudah dihapus. Semua orang boleh membaca. Hanya superadmin yang boleh mengubah langsung, supaya merge tamu bisa memindahkan riwayat ke akunnya. Matchday yang dikonfirmasi sebelum fitur ini tidak punya riwayat dan tidak ditampilkan.

## Perubahan database

Semuanya tambahan di `supabase/schema.sql`, aman dijalankan ulang, dan harus dijalankan di dev lalu prod **sebelum** aplikasi yang memakainya dirilis:
kolom `leagues.match_rules`, `events.inactive_ids`, `events.rounds_version`; tabel `league_moves`; RPC `update_league_player`, `remove_from_league`, `patch_event_scores`, `save_event_rounds`; perubahan `guard_stage_event` dan `confirm_stage`.

Selama peralihan, aplikasi versi lama yang masih terbuka tetap bisa menyimpan skor lewat cara lama, kecuali pada sesi yang sudah selesai.

## Kesalahan dan keadaan kosong

Semua kegagalan simpan tampil di dekat aksinya dan isian tetap ada. Gagal memuat tidak boleh terlihat seperti daftar kosong. Tiap daftar kosong menyebut langkah berikutnya.

## Tahap

1. **Skor dan ronde** (bagian 5).
2. **People dan memulai sesi** (bagian 3, 4), termasuk klasemen lewat ID dan aturan Matchday.
3. **Halaman liga dan divisi, sesi divisi, riwayat** (bagian 1, 2, 7).
4. **Ganti pemain** (bagian 6).

Tiap tahap bisa dirilis sendiri dan punya rencananya sendiri. Sampai tahap 3 selesai, People tampil di tab Members dan aturan Matchday di Manage divisions.

## Pengujian

- Tes unit: skor sah, pemilihan ronde tambahan, penggabungan People, isian awal sesi, ganti pemain, klasemen lewat ID.
- Tes SQL: izin dan penolakan tiap RPC, versi ronde usang, skor pada sesi selesai, sesi divisi, dua penyimpanan skor berselang, riwayat ditulis bersama konfirmasi.
- Browser di 320, 360, dan 1280 piksel: pemilik dan admin kedua, liga biasa, liga berdivisi. Target sentuh minimal 44 piksel.

## Diserahkan ke pengembang

Pembagian komponen dan nama fungsi. Layar baru dibuat di file sendiri, bukan menambah `App.tsx`. Teks aplikasi berbahasa Inggris dan memakai komponen, warna, dan font yang ada.
