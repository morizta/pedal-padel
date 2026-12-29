# Tahap 3: tamu dan merge

Status: disetujui 30 Desember 2026. Arah produk: [PRODUCT.md](../../../PRODUCT.md).
Acuan tampilan: [mockup SICOPA](2026-12-29-sicopa-produk-mockup.html), skenario "Is this you?".

## Tujuan

Orang bisa main dulu sebagai tamu, lalu mendaftar tanpa kehilangan hasilnya. Penggabungan yang salah bisa dibatalkan.

## Yang tidak termasuk

- Notifikasi (tahap 7). Permintaan tampil di Home, tidak dikirim ke HP.
- Menggabungkan dua akun.
- Menebak otomatis bahwa dua nama adalah orang yang sama.
- Membatalkan merge yang dilakukan sebelum tahap ini, karena data tamunya sudah dihapus.

## Masalah sekarang

1. Hanya superadmin yang bisa merge, dan hanya tamu ke akun.
2. Data tamunya dihapus, jadi tidak bisa dibatalkan.
3. Sesi diubah satu per satu dari HP. Kalau koneksi putus, hasilnya terbelah.

## Tiga cara menggabungkan

| Cara | Siapa yang memulai | Siapa yang menyetujui |
|---|---|---|
| **Link "Is this you?"** | Admin club, atau orang yang menambahkan tamu itu | Orang yang membuka link, setelah login |
| **Pilih akun anggota club** | Admin club | Pemilik akun, lewat kartu di Home |
| **Gabung dua tamu** | Admin club | Tidak perlu, tidak ada akun yang berubah |

Superadmin tetap bisa menggabungkan langsung.

**Batas untuk admin club:** kalau tamu itu juga ada di club lain yang tidak ia kelola, ia ditolak. Ini aturan yang sama dengan ganti nama tamu sekarang.

## Alur link

1. Di People, menu tamu mendapat **Invite to claim**. Hasilnya link untuk disalin atau dibagikan.
2. Link membuka halaman yang bisa dilihat tanpa login: nama tamu, club, jumlah match, dan tiga match terakhir. Itu cukup untuk mengenali diri sendiri.
3. Tombolnya **Yes, this is me** dan **Not me**. Yang belum login masuk dulu, lalu kembali ke halaman yang sama.
4. Setelah ditekan: match lamanya masuk ke akunnya, ia menjadi anggota club itu, dan ranking globalnya langsung dihitung ulang.

**Aturan link:** untuk satu tamu, sekali pakai, berlaku 30 hari. Membuat link baru mematikan yang lama. **Not me** hanya menutup halaman; link tetap berlaku untuk orang yang benar.

**Risikonya:** siapa pun yang memegang link bisa mengklaim. Karena itu admin melihat siapa yang mengklaim di People, dan bisa membatalkannya.

## Kapan ditolak

- Tamu dan akun pernah ada di **sesi yang sama**. Berarti dua orang berbeda, dan sesinya disebutkan.
- Matchday sedang berjalan dan tamu serta akun sama-sama sudah punya divisi di club itu. Kalau akunnya belum punya divisi, ia mengambil tempat tamunya dan susunannya tidak berubah, jadi tetap boleh. Bisa dicoba lagi setelah promosi dikonfirmasi.
- Tamunya sudah digabung, atau link sudah dipakai atau kedaluwarsa. Pesannya menyebut yang mana.

## Pembatalan

**Undo** mengembalikan tamu, sesinya, tempatnya di club, dan riwayat naik/turunnya persis seperti sebelum digabung. Kalau sesudah itu akunnya sudah pindah divisi, tamu mendapat tempat yang sekarang. Sesi yang dimainkan sesudahnya tetap milik akun.

- Yang boleh: pemilik akun, orang yang memulai penggabungan, admin club itu, dan superadmin.
- Tidak ada batas waktu.
- Kalau hasilnya sudah digabung lagi ke orang lain, penggabungan yang terakhir harus dibatalkan lebih dulu.
- Keanggotaan club dari klaim ikut dicabut, kecuali ia memang sudah anggota sebelumnya.

## Cara menyimpannya

