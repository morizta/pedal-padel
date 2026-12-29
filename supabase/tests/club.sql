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

-- Ranking club = klasemen di aplikasi (club-ranking-fixture.json).
\set fx `cat "$FIXTURE"`
begin;
select set_config('test.fx', :'fx', true);
insert into leagues (id, name, owner_id) values (u(730), 'Ranking', u(1)), (u(731), 'Kosong', u(1));
insert into players (id, display_name, owner_id) select u(740 + n), 'C' || n, u(1) from generate_series(1, 9) n;
-- Satu sesi per match, satu per hari mulai 1 Januari; dimasukkan dari yang terbaru.
insert into events (id, league_id, owner_id, name, format, courts, scoring, created_at, player_ids, player_names, rounds, scores)
select u(760 + i::int), u(730), u(1), 'C' || i, 'americano', 1, '{}', '2026-01-01'::timestamptz + (i - 1) * interval '1 day',
       array(select u(740 + (m ->> k)::int) from generate_series(0, 3) k),
       array(select 'C' || (m ->> k) from generate_series(0, 3) k),
       jsonb_build_array(rnd(0, 'C' || (m ->> 0), 'C' || (m ->> 1), 'C' || (m ->> 2), 'C' || (m ->> 3))),
       sc('0-1', (m ->> 4)::int, (m ->> 5)::int)
from jsonb_array_elements(current_setting('test.fx')::jsonb -> 'matches') with ordinality t(m, i)
order by i desc;

create function cr(since timestamptz default null) returns jsonb language sql as $$
  select coalesce(jsonb_object_agg(right(name, 1), jsonb_build_array(rank, points, diff, played, wins, losses, ties)), '{}')
  from club_ranking(u(730), since) $$;
do $$
declare want jsonb := current_setting('test.fx')::jsonb -> 'standings'; r record; before jsonb;
begin
  assert cr() = want, 'beda dengan klasemen: ' || cr()::text;
  assert (select count(*) from club_ranking(u(731))) = 0;
  -- Sesi ke-12 dan ke-13 saja.
  assert (select count(*) from club_ranking(u(730), '2026-01-12')) = 7, 'batas waktu';
  assert cr('2026-01-13') -> '7' = '[1,20,16,1,1,0,0]', 'batas waktu termasuk awalnya';
  assert cr('2026-02-01') = '{}';

  -- Posisi sebelumnya = urutan tanpa sesi terakhir; pemain baru belum punya.
  select prev_rank into r from club_ranking(u(730)) where name = 'C7';
  assert r.prev_rank is null, 'pemain baru';
  create temp table prev as select name, prev_rank from club_ranking(u(730)) where prev_rank is not null;
  delete from match_results where event_id = u(773);
  assert (select count(*) from prev) = 6 and not exists (
    select 1 from prev p join club_ranking(u(730)) c using (name) where c.rank <> p.prev_rank), 'prev_rank';

  -- Divisi: nomor sendiri-sendiri; anggota yang belum main bernilai 0; sisanya tanpa divisi.
  insert into league_divisions (id, league_id, name, level, swap_down) values (u(735), u(730), 'U', 1, 1), (u(736), u(730), 'L', 2, 1);
  insert into league_members (league_id, player_id, division_id) values
    (u(730), u(745), u(735)), (u(730), u(741), u(735)), (u(730), u(743), u(736)), (u(730), u(749), u(736));
  assert (select jsonb_object_agg(right(name, 1), rank) from club_ranking(u(730)))
    = '{"1":1,"5":2,"3":1,"9":2,"4":1,"2":2,"6":3}', 'divisi';
  assert (select points = 0 and played = 0 and prev_rank is null from club_ranking(u(730)) where name = 'C9');

  -- Main tetapi 0 poin tetap di atas yang belum pernah main, dan tidak dianggap turun.
  update match_results set score_a = 0, score_b = 0 where event_id in (select id from events where league_id = u(730));
  assert (select rank = 1 and prev_rank = 1 from club_ranking(u(730)) where name = 'C3')
    and (select rank = 2 from club_ranking(u(730)) where name = 'C9'), 'nol poin';
  -- Pemain yang sudah dihapus dilewati, lawannya tetap dihitung.
  update match_results set a1 = null where event_id = u(761);
  assert (select played from club_ranking(u(730)) where name = 'C2') = 8;
end $$;

-- Tamu yang digabung tampil sebagai akunnya.
do $$ begin
  perform login(3);
  perform admin_merge(u(746), pid(9));
  assert exists (select 1 from club_ranking(u(730)) where player_id = pid(9) and played = 8), 'merge';
  assert not exists (select 1 from club_ranking(u(730)) where player_id = u(746));
end $$;
set local role anon;
do $$ begin assert (select count(*) from club_ranking(u(730))) > 0, 'tanpa login'; end $$;
rollback;
select login(1);
