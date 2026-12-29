# Tahap 1 dan 2: istilah, menu, Home, dan data match

Status: menunggu persetujuan. Arah produk: [PRODUCT.md](../../../PRODUCT.md).
Acuan tampilan: [mockup SICOPA](2026-12-29-sicopa-produk-mockup.html).

## Tujuan

- **Tahap 1:** orang baru langsung mengerti. Satu kata untuk satu hal, menu yang jelas, dan Home yang menjawab "kapan saya main lagi?".
- **Tahap 2:** hasil match tersimpan dengan ID pemain, dan ranking global dihitung di database.

Tiap tahap bisa dirilis sendiri. Tahap 1 tidak bergantung pada tahap 2.

## Yang tidak termasuk

- Join, kuota, tempat, daftar tunggu, dan link undangan sesi (tahap 4).
- Klaim "Is this you?" dan merge yang bisa dibatalkan (tahap 3).
- Tampilan baru untuk halaman Club, hasil sesi, dan gambar berbagi (tahap 5 dan 6). Di tahap 1 bagian ini hanya berganti istilah.
- Mengganti nama tabel dan kode internal. Tabel `leagues` dan `events` tetap bernama itu, karena pengguna tidak melihatnya dan aplikasi lama masih memakainya.

---

# Tahap 1: istilah, menu, Home

## Istilah

| Sekarang | Menjadi |
|---|---|
| League, Liga | **Club** |
| Tournament, event | **Session** |
| Standings, Leaderboard, Rankings | **Ranking** |
| ELO | **Rating** |

**Tetap:** Matchday, Extra session, Division, Round, People, Guest.

Berlaku di semua teks yang dilihat pengguna: layar, jendela konfirmasi, gambar yang dibagikan, dan pesan error dari database. Emoji pada judul diganti ikon yang sudah dipakai aplikasi.

## Alamat halaman

Alamat ikut memakai istilah baru: `/club/…`, `/session/…`, `/clubs`, `/explore`, `/ranking`, `/player/…`, `/profile`.

**Link lama tetap jalan.** `/liga/…`, `/main/…`, `/jelajah`, dan alamat lama lain membuka halaman yang sama, lalu alamatnya berganti ke yang baru.

## Menu bawah

```
Home     Explore     ( + )     Clubs     Profile
```

| Menu | Isi |
|---|---|
| **Home** | Jadwal main dan ringkasan saya |
| **Explore** | Cari sesi dan club publik |
| **+** | Langsung ke pembuatan sesi |
| **Clubs** | Club saya, buat club, masukkan kode |
| **Profile** | Ranking saya, sesi saya, riwayat, akun |

- **+ belum menampilkan dua pilihan seperti di mockup.** "Plan a session" baru berguna kalau orang bisa Join, jadi pilihan itu muncul di tahap 4. Tanggal mulai tetap bisa diisi di formulir seperti sekarang.
- **Ranking** dibuka dari Home dan Profile, bukan lagi menu sendiri.
- Menu di laptop memakai urutan yang sama.

**Halaman yang digabung:**

| Halaman sekarang | Pindah ke |
|---|---|
| My Leagues, Discover | Clubs dan Explore |
| Manage Tournaments | Profile, bagian "Your sessions" |
| Tab pemain di Explore | Ranking, yang sudah punya pencarian |

## Home

Judulnya menjawab satu pertanyaan, dan hanya ada satu tombol utama.

| Keadaan | Judul | Tombol utama |
|---|---|---|
| Ada sesi yang sedang berjalan | You're playing now | Open session |
| Ada jadwal | You play tomorrow / on Friday / on 12 Jan | Open session |
| Tidak ada | Ready for a game? | Start a session |
| Belum login | Play padel, keep score, see who's on top | Sign in |

Urutan isinya:

1. **Sesi berikutnya**, digambar sebagai lapangan dengan pemainnya.
2. **Also coming up**, kalau ada jadwal lain.
3. **Your ranking**: posisi dan rating global.
4. **Your clubs**.
5. **Recent sessions**: sesi terbaru untuk dilihat. Tidak disebut "you can join", karena Join belum ada.