| Pilihan | Untung | Rugi |
|---|---|---|
| **A. Tukar ID di sesi, dengan catatan untuk membatalkan** (dipilih) | Semua layar dan ranking langsung benar, karena sudah membaca ID | Perlu catatan sesi mana yang berubah |
| B. Hanya menandai "tamu ini sebenarnya akun X" | Sesi tidak disentuh | Ranking, club, divisi, dan Home masing-masing harus menerjemahkan tanda itu. Satu yang terlewat membuat angkanya berbeda |
| C. Seperti sekarang: nama di jadwal ikut ditulis ulang | Nama baru tampil di sesi lama | Tidak bisa dibatalkan dengan aman, dan bentrok kalau ada nama kembar |

**Ini berbeda dari catatan di desain tahap 2**, yang menyebut B. A lebih kecil dan lebih aman: yang berubah di sesi hanya ID pemain. Jadwal, skor, dan nama yang ditulis waktu itu tidak disentuh. Akibatnya, **sesi lama tetap menampilkan nama tamunya**, misalnya "Dika P.", sedangkan ranking dan Profile memakai nama akunnya.

Sudah dicoba di database sementara: 8 sesi berpindah, termasuk 2 di Matchday yang terkunci. Tidak ada jadwal atau skor yang berubah, dan setelah dibatalkan semuanya sama persis.

**Data baru:**
- `player_merges`: dari siapa, ke siapa, sesi dan tempat di club yang berubah, siapa yang melakukan, kapan, dan kapan dibatalkan.
- `guest_claims`: tamu, club, pembuat, kode link atau akun yang dituju, masa berlaku. Kodenya tidak bisa dibaca lewat aplikasi, hanya diperiksa oleh database.
- `players.merged_into`: tamu yang sudah digabung tidak muncul lagi di pilihan pemain. Barisnya tidak dihapus.

Semua penggabungan dan pembatalan terjadi di database dalam satu langkah: berhasil semua atau tidak sama sekali.

## Di layar

- **People, menu tamu:** Invite to claim, "This is a member" (pilih akun), dan "Same person as another guest" (pilih tamu). Sebelum menggabungkan dua tamu, tampil jumlah match keduanya dan nama yang dipertahankan.
- **People, bagian bawah:** daftar **Merged** untuk admin, dengan Undo.
- **Home:** kartu "Is this you?" untuk permintaan yang ditujukan ke akunmu, dengan **Yes, this is me** dan **Not me**. Di sini **Not me** menolak permintaannya.
- **Profile:** "Added from guest Dika P., 3 sessions" dengan Undo.
- **Panel superadmin:** memakai proses baru yang sama. Teks "CANNOT be undone" dihapus.

# Pengujian

- Tiga cara di atas, masing-masing dengan yang berhak dan yang tidak berhak.
- Gabung lalu batalkan: sesi, hasil match, roster, divisi, dan riwayat naik/turun sama persis dengan sebelumnya, juga di Matchday yang terkunci dan sesi yang sudah selesai.
- Penolakan: sesi yang sama, link terpakai, link kedaluwarsa, tamu yang sudah digabung, club lain.
- Dua orang menekan link yang sama bersamaan: hanya satu yang berhasil.
- Kode link tidak bisa dibaca oleh pengguna lain lewat API.
- Browser 320, 390, 1280: dari membuat link, membuka tanpa login, masuk, klaim, sampai Undo.

# Urutan rilis

`schema.sql` dijalankan sebelum aplikasinya dirilis. Tab lama milik superadmin masih menghapus tamu saat merge, jadi muat ulang panel admin setelah rilis.

# Keputusan yang saya ambil

1. Sesi lama tetap menampilkan nama yang ditulis waktu itu.
2. Mengklaim lewat link club otomatis menjadikan orang itu anggota club tersebut, juga untuk club private.
3. Link berlaku 30 hari dan sekali pakai.
4. Permintaan ke akun hanya bisa ditujukan ke anggota club itu, supaya orang asing tidak bisa mengirim permintaan.
5. Hasil sesi lama yang tidak punya ID pemain tidak ikut berpindah, karena namanya tidak ditebak.
