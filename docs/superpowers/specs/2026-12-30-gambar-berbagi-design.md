# Tahap 6: hasil sesi dan gambar berbagi

Status: disetujui 30 Desember 2026. Arah produk: [PRODUCT.md](../../../PRODUCT.md).
Acuan tampilan: [mockup SICOPA](2026-12-29-sicopa-produk-mockup.html), skenario "Isi skor" dan lembar Share.

## Tujuan

Selesai main, hasilnya terasa seperti penutup acara, dan gambarnya sampai di grup WhatsApp atau Story dalam dua ketukan.

## Yang tidak termasuk

- Pratinjau khusus tiap link di WhatsApp. Lihat "Batasannya".
- Video, animasi yang bisa diunduh, dan galeri foto club.
- Mengirim langsung ke Instagram atau WhatsApp tanpa menu berbagi HP.
- Kartu statistik bulanan atau tahunan.

## Masalah sekarang

1. Setelah **Finish**, layar kembali ke halaman sebelumnya. Hasilnya harus dicari sendiri.
2. Tombol Share ada di dalam tabel klasemen. Sesi format tim, ranking global, dan promosi divisi tidak punya gambar.
3. Lembar Share langsung menampilkan lima template, rentang peringkat, posisi, dan kegelapan foto. Terlalu banyak pilihan untuk sesuatu yang biasanya cukup sekali ketuk.
4. Warnanya campur: ungu, biru, dan emoji medali, bukan warna SICOPA.
5. Gambarnya tidak menyebut tanggal, tempat, atau nama club.
6. Semua gambar berukuran Story yang tinggi, jadi terpotong di chat.

## Setelah sesi selesai

Halaman sesi yang sudah selesai dibuka dengan **hasilnya**, bukan daftar match:

- Podium tiga teratas naik satu per satu, sekali saja, saat kamu baru menekan **Finish**. Membuka sesi lama langsung menampilkan podium diam.
- Di bawahnya hasilmu sendiri kalau ikut main: "You finished #2 of 8".
- Satu tombol utama: **Share**. Klasemen lengkap dan semua match tetap ada di bawah.
- Setelah Finish, layar tetap di sesi itu.
- Matchday menambahkan siapa yang ada di posisi naik dan turun. Kepastiannya tetap setelah promosi dikonfirmasi admin.

Seri di posisi yang sama ditampilkan dengan nomor yang sama, mengikuti aturan seri sesi itu.

## Gambar yang bisa dibagikan

| Gambar | Dari mana | Isi |
|---|---|---|
| **Podium** | Hasil sesi | Tiga teratas, nama sesi, tanggal, tempat, nama club |
| **Full ranking** | Hasil sesi, ranking club, ranking global | Sampai 10 baris; kalau lebih, bisa dipilih bagian mana |
| **My result** | Hasil sesi, kalau kamu ikut main | Posisimu, poin, menang-kalah, dan pasangan terbaikmu di sesi itu |
| **Promotion** | Promosi terakhir | Siapa yang naik dan turun, dan nomor Matchday |

Format tim memakai nama pasangan, misalnya "Andi & Budi".

**Lembar Share:** gambar langsung jadi, dengan tombol **Share** dan **Save**. Di atasnya pilihan jenis gambar. Pilihan lain disembunyikan di **Customize**:

- **Bentuk:** **Story** (9:16) atau **Square** (1:1). Yang terpilih pertama Square, karena tempat berbagi utamanya chat.
- **Latar:** navy, biru lapangan, foto sendiri, atau tanpa latar untuk ditempel di foto lain.
- **Baris yang tampil**, untuk ranking yang panjang.
- Foto sesi, kalau ada, ditawarkan sebagai latar.

Pilihan bentuk dan latar terakhir diingat di HP itu.

**Teks yang ikut dibagikan** berisi nama dan link halamannya, supaya orang di grup bisa membuka hasil lengkap.

## Tampilan gambar

- Navy, lime, dan putih, dengan garis lapangan padel sebagai ciri SICOPA.
- Angka posisi menggantikan emoji medali, supaya sama di semua HP.
- Foto profil pemain dipakai kalau ada; selain itu inisialnya.
- Nama panjang mengecil lalu terpotong. Tidak pernah menutupi angka.

## Cara membuatnya

| Pilihan | Untung | Rugi |
|---|---|---|
| **A. Tetap dibuat di HP** (dipilih) | Tanpa server dan biaya. Penanganan khusus iPhone yang sudah ada tetap dipakai | HP lama butuh waktu lebih lama |
| B. Dibuat di server | Sama di semua HP, dan bisa menjadi pratinjau link | Perlu server baru untuk dijalankan dan dibayar |

Gambar dibuat begitu lembarnya terbuka, bukan saat tombol ditekan. iPhone hanya mengizinkan menu berbagi muncul langsung setelah ketukan, jadi menunggu gambar dulu bisa membuatnya gagal.

Database tidak berubah. Hasil sesi dihitung dari data yang sudah dimuat halaman itu.

## Batasannya

Link sesi di WhatsApp tetap menampilkan pratinjau umum SICOPA. Pratinjau per sesi butuh server yang menjawab permintaan WhatsApp. Itu bisa dibahas bersama notifikasi di tahap 7, yang juga butuh server.

# Pengujian

- Podium: 2 pemain, seri di posisi 1, seri tiga orang, format tim, dan sesi tanpa skor.
- "My result": main sebagian karena diganti, tamu, dan orang yang tidak ikut.
- Nama panjang, nama dengan emoji, dan foto profil yang gagal dimuat.
- Finish saat simpanan gagal: tidak ada podium sebelum sesinya benar-benar selesai.
- Ukuran hasil tepat 1080×1080 dan 1080×1920, dan gambarnya tidak kosong.
- Browser 320, 390, 1280, dan gerak dikurangi. iPhone dan Android asli perlu dicoba olehmu.

# Urutan rilis

Tidak perlu menjalankan `schema.sql`. Bisa dirilis kapan saja setelah tahap 5.

# Keputusan yang saya ambil

1. Lima template lama diganti empat jenis gambar di atas. Kartu putih dan podium terang tidak dibuat lagi.
2. Square menjadi bentuk pertama, bukan Story.
3. Setelah Finish, layar tetap di sesi dan menampilkan hasilnya.
4. Podium di layar hanya bergerak sekali, saat sesi baru selesai.
