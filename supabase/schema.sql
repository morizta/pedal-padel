-- Pedal Padel — skema database Supabase.
-- Jalankan di Supabase: SQL Editor → New query → tempel semua → Run.
-- Aman dijalankan ulang (idempotent-ish) karena pakai "if not exists".

-- ────────────────────────────────────────────────────────────────────
-- 1. Tabel
-- ────────────────────────────────────────────────────────────────────

-- Profil user terdaftar (1:1 dengan auth.users)
create table if not exists public.profiles (
  id          uuid primary key references auth.users on delete cascade,
  name        text,
  created_at  timestamptz not null default now()
);

-- Registry pemain. Guest = user_id null. owner_id = yang membuat.
create table if not exists public.players (
  id            uuid primary key default gen_random_uuid(),
  display_name  text not null,
  user_id       uuid references auth.users on delete set null,
  owner_id      uuid not null references auth.users on delete cascade,
  created_at    timestamptz not null default now()
);

create table if not exists public.leagues (
  id          uuid primary key default gen_random_uuid(),
  name        text not null,
  owner_id    uuid not null references auth.users on delete cascade,
  created_at  timestamptz not null default now()
);

create table if not exists public.league_members (
  league_id   uuid references public.leagues on delete cascade,
  player_id   uuid references public.players on delete cascade,
  primary key (league_id, player_id)
);

create table if not exists public.events (
  id               uuid primary key default gen_random_uuid(),
  league_id        uuid references public.leagues on delete set null,
  owner_id         uuid not null references auth.users on delete cascade,
  name             text not null,
  format           text not null,
  courts           int  not null,
  scoring          jsonb not null,
  randomize_start  boolean not null default true,
  status           text not null default 'live',
  player_ids       uuid[] not null default '{}',   -- peserta (urut)
  teams            jsonb  not null default '[]',
  rounds           jsonb  not null default '[]',
  scores           jsonb  not null default '{}',
  created_at       timestamptz not null default now()
);

-- Snapshot nama peserta (dipakai engine sbg identitas + tampil di history).
alter table public.events
  add column if not exists player_names text[] not null default '{}';

-- Visibilitas turnamen: inherit (ikut liga) | private | public.
alter table public.events
  add column if not exists visibility text not null default 'inherit'
    check (visibility in ('inherit', 'private', 'public'));

-- Deskripsi + jadwal mulai turnamen (start_at null = mulai sekarang).
alter table public.events  add column if not exists description text;
alter table public.events  add column if not exists notes text;       -- catatan (HTML editor)
alter table public.events  add column if not exists photo_url text;    -- foto turnamen (data URL/link)
alter table public.events  add column if not exists start_at timestamptz;
-- Pengaturan leaderboard sesi (diatur saat buat sesi): urutan & aturan tie-break.
alter table public.events  add column if not exists standings_sort text not null default 'points'
  check (standings_sort in ('points','wins'));
alter table public.events  add column if not exists tiebreak text not null default 'unique'
  check (tiebreak in ('unique','allow','skip'));
-- Poin kompensasi (+M): pemain yang main lebih sedikit (kena bye) diberi poin
-- tambahan sebesar rata-rata poin per match-nya. false = klasemen memakai poin
-- mentah saja, pemain yang main lebih sedikit tidak ditambal.
alter table public.events  add column if not exists compensate boolean not null default true;
alter table public.leagues add column if not exists description text;
-- Notes (HTML dari editor) + foto (data URL / link) liga.
alter table public.leagues add column if not exists notes text;
alter table public.leagues add column if not exists photo_url text;

-- Username unik (handle) + avatar untuk profil.
alter table public.profiles add column if not exists username   text;
alter table public.profiles add column if not exists avatar_url text;

-- Gender opsional pemain (untuk format Mix/Mixicano). null = tak ditentukan.
alter table public.players
  add column if not exists gender text check (gender in ('male','female'));
create unique index if not exists profiles_username_lower_key
  on public.profiles (lower(username));

create index if not exists events_league_idx on public.events (league_id);
create index if not exists events_owner_idx  on public.events (owner_id);
create index if not exists players_owner_idx on public.players (owner_id);
-- GIN untuk query "turnamen yang kuikuti" (player_ids overlap self-player-ku).
create index if not exists events_player_ids_idx on public.events using gin (player_ids);

-- Sosial: liga private/public + kode join.
alter table public.leagues
  add column if not exists visibility text not null default 'private'
    check (visibility in ('private', 'public'));
alter table public.leagues
  add column if not exists join_code text;
create unique index if not exists leagues_join_code_key
  on public.leagues (join_code) where join_code is not null;

-- Keanggotaan USER pada liga (beda dari league_members = roster pemain).
--   status: pending (menunggu approval) | member ; role: owner | admin | member
create table if not exists public.league_users (
  league_id  uuid not null references public.leagues on delete cascade,
  user_id    uuid not null references auth.users on delete cascade,
  status     text not null default 'pending' check (status in ('pending','member')),
  role       text not null default 'member'  check (role in ('owner','admin','member')),
  created_at timestamptz not null default now(),
  primary key (league_id, user_id)
);
create index if not exists league_users_user_idx on public.league_users (user_id);

-- ────────────────────────────────────────────────────────────────────
-- 2. Auto-buat profil saat user daftar
-- ────────────────────────────────────────────────────────────────────
-- Pastikan username unik: pakai input apa adanya bila bebas, kalau bentrok
-- tambahkan angka (pengaman terhadap race / backfill akun lama).
create or replace function public.ensure_unique_username(base text)
returns text
language plpgsql
as $$
declare
  clean text := lower(regexp_replace(coalesce(base, 'user'), '[^a-z0-9_]', '', 'g'));
  candidate text;
  n int := 0;
begin
  if clean = '' then clean := 'user'; end if;
  candidate := clean;
  while exists (select 1 from public.profiles where lower(username) = candidate) loop
    n := n + 1;
    candidate := clean || n::text;
  end loop;
  return candidate;
end;
$$;

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer set search_path = public
as $$
declare
  pname text := coalesce(new.raw_user_meta_data->>'name', split_part(new.email, '@', 1));
  uname text := public.ensure_unique_username(
    coalesce(new.raw_user_meta_data->>'username', split_part(new.email, '@', 1))
  );
begin
  insert into public.profiles (id, name, username)
  values (new.id, pname, uname)
  on conflict (id) do nothing;

  -- Tiap user otomatis jadi 1 "self-player" (tertaut akunnya) supaya bisa
  -- ditambahkan ke liga/sesi orang lain & history-nya nyambung.
  insert into public.players (display_name, user_id, owner_id)
  select pname, new.id, new.id
  where not exists (
    select 1 from public.players where user_id = new.id
  );

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute procedure public.handle_new_user();

-- Backfill: buat self-player untuk user yang sudah daftar sebelum perubahan ini.
insert into public.players (display_name, user_id, owner_id)
select coalesce(p.name, 'Pemain'), p.id, p.id
from public.profiles p
where not exists (
  select 1 from public.players pl where pl.user_id = p.id
);

-- Backfill username untuk akun lama yang belum punya (bisa diedit nanti).
update public.profiles
set username = lower(regexp_replace(coalesce(name, 'user'), '[^a-z0-9_]', '', 'g'))
               || substr(id::text, 1, 4)
where username is null;

-- Owner liga otomatis jadi anggota (role owner) tiap liga baru.
create or replace function public.add_league_owner()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.league_users (league_id, user_id, status, role)
  values (new.id, new.owner_id, 'member', 'owner')
  on conflict do nothing;
  return new;
end; $$;
drop trigger if exists on_league_created on public.leagues;
create trigger on_league_created after insert on public.leagues
  for each row execute procedure public.add_league_owner();

-- Backfill: owner liga lama jadi anggota.
insert into public.league_users (league_id, user_id, status, role)
select id, owner_id, 'member', 'owner' from public.leagues
on conflict (league_id, user_id) do nothing;

-- Helper: apakah uid admin/owner sebuah liga (SECURITY DEFINER → tak rekursif RLS).
create or replace function public.is_league_admin(lid uuid, uid uuid)
returns boolean language sql security definer set search_path = public as $$
  select exists (
    select 1 from public.league_users
    where league_id = lid and user_id = uid
      and status = 'member' and role in ('owner','admin')
  );
$$;

-- Apakah turnamen boleh dilihat publik (non-anggota). inherit → ikut liga.
create or replace function public.event_is_public(vis text, lid uuid)
returns boolean language sql security definer set search_path = public as $$
  select case
    when vis = 'public'  then true
    when vis = 'private' then false
    else coalesce(
      (select l.visibility = 'public' from public.leagues l where l.id = lid),
      false)
  end;
$$;

-- ────────────────────────────────────────────────────────────────────
-- 3. Row Level Security
--    Baca: publik (mendukung link share read-only).
--    Tulis: hanya pemilik (owner_id = auth.uid()).
-- ────────────────────────────────────────────────────────────────────
alter table public.profiles       enable row level security;
alter table public.players        enable row level security;
alter table public.leagues        enable row level security;
alter table public.league_members enable row level security;
alter table public.league_users   enable row level security;
alter table public.events         enable row level security;

-- profiles
drop policy if exists profiles_read on public.profiles;
create policy profiles_read on public.profiles for select using (true);
drop policy if exists profiles_self on public.profiles;
create policy profiles_self on public.profiles for update
  using (auth.uid() = id) with check (auth.uid() = id);

-- players
drop policy if exists players_read on public.players;
create policy players_read on public.players for select using (true);
drop policy if exists players_write on public.players;
create policy players_write on public.players for all
  using (auth.uid() = owner_id) with check (auth.uid() = owner_id);

-- leagues
drop policy if exists leagues_read on public.leagues;
create policy leagues_read on public.leagues for select using (true);
drop policy if exists leagues_write on public.leagues;
drop policy if exists leagues_insert on public.leagues;
drop policy if exists leagues_update on public.leagues;
drop policy if exists leagues_delete on public.leagues;
create policy leagues_insert on public.leagues for insert
  with check (auth.uid() = owner_id);
-- Edit pengaturan liga: admin/owner. Hapus liga: owner saja.
create policy leagues_update on public.leagues for update
  using (public.is_league_admin(id, auth.uid()))
  with check (public.is_league_admin(id, auth.uid()));
create policy leagues_delete on public.leagues for delete
  using (auth.uid() = owner_id);

-- league_members (ikut izin owner liga)
drop policy if exists members_read on public.league_members;
create policy members_read on public.league_members for select using (true);
drop policy if exists members_write on public.league_members;
create policy members_write on public.league_members for all
  using (public.is_league_admin(league_id, auth.uid()))
  with check (public.is_league_admin(league_id, auth.uid()));

-- league_users (keanggotaan user; insert sensitif lewat RPC SECURITY DEFINER)
drop policy if exists lu_read on public.league_users;
create policy lu_read on public.league_users for select using (true);
drop policy if exists lu_delete on public.league_users;
create policy lu_delete on public.league_users for delete
  using (user_id = auth.uid() or public.is_league_admin(league_id, auth.uid()));
drop policy if exists lu_admin_update on public.league_users;
create policy lu_admin_update on public.league_users for update
  using (public.is_league_admin(league_id, auth.uid()))
  with check (public.is_league_admin(league_id, auth.uid()));

-- events
--   Baca: publik. "private" hanya membatasi siapa yang boleh BERGABUNG ke liga
--   (lewat kode/undangan), bukan menyembunyikan hasil — jadi semua turnamen
--   (termasuk dari liga private) ikut terhitung di ranking global. Tulis tetap
--   hanya owner (events_write di bawah).
drop policy if exists events_read on public.events;
create policy events_read on public.events for select using (true);
drop policy if exists events_write on public.events;
drop policy if exists events_insert on public.events;
drop policy if exists events_update on public.events;
drop policy if exists events_delete on public.events;
-- Buat turnamen: untuk diri sendiri; jika di dalam liga, harus admin/owner liga.
create policy events_insert on public.events for insert
  with check (
    auth.uid() = owner_id
    and (league_id is null or public.is_league_admin(league_id, auth.uid()))
  );
-- Edit/hapus turnamen: pembuatnya, ATAU admin/owner liga (kelola semua sesi liga).
create policy events_update on public.events for update
  using (
    auth.uid() = owner_id
    or (league_id is not null and public.is_league_admin(league_id, auth.uid()))
  )
  with check (
    auth.uid() = owner_id
    or (league_id is not null and public.is_league_admin(league_id, auth.uid()))
  );
create policy events_delete on public.events for delete
  using (
    auth.uid() = owner_id
    or (league_id is not null and public.is_league_admin(league_id, auth.uid()))
  );

-- ────────────────────────────────────────────────────────────────────
-- 4. RPC sosial (dipanggil client lewat supabase.rpc). Inserts keanggotaan
--    lewat sini supaya user tak bisa menambah diri jadi member/owner.
-- ────────────────────────────────────────────────────────────────────

-- Request gabung liga PUBLIC → status pending (perlu approval).
create or replace function public.request_join(lid uuid)
returns void language plpgsql security definer set search_path = public as $$
declare v text;
begin
  select visibility into v from public.leagues where id = lid;
  if v is null then raise exception 'Club not found.'; end if;
  if v <> 'public' then
    raise exception 'This club is private. Ask for a code or an invite.';
  end if;
  insert into public.league_users (league_id, user_id, status, role)
  values (lid, auth.uid(), 'pending', 'member')
  on conflict (league_id, user_id) do nothing;
end; $$;

-- Gabung liga PRIVATE via kode → langsung member.
create or replace function public.join_with_code(code text)
returns uuid language plpgsql security definer set search_path = public as $$
declare lid uuid;
begin
  select c.league_id into lid from public.club_codes c -- bagian 15
    where c.code = upper(btrim(join_with_code.code));
  if lid is null then raise exception 'That code is not valid.'; end if;
  insert into public.league_users (league_id, user_id, status, role)
  values (lid, auth.uid(), 'member', 'member')
  on conflict (league_id, user_id) do update set status = 'member';
  return lid;
end; $$;

