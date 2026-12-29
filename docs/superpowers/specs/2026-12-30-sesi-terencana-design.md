# Tahap 4: sesi terencana

Status: disetujui 30 Desember 2026. Arah produk: [PRODUCT.md](../../../PRODUCT.md).
Acuan tampilan: [mockup SICOPA](2026-12-29-sicopa-produk-mockup.html), skenario "Plan a session" dan "Join".

## Tujuan

Mengajak orang main cukup lewat satu link. Orang melihat kapan, di mana, dan sisa tempatnya, lalu menekan **Join**.

## Yang tidak termasuk

- Notifikasi dan pengingat (tahap 7). Perubahan terlihat di Home dan di halaman sesi.
- Pembayaran, booking lapangan, chat, dan sesi berulang mingguan.
- Join untuk Matchday. Pesertanya tetap dari divisinya.
- Pemain membawa tamu sendiri. Tamu ditambahkan oleh pembuat sesi.

## Masalah sekarang

1. Sesi bisa diberi tanggal, tetapi pembuatnya harus sudah memilih semua pemain.
2. Pemain tidak bisa mendaftar atau batal sendiri.
3. Tempat main tidak punya kolom, jadi ditulis di catatan.

## Alurnya

| Langkah | Yang terjadi |
|---|---|
| **1. Rencanakan** | **+** menampilkan **Play now** dan **Plan a session**. Plan meminta: nama, hari, jam, tempat, jumlah pemain, siapa yang boleh ikut, format, dan apakah pembuatnya ikut main |
| **2. Ajak** | Setelah disimpan muncul link untuk disalin atau dibagikan |
| **3. Join** | Halaman sesi bisa dilihat tanpa login. **Join** mengambil slot kosong di gambar lapangan. Yang belum login masuk dulu, lalu kembali ke halaman yang sama |
| **4. Penuh** | Tombolnya menjadi **Join waitlist**. Kalau ada yang batal, orang pertama di antrean otomatis mendapat tempatnya |
| **5. Mulai** | Pembuat sesi menekan **Start session**, memeriksa siapa yang datang, lalu jadwal dibuat. Setelah itu Join ditutup dan alurnya sama seperti sekarang |

Sesi **tidak mulai sendiri** saat jamnya tiba, karena yang tahu siapa yang benar-benar datang hanya orang di lapangan.

## Aturan

- **Siapa yang boleh ikut:** **Anyone** (tampil di Explore) atau **Club members**. Ikut sesi terbuka milik club tidak otomatis menjadikan orang itu anggota club.
- **Jumlah pemain:** 4 sampai 32. Tidak bisa dikecilkan di bawah jumlah yang sudah ikut. Kalau dibesarkan, antrean langsung naik.
- **Batal:** kapan saja sebelum sesi dimulai, tanpa persetujuan.
- **Pembuat sesi dan admin club** bisa menambah tamu atau anggota club, mengeluarkan orang, mengubah detail, dan membatalkan sesi.
- **Sesi yang dibatalkan** tidak dihapus. Link-nya menampilkan "This session was cancelled", supaya orang yang sudah ikut tahu.
- **Dua orang berebut tempat terakhir:** satu mendapat tempat, yang lain melihat "That was the last spot" dan ditawari antrean. Ia tidak dimasukkan ke antrean tanpa menekan tombolnya.
- **Nama kembar:** jadwal menulis nama, jadi dua "Budi" tidak boleh sama. Yang datang belakangan tampil sebagai "Budi 2" di sesi itu. Hasilnya tetap masuk ke akun yang benar.
- **Mix:** butuh gender. Yang belum mengisi diminta memilih saat Join. Jumlah pria dan wanita diperiksa saat mulai, seperti sekarang.
- **Format tim:** pasangan dipilih saat mulai.
- **Rencana yang terlupakan:** hilang dari Home dan Explore 24 jam setelah jam mulainya, tetapi tidak dihapus.

## Cara menyimpannya

