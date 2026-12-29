-- Uji divisi: confirm_stage, kunci hasil, RLS. Dijalankan oleh run.sh.
create function u(n int) returns uuid language sql immutable as
  $$ select ('00000000-0000-0000-0000-' || lpad(n::text, 12, '0'))::uuid $$;

create function login(n int) returns void language sql as
  $$ select set_config('test.uid', u(n)::text, false) $$;

-- Harus gagal DENGAN pesan yang cocok; perubahan di dalamnya otomatis dibatalkan.
create function rejects(q text, msg text) returns void language plpgsql as $$
begin
  begin
    execute q;
  exception when others then
    if sqlerrm !~* msg then
      raise exception 'salah alasan untuk [%]: %', q, sqlerrm;
    end if;
    return;
  end;
  raise exception 'seharusnya ditolak: %', q;
end $$;

create function mv(variadic p int[]) returns jsonb language sql as $$ -- (pemain, divisi)*
  select coalesce(jsonb_agg(jsonb_build_object(
    'player_id', u(p[i]), 'to_division_id', u(p[i + 1]))), '[]')
  from generate_series(1, coalesce(array_length(p, 1), 0), 2) i $$;

create function div_of(p int) returns uuid language sql as
  $$ select division_id from league_members where league_id = u(10) and player_id = u(p) $$;

-- User: 1 owner, 2 bukan anggota, 3 superadmin
insert into auth.users (id, email) values (u(1), 'a@x'), (u(2), 'b@x'), (u(3), 'c@x');
insert into superadmins (user_id) values (u(3));
insert into leagues (id, name, owner_id) values (u(10), 'Induk', u(1)), (u(11), 'Lain', u(1));
-- Level berlubang (1, 2, 4), seperti setelah divisi tengah dihapus.
insert into league_divisions (id, league_id, name, level, swap_down) values
  (u(21), u(10), 'U', 1, 1), (u(22), u(10), 'M', 2, 1), (u(23), u(10), 'L', 4, 1),
  (u(29), u(11), 'Lain', 1, 1);
insert into players (id, display_name, owner_id)
  select u(100 + n), 'P' || n, u(1) from generate_series(1, 10) n;
insert into league_members (league_id, player_id, division_id)
  select u(10), u(100 + n), u(21 + (n - 1) / 3) from generate_series(1, 9) n;
insert into league_members (league_id, player_id, division_id) values (u(11), u(110), u(29));

-- Waktu ubah tiap sesi, seperti yang dilihat admin saat review.
create function seen() returns jsonb language sql as
  $$ select coalesce(jsonb_object_agg(id, updated_at), '{}') from events where league_id = u(10) $$;

create function add_event(eid int, d int, st int, p int[]) returns void language sql as $$
  insert into events (id, league_id, owner_id, name, format, courts, scoring, status,
                      division_id, stage, player_ids)
  values (u(eid), u(10), u(1), 'E', 'americano', 1, '{}', 'finished', u(d), st,
          (select array_agg(u(x)) from unnest(p) x)) $$;

select login(1);

do $$
declare ok jsonb := mv(103,22, 104,21, 106,23, 107,22);
        call text := 'select confirm_stage(u(10), 1, %L, seen())';
begin
  -- Insert event tidak sah
  perform rejects('select add_event(39, 21, 2, array[101])', 'matchday');
  perform rejects('select add_event(39, 29, 1, array[101])', 'matchday');

  perform add_event(31, 21, 1, array[101, 102, 103]);
  perform add_event(32, 22, 1, array[104, 105, 106]);
  perform rejects(format(call, ok), 'must finish'); -- divisi L belum punya event
  perform add_event(33, 23, 1, array[107, 108]); -- 109 absen
  perform rejects('select add_event(39, 21, 1, array[101])', 'duplicate key');

  update events set status = 'live' where id = u(33);
  perform rejects(format(call, ok), 'must finish');
  update events set status = 'finished' where id = u(33);

  perform rejects(format(call, mv(103,22, 104,21, 106,23, 110,22)), 'invalid move'); -- liga lain
  perform rejects(format(call, mv(103,22, 104,21, 106,23, 109,22)), 'invalid move'); -- absen
  perform rejects(format(call, mv(103,22, 104,21, 102,23, 107,22)), 'invalid move'); -- lompat
  perform rejects(format(call, mv(103,22, 104,21, 106,29, 107,22)), 'invalid move'); -- divisi liga lain
  perform rejects(format(call, mv(103,22, 104,21, 104,23, 107,22)), 'twice');
  perform rejects(format(call, mv(103,22, 104,21)), 'number');
  perform rejects(format(call, mv(103,22, 102,22, 104,21, 105,21, 106,23, 107,22)), 'number');
  perform rejects('select confirm_stage(u(10), 1, null, seen())', 'number');

  perform login(2);
  perform rejects(format(call, ok), 'admin');
  perform set_config('test.uid', '', false);
  perform rejects(format(call, ok), 'admin');
  perform login(1);

  assert (select current_stage from leagues where id = u(10)) = 1, 'penolakan tak boleh mengubah putaran';
  assert div_of(103) = u(21), 'penolakan tak boleh memindahkan pemain';

  perform rejects(format('select confirm_stage(u(10), 1, %L, %L)', ok, seen() - u(32)::text), 'results changed');
  perform rejects(format('select confirm_stage(u(10), 1, %L, %L)', ok,
    seen() || jsonb_build_object(u(32), now() - interval '1 second')), 'results changed');
  perform rejects(format('select confirm_stage(u(10), 1, %L, null)', ok), 'results changed');

  assert confirm_stage(u(10), 1, ok, seen()) = 2, 'mengembalikan putaran baru';
  assert (select current_stage from leagues where id = u(10)) = 2;
  assert div_of(103) = u(22) and div_of(104) = u(21), 'batas U/M';
  assert div_of(106) = u(23) and div_of(107) = u(22), 'batas M/L';
  assert div_of(109) = u(23), 'absen tetap';
  assert (select bool_and(c = 3) from (select count(*) c from league_members
          where league_id = u(10) group by division_id) x), 'ukuran divisi tetap';

  perform rejects(format(call, ok), 'already'); -- klik kedua