-- Undang user (oleh admin/owner) → langsung member.
create or replace function public.invite_user(lid uuid, uid uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_league_admin(lid, auth.uid()) then
    raise exception 'Only club admins can invite people.';
  end if;
  insert into public.league_users (league_id, user_id, status, role)
  values (lid, uid, 'member', 'member')
  on conflict (league_id, user_id) do update set status = 'member';
end; $$;

grant execute on function public.request_join(uuid)         to authenticated;
grant execute on function public.join_with_code(text)       to authenticated;
grant execute on function public.invite_user(uuid, uuid)    to authenticated;
grant execute on function public.is_league_admin(uuid,uuid) to authenticated;

-- ────────────────────────────────────────────────────────────────────
-- 5. Kolom audit di SEMUA tabel: created_at, created_by, updated_at, updated_by.
--    Diisi otomatis oleh trigger stamp_audit (created_* sekali, updated_* tiap
--    UPDATE). Aman dijalankan ulang (add column if not exists + replace).
-- ────────────────────────────────────────────────────────────────────
do $$
declare t text;
begin
  foreach t in array array[
    'profiles','players','leagues','league_members','events','league_users'
  ] loop
    execute format('alter table public.%I add column if not exists created_at timestamptz not null default now()', t);
    execute format('alter table public.%I add column if not exists created_by uuid references auth.users on delete set null', t);
    execute format('alter table public.%I add column if not exists updated_at timestamptz not null default now()', t);
    execute format('alter table public.%I add column if not exists updated_by uuid references auth.users on delete set null', t);
  end loop;
end $$;

-- Stempel otomatis. created_* hanya saat INSERT (tak bisa diubah lewat UPDATE).
create or replace function public.stamp_audit()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    new.created_at := coalesce(new.created_at, now());
    new.created_by := coalesce(new.created_by, auth.uid());
    new.updated_at := now();
    new.updated_by := coalesce(new.updated_by, auth.uid());
  else -- UPDATE
    -- Sesi terencana dihitung sejak dimulai, supaya urutan rating benar (bagian 14).
    if current_setting('sicopa.plan', true) is distinct from 'on' then
      new.created_at := old.created_at;
    end if;
    new.created_by := old.created_by;
    new.updated_at := now();
    new.updated_by := auth.uid();
  end if;
  return new;
end; $$;

do $$
declare t text;
begin
  foreach t in array array[
    'profiles','players','leagues','league_members','events','league_users'
  ] loop
    execute format('drop trigger if exists stamp_audit on public.%I', t);
    execute format('create trigger stamp_audit before insert or update on public.%I for each row execute procedure public.stamp_audit()', t);
  end loop;
end $$;

-- Backfill created_by untuk baris lama (dari pembuat yang sudah diketahui).
update public.profiles      set created_by = id       where created_by is null;
update public.players       set created_by = owner_id where created_by is null;
update public.leagues       set created_by = owner_id where created_by is null;
update public.events        set created_by = owner_id where created_by is null;
update public.league_users  set created_by = user_id  where created_by is null;
update public.league_members lm set created_by = l.owner_id
  from public.leagues l where l.id = lm.league_id and lm.created_by is null;

-- Ia sendiri yang masuk club ini (membuat, meminta, kode, atau menerima), bukan
-- dimasukkan admin. Hanya club seperti itu yang boleh membunyikan HP-nya (bagian 17).
do $$ begin
  if not exists (select 1 from information_schema.columns where table_schema = 'public'
                 and table_name = 'league_users' and column_name = 'opted_in') then
    alter table public.league_users add column opted_in boolean not null default false;
    update public.league_users set opted_in = true where created_by = user_id;
  end if;
end $$;
-- Dihitung di sini, jadi admin tidak bisa mengisinya untuk orang lain.
create or replace function public.stamp_opt_in()
returns trigger language plpgsql set search_path = public as $$
begin
  new.opted_in := coalesce(new.user_id = auth.uid(), false);
  if tg_op = 'UPDATE' and (new.league_id, new.user_id) = (old.league_id, old.user_id) then
    new.opted_in := new.opted_in or old.opted_in;
  end if;
  return new;
end; $$;
drop trigger if exists stamp_opt_in on public.league_users;
create trigger stamp_opt_in before insert or update on public.league_users
  for each row execute procedure public.stamp_opt_in();

-- Anggota yang dimasukkan admin mengizinkan club ini; stamp_opt_in yang mencatatnya.
create or replace function public.accept_club(lid uuid)
returns void language sql security definer set search_path = public as $$
  update league_users set opted_in = true
    where league_id = lid and user_id = auth.uid() and status = 'member';
$$;
revoke execute on function public.accept_club(uuid) from public, anon;
grant execute on function public.accept_club(uuid) to authenticated;

-- ────────────────────────────────────────────────────────────────────
-- 6. Superadmin platform (moderasi terpusat lewat /admin).
--    Diisi MANUAL di sini (tak ada write-policy → user tak bisa angkat diri).
--    Contoh: insert into public.superadmins (user_id) values ('UUID-USER');
-- ────────────────────────────────────────────────────────────────────
create table if not exists public.superadmins (
  user_id    uuid primary key references auth.users on delete cascade,
  created_at timestamptz not null default now()
);
alter table public.superadmins enable row level security;
-- Baca: user hanya bisa tahu status DIRINYA (untuk UI). Tanpa policy
-- insert/update/delete → tak ada yang bisa menulis kecuali via SQL Editor.
drop policy if exists sa_read_self on public.superadmins;
create policy sa_read_self on public.superadmins for select
  using (user_id = auth.uid());

create or replace function public.is_superadmin(uid uuid)
returns boolean language sql security definer set search_path = public as $$
  select exists (select 1 from public.superadmins where user_id = uid);
$$;
grant execute on function public.is_superadmin(uuid) to authenticated;

-- Policy permissive tambahan: superadmin = akses penuh (moderasi). Karena
-- permissive, di-OR dengan policy lain — tak perlu mengubah policy yang ada.
drop policy if exists sa_all_leagues on public.leagues;
create policy sa_all_leagues on public.leagues for all
  using (public.is_superadmin(auth.uid())) with check (public.is_superadmin(auth.uid()));
drop policy if exists sa_all_events on public.events;
create policy sa_all_events on public.events for all
  using (public.is_superadmin(auth.uid())) with check (public.is_superadmin(auth.uid()));
drop policy if exists sa_all_members on public.league_members;
create policy sa_all_members on public.league_members for all
  using (public.is_superadmin(auth.uid())) with check (public.is_superadmin(auth.uid()));
drop policy if exists sa_all_lu on public.league_users;
create policy sa_all_lu on public.league_users for all
  using (public.is_superadmin(auth.uid())) with check (public.is_superadmin(auth.uid()));
drop policy if exists sa_all_players on public.players;
create policy sa_all_players on public.players for all
  using (public.is_superadmin(auth.uid())) with check (public.is_superadmin(auth.uid()));

-- ────────────────────────────────────────────────────────────────────
-- 7. Storage: foto (avatar/turnamen/liga) sebagai FILE (ganti base64 di DB).
--    Baca publik (share/link); tulis user terautentikasi.
-- ────────────────────────────────────────────────────────────────────
insert into storage.buckets (id, name, public) values
  ('avatars','avatars',true),
  ('event-photos','event-photos',true),
  ('league-photos','league-photos',true)
on conflict (id) do nothing;

drop policy if exists storage_read on storage.objects;
create policy storage_read on storage.objects for select
  using (bucket_id in ('avatars','event-photos','league-photos'));
drop policy if exists storage_write on storage.objects;
create policy storage_write on storage.objects for insert to authenticated
  with check (bucket_id in ('avatars','event-photos','league-photos'));
drop policy if exists storage_update on storage.objects;
create policy storage_update on storage.objects for update to authenticated
  using (bucket_id in ('avatars','event-photos','league-photos'));
drop policy if exists storage_delete on storage.objects;
create policy storage_delete on storage.objects for delete to authenticated
  using (bucket_id in ('avatars','event-photos','league-photos'));

-- ────────────────────────────────────────────────────────────────────
-- 8. Divisi liga + promosi/degradasi.
--    Tiap putaran (stage) setiap divisi memainkan satu event. Setelah semua
--    selesai, admin mengonfirmasi perpindahan lewat RPC confirm_stage; hasil
--    putaran itu lalu terkunci. Liga tanpa divisi tidak terpengaruh.
--    Uji: bash supabase/tests/run.sh
-- ────────────────────────────────────────────────────────────────────
create table if not exists public.league_divisions (
  id          uuid primary key default gen_random_uuid(),
  league_id   uuid not null references public.leagues on delete cascade,
  name        text not null,
  level       int  not null,  -- 1 = teratas; boleh berlubang setelah divisi dihapus
  -- Jumlah pemain yang ditukar dengan divisi tepat di bawahnya (turun = naik).
  swap_down   int  not null default 3 check (swap_down >= 0),
  created_at  timestamptz not null default now(),
  created_by  uuid references auth.users on delete set null,
  updated_at  timestamptz not null default now(),
  updated_by  uuid references auth.users on delete set null
);
drop trigger if exists stamp_audit on public.league_divisions;
create trigger stamp_audit before insert or update on public.league_divisions
  for each row execute procedure public.stamp_audit();

-- Deferrable: dua divisi bisa bertukar level dalam satu perintah (cek di akhir).
alter table public.league_divisions
  drop constraint if exists league_divisions_league_id_level_key;
alter table public.league_divisions
  add constraint league_divisions_league_id_level_key
  unique (league_id, level) deferrable initially immediate;

alter table public.league_members
  add column if not exists division_id uuid references public.league_divisions on delete set null;
alter table public.leagues
  add column if not exists current_stage int not null default 1;
alter table public.events
  add column if not exists division_id uuid references public.league_divisions on delete set null;
alter table public.events add column if not exists stage int;
-- Satu event per divisi per putaran.
create unique index if not exists events_division_stage_key
  on public.events (division_id, stage) where division_id is not null;

alter table public.league_divisions enable row level security;
drop policy if exists divisions_read on public.league_divisions;
create policy divisions_read on public.league_divisions for select using (true);
drop policy if exists divisions_write on public.league_divisions;
create policy divisions_write on public.league_divisions for all
  using (public.is_league_admin(league_id, auth.uid()))
  with check (public.is_league_admin(league_id, auth.uid()));
drop policy if exists sa_all_divisions on public.league_divisions;
create policy sa_all_divisions on public.league_divisions for all
  using (public.is_superadmin(auth.uid())) with check (public.is_superadmin(auth.uid()));

-- Kunci hasil putaran yang sudah dikonfirmasi + validasi event divisi baru.
create or replace function public.guard_stage_event()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  -- Penghapusan berantai (liga/divisi/akun) datang dari trigger FK: loloskan.
  if pg_trigger_depth() > 1 then
    if tg_op = 'DELETE' then return old; end if;
    return new;
  end if;

  if tg_op <> 'INSERT' and exists (
    select 1 from leagues where id = old.league_id and old.stage < current_stage
  ) then
    if tg_op = 'DELETE' then
      raise exception 'This matchday is confirmed; its results are locked.';
    end if;
    if (new.scores, new.status, new.stage, new.division_id, new.league_id,
        new.standings_sort, new.compensate)
       is distinct from
       (old.scores, old.status, old.stage, old.division_id, old.league_id,
        old.standings_sort, old.compensate)
       -- Merge tamu selalu ikut mengganti player_ids; tab lama tidak pernah.
       or (new.player_ids is not distinct from old.player_ids
           and (new.rounds, new.teams, new.player_names)
               is distinct from (old.rounds, old.teams, old.player_names))
    then
      raise exception 'This matchday is confirmed; its results are locked.';
    end if;
    return new;
  end if;

  if tg_op = 'DELETE' then return old; end if;
  if (new.stage is not null or new.division_id is not null)
     and (tg_op = 'INSERT'
          or (new.stage, new.division_id, new.league_id)
             is distinct from (old.stage, old.division_id, old.league_id))
  then
    -- events_update mengizinkan pemilik event; slot divisi khusus admin liga.
    if not (public.is_league_admin(new.league_id, auth.uid())
            or public.is_superadmin(auth.uid())) then
      raise exception 'Only club admins can start a division session.';
    end if;
    -- Sesi divisi (tanpa stage) tidak terikat putaran: bebas jumlah dan waktunya.
    if new.stage is null then
      if not exists (select 1 from league_divisions
                     where id = new.division_id and league_id = new.league_id) then
        raise exception 'This division is not part of the club. Reload and try again.';
      end if;
      return new;
    end if;
    -- "for share" menunggu confirm_stage yang sedang berjalan.
    perform 1 from leagues l
      join league_divisions d on d.league_id = l.id
      where l.id = new.league_id and d.id = new.division_id
        and l.current_stage = new.stage
      for share of l;
    if not found then
      raise exception 'This division is no longer on that matchday. Reload and try again.';
    end if;
  end if;
  return new;
end; $$;
drop trigger if exists guard_stage_event on public.events;
create trigger guard_stage_event before insert or update or delete on public.events
  for each row execute procedure public.guard_stage_event();

-- Bekukan penempatan divisi selama putaran berjalan sudah punya event.
-- Superadmin dikecualikan: merge tamu memindahkan divisi tamu ke akun.
create or replace function public.guard_division_member()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  was uuid := case when tg_op <> 'INSERT' then old.division_id end;
  now_ uuid := case when tg_op <> 'DELETE' then new.division_id end;
  lid uuid := case when tg_op = 'DELETE' then old.league_id else new.league_id end;
begin
  if pg_trigger_depth() = 1 and was is distinct from now_
     and current_setting('sicopa.merge', true) is distinct from 'on' -- lihat bagian 13
     and not public.is_superadmin(auth.uid())
     and exists (
       select 1 from leagues l join events e on e.league_id = l.id
       where l.id = lid and e.division_id is not null and e.stage = l.current_stage)
  then
    raise exception 'This matchday has started, so division players cannot change until promotion is confirmed.';
  end if;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end; $$;
drop trigger if exists guard_division_member on public.league_members;
create trigger guard_division_member before insert or update or delete on public.league_members
  for each row execute procedure public.guard_division_member();

-- Riwayat naik/turun. Nama disalin supaya tetap terbaca setelah divisi atau
-- pemainnya dihapus. Hanya confirm_stage yang mengisi; superadmin boleh
-- mengubah supaya merge tamu memindahkan riwayat ke akunnya.
create table if not exists public.league_moves (
  id                uuid primary key default gen_random_uuid(),
  league_id         uuid not null references public.leagues on delete cascade,
  stage             int  not null,
  player_id         uuid references public.players on delete set null,
  from_division_id  uuid references public.league_divisions on delete set null,
  to_division_id    uuid references public.league_divisions on delete set null,
  direction         text not null check (direction in ('up', 'down')),
  player_name       text not null,
  from_name         text not null,
  to_name           text not null,
  created_at        timestamptz not null default now(),
  created_by        uuid references auth.users on delete set null
);
create index if not exists league_moves_league_idx on public.league_moves (league_id, stage);
alter table public.league_moves enable row level security;
drop policy if exists moves_read on public.league_moves;
create policy moves_read on public.league_moves for select using (true);
drop policy if exists sa_all_moves on public.league_moves;
create policy sa_all_moves on public.league_moves for all
  using (public.is_superadmin(auth.uid())) with check (public.is_superadmin(auth.uid()));

-- Terapkan naik/turun satu putaran secara atomik. moves =
-- [{"player_id": uuid, "to_division_id": uuid}]. Mengembalikan putaran baru.
-- seen = {"<id sesi>": "<updated_at>"} yang dilihat admin saat review.
drop function if exists public.confirm_stage(uuid, int, jsonb);
create or replace function public.confirm_stage(
  lid uuid, expected_stage int, moves jsonb, seen jsonb)
returns int language plpgsql security definer set search_path = public as $$
declare cur int;
begin
  if not (public.is_league_admin(lid, auth.uid()) or public.is_superadmin(auth.uid())) then
    raise exception 'Only club admins can confirm a matchday.';
  end if;

  select current_stage into cur from leagues where id = lid for update;
  if cur is distinct from expected_stage then
    raise exception 'This matchday was already confirmed.';
  end if;
  perform 1 from events where league_id = lid and stage = cur for update;

  if (select count(*) from league_divisions where league_id = lid) < 2 then
    raise exception 'A club needs at least two divisions.';
  end if;
  if exists (
    select 1 from league_divisions d where d.league_id = lid and not exists (
      select 1 from events e
      where e.division_id = d.id and e.stage = cur and e.status = 'finished')
  ) then
    raise exception 'Every division must finish its session first.';
  end if;
  if exists (
    select 1 from events e where e.league_id = lid and e.stage = cur
      and (seen ->> e.id::text)::timestamptz is distinct from e.updated_at
  ) then
    raise exception 'Results changed. Please review again.' using errcode = 'PT409';
  end if;

  if (select count(*) <> count(distinct player_id)
      from jsonb_to_recordset(moves) as m(player_id uuid)) then
    raise exception 'A player cannot move twice in one matchday.';
  end if;

  -- Tiap pemain: anggota divisi asal, ikut event-nya, pindah tepat satu tingkat.
  if exists (
    with divs as (
      select id, row_number() over (order by level) as rn
      from league_divisions where league_id = lid)
    select 1
    from jsonb_to_recordset(moves) as m(player_id uuid, to_division_id uuid)
    left join league_members lm on lm.league_id = lid and lm.player_id = m.player_id
    left join divs f on f.id = lm.division_id
    left join divs t on t.id = m.to_division_id
    left join events e on e.division_id = f.id and e.stage = cur
    where (abs(f.rn - t.rn) = 1 and m.player_id = any(e.player_ids)) is not true
  ) then
    raise exception 'Invalid move: reload and review again.';
  end if;

  -- Di setiap batas: jumlah turun = jumlah naik = swap_down.
  if exists (
    with divs as (
      select id, swap_down, lead(id) over (order by level) as below
      from league_divisions where league_id = lid),
    mv as (
      select lm.division_id as src, m.to_division_id as dst
      from jsonb_to_recordset(moves) as m(player_id uuid, to_division_id uuid)
      join league_members lm on lm.league_id = lid and lm.player_id = m.player_id)
    select 1 from divs d
    where d.below is not null and (
      (select count(*) from mv where src = d.id and dst = d.below) <> d.swap_down
      or (select count(*) from mv where src = d.below and dst = d.id) <> d.swap_down)
  ) then
    raise exception 'The number of players moving up and down must match the club setting.';
  end if;

  insert into league_moves (league_id, stage, player_id, from_division_id, to_division_id,
                            direction, player_name, from_name, to_name, created_by)
    select lid, cur, p.id, f.id, t.id,
           case when t.level < f.level then 'up' else 'down' end,
           p.display_name, f.name, t.name, auth.uid()
    from jsonb_to_recordset(moves) as m(player_id uuid, to_division_id uuid)
    join league_members lm on lm.league_id = lid and lm.player_id = m.player_id
    join players p on p.id = m.player_id
    join league_divisions f on f.id = lm.division_id
    join league_divisions t on t.id = m.to_division_id;

  -- Putaran maju dulu: guard_division_member membekukan putaran yang punya event.
  update leagues set current_stage = cur + 1 where id = lid;
  update league_members lm set division_id = m.to_division_id
    from jsonb_to_recordset(moves) as m(player_id uuid, to_division_id uuid)
    where lm.league_id = lid and lm.player_id = m.player_id;
  return cur + 1;
end; $$;
revoke execute on function public.confirm_stage(uuid, int, jsonb, jsonb) from public, anon;
grant execute on function public.confirm_stage(uuid, int, jsonb, jsonb) to authenticated;

-- ────────────────────────────────────────────────────────────────────
-- 9. Skor & ronde. Skor disimpan per match supaya dua pencatat tidak saling
--    menimpa; rounds_version mencegah skor menempel ke jadwal yang sudah
--    berubah. PT409 = bentrok, aplikasi memuat ulang sesi.
-- ────────────────────────────────────────────────────────────────────
alter table public.events
  add column if not exists rounds_version int not null default 0;
-- Peserta yang sudah diganti (lihat replace_player).
alter table public.events
  add column if not exists inactive_ids uuid[] not null default '{}';

-- Trigger berjalan menurut abjad: nama ini setelah guard_stage_event, supaya
-- putaran yang dikonfirmasi tetap memberi pesan "locked".
create or replace function public.guard_stage_results()
returns trigger language plpgsql set search_path = public as $$
begin
  new.rounds_version := old.rounds_version
    + ((new.rounds, new.inactive_ids)
       is distinct from (old.rounds, old.inactive_ids))::int;
  if old.status = 'finished' and new.status = 'finished'
     and (new.scores, new.rounds, new.teams)
         is distinct from (old.scores, old.rounds, old.teams)
     -- Merge tamu selalu ikut mengganti player_ids.
     and new.player_ids is not distinct from old.player_ids
  then
    raise exception 'This session is finished. Reopen it to change scores.'
      using errcode = 'PT409';
  end if;
  return new;
end; $$;
drop trigger if exists guard_stage_results on public.events;
create trigger guard_stage_results before update on public.events
  for each row execute procedure public.guard_stage_results();

-- Simpan skor yang disentuh dan (opsional) jadwal baru dalam satu transaksi.
-- Security invoker: hak ubah tetap ditentukan RLS events.
create or replace function public.save_session(
  eid uuid, version int, changed jsonb, removed text[],
  new_rounds jsonb default null, new_teams jsonb default null)
returns jsonb language plpgsql set search_path = public as $$
declare
  ev events;
  sc jsonb;
begin
  select * into ev from events where id = eid for update;
  if not found then
    raise exception 'You no longer have access to edit this session.';
  end if;
  if ev.rounds_version is distinct from version then
    raise exception 'The schedule changed on another device.' using errcode = 'PT409';
  end if;

  sc := ev.scores - coalesce(removed, '{}');

  if new_rounds is not null then
    -- Skor milik ronde lama yang tidak ada lagi dalam bentuk identik.
    if exists (
      select 1 from jsonb_array_elements(ev.rounds) o, jsonb_each(sc) s
      where split_part(s.key, '-', 1) = o ->> 'index'
        and not exists (select 1 from jsonb_array_elements(new_rounds) n where n = o)
        and (s.value ->> 'a')::numeric + (s.value ->> 'b')::numeric > 0
    ) then
      raise exception 'A round with scores cannot change.' using errcode = 'PT409';
    end if;
    sc := sc - coalesce((
      select array_agg(s.key) from jsonb_array_elements(ev.rounds) o, jsonb_each(sc) s
      where split_part(s.key, '-', 1) = o ->> 'index'
        and not exists (select 1 from jsonb_array_elements(new_rounds) n where n = o)
    ), '{}');
  end if;

  if exists (
    select 1 from jsonb_object_keys(coalesce(changed, '{}')) k
    where not exists (
      select 1 from jsonb_array_elements(coalesce(new_rounds, ev.rounds)) r,
                    jsonb_array_elements(r -> 'matches') m
      where k = (r ->> 'index') || '-' || (m ->> 'court'))
  ) then
    raise exception 'Unknown match.';
  end if;

  update events set
    scores = sc || coalesce(changed, '{}'),
    rounds = coalesce(new_rounds, rounds),
    teams = coalesce(new_teams, teams)
  where id = eid
  returning * into ev;
  return jsonb_build_object('version', ev.rounds_version, 'scores', ev.scores);
end; $$;
revoke execute on function public.save_session(uuid, int, jsonb, text[], jsonb, jsonb) from public, anon;
grant execute on function public.save_session(uuid, int, jsonb, text[], jsonb, jsonb) to authenticated;

-- ────────────────────────────────────────────────────────────────────
-- 10. Orang di liga. RLS players hanya mengizinkan pembuat tamu, jadi admin
--     lain mengubah tamu lewat RPC. match_rules = aturan Matchday (null = bawaan).
-- ────────────────────────────────────────────────────────────────────
alter table public.leagues add column if not exists match_rules jsonb;

create or replace function public.guard_match_rules()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.match_rules is distinct from old.match_rules and exists (
    select 1 from events
    where league_id = old.id and division_id is not null and stage = old.current_stage)
  then
    raise exception 'Matchday rules cannot change until promotion is confirmed.';
  end if;
  return new;
end; $$;
drop trigger if exists guard_match_rules on public.leagues;
create trigger guard_match_rules before update on public.leagues
  for each row execute procedure public.guard_match_rules();

-- Roster memberi admin hak mengubah tamu, jadi hanya tamu sendiri atau akun yang
-- sudah bergabung yang boleh dimasukkan. Tanpa ini siapa pun bisa mencaplok tamu
-- orang lain ke liganya sendiri. Baris yang sudah ada tetap boleh di-upsert.
create or replace function public.guard_roster_insert()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and not public.is_superadmin(auth.uid())
     and current_setting('sicopa.merge', true) is distinct from 'on'
     and not exists (select 1 from players
                     where id = new.player_id and owner_id = auth.uid())
     and not exists (select 1 from league_members
                     where league_id = new.league_id and player_id = new.player_id)
     and not exists (select 1 from players p join league_users lu on lu.user_id = p.user_id
                     where p.id = new.player_id and lu.league_id = new.league_id
                       and lu.status = 'member')
  then
    raise exception 'You can only add your own guests, or accounts that joined this club.';
  end if;
  return new;
end; $$;
drop trigger if exists guard_roster_insert on public.league_members;
create trigger guard_roster_insert before insert or update of player_id on public.league_members
  for each row execute procedure public.guard_roster_insert();

-- Ganti nama tamu dan/atau gender pemain di liga lid. Null = tidak diubah.
create or replace function public.update_league_player(
  lid uuid, pid uuid, new_name text default null, new_gender text default null)
returns void language plpgsql security definer set search_path = public as $$
declare
  p players;
  me uuid := auth.uid();
  clean text := trim(new_name);
begin
  if not (public.is_league_admin(lid, me) or public.is_superadmin(me)) then
    raise exception 'Only club admins can manage people.';
  end if;
  select * into p from players where id = pid for update;
  if not (p.user_id is null and exists (
            select 1 from league_members where league_id = lid and player_id = pid))
     and not exists (select 1 from league_users
                     where league_id = lid and user_id = p.user_id and status = 'member') then
    raise exception 'This player is not in this club.';
  end if;

  if p.user_id is not null then
    if clean is not null or (new_gender is not null and p.gender is not null) then
      raise exception 'Only the account owner can change this, in Profile.';
    end if;
  elsif p.owner_id <> me and not public.is_superadmin(me) and exists (
    select 1 from league_members m
    where m.player_id = pid and not public.is_league_admin(m.league_id, me))
  then
    raise exception 'This guest also plays in another club you don''t manage. Ask the person who added them to change it.';
  end if;

  if clean = '' then raise exception 'The name cannot be empty.'; end if;
  if clean is not null and exists (
    select 1 from league_members mine
    join players o on o.id <> pid and lower(trim(o.display_name)) = lower(clean)
    where mine.player_id = pid and (
      exists (select 1 from league_members m
              where m.league_id = mine.league_id and m.player_id = o.id)
      or exists (select 1 from league_users lu
                 where lu.league_id = mine.league_id and lu.user_id = o.user_id
                   and lu.status = 'member')))
  then
    raise exception 'The name "%" is already used in this club.', clean;
  end if;

  update players set
    display_name = coalesce(clean, display_name),
    gender = coalesce(new_gender, gender)
  where id = pid;
end; $$;

-- Cabut akses dan tempat di roster sekaligus. Hasil lama tetap ada.
create or replace function public.remove_from_league(lid uuid, pid uuid)
returns void language plpgsql security definer set search_path = public as $$
declare uid uuid;
begin
  if not (public.is_league_admin(lid, auth.uid()) or public.is_superadmin(auth.uid())) then
    raise exception 'Only club admins can manage people.';
  end if;
  select user_id into uid from players where id = pid;
  if exists (select 1 from league_users
             where league_id = lid and user_id = uid and role = 'owner') then
    raise exception 'The club owner cannot be removed.';
  end if;
  if uid = auth.uid() then
    raise exception 'You cannot remove yourself. Leave the club instead.';
  end if;
  delete from league_members where league_id = lid and player_id = pid;
  delete from league_users where league_id = lid and user_id = uid;
end; $$;

revoke execute on function public.update_league_player(uuid, uuid, text, text) from public, anon;
grant execute on function public.update_league_player(uuid, uuid, text, text) to authenticated;
revoke execute on function public.remove_from_league(uuid, uuid) from public, anon;
grant execute on function public.remove_from_league(uuid, uuid) to authenticated;

-- ────────────────────────────────────────────────────────────────────
-- 11. Ganti pemain di tengah sesi. Ronde yang sudah punya skor tidak berubah.
--     Pengganti ke-k di akhir player_ids mengisi tempat inactive_ids ke-k.
--     Security invoker: hak ubah tetap ditentukan RLS events.
-- ────────────────────────────────────────────────────────────────────
create or replace function public.swap_name(names jsonb, old_name text, new_name text)
returns jsonb language sql immutable set search_path = public as $$
  select coalesce(jsonb_agg(case when v = to_jsonb(old_name) then to_jsonb(new_name) else v end
                            order by n), '[]')
  from jsonb_array_elements(names) with ordinality t(v, n)
$$;

create or replace function public.replace_player(
  eid uuid, version int, out_id uuid, in_id uuid)
returns jsonb language plpgsql set search_path = public as $$
declare
  ev events;
  sub players;
  out_name text;
  next_rounds jsonb;
  changed jsonb;
begin
  select * into ev from events where id = eid for update;
  if not found then
    raise exception 'You no longer have access to edit this session.';
  end if;
  if ev.rounds_version is distinct from version then
    raise exception 'The schedule changed on another device.' using errcode = 'PT409';
  end if;
  -- Trigger kunci melewatkan perubahan player_ids (merge tamu): periksa di sini.
  if ev.status = 'finished' then
    raise exception 'This session is finished. Reopen it to replace a player.'
      using errcode = 'PT409';
  end if;
  if ev.format like 'team%' then
    raise exception 'Team formats keep fixed partners, so players can''t be replaced.';
  end if;

  out_name := ev.player_names[array_position(ev.player_ids, out_id)];
  if out_name is null or out_id = any(ev.inactive_ids) then
    raise exception 'This player isn''t playing anymore.';
  end if;
  select * into sub from players where id = in_id;
  if not found then raise exception 'Player not found.'; end if;
  if in_id = any(ev.player_ids) then
    raise exception '% is already in this session.', sub.display_name;
  end if;
  if exists (select 1 from unnest(ev.player_names) n
             where lower(trim(n)) = lower(trim(sub.display_name))) then
    raise exception 'Someone named "%" is already in this session.', sub.display_name;
  end if;
  if ev.format like 'mix%' and sub.gender is distinct from
     (select coalesce(gender, '') from players where id = out_id) then
    raise exception 'The substitute needs the same gender as the player who leaves.';
  end if;

  select
    coalesce(jsonb_agg(case when scored or fresh = r then r else fresh end order by n), '[]'),
    coalesce(jsonb_agg(r -> 'index' order by n) filter (where not scored and fresh <> r), '[]')
  into next_rounds, changed
  from (
    select n, r,
      exists (select 1 from jsonb_each(ev.scores) s
              where split_part(s.key, '-', 1) = r ->> 'index'
                and (s.value ->> 'a')::numeric + (s.value ->> 'b')::numeric > 0) as scored,
      r || jsonb_build_object(
        'resting', swap_name(coalesce(r -> 'resting', '[]'), out_name, sub.display_name),
        'matches', (
          select coalesce(jsonb_agg(m || jsonb_build_object(
              'teamA', swap_name(m -> 'teamA', out_name, sub.display_name),
              'teamB', swap_name(m -> 'teamB', out_name, sub.display_name)) order by k), '[]')
          from jsonb_array_elements(r -> 'matches') with ordinality x(m, k))) as fresh
    from jsonb_array_elements(ev.rounds) with ordinality t(r, n)
  ) q;

  update events set
    rounds = next_rounds,
    player_ids = player_ids || in_id,
    player_names = player_names || sub.display_name,
    inactive_ids = inactive_ids || out_id
  where id = eid;
  return jsonb_build_object('changed', changed);
end; $$;
revoke execute on function public.replace_player(uuid, int, uuid, uuid) from public, anon;
grant execute on function public.replace_player(uuid, int, uuid, uuid) to authenticated;

-- ────────────────────────────────────────────────────────────────────
-- 12. Hasil match dengan ID pemain. Salinan dari events (sumbernya tetap sesi),
--     jadi boleh diisi ulang kapan saja: jalankan berkas ini lagi.
--     Kolom pemain null = tidak dikenal atau sudah dihapus.
-- ────────────────────────────────────────────────────────────────────
create table if not exists public.match_results (
  event_id  uuid not null references public.events on delete cascade,
  round     int not null,
  court     int not null,
  a1        uuid references public.players on delete set null,
  a2        uuid references public.players on delete set null,
  b1        uuid references public.players on delete set null,
  b2        uuid references public.players on delete set null,
  score_a   numeric not null,
  score_b   numeric not null,
  primary key (event_id, round, court)
);
create index if not exists match_results_a1_idx on public.match_results (a1);
create index if not exists match_results_a2_idx on public.match_results (a2);
create index if not exists match_results_b1_idx on public.match_results (b1);
create index if not exists match_results_b2_idx on public.match_results (b2);

alter table public.match_results enable row level security;
drop policy if exists match_results_read on public.match_results;
create policy match_results_read on public.match_results for select using (true);
revoke insert, update, delete, truncate on public.match_results from anon, authenticated;

create or replace function public.sync_match_results(ev public.events)
returns void language sql security definer set search_path = public as $$
  delete from match_results where event_id = ev.id;
  with ids as ( -- nama kembar: yang pertama menang, seperti di aplikasi
    select distinct on (n.name) n.name, p.id
    from unnest(ev.player_names) with ordinality n(name, i)
    join players p on p.id = ev.player_ids[n.i]
    order by n.name, n.i)
  insert into match_results (event_id, round, court, a1, a2, b1, b2, score_a, score_b)
  select ev.id, (r ->> 'index')::int, (m ->> 'court')::int,
         (select id from ids where name = m -> 'teamA' ->> 0),
         (select id from ids where name = m -> 'teamA' ->> 1),
         (select id from ids where name = m -> 'teamB' ->> 0),
         (select id from ids where name = m -> 'teamB' ->> 1),
         (s ->> 'a')::numeric, (s ->> 'b')::numeric
  from jsonb_array_elements(ev.rounds) r
  cross join jsonb_array_elements(r -> 'matches') m
  cross join lateral (select ev.scores -> ((r ->> 'index') || '-' || (m ->> 'court')) as s) x
  where (s ->> 'a')::numeric + (s ->> 'b')::numeric > 0
    -- Siapa pun bisa mengirim skor sesinya sendiri lewat API: satu angka mustahil
    -- (NaN, 1e400) tidak boleh menggagalkan ranking semua orang.
    and (s ->> 'a')::numeric between 0 and 1000 and (s ->> 'b')::numeric between 0 and 1000
  on conflict do nothing;
$$;
revoke execute on function public.sync_match_results(public.events) from public, anon, authenticated;

create or replace function public.events_to_results()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  perform sync_match_results(new);
  return null;
end; $$;
drop trigger if exists events_to_results on public.events;
create trigger events_to_results
  after insert or update of rounds, scores, player_ids, player_names on public.events
  for each row execute procedure public.events_to_results();

-- Sesi yang sudah ada. Yang datanya rusak dilewati, tidak menggagalkan berkas ini.
do $$
declare ev events;
begin
  for ev in select * from events loop
    begin
      perform sync_match_results(ev);
    exception when others then
      raise warning 'Sesi "%" (%) dilewati: %', ev.name, ev.id, sqlerrm;
    end;
  end loop;
end $$;

-- Ranking global: rating dihitung dari match pertama ke terakhir, saat dibaca.
-- Rumusnya sama dengan packages/engine/src/elo.ts (diuji dengan contoh yang sama).
-- Tamu ikut dihitung sebagai lawan dan pasangan, tetapi tidak tampil.
create or replace function public.global_ranking()
returns table (rank int, total int, player_id uuid, name text, rating float8,
               matches int, wins int, losses int, ties int)
language plpgsql stable set search_path = public as $$
declare
  -- Satu nomor per pemain, dipakai di semua array.
  ids uuid[];
  rt float8[];
  n int[];
  w int[];
  l int[];
  t int[];
  m record;
  p int;
  gain float8; -- hasil dikurangi perkiraan, dari sisi tim A
begin
  select array_agg(q.id) into ids from (
    select a1 as id from match_results union select a2 from match_results
    union select b1 from match_results union select b2 from match_results) q
  where q.id is not null;
  if ids is null then return; end if;
  n := array_fill(0, array[cardinality(ids)]);
  rt := array_fill(1000::float8, array[cardinality(ids)]);
  w := n; l := n; t := n;

  for m in
    with k as materialized (select u.id, u.i::int as i from unnest(ids) with ordinality u(id, i))
    select ka1.i as a1, ka2.i as a2, kb1.i as b1, kb2.i as b2,
           r.score_a::float8 as sa, r.score_b::float8 as sb
    from match_results r
    join events e on e.id = r.event_id
    left join k ka1 on ka1.id = r.a1
    left join k ka2 on ka2.id = r.a2
    left join k kb1 on kb1.id = r.b1
    left join k kb2 on kb2.id = r.b2
    order by e.created_at, e.id, r.round, r.court
  loop
    gain := m.sa / (m.sa + m.sb) - 1 / (1 + power(10,
      ((coalesce(rt[m.b1], 1000) + coalesce(rt[m.b2], 1000))
       - (coalesce(rt[m.a1], 1000) + coalesce(rt[m.a2], 1000))) / 2 / 400));
    foreach p in array array[m.a1, m.a2] loop
      continue when p is null;
      rt[p] := rt[p] + case when n[p] < 20 then 40 else 20 end * gain;
      n[p] := n[p] + 1;
      if m.sa > m.sb then w[p] := w[p] + 1;
      elsif m.sa < m.sb then l[p] := l[p] + 1;
      else t[p] := t[p] + 1; end if;
    end loop;
    foreach p in array array[m.b1, m.b2] loop
      continue when p is null;
      rt[p] := rt[p] - case when n[p] < 20 then 40 else 20 end * gain;
      n[p] := n[p] + 1;
      if m.sb > m.sa then w[p] := w[p] + 1;
      elsif m.sb < m.sa then l[p] := l[p] + 1;
      else t[p] := t[p] + 1; end if;
    end loop;
  end loop;

  return query
    select (row_number() over (order by u.r desc, pl.display_name, pl.id))::int,
           (count(*) over ())::int, pl.id, pl.display_name, u.r, u.nn, u.ww, u.ll, u.tt
    from unnest(ids, rt, n, w, l, t) u(id, r, nn, ww, ll, tt)
    join players pl on pl.id = u.id and pl.user_id is not null
    order by 1;
end; $$;

-- ────────────────────────────────────────────────────────────────────
-- 13. Merge pemain. Hanya ID yang ditukar; jadwal, skor, dan nama di sesi tetap.
--     Yang berubah dicatat di player_merges supaya bisa dibatalkan. Tanda
--     sicopa.merge menyala selama satu merge/undo: trigger roster melewatkannya.
-- ────────────────────────────────────────────────────────────────────
alter table public.events
  add column if not exists wait_ids uuid[] not null default '{}'; -- antrean sesi terencana (bagian 14)
alter table public.players
  add column if not exists merged_into uuid references public.players on delete set null;
create index if not exists players_merged_into_idx on public.players (merged_into);

create table if not exists public.player_merges (
  id           uuid primary key default gen_random_uuid(),
  from_player  uuid references public.players on delete set null,
  to_player    uuid references public.players on delete set null,
  league_id    uuid references public.leagues on delete set null,
  event_ids    uuid[] not null,
  -- [{league, division, how}]; how: moved = tempat tamu dipakai tujuan,
  -- filled = divisi kosong tujuan diisi, kept = tujuan tetap di tempatnya.
  roster       jsonb not null,
  move_ids     uuid[] not null,
  joined       boolean not null, -- tujuan menjadi anggota club karena klaim ini
  was_pending  boolean not null default false, -- sebelumnya menunggu persetujuan
  started_by   uuid references auth.users on delete set null,
  merged_by    uuid references auth.users on delete set null,
  merged_at    timestamptz not null default clock_timestamp(), -- urutan, juga dalam satu transaksi
  undone_at    timestamptz,
  undone_by    uuid references auth.users on delete set null
);
create index if not exists player_merges_from_idx on public.player_merges (from_player);
create index if not exists player_merges_to_idx on public.player_merges (to_player);
create index if not exists player_merges_league_idx on public.player_merges (league_id);
alter table public.player_merges enable row level security;
drop policy if exists merges_read on public.player_merges;
create policy merges_read on public.player_merges for select using (true);
revoke insert, update, delete, truncate on public.player_merges from anon, authenticated;

-- merged_into hanya diisi oleh fungsi merge, dan tamu yang sudah digabung tidak
-- bisa dihapus (undo membutuhkannya). Hapus akun/FK datang dari trigger: lolos.
-- Menautkan pemain ke akun orang lain butuh persetujuan pemiliknya (klaim).
create or replace function public.guard_merged_row()
returns trigger language plpgsql security definer set search_path = public as $$
declare child text;
begin
  if pg_trigger_depth() = 1 and current_setting('sicopa.merge', true) is distinct from 'on' then
    if tg_op = 'DELETE' then
      if old.merged_into is not null then
        raise exception 'This guest was merged. Undo the merge first.';
      end if;
      select display_name into child from players where merged_into = old.id limit 1;
      if found then
        raise exception 'Undo the merge of "%" first, or their results are lost.', child;
      end if;
    elsif new.merged_into is distinct from (case when tg_op = 'UPDATE' then old.merged_into end)
       or (new.merged_into is not null and new.user_id is not null) then
      raise exception 'A merged guest cannot be changed directly.';
    elsif new.user_id is not null and auth.uid() is not null and new.user_id <> auth.uid()
      and new.user_id is distinct from (case when tg_op = 'UPDATE' then old.user_id end)
      and not is_superadmin(auth.uid()) then
      raise exception 'Linking a player to someone else''s account needs their approval.';
    end if;
  end if;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end; $$;
drop trigger if exists guard_merged_row on public.players;
create trigger guard_merged_row before insert or update or delete on public.players
  for each row execute procedure public.guard_merged_row();

-- Tab lama masih bisa menawarkan tamu yang sudah digabung. "for key share"
-- menunggu merge yang sedang berjalan, jadi tidak ada sesi yang terselip.
create or replace function public.reject_merged(ids uuid[])
returns void language plpgsql security definer set search_path = public as $$
declare gone record;
begin
  perform 1 from players where id = any(ids) order by id for key share;
  select p.display_name as was, t.display_name as now_ into gone
    from players p join players t on t.id = p.merged_into
    where p.id = any(ids) limit 1;
  if found then
    raise exception '"%" is now "%". Reload and choose again.', gone.was, gone.now_;
  end if;
end; $$;

create or replace function public.guard_merged_event()
returns trigger language plpgsql set search_path = public as $$
begin
  if tg_op = 'INSERT' or (new.player_ids, new.wait_ids) is distinct from (old.player_ids, old.wait_ids) then
    perform reject_merged(new.player_ids || new.wait_ids);
  end if;
  return new;
end; $$;
drop trigger if exists guard_merged_event on public.events;
create trigger guard_merged_event before insert or update of player_ids, wait_ids on public.events
  for each row execute procedure public.guard_merged_event();

create or replace function public.guard_merged_member()
returns trigger language plpgsql set search_path = public as $$
begin
  perform reject_merged(array[new.player_id]);
  return new;
end; $$;
drop trigger if exists guard_merged_member on public.league_members;
create trigger guard_merged_member before insert or update of player_id on public.league_members
  for each row execute procedure public.guard_merged_member();

create or replace function public.matchday_running(lid uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from leagues l join events e on e.league_id = l.id
                 where l.id = lid and e.division_id is not null and e.stage = l.current_stage);
$$;

-- Gagal dengan alasannya kalau dua orang ini tidak boleh digabung.
create or replace function public.check_merge(from_id uuid, to_id uuid)
returns void language plpgsql stable security definer set search_path = public as $$
declare
  a players;
  b players;
  shared text;
begin
  select * into a from players where id = from_id;
  select * into b from players where id = to_id;
  if a.id is null or b.id is null then raise exception 'Player not found.'; end if;
  if from_id = to_id then raise exception 'Choose two different people.'; end if;
  if a.merged_into is not null then
    raise exception '"%" was already merged.', a.display_name;
  end if;
  if b.merged_into is not null then
    raise exception '"%" was already merged.', b.display_name;
  end if;
  if a.user_id is not null then
    raise exception 'Only a guest can be merged, not an account.';
  end if;
  select name into shared from events
    where status = 'planned' and from_id = any(player_ids || wait_ids) and to_id = any(player_ids || wait_ids)
    limit 1;
  if found then
    raise exception '"%" and "%" are both in "%". Take one of them out of that session first.',
      a.display_name, b.display_name, shared;
  end if;
  select name into shared from events
    where status <> 'cancelled' and player_ids @> array[from_id, to_id] limit 1;
  if found then
    raise exception '"%" and "%" both played in "%", so they are two different people.',
      a.display_name, b.display_name, shared;
  end if;
end; $$;

create or replace function public.do_merge(
  from_id uuid, to_id uuid, lid uuid, starter uuid, joined boolean)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  mid uuid;
  seat record;
  theirs league_members;
  evs uuid[];
  mvs uuid[];
  places jsonb := '[]';
  how text;
begin
  -- Urutan kunci sama dengan simpan skor dan confirm_stage: club, sesi, pemain.
  perform 1 from leagues where id in (
    select league_id from league_members where player_id = from_id) order by id for share;
  perform 1 from events where (player_ids @> array[from_id] or wait_ids @> array[from_id]) and status <> 'cancelled'
    order by id for update;
  select coalesce(array_agg(id), '{}') into evs from events
    where (player_ids @> array[from_id] or wait_ids @> array[from_id]) and status <> 'cancelled';
  perform 1 from players where id in (from_id, to_id) order by id for update;
  -- Sesi yang dibuat selama menunggu belum terkunci: ulangi daripada saling mengunci.
  if exists (select 1 from events where (player_ids @> array[from_id] or wait_ids @> array[from_id]) and status <> 'cancelled'
             and id <> all(evs)) then
    raise exception 'Someone else is changing this guest''s sessions. Try again.';
  end if;
  perform check_merge(from_id, to_id);
  perform set_config('sicopa.merge', 'on', true);

  update events set
    player_ids = array_replace(player_ids, from_id, to_id),
    inactive_ids = array_replace(inactive_ids, from_id, to_id),
    wait_ids = array_replace(wait_ids, from_id, to_id)
  where id = any(evs);

  for seat in select league_id, division_id from league_members where player_id = from_id loop
    select * into theirs from league_members
      where league_id = seat.league_id and player_id = to_id;
    if not found then
      how := 'moved';
      update league_members set player_id = to_id
        where league_id = seat.league_id and player_id = from_id;
    else
      if theirs.division_id is not null and seat.division_id is not null
         and matchday_running(seat.league_id) then
        raise exception 'This matchday has started and both are in a division. Try again after promotion is confirmed.';
      end if;
      how := case when theirs.division_id is null and seat.division_id is not null
                  then 'filled' else 'kept' end;
      delete from league_members where league_id = seat.league_id and player_id = from_id;
      if how = 'filled' then
        update league_members set division_id = seat.division_id
          where league_id = seat.league_id and player_id = to_id;
      end if;
    end if;
    places := places || jsonb_build_object(
      'league', seat.league_id, 'division', seat.division_id, 'how', how);
  end loop;

  with u as (update league_moves set player_id = to_id where player_id = from_id returning id)
  select coalesce(array_agg(id), '{}') into mvs from u;

  update players set merged_into = to_id where id = from_id;
  insert into player_merges (from_player, to_player, league_id, event_ids, roster, move_ids,
                             joined, started_by, merged_by)
    values (from_id, to_id, lid, evs, places, mvs, joined, starter, auth.uid())
    returning id into mid;
  perform set_config('sicopa.merge', '', true);
  return mid;
end; $$;

create or replace function public.undo_merge(mid uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  m player_merges;
  a players;
  b players;
  seat record;
  spot uuid; -- divisi yang diterima tamu
  later text;
begin
  select * into m from player_merges where id = mid for update;
  if not found then raise exception 'Merge not found.'; end if;
  perform 1 from leagues where id in (
    select (x ->> 'league')::uuid from jsonb_array_elements(m.roster) x) order by id for share;
  perform 1 from events where id = any(m.event_ids) order by id for update;
  perform 1 from players where id in (m.from_player, m.to_player) order by id for update;
  select * into a from players where id = m.from_player;
  select * into b from players where id = m.to_player;
  if (b.user_id = me or m.started_by = me or is_league_admin(m.league_id, me)
      or is_superadmin(me)
      or exists (select 1 from jsonb_array_elements(m.roster) x
                 where is_league_admin((x ->> 'league')::uuid, me))) is not true then
    raise exception 'You can''t undo this merge.';
  end if;
  if m.undone_at is not null then raise exception 'This merge was already undone.'; end if;
  if a.id is null or b.id is null then
    raise exception 'One of these players was deleted, so this can''t be undone.';
  end if;
  if b.merged_into is not null then
    raise exception 'Undo the merge into "%" first.',
      (select display_name from players where id = b.merged_into);
  end if;
  -- Dua tamu ke satu akun di club yang sama berbagi satu tempat di roster:
  -- yang terakhir dibatalkan dulu, supaya tempatnya kembali ke orang yang benar.
  select p.display_name into later from player_merges o join players p on p.id = o.from_player
    where o.to_player = b.id and o.undone_at is null and o.merged_at > m.merged_at
      and exists (
        select 1 from (select o.league_id as l union
                       select (x ->> 'league')::uuid from jsonb_array_elements(o.roster) x) theirs
        join (select m.league_id as l union
              select (x ->> 'league')::uuid from jsonb_array_elements(m.roster) x) ours using (l))
    order by o.merged_at desc limit 1;
  if found then raise exception 'Undo the merge of "%" first.', later; end if;
  perform set_config('sicopa.merge', 'on', true);
  update players set merged_into = null where id = a.id;

  update events set
    player_ids = array_replace(player_ids, b.id, a.id),
    inactive_ids = array_replace(inactive_ids, b.id, a.id),
    wait_ids = array_replace(wait_ids, b.id, a.id)
  where id = any(m.event_ids) and b.id = any(player_ids || wait_ids);

  for seat in
    select x.league, d.id as division, x.how
    from jsonb_to_recordset(m.roster) x(league uuid, division uuid, how text)
    join leagues l on l.id = x.league
    left join league_divisions d on d.id = x.division
  loop
    -- Matchday berjalan: susunan divisi harus tetap sama dengan peserta sesinya.
    if matchday_running(seat.league) and (
      (seat.how = 'kept' and seat.division is not null)
      or (seat.how <> 'kept' and exists (
        select 1 from events e join leagues l on l.id = e.league_id
        where l.id = seat.league and e.division_id is not null and e.stage = l.current_stage
          and b.id = any(e.player_ids))))
    then
      raise exception 'This matchday has started. Undo this after promotion is confirmed.';
    end if;
    spot := seat.division;
    if seat.how <> 'kept' then
      -- Tempatnya mungkin sudah pindah divisi; kosong kalau tujuan sudah keluar.
      select division_id into spot from league_members
        where league_id = seat.league and player_id = b.id;
      if seat.how = 'moved' then
        delete from league_members where league_id = seat.league and player_id = b.id;
      else
        update league_members set division_id = null
          where league_id = seat.league and player_id = b.id;
      end if;
    end if;
    insert into league_members (league_id, player_id, division_id)
      values (seat.league, a.id, spot);
  end loop;

  -- Juga promosi sesudah merge dari Matchday yang kembali ke tamunya.
  update league_moves v set player_id = a.id
    where v.player_id = b.id and (v.id = any(m.move_ids) or (v.created_at > m.merged_at and exists (
      select 1 from events e where e.id = any(m.event_ids)
        and e.league_id = v.league_id and e.stage = v.stage)));
  if m.joined and m.was_pending then
    update league_users set status = 'pending'
      where league_id = m.league_id and user_id = b.user_id and role = 'member';
  elsif m.joined then
    delete from league_users
      where league_id = m.league_id and user_id = b.user_id and role = 'member';
  end if;
  update player_merges set undone_at = now(), undone_by = me where id = mid;
  perform set_config('sicopa.merge', '', true);
end; $$;

create or replace function public.admin_merge(from_id uuid, to_id uuid)
returns uuid language plpgsql security definer set search_path = public as $$
begin
  if not is_superadmin(auth.uid()) then raise exception 'Only superadmins can do this.'; end if;
  return do_merge(from_id, to_id, null, auth.uid(), false);
end; $$;

-- Supabase memberi hak panggil ke semua orang untuk fungsi baru: cabut satu per satu.
revoke execute on function public.do_merge(uuid, uuid, uuid, uuid, boolean) from public, anon, authenticated;
revoke execute on function public.check_merge(uuid, uuid) from public, anon, authenticated;
revoke execute on function public.undo_merge(uuid) from public, anon;
grant execute on function public.undo_merge(uuid) to authenticated;
revoke execute on function public.admin_merge(uuid, uuid) from public, anon;
grant execute on function public.admin_merge(uuid, uuid) to authenticated;

-- Klaim tamu: lewat link (code) atau permintaan ke satu akun (for_user).
-- Tabelnya tidak bisa dibaca lewat API; semua lewat fungsi di bawah.
create table if not exists public.guest_claims (
  id          uuid primary key default gen_random_uuid(),
  code        text unique,
  player_id   uuid not null references public.players on delete cascade,
  league_id   uuid references public.leagues on delete cascade,
  for_user    uuid references auth.users on delete cascade,
  created_by  uuid references auth.users on delete cascade,
  created_at  timestamptz not null default now(),
  expires_at  timestamptz not null default now() + interval '30 days',
  closed_at   timestamptz,
  merge_id    uuid references public.player_merges on delete set null
);
create index if not exists guest_claims_player_idx on public.guest_claims (player_id);
create index if not exists guest_claims_user_idx on public.guest_claims (for_user);
alter table public.guest_claims enable row level security;
revoke all on public.guest_claims from anon, authenticated;

-- Siapa yang boleh mengurus tamu ini: admin club-nya (kalau tamu itu tidak juga
-- ada di club lain yang tidak ia kelola), atau penambahnya. Penambah yang bukan
-- admin memakai lid null, supaya linknya tidak memasukkan orang ke club private.
create or replace function public.check_guest(lid uuid, pid uuid)
returns void language plpgsql stable security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  p players;
begin
  select * into p from players where id = pid;
  if (p.user_id is null and p.id is not null and (
       (lid is null and (p.owner_id = me or is_superadmin(me)))
       or ((is_league_admin(lid, me) or is_superadmin(me)) and exists (
         select 1 from league_members where league_id = lid and player_id = pid)))) is not true
  then
    raise exception 'You can''t manage this guest.';
  end if;
  if p.merged_into is not null then
    raise exception '"%" was already merged.', p.display_name;
  end if;
  if p.owner_id <> me and not is_superadmin(me) and exists (
    select 1 from league_members m
    where m.player_id = pid and not is_league_admin(m.league_id, me))
  then
    raise exception 'This guest also plays in another club you don''t manage. Ask the person who added them.';
  end if;
end; $$;

-- Pemain milik akun ini. Dibuat kalau belum ada.
create or replace function public.self_player(uid uuid)
returns uuid language plpgsql security definer set search_path = public as $$
declare pid uuid;
begin
  if uid is null then raise exception 'Sign in first.'; end if;
  select id into pid from players where user_id = uid
    order by (owner_id = uid) desc, created_at, id limit 1;
  if pid is null then
    perform set_config('sicopa.merge', 'on', true);
    insert into players (display_name, user_id, owner_id)
      values (coalesce((select name from profiles where id = uid), 'Player'), uid, uid)
      returning id into pid;
    perform set_config('sicopa.merge', '', true);
  end if;
  return pid;
end; $$;

create or replace function public.create_claim(lid uuid, pid uuid, for_user uuid default null)
returns text language plpgsql security definer set search_path = public as $$
#variable_conflict use_column
declare
  target uuid := create_claim.for_user;
  key text;
begin
  perform check_guest(lid, pid);
  if target is not null then
    if not exists (select 1 from league_users
                   where league_id = lid and user_id = target and status = 'member') then
      raise exception 'This account isn''t a member of the club.';
    end if;
    perform check_merge(pid, self_player(target));
  end if;
  -- Satu link dan satu permintaan yang berlaku per tamu.
  update guest_claims set closed_at = now()
    where player_id = pid and closed_at is null and (for_user is null) = (target is null);
  if target is null then key := replace(gen_random_uuid()::text, '-', ''); end if;
  insert into guest_claims (code, player_id, league_id, for_user, created_by)
    values (key, pid, lid, target, auth.uid());
  return key;
end; $$;

-- Gagal dengan alasannya kalau klaim ini tidak berlaku lagi.
create or replace function public.check_claim(c public.guest_claims)
returns void language plpgsql stable security definer set search_path = public as $$
begin
  if c.id is null then raise exception 'This link is not valid. Check that you copied all of it.'; end if;
  if c.merge_id is not null then raise exception 'This link was already used.'; end if;
  if c.closed_at is not null then
    raise exception '%', case when c.for_user is null
      then 'There is a newer link for this guest. Ask for the latest one.'
      else 'This request was already answered.' end;
  end if;
  if (is_superadmin(c.created_by) or case when c.league_id is null
        then (select owner_id from players where id = c.player_id) = c.created_by
        else is_league_admin(c.league_id, c.created_by) end) is not true then
    raise exception 'The person who sent this can no longer invite people. Ask for a new one.';
  end if;
  if c.expires_at <= now() then raise exception 'This link has expired. Ask for a new one.'; end if;
  if exists (select 1 from players where id = c.player_id and merged_into is not null) then
    raise exception 'This guest was already added to someone''s account.';
  end if;
  if c.league_id is not null and not exists (
    select 1 from league_members where league_id = c.league_id and player_id = c.player_id) then
    raise exception 'This guest is no longer in the club.';
  end if;
end; $$;

create or replace function public.claim_info(code text)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare c guest_claims;
begin
  select * into c from guest_claims g where g.code = claim_info.code;
  perform check_claim(c);
  return jsonb_build_object(
    'name', (select display_name from players where id = c.player_id),
    'club', (select name from leagues where id = c.league_id),
    'matches', (select count(*) from match_results where c.player_id in (a1, a2, b1, b2)),
    'recent', (
      select coalesce(jsonb_agg(jsonb_build_object(
          'session', q.name, 'date', q.at,
          'partner', (select display_name from players where id = q.mate),
          'opponents', (select jsonb_agg(display_name order by n)
                        from unnest(q.foes) with ordinality f(id, n) join players using (id)),
          'for', q.sf, 'against', q.sa) order by q.created_at desc, q.event_id, q.round desc, q.court), '[]')
      from (
        select e.name, coalesce(e.start_at, e.created_at) as at, e.created_at, r.event_id, r.round, r.court,
          case c.player_id when a1 then a2 when a2 then a1 when b1 then b2 else b1 end as mate,
          case when c.player_id in (a1, a2) then array[b1, b2] else array[a1, a2] end as foes,
          case when c.player_id in (a1, a2) then score_a else score_b end as sf,
          case when c.player_id in (a1, a2) then score_b else score_a end as sa
        from match_results r join events e on e.id = r.event_id
        where c.player_id in (a1, a2, b1, b2)
        order by e.created_at desc, r.event_id, r.round desc, r.court limit 3) q));
end; $$;

create or replace function public.claim_guest(code text)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  c guest_claims;
  me uuid := auth.uid();
  self uuid := self_player(me);
  joining boolean := false;
  asked boolean := false;
  mid uuid;
begin
  -- Penekan kedua menunggu di sini, lalu melihat klaim yang sudah terpakai.
  select * into c from guest_claims g where g.code = claim_guest.code for update;
  perform check_claim(c);
  if c.league_id is not null then
    joining := not exists (select 1 from league_users
                           where league_id = c.league_id and user_id = me and status = 'member');
    asked := exists (select 1 from league_users
                     where league_id = c.league_id and user_id = me and status = 'pending');
    insert into league_users (league_id, user_id, status, role)
      values (c.league_id, me, 'member', 'member')
      on conflict (league_id, user_id) do update set status = 'member';
  end if;
  mid := do_merge(c.player_id, self, c.league_id, c.created_by, joining);
  update player_merges set was_pending = asked where id = mid;
  update guest_claims set closed_at = now(), merge_id = mid where id = c.id;
  return mid;
end; $$;

create or replace function public.my_claims()
returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object(
      'id', c.id, 'guest', p.display_name, 'club', l.name, 'by', b.name,
      'matches', (select count(*) from match_results where p.id in (a1, a2, b1, b2)))
    order by c.created_at), '[]')
  from guest_claims c
  join players p on p.id = c.player_id and p.merged_into is null
  join leagues l on l.id = c.league_id
  join league_members lm on lm.league_id = l.id and lm.player_id = p.id
  join league_users lu on lu.league_id = l.id and lu.user_id = c.for_user and lu.status = 'member'
  left join profiles b on b.id = c.created_by
  where c.for_user = auth.uid() and c.closed_at is null and c.expires_at > now();
