# Tahap 7: notifikasi, skor live, dan pratinjau link

Status: disetujui 30 Desember 2026. Arah produk: [PRODUCT.md](../../../PRODUCT.md).

## Tujuan

Orang tahu ada yang berubah tanpa harus membuka aplikasi, dan yang menonton melihat skor saat itu juga.

## Yang tidak termasuk

- Email, SMS, dan pesan WhatsApp otomatis. WhatsApp resmi berbayar per pesan.
- Aplikasi App Store dan Play Store.
- Chat, komentar, dan reaksi.
- Pratinjau link dengan gambar podium. Pratinjaunya teks, dengan gambar umum SICOPA.

## Masalah sekarang

1. Orang di daftar tunggu yang mendapat tempat tidak diberi tahu. Pembuat sesi harus mengabari sendiri.
2. Sesi yang jamnya diubah atau dibatalkan hanya terlihat kalau orangnya membuka sesi itu.
3. Admin tidak tahu ada yang meminta masuk club, kecuali membuka halaman People.
4. Skor di layar penonton baru berubah tiap 10 detik.
5. Link sesi di WhatsApp selalu menampilkan pratinjau SICOPA yang sama.

## Dibagi dua bagian

| | 7A | 7B |
|---|---|---|
| Isi | Lonceng notifikasi di aplikasi, skor live, papan skor | Notifikasi ke HP, pengingat, pratinjau link |
| Yang kamu lakukan | Menjalankan `schema.sql` | Menjalankan `schema.sql`, memasang fungsi server di Supabase, menyimpan kunci, dan men-deploy ulang aplikasi |

7A sudah berguna sendiri dan bisa dirilis lebih dulu. 7B memakai daftar notifikasi yang dibuat 7A.

# 7A: di dalam aplikasi

## Notifikasi

Lonceng di kanan atas dengan jumlah yang belum dibaca. Mengetuknya membuka `/notifications`; mengetuk satu baris membuka halamannya.

| Kejadian | Untuk siapa | Contoh |
|---|---|---|
| Dapat tempat dari daftar tunggu | Orangnya | You're in: Friday Night Padel, 19:00 |
| Hari, jam, atau tempat berubah | Semua yang ikut dan menunggu | Friday Night Padel moved to 20:00 |
| Sesi dibatalkan | Semua yang ikut dan menunggu | Friday Night Padel was cancelled |
| Dikeluarkan dari sesi terencana | Orangnya | You were removed from Friday Night Padel |
| Sesi terencana baru di club | Anggota club | New session in Senayan Club: Sunday, 08:00 |
| Permintaan masuk club | Admin club | Maya asked to join Senayan Club |
| Permintaan diterima | Orangnya | You're now a member of Senayan Club |
| Permintaan "Is this you?" | Pemilik akun | Is "Budi" you? |
| Sesi selesai | Semua yang ikut | Friday Night Padel is finished. See the result |
| Naik atau turun divisi | Orangnya | You moved up to Upper |

Aturannya:

- Yang melakukan tidak diberi tahu soal perbuatannya sendiri.
- Tamu tanpa akun tidak mendapat apa-apa.
- Perubahan berulang pada sesi yang sama memperbarui satu baris yang belum dibaca, bukan menumpuk.
- "Sesi selesai" tidak menyebut posisi, karena hasilnya masih bisa dibuka lagi dengan Reopen. Sesi yang selesai dua kali hanya diberitahukan sekali.
- Notifikasi lebih dari 60 hari dihapus.
- Setiap orang hanya bisa membaca miliknya.

Database yang menulisnya, dalam transaksi yang sama dengan kejadiannya. Jadi hasilnya sama dari HP mana pun, termasuk tab versi lama. Notifikasi yang gagal ditulis tidak boleh menggagalkan skor atau Join.

## Skor live

| Pilihan | Untung | Rugi |
|---|---|---|
| **A. Supabase memberi tanda "ada yang berubah", lalu layar mengambil datanya** (dipilih) | Berubah dalam hitungan detik. Aturan skor bentrok yang sudah teruji tetap dipakai | Satu permintaan data tiap perubahan |
| B. Supabase mengirim isi skornya langsung | Sedikit lebih cepat | Jalur kedua untuk data yang sama, dan bisa datang terbalik |
| C. Tetap tiap 10 detik | Tanpa pekerjaan | Terasa lambat bagi penonton |

Pemeriksaan berkala tetap ada sebagai cadangan kalau sambungannya putus. Halaman rencana sesi memakai tanda yang sama, jadi tempat yang baru terisi langsung terlihat.

## Papan skor