Aturannya:
- "Sesi saya" berarti sesi yang saya **ikuti** atau **buat**. Sekarang Home hanya melihat yang saya buat.
- Sesi berjalan yang tidak disentuh lebih dari 24 jam tidak lagi menjadi judul Home, supaya sesi yang lupa diselesaikan tidak menempel di sana. Sesinya tetap ada di "Your sessions".
- Jadwal yang jamnya sudah lewat dianggap sedang berjalan.
- Pemain ditempatkan di lapangan sesuai ronde yang belum selesai. Lebih dari 4 lapangan: tampilkan 4 pertama, lalu "+2 courts".
- Tiap bagian memuat sendiri. Kalau satu gagal, hanya bagian itu yang menampilkan **Try again**.

## Tampilan dan gerak

- Gambar lapangan menjadi satu komponen yang dipakai Home dan kartu sesi.
- Gerak di tahap ini hanya dua: lapangan membesar saat kartu sesi dibuka, dan halaman berganti dengan halus. Browser yang tidak mendukung langsung berpindah.
- Animasi lompat saat Join menunggu tahap 4, karena menempel pada tombol Join.
- Kalau HP meminta gerak dikurangi, keduanya mati.
- Tombol minimal 44 piksel, dan tidak ada yang terpotong di layar 320 piksel.

---

# Tahap 2: data match dan ranking

## Masalah sekarang

1. Pasangan dan lawan disimpan sebagai **teks nama** di dalam data sesi.
2. Ranking global dihitung di HP dengan mengunduh **semua sesi**. Makin banyak sesi, makin lambat.
3. **Rating dihitung terbalik.** Sesi dibaca dari yang terbaru, padahal rating harus dihitung dari match pertama ke terakhir.
4. Tamu ikut tampil di ranking global, padahal sudah diputuskan hanya untuk akun.

## Pilihan yang dipertimbangkan

| Pilihan | Untung | Rugi |
|---|---|---|
| **A. Tabel hasil terpisah, terisi otomatis dari sesi** (dipilih) | Data sesi lama tidak diubah, aplikasi lama tetap jalan | Nama masih ada di jadwal sesi |
| B. Semua match pindah ke tabel, data lama dihapus | Paling rapi | Penyimpanan skor, ganti pemain, dan layar sesi harus ditulis ulang, dengan risiko skor hilang |
| C. Ganti nama menjadi ID di dalam data sesi | Tidak ada tabel baru | Semua sesi lama ditulis ulang, tab aplikasi lama rusak, dan ranking tetap berat |

**Ini lebih hati-hati daripada yang saya sampaikan sebelumnya.** Dulu saya menulis "data lama dipindahkan". Dengan A, data lama **disalin**, dan aslinya tetap menjadi sumber. Kalau ada yang salah, tabel barunya bisa dibuat ulang kapan saja.

## Tabel `match_results`

Satu baris untuk tiap match yang **sudah punya skor**.

| Kolom | Isi |
|---|---|
| `event_id`, `round`, `court` | Kunci: match yang mana |
| `a1`, `a2`, `b1`, `b2` | ID pemain tiap tim |
| `score_a`, `score_b` | Skor |

- **Diisi oleh database, bukan aplikasi.** Tiap skor, jadwal, atau susunan pemain sebuah sesi berubah, baris sesi itu ditulis ulang dalam transaksi yang sama. Jadi tidak mungkin skor tersimpan tetapi rankingnya tertinggal.
- Sesi dihapus: barisnya ikut terhapus.
- Semua orang boleh membaca, seperti hasil sesi sekarang. Tidak ada yang boleh menulis langsung.
- Ganti pemain dan merge yang ada sekarang tetap jalan tanpa perubahan, karena keduanya mengubah sesi.

**Pemain yang tidak dikenali** (sesi lama tanpa ID, atau pemain yang sudah dihapus): kolomnya kosong. Match-nya tetap dihitung untuk tiga pemain lain, dan yang kosong dianggap berating 1000. Namanya tidak ditebak.

