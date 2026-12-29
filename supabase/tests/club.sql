-- Uji halaman club: kode undangan, tempat, dan club_ranking(). Setelah planned.sql.
create function kode(l int) returns text language sql as $$ select code from club_codes where league_id = u(l) $$;

do $$
declare a text; b text; inv record;
begin
  perform login(1);
  insert into leagues (id, name, owner_id, visibility, join_code, photo_url)
    values (u(700), 'Privat', u(1), 'private', 'TABLAMA', 'foto');
  a := kode(700);
  assert length(a) = 8 and a !~ '[IO01]', 'kode baru: ' || coalesce(a, 'null');
  assert (select join_code is null from leagues where id = u(700)), 'kolom lama kosong';
  -- Tab lama menyimpan pengaturan: kode yang berlaku tidak berubah.
  update leagues set visibility = 'private', join_code = 'TABLAMA' where id = u(700);
  assert kode(700) = a and (select join_code is null from leagues where id = u(700)), 'tab lama';

  -- Gabung: pending naik jadi anggota, admin tidak turun.
  insert into league_users (league_id, user_id, status, role) values
    (u(700), u(6), 'pending', 'member'), (u(700), u(7), 'member', 'admin');
  select * into inv from club_invite(lower(a));
  assert inv.id = u(700) and inv.name = 'Privat' and inv.photo_url = 'foto' and inv.members = 2
    and inv.joined, 'undangan: ' || inv::text;
  perform login(6);
  assert not (select joined from club_invite(a)), 'pending belum anggota';
  assert join_with_code(a) = u(700);
  assert (select status = 'member' and role = 'member' from league_users where league_id = u(700) and user_id = u(6));
  assert (select joined from club_invite(a));
  perform rejects('select reset_club_code(u(700))', 'only club admins');
  perform login(7);
  perform join_with_code(a);
  assert (select role = 'admin' from league_users where league_id = u(700) and user_id = u(7)), 'peran turun';

  -- Reset: yang lama langsung mati.
  b := reset_club_code(u(700));
  assert b <> a and b = kode(700);
  perform rejects(format('select join_with_code(%L)', a), 'not valid');
  assert not exists (select 1 from club_invite(a)), 'undangan lama';
  assert not exists (select 1 from club_invite(null)) and not exists (select 1 from club_invite(''));

  -- Public tidak punya kode, dan link lama tidak hidup lagi.
  perform login(1);
  update leagues set visibility = 'public' where id = u(700);
  assert kode(700) is null;
  perform rejects('select reset_club_code(u(700))', 'public');
  update leagues set visibility = 'private' where id = u(700);
  assert kode(700) <> b, 'kode lama hidup lagi';

  update leagues set place = 'Padel One' where id = u(700);
  perform rejects(format('update leagues set place = %L where id = u(700)', repeat('x', 121)), 'place');
end $$;

-- Siapa yang boleh membaca dan menulis kode.
begin;
set local role authenticated;
do $$ begin
  perform login(1); assert (select count(*) from club_codes where league_id = u(700)) = 1, 'pemilik';
  perform login(7); assert (select count(*) from club_codes where league_id = u(700)) = 1, 'admin';
  perform login(6); assert (select count(*) from club_codes where league_id = u(700)) = 0, 'anggota';
  perform login(2); assert (select count(*) from club_codes where league_id = u(700)) = 0, 'orang luar';
  perform login(1);
  perform rejects('update club_codes set code = ''X''', 'permission denied');
  perform rejects('delete from club_codes', 'permission denied');
  perform rejects('select new_club_code()', 'permission denied');
end $$;
rollback;
begin;
select set_config('test.uid', '', true), set_config('test.kode', kode(700), true);
set local role anon;
do $$ begin
  assert (select count(*) from club_codes) = 0, 'anon membaca kode';
  assert (select name = 'Privat' and not joined from club_invite(current_setting('test.kode'))), 'undangan tanpa login';
  perform rejects('select join_with_code(current_setting(''test.kode''))', 'permission denied');
  perform rejects('select reset_club_code(u(700))', 'permission denied');
end $$;
rollback;
select login(1);