Tombol **Scoreboard** di sesi yang sedang berjalan membuka `/session/ID/board`: tampilan layar penuh untuk TV, tablet di pinggir lapangan, atau HP penonton.

- Match ronde ini per lapangan dengan angka besar, dan lima teratas sementara.
- Pindah sendiri ke ronde berikutnya setelah ronde itu penuh.
- Hanya untuk dilihat, tanpa login. Layar dijaga tetap menyala kalau browsernya mendukung.
- Setelah sesi selesai, berganti menjadi podium.

# 7B: di luar aplikasi

## Notifikasi ke HP

Isinya sama dengan daftar di atas. Izinnya tidak diminta saat aplikasi dibuka, tetapi saat ada gunanya: setelah **Join** atau masuk daftar tunggu, dengan tombol "Tell me if this changes".

- **Android dan laptop:** langsung dari browser.
- **iPhone:** hanya bisa setelah SICOPA ditambahkan ke Home Screen (iOS 16.4 ke atas). Ini aturan Apple. Aplikasi menampilkan caranya, dan lonceng tetap jalan tanpa itu.
- **Pengaturan** di Profile, tiga pilihan: sesi yang kuikuti, sesi baru di club, dan urusan admin. Berlaku untuk notifikasi HP saja.
- Setelah keluar akun, HP itu tidak menerima notifikasi akun tersebut lagi.

**Pengingat:** 2 jam sebelum sesi terencana dimulai, untuk yang ikut. Sesi yang dibuat kurang dari 2 jam sebelumnya tidak diingatkan.

Yang mengirim adalah satu fungsi server di Supabase. Kunci pengirimnya disimpan di Supabase, tidak di kode. Pengiriman yang gagal sesaat dicoba lagi paling banyak tiga kali; HP yang sudah tidak terdaftar dihapus.

## Pratinjau link

Link sesi, club, dan undangan di WhatsApp menampilkan nama, hari, jam, tempat, dan sisa slot, dengan gambar umum SICOPA.

Aplikasi SICOPA tidak punya server sendiri selain pembagi file. Permintaan dari WhatsApp, Telegram, dan sejenisnya diteruskan ke fungsi server yang sama; pengunjung biasa tetap mendapat aplikasinya. Kalau fungsi itu gagal, pratinjau umum yang sekarang yang muncul.

Undangan club Private hanya menampilkan apa yang sudah terlihat di halaman undangannya.

# Biaya dan yang perlu dipastikan

Kuota gratis Supabase kemungkinan cukup untuk ukuran sekarang, tetapi angka pastinya diperiksa di dashboard project-mu sebelum 7B dirilis. Hal teknis yang diuji lebih dulu di awal rencana, karena menentukan caranya: tanda perubahan dari database, tugas terjadwal, dan jenis isi yang boleh dikirim fungsi server.

# Pengujian

- Database: tiap baris tabel di atas, penerima yang benar, tidak ada untuk pelakunya, dan orang lain tidak bisa membacanya.
- Dua kali diubah menjadi satu baris; Finish, Reopen, lalu Finish lagi hanya satu notifikasi.
- Menulis notifikasi gagal: skor dan Join tetap tersimpan.
- Sambungan live putus lalu pulih, dan dua pencatat skor bersamaan.
- Papan skor di 1920, 1024, dan 390, juga dengan gerak dikurangi.
- 7B di iPhone dan Android asli perlu dicoba olehmu.

# Urutan rilis

`schema.sql` dijalankan sebelum aplikasinya, seperti tahap 5. Tab versi lama tetap jalan.

# Perubahan setelah 7A (disetujui 30 Desember 2026)

- **"Sesi selesai" hanya untuk yang satu club dengan pembuat sesi atau yang menekan Join sendiri**, di lonceng maupun di HP. Tanpa ini, akun mana pun bisa mengirim teks ke lonceng orang yang tidak dikenalnya.
- Hal teknis yang diperiksa di awal rencana 7B mengubah satu cara: **pratinjau link dibuat database, bukan fungsi server**, karena fungsi server Supabase tidak bisa mengirim HTML di alamat bawaannya.

# Keputusan yang saya ambil

1. Dibagi menjadi 7A dan 7B; 7A bisa dirilis sendiri.
2. Skor live memakai tanda perubahan, bukan mengirim skornya langsung.
3. Izin notifikasi diminta setelah Join, bukan saat membuka aplikasi.
4. Notifikasi "Sesi selesai" tidak menyebut posisi.
5. Pratinjau link berisi teks saja, belum gambar podium.
6. Pengingat 2 jam sebelum mulai, belum bisa diatur.