## Ranking global

Fungsi database `global_ranking()` menghasilkan rating, jumlah match, menang, kalah, dan seri untuk tiap pemain.

- **Rumusnya tidak berubah:** rating awal 1000, selisih skor ikut dihitung, dan 20 match pertama bergerak dua kali lebih cepat.
- **Urutannya dibetulkan:** dari match terlama ke terbaru, memakai waktu sesi dibuat, lalu ronde, lalu lapangan.
- **Tamu tetap ikut dihitung** sebagai lawan dan pasangan, tetapi tidak tampil. Kalau match melawan tamu dibuang, hasil akunnya ikut hilang.
- Semua match berskor dihitung, termasuk dari sesi yang belum diselesaikan, seperti sekarang.
- Dihitung saat dibuka, tanpa simpanan sementara.

**Riwayat pemain** di Profile juga membaca tabel ini, bukan semua sesi.

**Ranking club belum pindah.** Ia hanya memuat sesi satu club dan punya aturan divisi sendiri, jadi belum berat.

## Akibatnya di layar

- **Angka rating semua orang akan berubah sekali**, karena urutannya dibetulkan. Posisi juga bisa bergeser.
- **Tamu hilang dari ranking global.** Halaman tamu tetap bisa dibuka dari sesi dan club.

## Hasil percobaan

Dicoba di database sementara di laptop, dengan rancangan ini di atas `schema.sql` yang sekarang:

| Yang diukur | Hasil |
|---|---|
| Ranking dari 50.000 match dan 2.000 pemain | sekitar 0,14 detik |
| Menyimpan skor di sesi berisi 120 match | sekitar 3 milidetik |
| Tes database yang ada | tetap lolos |

Supabase asli bisa lebih lambat. Kalau ranking mulai terasa berat, hasilnya baru perlu disimpan.

## Bekal untuk tahap 3

Merge yang bisa dibatalkan nanti cukup menandai "tamu ini sebenarnya akun X". Ranking lalu membaca tamu itu sebagai akunnya, dan data sesi tidak perlu ditulis ulang. Kolomnya baru ditambahkan di tahap 3.

---

# Pengujian

**Tahap 1**
- Tiap alamat lama membuka halaman yang benar.
- Tidak ada lagi kata League, Tournament, Leaderboard, Standings, atau ELO di teks layar, dicek otomatis.
- Judul Home untuk keempat keadaan, termasuk batas 24 jam dan pergantian hari.
- Browser di 320, 390, dan 1280 piksel, dengan keyboard dan gerak dikurangi.

**Tahap 2**
- Isi tabel cocok setelah skor ditambah, diubah, dihapus, jadwal diacak, pemain diganti, tamu di-merge, dan sesi dihapus.
- `global_ranking()` menghasilkan angka yang sama dengan rumus rating di aplikasi untuk contoh data yang sama.
- Pengguna biasa tidak bisa menulis ke tabel hasil.
- `schema.sql` aman dijalankan ulang, dan satu sesi lama yang datanya rusak tidak menggagalkan pengisian. Sesi itu dilewati dan disebutkan.

# Urutan rilis

1. **Tahap 0** (fitur divisi yang sudah jadi) dirilis lebih dulu.
2. **Tahap 1:** rilis aplikasi. `schema.sql` hanya mengganti kata di pesan error, jadi boleh dijalankan sebelum atau sesudahnya.
3. **Tahap 2:** jalankan `schema.sql` **sebelum** merilis aplikasinya, di database uji coba dulu, lalu prod. Tab aplikasi lama tetap jalan karena tidak ada yang dihapus.

# Keputusan yang saya ambil

1. Alamat halaman ikut memakai istilah baru, dan link lama tetap jalan.
2. **+** langsung membuka pembuatan sesi sampai tahap 4.
3. Sesi berjalan yang tidak disentuh 24 jam tidak menjadi judul Home.
4. Data sesi lama disalin, bukan dipindahkan.
5. Tamu ikut menentukan rating lawannya walaupun tidak tampil.