| Pilihan | Untung | Rugi |
|---|---|---|
| **A. Di baris sesi yang sama** (dipilih) | Peserta sudah ada di `player_ids`, jadi Home, gambar lapangan, dan penggabungan tamu langsung bekerja | Join harus mengunci baris sesinya |
| B. Tabel pendaftaran terpisah | Riwayat daftar dan batal lengkap | Dua daftar peserta yang harus selalu sama. Semua layar harus tahu kapan membaca yang mana |
| C. Sesi baru dibuat saat mulai | Sesi yang sedang main tidak berubah sama sekali | Link undangan berubah setelah sesi dimulai |

**Kolom baru di sesi:** tempat, jam selesai, jumlah pemain, siapa yang boleh ikut, dan daftar tunggu (ID pemain, berurutan). Status sesi mendapat dua nilai baru: `planned` dan `cancelled`.

**Semua perubahan peserta lewat fungsi database** yang mengunci sesinya: ikut, batal, tambah orang, keluarkan orang, ubah jumlah pemain, dan mulai. Pemain tidak pernah mendapat hak mengubah sesi secara langsung.

**Penyesuaian di fitur yang sudah ada:**
- Sesi `planned` tidak boleh punya jadwal. Sekarang membuka sesi tanpa jadwal langsung membuatkannya, juga dari tab lama; database menolaknya.
- Merge tamu (tahap 3) ikut menukar ID di daftar tunggu, dan memeriksanya saat mencari sesi yang sama.
- Pilihan "schedule" di formulir New session dihapus, karena digantikan Plan. Sesi berjadwal yang sudah ada tetap jalan seperti sekarang.
- "Kembali ke halaman semula setelah login" yang dibuat untuk link klaim dipakai juga untuk Join.

## Di layar

- **+**: lembar dengan **Play now** ("Everyone is here") dan **Plan a session** ("Pick a day and share a link").
- **Halaman sesi terencana:** gambar lapangan dengan slot kosong bertanda **Join**, waktu, tempat dengan link ke peta, siapa yang ikut, dan daftar tunggu. Satu tombol utama di bawah: **Join**, **Join waitlist**, atau **Start session** untuk pembuatnya.
- **Animasi:** pemainmu melompat ke slot kosong saat Join, seperti di mockup. Tidak bergerak kalau HP diatur mengurangi gerak.
- **Home:** sesi yang kamu ikuti menjadi "You play tomorrow". Di bawahnya ada **Sessions you can join**. Yang masih di antrean melihat "You're number 2 on the waitlist".
- **Explore:** sesi terbuka, terdekat dulu, dengan filter **With open spots**.
- **Club:** tombol **Plan a session** untuk admin, dan sesi mendatang di atas daftar Sessions.

# Pengujian

- Dua orang menekan Join bersamaan untuk tempat terakhir: tepat satu yang masuk.
- Ikut, batal, antrean naik, jumlah pemain dibesarkan dan ditolak dikecilkan.
- Hak: bukan anggota di sesi club, orang luar yang mengeluarkan peserta, dan Join lewat API setelah sesi dimulai atau dibatalkan.
- Nama kembar: hasil masuk ke akun yang benar.
- Merge tamu yang ada di daftar peserta dan di daftar tunggu, lalu Undo.
- Browser 320, 390, 1280: rencanakan → buka link tanpa login → masuk → Join → penuh → antrean → batal → mulai → isi skor.

# Urutan rilis

`schema.sql` dijalankan sebelum aplikasinya dirilis. Tab lama menampilkan sesi terencana sebagai sesi biasa sampai dimuat ulang.

# Keputusan yang saya ambil

1. Antrean naik otomatis. Sebelum ada notifikasi (tahap 7), orangnya baru tahu saat membuka aplikasi, jadi pembuat sesi perlu mengabari sendiri.
2. Sesi dimulai manual oleh pembuatnya.
3. Sesi club tetap hanya bisa dibuat admin club, seperti sekarang.
4. Hanya dua pilihan akses. Sesi **Anyone** tampil untuk umum di Explore; tidak ada pilihan "hanya yang punya link".
5. Daftar peserta terlihat oleh siapa pun yang membuka link, sama seperti sesi sekarang.