$$;

create or replace function public.answer_claim(claim_id uuid, yes boolean)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  c guest_claims;
  mid uuid;
begin
  select * into c from guest_claims where id = claim_id and for_user = auth.uid() for update;
  if not found then raise exception 'Request not found.'; end if;
  perform check_claim(c);
  if yes then
    if not exists (select 1 from league_users where league_id = c.league_id
                   and user_id = c.for_user and status = 'member') then
      raise exception 'You are no longer in this club.';
    end if;
    mid := do_merge(c.player_id, self_player(c.for_user), c.league_id, c.created_by, false);
  end if;
  update guest_claims set closed_at = now(), merge_id = mid where id = c.id;
  return mid;
end; $$;

create or replace function public.merge_guests(lid uuid, from_id uuid, to_id uuid)
returns uuid language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from players where id = to_id and user_id is not null) then
    raise exception 'Merging into an account needs their approval. Send a request instead.';
  end if;
  perform check_guest(lid, from_id);
  perform check_guest(lid, to_id);
  return do_merge(from_id, to_id, lid, auth.uid(), false);
end; $$;

do $$
declare f text;
begin
  foreach f in array array['check_guest(uuid,uuid)', 'self_player(uuid)', 'check_claim(guest_claims)'] loop
    execute format('revoke execute on function public.%s from public, anon, authenticated', f);
  end loop;
  foreach f in array array['create_claim(uuid,uuid,uuid)', 'claim_guest(text)', 'my_claims()',
                           'answer_claim(uuid,boolean)', 'merge_guests(uuid,uuid,uuid)'] loop
    execute format('revoke execute on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;
grant execute on function public.claim_info(text) to anon, authenticated;

-- ────────────────────────────────────────────────────────────────────
-- 14. Sesi terencana: events berstatus 'planned', tanpa jadwal ronde. Peserta
--     hanya berubah lewat fungsi di bawah, yang mengunci sesinya. start_plan
--     menjadikannya sesi biasa ('live'); cancel_plan → 'cancelled'.
-- ────────────────────────────────────────────────────────────────────
alter table public.events add column if not exists place text;
alter table public.events add column if not exists end_at timestamptz;
alter table public.events add column if not exists capacity int check (capacity between 4 and 32);
-- Jumlah ronde yang dipilih pembuat sesi; null = jadwal penuh / tanpa batas.
alter table public.events add column if not exists target_rounds int check (target_rounds between 1 and 100);
alter table public.events add column if not exists access text check (access in ('anyone', 'club'));
create index if not exists events_planned_idx on public.events (start_at) where status = 'planned';
create index if not exists events_wait_ids_idx on public.events using gin (wait_ids);

create or replace function public.guard_plan()
returns trigger language plpgsql set search_path = public as $$
begin
  if pg_trigger_depth() > 1 or current_setting('sicopa.plan', true) = 'on'
     or current_setting('sicopa.merge', true) = 'on' then
    return new;
  end if;
  if tg_op = 'INSERT' then
    if new.status = 'planned' then
      if new.start_at is null or new.capacity is null or new.access is null then
        raise exception 'A planned session needs a start time, a number of players and who can join.';
      end if;
      if new.stage is not null or new.division_id is not null then
        raise exception 'Division sessions can''t be planned for joining.';
      end if;
      if new.access = 'club' and new.league_id is null then
        raise exception 'Only a club session can be limited to club members.';
      end if;
      if new.rounds <> '[]' or new.scores <> '{}' or new.teams <> '[]'
         or new.wait_ids <> '{}' or new.inactive_ids <> '{}'
         or cardinality(new.player_ids) <> cardinality(new.player_names) then
        raise exception 'This session has not started, so it can''t have matches yet.';
      end if;
      -- Orang lain ikut lewat Join atau add_to_session, yang memeriksa haknya.
      if cardinality(new.player_ids) > 1 or not exists (
        select 1 from players where user_id = new.owner_id having new.player_ids <@ coalesce(array_agg(id), '{}')) then
        raise exception 'A new plan can only include you.';
      end if;
    elsif new.status = 'cancelled' then
      raise exception 'A new session can''t be cancelled.';
    end if;
  elsif old.status = 'planned' then
    -- Tab lama akan mencoba membuat jadwal atau memulainya sendiri.
    if new.start_at is null
       or (new.status, new.rounds, new.scores, new.teams, new.player_ids, new.player_names,
           new.inactive_ids, new.wait_ids, new.capacity, new.access, new.stage, new.division_id, new.league_id)
          is distinct from
          (old.status, old.rounds, old.scores, old.teams, old.player_ids, old.player_names,
           old.inactive_ids, old.wait_ids, old.capacity, old.access, old.stage, old.division_id, old.league_id)
    then
      -- Bukan PT409: tab lama menjawab PT409 dengan memuat ulang tanpa henti.
      raise exception 'This session has not started yet. Reload the page.';
    end if;
  elsif old.status = 'cancelled' and new.status <> 'cancelled' then
    raise exception 'This session was cancelled.';
  elsif new.status <> old.status and new.status in ('planned', 'cancelled') then
    raise exception 'A session that started cannot be planned or cancelled.';
  end if;
  return new;
end; $$;
drop trigger if exists guard_plan on public.events;
create trigger guard_plan before insert or update on public.events
  for each row execute procedure public.guard_plan();

-- Kunci satu rencana, atau gagal dengan alasannya.
create or replace function public.plan_for_update(eid uuid, host boolean)
returns public.events language plpgsql security definer set search_path = public as $$
declare ev events;
begin
  select * into ev from events where id = eid for update;
  if not found then raise exception 'Session not found.'; end if;
  if host and (ev.owner_id = auth.uid() or is_league_admin(ev.league_id, auth.uid())
               or is_superadmin(auth.uid())) is not true then
    raise exception 'Only the host can do this.';
  end if;
  if ev.status = 'cancelled' then raise exception 'This session was cancelled.'; end if;
  if ev.status <> 'planned' then raise exception 'This session has already started.'; end if;
  return ev;
end; $$;

-- "Budi" → "Budi 2" bila sudah dipakai: jadwal menulis nama, jadi harus berbeda.
-- Aturannya sama dengan freeName di apps/web/src/people.ts.
create or replace function public.free_session_name(names text[], wanted text)
returns text language plpgsql immutable set search_path = public as $$
declare
  used text[] := array(select lower(trim(x)) from unnest(names) x);
  n int := 1;
  pick text := trim(wanted);
begin
  while lower(pick) = any(used) loop
    n := n + 1;
    pick := trim(wanted) || ' ' || n;
  end loop;
  return pick;
end; $$;

create or replace function public.plan_add(ev public.events, pid uuid)
returns public.events language plpgsql security definer set search_path = public as $$
declare wanted text;
begin
  select display_name into wanted from players where id = pid;
  if found then
    ev.player_names := ev.player_names || free_session_name(ev.player_names, wanted);
    ev.player_ids := ev.player_ids || pid;
  end if;
  return ev;
end; $$;

create or replace function public.plan_drop(ev public.events, pid uuid)
returns public.events language plpgsql immutable set search_path = public as $$
declare i int := array_position(ev.player_ids, pid);
begin
  if i is not null then
    ev.player_ids := ev.player_ids[:i - 1] || ev.player_ids[i + 1:];
    ev.player_names := ev.player_names[:i - 1] || ev.player_names[i + 1:];
  end if;
  ev.wait_ids := array_remove(ev.wait_ids, pid);
  return ev;
end; $$;

-- Simpan rencana yang sudah dikunci. Tempat kosong diisi dari antrean.
create or replace function public.plan_save(ev public.events)
returns void language plpgsql security definer set search_path = public as $$
declare head uuid;
begin
  if ev.access = 'club' then -- keluar dari club, atau aksesnya baru dipersempit
    ev.wait_ids := array(
      select w.id from unnest(ev.wait_ids) with ordinality w(id, i) join players p on p.id = w.id
      where p.user_id is null or exists (
        select 1 from league_users where league_id = ev.league_id and user_id = p.user_id and status = 'member')
      order by w.i);
  end if;
  while ev.status = 'planned' and cardinality(ev.player_ids) < ev.capacity
        and cardinality(ev.wait_ids) > 0 loop
    head := ev.wait_ids[1];
    ev.wait_ids := ev.wait_ids[2:];
    ev := plan_add(ev, head);
  end loop;
  perform set_config('sicopa.plan', 'on', true);
  update events set
    name = ev.name, start_at = ev.start_at, end_at = ev.end_at, place = ev.place, notes = ev.notes,
    visibility = ev.visibility,
    capacity = ev.capacity, access = ev.access, format = ev.format, courts = ev.courts,
    scoring = ev.scoring, randomize_start = ev.randomize_start, standings_sort = ev.standings_sort,
    tiebreak = ev.tiebreak, compensate = ev.compensate, teams = ev.teams, status = ev.status,
    created_at = ev.created_at, player_ids = ev.player_ids, player_names = ev.player_names,
    wait_ids = ev.wait_ids, target_rounds = ev.target_rounds
  where id = ev.id;
  perform set_config('sicopa.plan', '', true);
end; $$;

create or replace function public.join_session(eid uuid, waitlist boolean default false)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  self uuid := self_player(me);
  ev events := plan_for_update(eid, false);
begin
  if self = any(ev.player_ids) then return '{"state":"in"}'; end if;
  if self = any(ev.wait_ids) then return '{"state":"waiting"}'; end if;
  if ev.access = 'club' and not exists (
    select 1 from league_users where league_id = ev.league_id and user_id = me and status = 'member')
  then
    raise exception 'Only club members can join this session.';
  end if;
  if ev.format like 'mix%' and (select gender from players where id = self) is null then
    raise exception 'This is a mixed session. Choose your gender first.';
  end if;
  if cardinality(ev.player_ids) < ev.capacity then
    insert into session_joins values (eid, me) on conflict do nothing;
    perform plan_save(plan_add(ev, self));
    return '{"state":"in"}';
  end if;
  if not waitlist then return '{"state":"full"}'; end if;
  insert into session_joins values (eid, me) on conflict do nothing;
  ev.wait_ids := ev.wait_ids || self;
  perform plan_save(ev);
  return '{"state":"waiting"}';
end; $$;

create or replace function public.leave_session(eid uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  self uuid := self_player(auth.uid());
  ev events := plan_for_update(eid, false);
begin
  if self = any(ev.player_ids || ev.wait_ids) then perform plan_save(plan_drop(ev, self)); end if;
end; $$;

create or replace function public.add_to_session(eid uuid, pid uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  ev events := plan_for_update(eid, true);
  p players;
begin
  select * into p from players where id = pid;
  if p.id is null then raise exception 'Player not found.'; end if;
  if pid = any(ev.player_ids || ev.wait_ids) then
    raise exception '% is already in this session.', p.display_name;
  end if;
  if (p.user_id = me or (p.user_id is null and (p.owner_id = me or exists (
        select 1 from league_members where league_id = ev.league_id and player_id = pid)))
      or exists (select 1 from league_users
                 where league_id = ev.league_id and user_id = p.user_id and status = 'member')) is not true then
    raise exception 'You can add your own guests and people in this club. Others need to join themselves.';
  end if;
  if cardinality(ev.player_ids) >= ev.capacity then
    raise exception 'This session is full. Raise the number of players first.';
  end if;
  perform plan_save(plan_add(ev, pid));
end; $$;

create or replace function public.remove_from_session(eid uuid, pid uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform plan_save(plan_drop(plan_for_update(eid, true), pid));
end; $$;

create or replace function public.edit_plan(eid uuid, patch jsonb)
returns void language plpgsql security definer set search_path = public as $$
declare
  ev events := plan_for_update(eid, true);
  k text;
begin
  select key into k from jsonb_object_keys(patch) key
    where key <> all('{name,start_at,end_at,place,capacity,access,format,notes}') limit 1;
  if found then raise exception '"%" cannot be changed here.', k; end if;
  if patch ? 'name' then ev.name := coalesce(nullif(trim(patch ->> 'name'), ''), ev.name); end if;
  if patch ? 'start_at' then ev.start_at := (patch ->> 'start_at')::timestamptz; end if;
  if patch ? 'end_at' then ev.end_at := (patch ->> 'end_at')::timestamptz; end if;
  if patch ? 'place' then ev.place := nullif(trim(patch ->> 'place'), ''); end if;
  if patch ? 'notes' then ev.notes := nullif(trim(patch ->> 'notes'), ''); end if;
  if patch ? 'access' then ev.access := patch ->> 'access'; end if;
  if patch ? 'format' then ev.format := patch ->> 'format'; end if;
  if patch ? 'capacity' then ev.capacity := (patch ->> 'capacity')::int; end if;
  if ev.start_at is null then raise exception 'A planned session needs a start time.'; end if;
  if ev.end_at <= ev.start_at then raise exception 'The session has to end after it starts.'; end if;
  if ev.capacity is null or ev.capacity not between 4 and 32 then
    raise exception 'A session takes 4 to 32 players.';
  end if;
  if ev.capacity < cardinality(ev.player_ids) then
    raise exception '% players already joined. Take someone out first.', cardinality(ev.player_ids);
  end if;
  if ev.access is null or (ev.access = 'club' and ev.league_id is null) then
    raise exception 'Only a club session can be limited to club members.';
  end if;
  if ev.format is null or ev.format <> all('{americano,mexicano,team_americano,team_mexicano,mix_americano,mixicano}') then
    raise exception 'Unknown format.';
  end if;
  ev.courts := ev.capacity / 4;
  -- Sesi terbuka tetap tampil di Explore setelah dimulai.
  ev.visibility := case ev.access when 'anyone' then 'public' else 'private' end;
  perform plan_save(ev);
end; $$;

create or replace function public.cancel_plan(eid uuid)
returns void language plpgsql security definer set search_path = public as $$
declare ev events := plan_for_update(eid, true);
begin
  ev.status := 'cancelled';
  perform plan_save(ev);
end; $$;

-- seen = peserta yang dilihat pembuat sesi; final_ids = yang benar-benar datang.
create or replace function public.start_plan(eid uuid, seen uuid[], final_ids uuid[], settings jsonb)
returns void language plpgsql security definer set search_path = public as $$
declare ev events := plan_for_update(eid, true);
begin
  if seen is distinct from ev.player_ids or not (final_ids <@ ev.player_ids)
     or (select count(*) <> count(distinct x) from unnest(final_ids) x) then
    raise exception 'The players changed while you were checking.' using errcode = 'PT409';
  end if;
  if cardinality(final_ids) < 4 then raise exception 'You need at least 4 players.'; end if;
  ev.player_names := array(select ev.player_names[array_position(ev.player_ids, x)]
                           from unnest(final_ids) with ordinality t(x, i) order by i);
  ev.player_ids := final_ids;
  ev.wait_ids := '{}';
  ev.status := 'live';
  ev.start_at := least(ev.start_at, now());
  ev.created_at := now();
  ev.format := coalesce(settings ->> 'format', ev.format);
  ev.courts := greatest(1, least(coalesce((settings ->> 'courts')::int, ev.courts), cardinality(final_ids) / 4));
  ev.scoring := coalesce(settings -> 'scoring', ev.scoring);
  ev.randomize_start := coalesce((settings ->> 'randomize_start')::boolean, ev.randomize_start);
  ev.standings_sort := coalesce(settings ->> 'standings_sort', ev.standings_sort);
  ev.tiebreak := coalesce(settings ->> 'tiebreak', ev.tiebreak);
  ev.compensate := coalesce((settings ->> 'compensate')::boolean, ev.compensate);
  ev.target_rounds := (settings ->> 'target_rounds')::int;
  ev.teams := coalesce(settings -> 'teams', '[]');
  if exists (select 1 from jsonb_array_elements(ev.teams) t, jsonb_array_elements_text(t) n
             where n <> all(ev.player_names)) then -- ganti nama lalu Join lagi
    raise exception 'The players changed while you were checking.' using errcode = 'PT409';
  end if;
  perform plan_save(ev);
end; $$;

do $$
declare f text;
begin
  foreach f in array array['plan_for_update(uuid,boolean)', 'plan_add(events,uuid)',
                           'plan_drop(events,uuid)', 'plan_save(events)'] loop
    execute format('revoke execute on function public.%s from public, anon, authenticated', f);
  end loop;
  foreach f in array array['join_session(uuid,boolean)', 'leave_session(uuid)', 'add_to_session(uuid,uuid)',
                           'remove_from_session(uuid,uuid)', 'edit_plan(uuid,jsonb)', 'cancel_plan(uuid)',
                           'start_plan(uuid,uuid[],uuid[],jsonb)'] loop
    execute format('revoke execute on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;

-- ────────────────────────────────────────────────────────────────────
-- 15. Halaman club: tempat biasa main, kode undangan, dan ranking club.
--     Kode dulu di leagues.join_code, yang terbaca siapa pun. Sekarang di
--     club_codes, hanya untuk admin. Kolom lamanya tetap ada (selalu null)
--     supaya tab lama tidak rusak.
-- ────────────────────────────────────────────────────────────────────
alter table public.leagues add column if not exists place text;
alter table public.leagues drop constraint if exists leagues_place_len;
alter table public.leagues add constraint leagues_place_len check (char_length(place) <= 120);

create table if not exists public.club_codes (
  league_id uuid primary key references public.leagues on delete cascade,
  code      text not null unique
);
alter table public.club_codes enable row level security;
drop policy if exists club_codes_read on public.club_codes;
create policy club_codes_read on public.club_codes for select
  using (public.is_league_admin(league_id, auth.uid()));
revoke insert, update, delete, truncate on public.club_codes from anon, authenticated;

-- 8 huruf/angka tanpa karakter ambigu. Byte 6 dan 8 uuid sebagian tetap: dilewati.
create or replace function public.new_club_code()
returns text language sql volatile set search_path = public as $$
  select string_agg(substr('ABCDEFGHJKLMNPQRSTUVWXYZ23456789', (get_byte(x.b, i) & 31) + 1, 1), '')
  from (select uuid_send(gen_random_uuid()) as b) x, unnest(array[0,1,2,3,4,5,10,11]) i;
$$;

-- Pindahkan kode lama DULU, baru kosongkan kolomnya.
insert into public.club_codes (league_id, code)
  select id, join_code from public.leagues where visibility = 'private' and join_code is not null
  on conflict do nothing;
insert into public.club_codes (league_id, code)
  select id, public.new_club_code() from public.leagues where visibility = 'private'
  on conflict do nothing;
update public.leagues set join_code = null where join_code is not null;

create or replace function public.hide_join_code()
returns trigger language plpgsql set search_path = public as $$
begin
  new.join_code := null;
  return new;
end; $$;
drop trigger if exists hide_join_code on public.leagues;
create trigger hide_join_code before insert or update on public.leagues
  for each row execute procedure public.hide_join_code();

create or replace function public.sync_club_code()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.visibility = 'private' then
    insert into club_codes values (new.id, new_club_code()) on conflict (league_id) do nothing;
  else
    delete from club_codes where league_id = new.id;
  end if;
  return null;
end; $$;
drop trigger if exists sync_club_code on public.leagues;
create trigger sync_club_code after insert or update of visibility on public.leagues
  for each row execute procedure public.sync_club_code();

-- Yang terlihat di /join/KODE sebelum bergabung.
create or replace function public.club_invite(code text)
returns table (id uuid, name text, photo_url text, members int, joined boolean)
language sql stable security definer set search_path = public as $$
  select l.id, l.name, l.photo_url,
         (select count(*) from league_users m where m.league_id = l.id and m.status = 'member')::int,
         exists (select 1 from league_users m
                 where m.league_id = l.id and m.user_id = auth.uid() and m.status = 'member')
  from club_codes c join leagues l on l.id = c.league_id
  where c.code = upper(btrim(club_invite.code));
$$;

create or replace function public.reset_club_code(lid uuid)
returns text language plpgsql security definer set search_path = public as $$
declare fresh text;
begin
  if not is_league_admin(lid, auth.uid()) then
    raise exception 'Only club admins can reset the invite link.';
  end if;
  update club_codes set code = new_club_code() where league_id = lid returning code into fresh;
  if fresh is null then raise exception 'A public club has no invite code.'; end if;
  return fresh;
end; $$;

revoke execute on function public.new_club_code() from public, anon, authenticated;
revoke execute on function public.reset_club_code(uuid) from public, anon;
revoke execute on function public.join_with_code(text) from public, anon;
grant execute on function public.reset_club_code(uuid) to authenticated;
grant execute on function public.club_invite(text) to anon, authenticated;

-- Jumlah poin semua match club sejak `since` (null = semuanya). Club berdivisi:
-- satu urutan per divisi sekarang, yang belum main paling bawah. Tamu ikut. prev_rank = urutan sebelum sesi
-- terakhir. Aturannya sama dengan computeStandings tanpa kompensasi di engine.
create or replace function public.club_ranking(lid uuid, since timestamptz default null)
returns table (division_id uuid, rank int, prev_rank int, player_id uuid, name text,
               points float8, diff float8, played int, wins int, losses int, ties int)
language sql stable set search_path = public as $$
  with r as (
    select m.*, e.created_at as at
    from match_results m join events e on e.id = m.event_id
    where e.league_id = lid and (since is null or e.created_at >= since)),
  latest as (select event_id from r order by at desc, event_id desc limit 1),
  side as ( -- satu baris per pemain per match: f = poinnya, a = poin lawan
    select x.pid, x.f, x.a, r.event_id = (select event_id from latest) as is_last
    from r cross join lateral (values (r.a1, r.score_a, r.score_b), (r.a2, r.score_a, r.score_b),
                                      (r.b1, r.score_b, r.score_a), (r.b2, r.score_b, r.score_a)) x(pid, f, a)
    where x.pid is not null),
  roster as (
    select lm.player_id as pid, lm.division_id as did from league_members lm
    where lm.league_id = lid and lm.division_id is not null),
  s as (
    select pid, ro.did,
      coalesce(sum(f), 0) as p, coalesce(sum(f - a), 0) as d, count(f) as n,
      count(*) filter (where f > a) as w, count(*) filter (where f < a) as l,
      count(*) filter (where f = a) as t,
      sum(f) filter (where not is_last) as p0, sum(f - a) filter (where not is_last) as d0,
      count(*) filter (where f > a and not is_last) as w0
    from (select pid from side union select pid from roster) who
    left join side using (pid) left join roster ro using (pid)
    group by pid, ro.did)
  select s.did,
    (rank() over (partition by s.did order by s.n = 0, s.p desc, s.d desc, s.w desc))::int,
    case when s.p0 is not null then
      (rank() over (partition by s.did, s.p0 is null order by s.p0 desc, s.d0 desc, s.w0 desc))::int end,
    pl.id, pl.display_name, s.p::float8, s.d::float8, s.n::int, s.w::int, s.l::int, s.t::int
  from s join players pl on pl.id = s.pid
  order by 1, 2, 5, 4;
$$;
grant execute on function public.club_ranking(uuid, timestamptz) to anon, authenticated;

-- ────────────────────────────────────────────────────────────────────
-- 16. Notifikasi di aplikasi. Trigger menulisnya dalam transaksi kejadiannya;
--     klien hanya membaca. Kegagalan di sini tidak boleh menggagalkan skor,
--     Join, atau Finish, jadi setiap trigger menangkap errornya sendiri.
-- ────────────────────────────────────────────────────────────────────
create table if not exists public.notifications (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references auth.users on delete cascade,
  kind       text not null,
  ref        text not null, -- tentang apa; kabar berulang memperbarui baris yang belum dibaca
  event_id   uuid references public.events on delete cascade,
  league_id  uuid references public.leagues on delete cascade,
  data       jsonb not null default '{}',
  created_at timestamptz not null default now(),
  read_at    timestamptz
);
create unique index if not exists notifications_unread_idx
  on public.notifications (user_id, kind, ref) where read_at is null;
create index if not exists notifications_user_idx on public.notifications (user_id, created_at desc);
create index if not exists notifications_ref_idx on public.notifications (ref);
alter table public.notifications enable row level security;
drop policy if exists notifications_read on public.notifications;
create policy notifications_read on public.notifications for select using (user_id = auth.uid());
revoke insert, update, delete, truncate on public.notifications from anon, authenticated;

create or replace function public.notify_users(
  uids uuid[], what text, about text, eid uuid, lid uuid, info jsonb)
returns void language plpgsql security definer set search_path = public as $$
begin
  delete from notifications where user_id = any(uids) and created_at < now() - interval '60 days';
  insert into notifications as n (user_id, kind, ref, event_id, league_id, data)
    select u, what, about, eid, lid, info
    from (select distinct u from unnest(uids) u) x
    where u is not null and u is distinct from auth.uid()
      and not (what = 'finished' and exists ( -- Finish, Reopen, Finish: sekali saja
        select 1 from notifications o where o.user_id = u and o.kind = what and o.ref = about))
    order by u -- urutan kunci yang sama untuk semua transaksi
    on conflict (user_id, kind, ref) where read_at is null
    -- Jam baru yang belum dibaca tetap disebut walau perubahan berikutnya hanya tempat.
    do update set created_at = now(), data = excluded.data ||
      case when n.data -> 'time' = 'true' then '{"time":true}'::jsonb else '{}' end;
end; $$;

create or replace function public.users_of(pids uuid[])
returns uuid[] language sql stable security definer set search_path = public as $$
  select coalesce(array_agg(user_id), '{}') from players where id = any(pids) and user_id is not null;
$$;

create or replace function public.notify_event()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  about text := new.id;
  info jsonb;
  was uuid[];
  still uuid[];
  up uuid[];
  gone uuid[];
begin
  -- Merge hanya menukar ID orang yang sama.
  if current_setting('sicopa.merge', true) = 'on' then return null; end if;
  if tg_op = 'UPDATE' and (old.status, old.player_ids, old.wait_ids, old.start_at, old.place)
     is not distinct from (new.status, new.player_ids, new.wait_ids, new.start_at, new.place) then
    return null;
  end if;
  info := jsonb_build_object('name', new.name, 'start_at', new.start_at, 'place', new.place,
                             'club', (select name from leagues where id = new.league_id));
  if tg_op = 'INSERT' then
    if new.status = 'planned' and new.league_id is not null then
      perform notify_users(
        array(select user_id from league_users where league_id = new.league_id and status = 'member'),
        'new_session', about, new.id, new.league_id, info);
    end if;
  elsif old.status = 'planned' and new.status = 'planned' then
    was := old.player_ids || old.wait_ids;
    still := new.player_ids || new.wait_ids;
    up := array(select x from unnest(new.player_ids) x where x = any(old.wait_ids));
    gone := users_of(array(select x from unnest(was) x where x <> all(still)));
    delete from notifications where ref = about and read_at is null
      and ((user_id = any(gone) and kind in ('spot', 'changed', 'reminder'))
           or (user_id = any(users_of(up)) and kind = 'changed')
           -- Kembali ikut, lewat cara apa pun.
           or (user_id = any(users_of(array(select x from unnest(still) x where x <> all(was)) || up))
               and kind = 'removed'));
    perform notify_users(gone, 'removed', about, new.id, new.league_id, info);
    perform notify_users(users_of(up), 'spot', about, new.id, new.league_id, info);
    if (old.start_at, old.place) is distinct from (new.start_at, new.place) then
      -- Yang belum dibaca memuat jadwal lama; "You're in" yang sudah benar tidak perlu kabar kedua.
      update notifications set data = info
        where ref = about and read_at is null and kind in ('new_session', 'reminder');
      -- created_at: HP yang sudah menampilkan jam lama mendapat gantinya.
      update notifications set data = info, created_at = now()
        where ref = about and read_at is null and kind = 'spot';
      if old.start_at is distinct from new.start_at then
        delete from notifications where ref = about and read_at is null and kind = 'reminder';
      end if;
      perform notify_users(
        array(select unnest(users_of(array(select x from unnest(still) x where x = any(was) and x <> all(up))))
              except select user_id from notifications where ref = about and read_at is null and kind = 'spot'),
        'changed', about, new.id, new.league_id,
        info || jsonb_build_object('time', old.start_at is distinct from new.start_at));
    end if;
  elsif old.status = 'planned' and new.status = 'cancelled' then
    delete from notifications where ref = about and read_at is null
      and kind in ('new_session', 'spot', 'changed', 'reminder');
    perform notify_users(users_of(old.player_ids || old.wait_ids),
      'cancelled', about, new.id, new.league_id, info);
  elsif old.status = 'live' and new.status = 'finished' then
    -- Hanya yang satu club dengan pembuatnya atau Join sendiri: siapa pun bisa
    -- memasukkan akun orang lain ke sesinya, dan nama sesinya bisa berisi apa saja.
    -- Dimasukkan ke club tanpa persetujuannya: di lonceng saja, HP-nya dijaga queue_push.
    perform notify_users(array(
      select p.user_id from players p
      where p.id = any(new.player_ids) and (p.user_id = new.owner_id
        or exists (select 1 from session_joins j where j.event_id = new.id and j.user_id = p.user_id)
        or exists (select 1 from league_users a join league_users b using (league_id)
                   where a.user_id = new.owner_id and b.user_id = p.user_id
                     and a.status = 'member' and b.status = 'member'))),
      'finished', about, new.id, new.league_id, info);
  end if;
  return null;
exception when others then
  raise warning 'notify_event %: %', new.id, sqlerrm;
  return null;
end; $$;
drop trigger if exists notify_event on public.events;
create trigger notify_event
  after insert or update of status, player_ids, wait_ids, start_at, place on public.events
  for each row execute procedure public.notify_event();

-- Permintaan masuk club, dan jawabannya.
create or replace function public.notify_member()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  r league_users := coalesce(new, old);
  about text := r.league_id || ':' || r.user_id;
  club text := (select name from leagues where id = r.league_id);
begin
  if current_setting('sicopa.merge', true) = 'on' then return null; end if;
  if tg_op = 'INSERT' and r.status = 'pending' then
    perform notify_users(
      array(select user_id from league_users
            where league_id = r.league_id and status = 'member' and role in ('owner', 'admin')),
      'join_request', about, null, r.league_id,
      jsonb_build_object('club', club, 'who', (select name from profiles where id = r.user_id)));
    return null;
  end if;
  -- Dijawab satu admin: tidak perlu lagi dilihat admin lain.
  delete from notifications where ref = about and kind = 'join_request' and read_at is null;
  if tg_op <> 'DELETE' and r.status = 'member' and r.role <> 'owner'
     and (tg_op = 'INSERT' or old.status <> 'member') then
    perform notify_users(array[r.user_id], 'accepted', r.league_id::text, null, r.league_id,
      jsonb_build_object('club', club));
  end if;
  return null;
exception when others then
  raise warning 'notify_member %: %', about, sqlerrm;
  return null;
end; $$;
drop trigger if exists notify_member on public.league_users;
create trigger notify_member after insert or delete or update of status on public.league_users
  for each row execute procedure public.notify_member();

create or replace function public.notify_claim()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.for_user is null then return null; end if;
  if new.closed_at is not null then
    delete from notifications where ref = new.id::text and kind = 'claim' and read_at is null;
  elsif tg_op = 'INSERT' then
    perform notify_users(array[new.for_user], 'claim', new.id::text, null, new.league_id,
      jsonb_build_object('club', (select name from leagues where id = new.league_id),
                         'guest', (select display_name from players where id = new.player_id)));
  end if;
  return null;
exception when others then
  raise warning 'notify_claim %: %', new.id, sqlerrm;
  return null;
end; $$;
drop trigger if exists notify_claim on public.guest_claims;
create trigger notify_claim after insert or update of closed_at on public.guest_claims
  for each row execute procedure public.notify_claim();

create or replace function public.notify_move()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  perform notify_users(users_of(array[new.player_id]), 'moved', new.league_id || ':' || new.stage,
    null, new.league_id,
    jsonb_build_object('club', (select name from leagues where id = new.league_id),
                       'direction', new.direction, 'to', new.to_name));
  return null;
exception when others then
  raise warning 'notify_move %: %', new.id, sqlerrm;
  return null;
end; $$;
drop trigger if exists notify_move on public.league_moves;
create trigger notify_move after insert on public.league_moves
  for each row execute procedure public.notify_move();

create or replace function public.read_notifications(ids uuid[])
returns void language sql security definer set search_path = public as $$
  update notifications set read_at = now()
  where id = any(ids) and user_id = auth.uid() and read_at is null;
$$;

do $$
declare f text;
begin
  foreach f in array array['notify_users(uuid[],text,text,uuid,uuid,jsonb)', 'users_of(uuid[])',
                           'notify_event()', 'notify_member()', 'notify_claim()', 'notify_move()'] loop
    execute format('revoke execute on function public.%s from public, anon, authenticated', f);
  end loop;
  revoke execute on function public.read_notifications(uuid[]) from public, anon;
  grant execute on function public.read_notifications(uuid[]) to authenticated;
end $$;

-- Skor live: tanda "ada yang berubah", tanpa isi. Layar mengambil datanya sendiri
-- (sessionState), jadi aturan skor bentrok tetap satu. Topiknya publik: yang tahu
-- alamat sesinya memang boleh melihat skornya.
create or replace function public.ping_event()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if to_regnamespace('realtime') is not null then
    perform realtime.send(payload => '{}'::jsonb, event => 'changed',
                          topic => 'session:' || new.id, private => false);
  end if;
  return null;
exception when others then
  raise warning 'ping_event %: %', new.id, sqlerrm;
  return null;
end; $$;
revoke execute on function public.ping_event() from public, anon, authenticated;
drop trigger if exists ping_event on public.events;
create trigger ping_event after update on public.events
  for each row when (old.* is distinct from new.*) execute procedure public.ping_event();

-- ────────────────────────────────────────────────────────────────────
-- 17. Notifikasi ke HP dan pengingat. Kabar baru membuat satu antrean per HP,
--     lalu fungsi server `push` (supabase/functions/push) dibangunkan untuk
--     mengirimnya. Tanpa pg_net, pg_cron, atau fungsi itu, aplikasi tetap jalan
--     dan tidak menawarkan notifikasi HP.
-- ────────────────────────────────────────────────────────────────────
do $$ begin
  create extension if not exists pg_net with schema extensions;
exception when others then raise warning 'pg_net: %', sqlerrm;
end $$;
do $$ begin
  create extension if not exists pg_cron;
exception when others then raise warning 'pg_cron: %', sqlerrm;
end $$;

-- Siapa yang menekan Join sendiri; penerima kabar "sesi selesai".
create table if not exists public.session_joins (
  event_id uuid references public.events on delete cascade,
  user_id  uuid references auth.users on delete cascade,
  primary key (event_id, user_id)
);
create table if not exists public.push_devices (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references auth.users on delete cascade,
  endpoint   text not null unique,
  p256dh     text not null,
  auth       text not null,
  off        text[] not null default '{}', -- kelompok yang dimatikan: sessions, clubs, admin
  created_at timestamptz not null default now()
);
create index if not exists push_devices_user_idx on public.push_devices (user_id);
create table if not exists public.push_jobs (
  notification_id uuid references public.notifications on delete cascade,
  device_id       uuid references public.push_devices on delete cascade,
  tries           int not null default 0,
  next_at         timestamptz not null default now(),
  primary key (notification_id, device_id)
);
create index if not exists push_jobs_device_idx on public.push_jobs (device_id);
create table if not exists public.push_config (
  one         boolean primary key default true check (one),
  url         text,
  anon_key    text,
  public_key  text,
  private_key text
);
do $$
declare t text;
begin
  foreach t in array array['session_joins', 'push_devices', 'push_jobs', 'push_config'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
  end loop;
end $$;

-- Bangunkan fungsi server. Ia tidak menerima apa pun: antreannya dibaca sendiri.
create or replace function public.kick_push()
returns void language plpgsql security definer set search_path = public as $$
declare c push_config;
begin
  select * into c from push_config;
  if c.url is null or to_regnamespace('net') is null then return; end if;
  perform net.http_post(
    url := c.url || '/functions/v1/push', body := '{}'::jsonb,
    headers := jsonb_build_object('Content-Type', 'application/json',
      'apikey', c.anon_key, 'Authorization', 'Bearer ' || c.anon_key),
    timeout_milliseconds := 60000);
end; $$;

create or replace function public.queue_push()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  -- Nama club dan sesi bisa berisi apa saja, dan siapa pun bisa memasukkan akun orang
  -- lain. HP hanya berbunyi untuk club yang ia masuki sendiri, sesi tanpa club dari
  -- sesama anggota club seperti itu, sesi yang ia Join sendiri, dan sesi buatannya.
  if new.kind <> 'test'
     and not exists (
       select 1 from league_users m where m.user_id = new.user_id and m.status = 'member' and m.opted_in
         and (m.league_id = new.league_id or exists (
           select 1 from events e join league_users o on o.user_id = e.owner_id
           where e.id = new.event_id and e.league_id is null and o.league_id = m.league_id and o.status = 'member')))
     and not exists (select 1 from session_joins where event_id = new.event_id and user_id = new.user_id)
     and not exists (select 1 from events where id = new.event_id and owner_id = new.user_id) then
    return null;
  end if;
  insert into push_jobs (notification_id, device_id)
    select new.id, d.id from push_devices d
    where d.user_id = new.user_id and case new.kind
        when 'test' then 'test' when 'new_session' then 'clubs' when 'join_request' then 'admin'
        else 'sessions' end <> all(d.off)
    on conflict (notification_id, device_id) do update set tries = 0, next_at = now();
  if found and current_setting('sicopa.kicked', true) is distinct from 'on' then
    perform set_config('sicopa.kicked', 'on', true); -- sekali per transaksi
    begin
      perform kick_push();
    exception when others then -- antreannya tetap ada; push_tick mengulang
      raise warning 'kick_push: %', sqlerrm;
    end;
  end if;
  return null;
exception when others then
  raise warning 'queue_push %: %', new.id, sqlerrm;
  return null;
end; $$;
drop trigger if exists queue_push on public.notifications;
create trigger queue_push after insert or update of created_at on public.notifications
  for each row execute procedure public.queue_push();

-- Dipanggil fungsi server. Baris yang diambil "disewa" 2 menit.
create or replace function public.push_take()
returns table (notification_id uuid, device_id uuid, endpoint text, p256dh text, auth text, payload jsonb, ttl int)
language plpgsql security definer set search_path = public as $$
#variable_conflict use_column
begin
  -- Sudah dibaca, basi (fungsi sempat mati), atau tiga kali tanpa laporan.
  delete from push_jobs j using notifications n
    where n.id = j.notification_id and j.next_at <= now()
      and (n.read_at is not null or n.created_at < now() - interval '2 hours' or j.tries >= 3);
  return query
  with due as (
    select j.notification_id nid, j.device_id did from push_jobs j
    where j.next_at <= now() order by j.next_at limit 100 for update skip locked
  ), taken as (
    update push_jobs j set tries = j.tries + 1, next_at = now() + interval '2 minutes'
    from due where j.notification_id = due.nid and j.device_id = due.did
    returning j.notification_id nid, j.device_id did
  )
  select n.id, d.id, d.endpoint, d.p256dh, d.auth,
         jsonb_build_object('id', n.id, 'kind', n.kind, 'ref', n.ref, 'eventId', n.event_id,
                            'leagueId', n.league_id, 'data', n.data),
         -- Pengingat tidak boleh muncul setelah sesinya mulai.
         case n.kind when 'reminder' then
           greatest(0, extract(epoch from (n.data ->> 'start_at')::timestamptz - now()))::int else 86400 end
  from taken join notifications n on n.id = nid join push_devices d on d.id = did;
end; $$;

create or replace function public.push_done(sent jsonb)
returns void language plpgsql security definer set search_path = public as $$
begin
  delete from push_devices where id in (
    select (x ->> 'd')::uuid from jsonb_array_elements(sent) x where x ->> 'r' = 'gone');
  -- tries = 0: kabarnya diperbarui selagi dikirim, jadi harus dikirim lagi.
  delete from push_jobs j using jsonb_array_elements(sent) x
    where j.notification_id = (x ->> 'n')::uuid and j.device_id = (x ->> 'd')::uuid
      and (x ->> 'r' = 'ok' and j.tries > 0 or j.tries >= 3);
end; $$;

create or replace function public.push_keys(new_public text, new_private text)
returns table (public_key text, private_key text)
language plpgsql security definer set search_path = public as $$
#variable_conflict use_column
begin
  insert into push_config as c (one, public_key, private_key)
    values (true, new_public, new_private)
    on conflict (one) do update set public_key = excluded.public_key, private_key = excluded.private_key
    where c.public_key is null;
  return query select c.public_key, c.private_key from push_config c;
end; $$;

create or replace function public.push_key()
returns text language sql stable security definer set search_path = public as $$
  select public_key from push_config where url is not null;
$$;

create or replace function public.setup_push(url text, anon_key text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if is_superadmin(auth.uid()) is not true then raise exception 'Only a superadmin can do this.'; end if;
  if setup_push.url !~ '^https://[a-zA-Z0-9.-]+/?$' then raise exception 'The address has to start with https.'; end if;
  insert into push_config (one, url, anon_key) values (true, rtrim(setup_push.url, '/'), setup_push.anon_key)
    on conflict (one) do update set url = excluded.url, anon_key = excluded.anon_key;
end; $$;

create or replace function public.push_test()
returns void language plpgsql security definer set search_path = public as $$
begin
  if is_superadmin(auth.uid()) is not true then raise exception 'Only a superadmin can do this.'; end if;
  insert into notifications (user_id, kind, ref) values (auth.uid(), 'test', 'test')
    on conflict (user_id, kind, ref) where read_at is null do update set created_at = now();
end; $$;

create or replace function public.save_push(endpoint text, p256dh text, auth text, off text[])
returns void language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid();
begin
  if me is null then raise exception 'Sign in first.'; end if;
  -- Server akan mengirim ke alamat ini: hanya nama host publik.
  if save_push.endpoint !~ '^https://([a-z0-9-]+\.)+[a-z]{2,}(:443)?/' or length(save_push.endpoint) > 2000 then
    raise exception 'This phone gave an address we can''t use.';
  end if;
  if not (save_push.off <@ '{sessions,clubs,admin}') then raise exception 'Unknown kind of notification.'; end if;
  -- HP yang berpindah akun: antrean akun lama ikut terhapus.
  delete from push_devices d where d.endpoint = save_push.endpoint and d.user_id <> me;
  insert into push_devices as d (user_id, endpoint, p256dh, auth, off)
    values (me, save_push.endpoint, save_push.p256dh, save_push.auth, save_push.off)
    on conflict on constraint push_devices_endpoint_key
    do update set p256dh = excluded.p256dh, auth = excluded.auth, off = excluded.off;
  delete from push_devices d where d.id in (
    select id from push_devices where user_id = me order by created_at desc offset 10);
end; $$;

create or replace function public.drop_push(endpoint text)
returns void language sql security definer set search_path = public as $$
  delete from push_devices d where d.endpoint = drop_push.endpoint and d.user_id = auth.uid();
$$;

-- Tiap menit: pengingat, lalu bangunkan fungsi bila ada antrean yang waktunya tiba.
create or replace function public.push_tick()
returns void language plpgsql security definer set search_path = public as $$
begin
  -- Hanya rentang 15 menit: sesi yang dibuat atau dimajukan ke kurang dari itu tidak
  -- diingatkan, dan tugas yang sempat mati tidak mengirim pengingat yang terlambat.
  insert into notifications (user_id, kind, ref, event_id, league_id, data)
    select p.user_id, 'reminder', e.id, e.id, e.league_id,
           jsonb_build_object('name', e.name, 'start_at', e.start_at, 'place', e.place, 'club', l.name)
    from events e left join leagues l on l.id = e.league_id
    join players p on p.id = any(e.player_ids) and p.user_id is not null
    where e.status = 'planned'
      and e.start_at > now() + interval '105 minutes' and e.start_at <= now() + interval '2 hours'
      and not exists (select 1 from notifications n
        where n.user_id = p.user_id and n.kind = 'reminder' and n.ref = e.id::text
          and (n.data ->> 'start_at')::timestamptz = e.start_at)
    on conflict (user_id, kind, ref) where read_at is null do nothing;
  if exists (select 1 from push_jobs where next_at <= now()) then perform kick_push(); end if;
  if extract(minute from now()) = 0 and to_regclass('cron.job_run_details') is not null then
    execute $q$ delete from cron.job_run_details where end_time < now() - interval '7 days' $q$;
  end if;
end; $$;

do $$
declare f text;
begin
  foreach f in array array['kick_push()', 'queue_push()', 'push_tick()', 'push_take()',
                           'push_done(jsonb)', 'push_keys(text,text)'] loop
    execute format('revoke execute on function public.%s from public, anon, authenticated', f);
  end loop;
  foreach f in array array['push_key()', 'setup_push(text,text)', 'push_test()',
                           'save_push(text,text,text,text[])', 'drop_push(text)'] loop
    execute format('revoke execute on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant execute on function public.push_take(), public.push_done(jsonb), public.push_keys(text, text) to service_role;
  end if;
end $$;

do $$ begin
  if to_regnamespace('cron') is not null then
    execute $cron$ select cron.schedule('sicopa', '* * * * *', 'select public.push_tick()') $cron$;
  end if;
exception when others then raise warning 'cron: %', sqlerrm;
end $$;

-- ────────────────────────────────────────────────────────────────────
-- 18. Pratinjau link di WhatsApp dan media sosial. nginx meneruskan perayapnya
--     ke sini; PostgREST menyajikan domain bernama "text/html" sebagai halaman.
--     Isinya hanya yang memang bisa dibaca siapa pun yang memegang linknya.
-- ────────────────────────────────────────────────────────────────────
do $$ begin
  create domain public."text/html" as text;
exception when duplicate_object then null;
end $$;

create or replace function public.link_preview(path text)
returns public."text/html" language plpgsql stable security definer set search_path = public as $$
declare
  kind text := split_part(path, '/', 2);
  ref text := split_part(path, '/', 3);
  title text; about text; e events; l leagues; n int;
  site text := 'https://sicopa.cloud';
begin
  if kind in ('session', 'club')
     and ref ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    if kind = 'session' then
      select * into e from events where id = ref::uuid;
      title := e.name;
      -- WIB: aplikasi pengirim pesan tidak memberi tahu zona waktu pembacanya.
      about := case
        when e.status = 'cancelled' then 'This session was cancelled.'
        when e.status = 'finished' then 'Finished. See the result.'
        when e.status = 'planned' or e.start_at > now() then concat_ws(' · ',
          to_char(e.start_at at time zone 'Asia/Jakarta', 'FMDay FMDD FMMonth, HH24:MI "WIB"'), nullif(e.place, ''),
          case when e.status = 'planned' then case e.capacity - cardinality(e.player_ids)
            when 1 then '1 spot left' when 0 then 'Full, waitlist open'
            else e.capacity - cardinality(e.player_ids) || ' spots left' end end)
        -- Sesi yang lupa diselesaikan bukan "sedang dimainkan".
        when e.updated_at > now() - interval '1 day' then concat_ws(' · ', 'Playing now', nullif(e.place, ''))
        else 'See the score.' end;
    else
      select * into l from leagues where id = ref::uuid;
      select count(*) into n from league_members where league_id = l.id;
      title := l.name;
      about := concat_ws(' · ', nullif(l.place, ''), n || case n when 1 then ' person' else ' people' end);
    end if;
  elsif kind = 'join' and ref ~ '^[A-Za-z0-9]+$' then
    select 'Join ' || i.name || ' on SICOPA', i.members || case i.members when 1 then ' member' else ' members' end
      into title, about from club_invite(ref) i;
  end if;
  if title is null then
    kind := null;
    title := 'SICOPA: padel sessions, clubs and ranking';
    about := 'Play padel, keep score, see who''s on top.';
  end if;
  title := replace(replace(replace(replace(title, '&', '&amp;'), '<', '&lt;'), '>', '&gt;'), '"', '&quot;');
  about := replace(replace(replace(replace(about, '&', '&amp;'), '<', '&lt;'), '>', '&gt;'), '"', '&quot;');
  return format('<!doctype html><html lang="en"><head><meta charset="utf-8"><title>%1$s</title>'
    '<meta name="description" content="%2$s">'
    '<meta property="og:type" content="website"><meta property="og:site_name" content="SICOPA">'
    '<meta property="og:title" content="%1$s"><meta property="og:description" content="%2$s">'
    '<meta property="og:url" content="%3$s%4$s">'
    '<meta property="og:image" content="%3$s/og.jpg">'
    '<meta property="og:image:width" content="1200"><meta property="og:image:height" content="630">'
    '<meta name="twitter:card" content="summary_large_image"></head>'
    '<body><h1>%1$s</h1><p>%2$s</p></body></html>', title, about, site,
    -- Dari bagian yang sudah diperiksa, bukan dari alamat yang diminta.
    case when kind is null then '/' else '/' || kind || '/' || ref end);
end; $$;
grant execute on function public.link_preview(text) to anon, authenticated;