end $$;

-- Kunci hasil
do $$
declare q text := 'update events set %s where id = u(31)';
begin
  perform rejects(format(q, $q$scores = '{"0-1":{"a":1,"b":2}}'$q$), 'locked');
  perform rejects(format(q, $q$status = 'live'$q$), 'locked');
  perform rejects(format(q, 'stage = 2'), 'locked');
  perform rejects(format(q, 'stage = null, division_id = null'), 'locked');
  perform rejects(format(q, 'league_id = null'), 'locked');
  perform rejects(format(q, $q$standings_sort = 'wins'$q$), 'locked');
  perform rejects(format(q, 'compensate = false'), 'locked');
  perform rejects(format(q, $q$rounds = '[1]'$q$), 'locked');
  perform rejects(format(q, $q$teams = '[1]'$q$), 'locked');
  perform rejects(format(q, $q$player_names = '{X}'$q$), 'locked');
  perform rejects('delete from events where id = u(31)', 'locked');
  -- Merge tamu: ID ikut berubah
  update events set rounds = '[1]', player_names = '{X}',
    player_ids = array_replace(player_ids, u(101), u(110)) where id = u(31);
  assert (select rounds = '[1]' from events where id = u(31)), 'merge boleh';
  update events set name = 'Nama baru' where id = u(31);
end $$;

-- Event biasa tidak terpengaruh
insert into events (id, league_id, owner_id, name, format, courts, scoring)
  values (u(40), u(10), u(1), 'Biasa', 'americano', 1, '{}');
update events set scores = '{"0-1":{"a":1,"b":2}}', status = 'finished' where id = u(40);
update events set status = 'live' where id = u(40);
delete from events where id = u(40);

-- Orang luar tak boleh menempati slot event divisi liga lain
do $$ begin
  perform login(2);
  insert into events (id, owner_id, name, format, courts, scoring, status)
    values (u(41), u(2), 'Lepas', 'americano', 1, '{}', 'finished');
  perform rejects('update events set league_id = u(10), division_id = u(21), stage = 2 where id = u(41)', 'admin');
  delete from events where id = u(41);
  perform login(1);
end $$;

-- Superadmin bukan anggota liga boleh konfirmasi
select add_event(51, 21, 2, array[101, 102, 104]);
select add_event(52, 22, 2, array[103, 105, 107]);
select add_event(53, 23, 2, array[106, 108, 109]);
-- Penempatan dibekukan selama putaran sudah punya event
do $$ begin
  perform rejects('delete from league_members where league_id = u(10) and player_id = u(101)', 'has started');
  perform rejects('update league_members set division_id = null where league_id = u(10) and player_id = u(101)', 'has started');
  perform rejects('insert into league_members (league_id, player_id, division_id) values (u(10), u(110), u(21))', 'has started');
  insert into league_members (league_id, player_id) values (u(10), u(110)); -- roster biasa tetap boleh
  delete from league_members where league_id = u(10) and player_id = u(110);
  -- Merge tamu (superadmin) memindahkan divisi, lalu menghapus tamu
  perform login(3);
  insert into league_members (league_id, player_id, division_id) values (u(10), u(110), u(23));
  delete from league_members where league_id = u(10) and player_id = u(110);
end $$;
do $$ begin
  perform login(3);
  assert confirm_stage(u(10), 2, mv(101,22, 103,21, 105,23, 106,22), seen()) = 3;
end $$;

-- RLS
set role authenticated;
select login(2);
do $$ begin
  assert (select count(*) from league_divisions) = 4, 'baca publik';
  perform rejects($q$insert into league_divisions (league_id, name, level) values (u(10), 'X', 9)$q$,
    'row-level security');
end $$;
select login(1);
insert into league_divisions (id, league_id, name, level) values (u(24), u(10), 'Baru', 9);
do $$ begin
  assert (select swap_down = 3 and created_by = u(1) from league_divisions where id = u(24)),
    'default & audit';
end $$;
-- Tukar urutan dua divisi dalam satu perintah (dipakai tombol geser)
insert into league_divisions (id, league_id, name, level, swap_down)
  values (u(24), u(10), 'Baru', 4, 1), (u(23), u(10), 'L', 9, 3)
  on conflict (id) do update set level = excluded.level, swap_down = excluded.swap_down;
do $$ begin
  assert (select level from league_divisions where id = u(24)) = 4, 'urutan tertukar';
  perform rejects('update league_divisions set level = 1 where id = u(24)', 'duplicate key');
end $$;
delete from league_divisions where id = u(24);
reset role;

-- Hapus berantai tetap jalan walau event terkunci
delete from league_divisions where id = u(23);
do $$ begin
  assert (select division_id is null and stage = 1 from events where id = u(33));
  assert (select count(*) from league_members where league_id = u(10) and division_id is null) = 3;
  perform rejects('delete from events where id = u(33)', 'locked');
end $$;
begin;
delete from leagues where id = u(10);
do $$ begin assert (select league_id is null from events where id = u(31)); end $$;
rollback;
begin;
delete from auth.users where id = u(1);
do $$ begin assert not exists (select 1 from events where id = u(31)); end $$;
rollback;
