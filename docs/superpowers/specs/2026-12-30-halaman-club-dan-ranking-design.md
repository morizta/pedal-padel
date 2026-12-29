# Tahap 5: halaman Club dan ranking

Status: disetujui 30 Desember 2026. Arah produk: [PRODUCT.md](../../../PRODUCT.md).
Acuan tampilan: [mockup SICOPA](2026-12-29-sicopa-produk-mockup.html), halaman club dan ranking.

## Tujuan

Membuka halaman club langsung menjawab: kapan main lagi, siapa yang di atas, dan bagaimana cara bergabung.

## Yang tidak termasuk

- Tampilan baru gambar berbagi (tahap 6) dan notifikasi (tahap 7).
- Chat, iuran, dan galeri foto club.
- Mengubah aturan promosi dan relegasi.
- Menyembunyikan isi club Private. Seperti sekarang, siapa pun yang punya alamat halamannya bisa melihat sesi dan rankingnya. Private berarti "bergabung hanya lewat undangan".

## Masalah sekarang

1. **Kode undangan club Private terbuka.** Kodenya tampil di kepala halaman untuk semua pengunjung, dan bisa dibaca dari database tanpa login. Siapa pun bisa memakainya untuk menjadi anggota.
2. **Ranking club bisa dipuncaki orang yang baru main sekali.** Di club tanpa divisi, match yang tidak diikuti diisi dengan rata-rata poin orang itu. Contoh: 1 match dengan 21 poin mengalahkan 30 match dengan rata-rata 15 poin (630 lawan 450). Aturan ini adil dalam satu sesi, tetapi tidak untuk ranking berbulan-bulan.
3. Orang luar yang membuka halaman club publik tidak menemukan tombol untuk bergabung.
4. Club berdivisi punya tab Matchday dan Divisions yang isinya berdekatan, sedangkan sesi mendatang ada di tab ketiga.
5. Ranking club dihitung di HP dengan mengunduh semua sesi club, jadi makin lama makin lambat.
6. Ranking hanya "sepanjang waktu". Anggota baru sulit mengejar.

## Halaman club

**Kepala:** foto, nama, jumlah anggota, Public atau Private, tempat biasa main, dan deskripsi.

**Satu tombol utama, sesuai siapa yang melihat:**

| Yang melihat | Tombol |
|---|---|
| Admin | **New session**, membuka pilihan Play now dan Plan a session. Di sebelahnya **Invite** |
| Anggota | Tidak ada tombol utama. Sesi yang bisa diikuti ada tepat di bawahnya |
| Orang luar, club publik | **Ask to join**, lalu berubah menjadi "Request sent" |
| Orang luar, club Private | Tulisan "Ask an admin for an invite link" |
| Belum login, club publik | **Ask to join**, masuk dulu lalu kembali ke halaman ini |

**Tab:**

| Tab | Isi |
|---|---|
| **Sessions** (pertama) | Sesi mendatang, yang sedang main, lalu yang sudah selesai. Kalau Matchday sedang berjalan, ada kartunya di paling atas |
| **Ranking** | Ranking club |
| **Divisions** | Hanya kalau club memakai divisi: Matchday sekarang, daftar divisi, dan promosi terakhir |
| **People** | Seperti sekarang |

Catatan club pindah ke bawah daftar Sessions. Alamat lama `?tab=matchday` membuka Divisions dan `?tab=standings` membuka Ranking.

**Tempat biasa main** diisi di Club settings dan otomatis terisi di Plan a session. Tetap bisa diganti per sesi.

## Undangan

- Admin menekan **Invite** dan membagikan satu link: halaman club untuk club publik, `/join/KODE` untuk club Private.
- `/join/KODE` menampilkan nama, foto, dan jumlah anggota, lalu tombol **Join club**. Yang belum login masuk dulu, lalu kembali ke halaman itu.
- Mengetik kode di Clubs tetap bisa.
- **Kode hanya bisa dilihat admin club**, dan bisa diganti dengan **Reset link**. Link lama langsung tidak berlaku.

