# Langkah rilis ke sicopa.cloud

Urutannya penting: **database dulu, aplikasi sesudahnya**. Aplikasi baru tidak jalan di skema lama. Aplikasi lama masih jalan di skema baru, dengan satu pengecualian di bawah.

| | Database uji coba | Produksi |
|---|---|---|
| Project Supabase | `acjqfppyonojajvwxzbv` | `mifmwoynxhtmungtlpjd` |
| Dipakai oleh | `.env` di laptop | sicopa.cloud |

## A. Uji di database uji coba (catatan dan hasilnya: [uji-coba.md](uji-coba.md))

1. SQL Editor → tempel [`supabase/schema.sql`](../supabase/schema.sql) → **Run**.
2. Realtime → Settings: **Allow public access to channels** menyala.
3. Pasang notifikasi HP: [deployment.md §1c](deployment.md).
4. Coba di HP: buat sesi, Join dari akun lain, isi skor di dua HP, Finish, Share, dan masuk dengan Google.

## B. Produksi

Pilih waktu saat tidak ada yang sedang main.

1. **Cadangan.** Jalankan di SQL Editor produksi:

   ```sql
   create schema cadangan;
   revoke all on schema cadangan from public, anon, authenticated;
   do $$ declare t text; begin
     foreach t in array array['profiles','players','leagues','league_members','league_users','events'] loop
       execute format('create table cadangan.%I as table public.%I', t, t);
     end loop;
   end $$;
   ```

2. **Catat image lama** di server, untuk jalan mundur:

   ```bash
   docker tag $(docker inspect pedalpadel --format '{{.Image}}') pedalpadel-lama
   ```

3. **Siapkan image baru** (belum dijalankan di server). Isi alamat dan kunci publik **produksi**, bukan dari `.env` repo:

   ```bash
   docker buildx build --builder pedalbuilder --platform linux/amd64,linux/arm64 \
     --build-arg VITE_SUPABASE_URL=https://mifmwoynxhtmungtlpjd.supabase.co \
     --build-arg VITE_SUPABASE_ANON_KEY="<kunci publik produksi>" \
     -t akhaza/pedalpadel-client:latest --push .
   docker run --rm akhaza/pedalpadel-client:latest \
     sh -c 'grep -oh "https://[a-z0-9]*\.supabase\.co" /usr/share/nginx/html/assets/*.js /etc/nginx/conf.d/default.conf | sort -u'
   ```

   Hasilnya harus hanya `https://mifmwoynxhtmungtlpjd.supabase.co`.

4. **Database:** jalankan `schema.sql` di SQL Editor produksi sampai "Success".
5. **Aplikasi**, langsung setelah langkah 4:

   ```bash
   docker pull akhaza/pedalpadel-client:latest && docker rm -f pedalpadel
   docker run -d --name pedalpadel -p 8080:80 --restart unless-stopped akhaza/pedalpadel-client:latest
   ```

6. **Minta semua admin memuat ulang tab lama.** Aplikasi lama menghapus daftar anggota club sebelum menulisnya ulang. Skema baru menolak anggota yang bukan tamunya sendiri dan belum bergabung, jadi simpanan dari tab lama bisa mengosongkan daftar itu.
7. Realtime dan notifikasi HP: ulangi A.2 dan A.3 di produksi.
8. Login Google: ikuti catatan produksi di [uji-coba.md](uji-coba.md). Selama belum menyala, tombolnya tampil tetapi gagal.
9. Admin tiap club Private menekan **Reset link** sekali: kode lamanya pernah bisa dibaca umum.

## C. Periksa

- Buka satu sesi lama dan halaman Ranking: isinya sama seperti sebelumnya.
- Kirim link sesi ke WhatsApp: nama, jam, dan tempatnya muncul.
- `/admin` → **Send me a test** sampai di Android dan iPhone.

## Kalau harus mundur

Cukup aplikasinya. Skema baru tidak perlu dibatalkan:

```bash
docker rm -f pedalpadel
docker run -d --name pedalpadel -p 8080:80 --restart unless-stopped pedalpadel-lama
```

Mengembalikan daftar anggota club dari cadangan:

```sql
insert into public.league_members (league_id, player_id)
  select c.league_id, c.player_id from cadangan.league_members c
  join public.leagues l on l.id = c.league_id
  join public.players p on p.id = c.player_id and p.merged_into is null
  on conflict do nothing;
```

Kalau semuanya sudah berjalan baik beberapa minggu: `drop schema cadangan cascade;`

## Sebelum dibuka untuk umum

Per 30 Desember 2026 SICOPA masih dipakai internal, jadi ini belum menahan rilis:

- Pasang email kontak yang benar-benar dibaca di [`/privacy`](../apps/web/src/privacy-screen.tsx) (bagian Contact). `sicopa.cloud` belum punya email.
- Isi Branding di Google Cloud dengan `https://sicopa.cloud/privacy`, lalu **Publish app**.
