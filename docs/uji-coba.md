# Uji coba di HP sebelum rilis

Database uji coba: `acjqfppyonojajvwxzbv`. Rilisnya: [rilis.md](rilis.md).

## Sudah (30 Desember 2026)

- [x] `schema.sql` dijalankan; tabel dan fungsi rahasia tertutup dari luar
- [x] Fungsi `push` terpasang
- [x] `/admin` → Turn on phone notifications, dan notifikasi uji sampai di HP (jenis HP-nya belum dicatat)
- [x] Pratinjau link lewat nginx dan Supabase asli, dengan perayap tiruan

## Wajib sebelum rilis

Tes notifikasi HP (jam berubah, club yang memasukkan orang, jenis HP satunya) ditunda 30 Desember 2026. Rilis boleh lebih dulu, asal **Turn on phone notifications** di `/admin` produksi belum ditekan.

Siapkan dua akun: **A** pembuat sesi (boleh di laptop), **B** di HP yang notifikasinya menyala.

- [ ] **Kabar saat jam berubah.** A: **+** → **Plan a session** untuk besok, **Anyone**, **Save and invite**. B: buka sesinya dari tempat notifikasinya dinyalakan (iPhone: ikon Home Screen, lalu Explore), **Join**, tutup aplikasinya. A: **Edit**, ganti jam, **Save**.
  Benar kalau HP B mendapat "… moved to …" dan mengetuknya membuka sesi itu.
- [x] **Skor live.** (dilaporkan sudah dites, 30 Desember 2026) A: **+** → **Play now**, minimal 4 pemain, **Start session**. B: buka alamat sesi yang sama. A: isi satu skor.
  Benar kalau skornya muncul di B dalam 1–2 detik. Kalau baru sekitar 10 detik: nyalakan **Allow public access to channels** di Realtime → Settings.
- [x] **Share dan Save.** (dilaporkan sudah dites, 30 Desember 2026) A: **Mark finished**. B: buka sesi itu di HP, **Share**, tunggu gambarnya, coba **Save** lalu **Share** ke WhatsApp.
  Benar kalau gambarnya utuh: nama, angka, dan logo terlihat. Paling penting di iPhone.
- [ ] **Club yang memasukkan orang.** Jalankan `schema.sql` lagi dulu (kolom baru `opted_in`; tanpa itu halaman club gagal dimuat). A: masukkan akun B langsung ke club, lalu buat sesi terencana di club itu. B: kabarnya ada di lonceng, tetapi HP tidak berbunyi. B: buka club, **Allow**. A: buat sesi lain.
  Benar kalau HP B baru berbunyi untuk sesi yang kedua.
- [ ] **Notifikasi di jenis HP satunya.** Android dan iPhone memakai cara berbeda, jadi keduanya perlu dicoba.

## Boleh menyusul

- [x] **Login Google** di uji coba (30 Desember 2026): masuk ke akun lama dengan email yang sama.
- [ ] **Login Google di produksi:** menunggu akses Supabase produksi. Pakai Client ID dan Secret yang sama, isi **Site URL** `https://sicopa.cloud` serta **Redirect URLs** `https://sicopa.cloud` dan `https://www.sicopa.cloud` ([deployment.md](deployment.md) bagian 1b). Alamat yang tidak terdaftar membuat orang terlempar ke Site URL. **Publish app** di Google baru perlu sebelum dibuka untuk umum.
- [ ] **Lama main**: jalankan `schema.sql` lagi (kolom baru `target_rounds`; tanpa itu semua sesi gagal dimuat), lalu mulai sesi dengan **Time** dan cocokkan jumlah rondenya.
- [ ] **Link sesi di WhatsApp:** judul, jam, dan tempatnya muncul. Gambarnya baru benar setelah rilis.
- [ ] **Pengingat 2 jam:** buat sesi yang mulai 2 jam 5 menit lagi; pengingatnya masuk sekitar 5 menit kemudian. Cek tugasnya di SQL Editor:

  ```sql
  select jobname, schedule, active from cron.job;
  select status, return_message, start_time
  from cron.job_run_details order by start_time desc limit 5;
  ```

  Benar kalau ada `sicopa` dengan `active` = true, dan lima baris terakhir `succeeded`.

## Membuka versi baru di HP

Notifikasi HP butuh `https`, jadi dipakai ngrok (minimal versi 3.31). Alamatnya bisa dibuka siapa pun yang mengetahuinya: pakai akun uji coba, dan matikan setelah selesai. Kalau alamatnya berubah, ikon Home Screen dan notifikasi HP perlu dipasang ulang.

Halaman peringatan ngrok juga menutupi `manifest.webmanifest`. Supaya iPhone mengenali SICOPA sebagai aplikasi, ubah di `apps/web/dist/index.html` (hasil build saja, jangan di sumbernya): `rel="manifest"` menjadi `rel="manifest" crossorigin="use-credentials"`.