## Ranking club

- **Urutan:** jumlah poin, lalu selisih game, lalu jumlah menang. Tanpa pengisian match yang tidak diikuti, jadi sama dengan ranking divisi sekarang.
- **Pilihan waktu:** **This month** dan **All time**. Bulan mengikuti waktu sesi dimulai. Kalau bulan ini belum ada match, All time yang terbuka.
- **Perubahan posisi:** di All time ada tanda naik atau turun dibanding sebelum sesi terakhir.
- **Tamu ikut tampil**, karena mereka bagian dari club. Ranking global tetap hanya untuk akun.
- **Club berdivisi:** satu daftar per divisi, dengan pembagian seperti sekarang.
- **Posisimu** selalu terlihat, juga kalau kamu di urutan bawah.

| Pilihan urutan | Untung | Rugi |
|---|---|---|
| **A. Jumlah poin** (dipilih) | Mudah dimengerti, sama dengan ranking divisi, rajin main dihargai | Yang jarang main sulit naik. This month mengurangi ini |
| B. Seperti sekarang | Tidak ada yang berubah | Yang baru main sekali bisa di puncak |
| C. Persentase menang | Tidak tergantung jumlah main | Butuh batas minimal match, dan orang di bawah batas tidak punya posisi |

## Halaman Ranking dan Home

- **Ranking** mendapat pilihan **Global** dan tiap club yang kamu ikuti.
- **Your clubs di Home** menampilkan posisimu, misalnya "#3 this month".

## Cara menyimpannya

**Ranking club** dihitung fungsi database dari `match_results`, tabel yang sudah dipakai ranking global. HP hanya menerima hasil akhirnya. Pilihan lain adalah mengunduh hasil match lalu menghitung di HP; itu mengulang masalah nomor 5 dan lebih berat lagi untuk Home, yang butuh posisi di beberapa club.

**Kode undangan** pindah ke tabel tersendiri yang hanya bisa dibaca admin club. Kode yang ada tetap berlaku. Kolom lamanya dikosongkan tetapi tidak dihapus, supaya tab aplikasi lama tidak rusak.

**Kolom baru di club:** tempat biasa main.

# Pengujian

- Kode tidak terbaca oleh orang luar, anggota biasa, dan tanpa login. Setelah Reset link, kode lama ditolak.
- Kode lama tetap berlaku setelah `schema.sql` dijalankan, juga kalau dijalankan dua kali.
- Ranking dari database sama dengan rumus klasemen di aplikasi (tanpa pengisian) untuk contoh data yang sama, termasuk tamu, tamu yang sudah digabung, dan divisi.
- Batas bulan, dan perubahan posisi setelah sesi terakhir.
- Browser 320, 390, 1280: undang → buka link tanpa login → masuk → Join club, Ask to join, semua tab, dan alamat tab lama.

# Urutan rilis

`schema.sql` dijalankan sebelum aplikasinya dirilis. Di antara keduanya, aplikasi lama tidak menampilkan kode undangan, tetapi mengetik kode tetap bekerja.

**Sesi sangat lama yang hanya menyimpan nama:** sekarang nama itu dicocokkan dengan anggota club. Ranking baru hanya menghitung pemain yang punya ID. Sebelum rilis, jumlah match yang terdampak diperiksa di kedua database. Kalau ada, cara menanganinya diputuskan dulu.

# Keputusan yang saya ambil

1. Ranking club memakai jumlah poin, jadi posisi di club tanpa divisi bisa berubah.
2. Hanya admin yang bisa mengundang ke club Private. Anggota biasa tidak melihat kodenya.
3. Sessions menjadi tab pertama untuk semua club, termasuk club berdivisi.
4. Isi club Private tetap bisa dilihat orang yang punya alamatnya.
