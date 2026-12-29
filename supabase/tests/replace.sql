-- Uji replace_player. Setelah league-pages.sql (memakai rnd, sc, mv, rejects, login).
select login(1);
insert into leagues (id, name, owner_id) values (u(19), 'Ganti', u(1));
insert into league_users (league_id, user_id, status, role) values
  (u(19), u(2), 'member', 'admin'), (u(19), u(6), 'member', 'member');
insert into players (id, display_name, owner_id, gender)
  select u(160 + n), (array['A','B','C','D','E','X','Y','a ','Fay'])[n], u(1),
         case when n = 9 then 'female' when n <> 7 then 'male' end
  from generate_series(1, 9) n;

create function ganti(eid int, fmt text, r jsonb, s jsonb default '{}') returns void language sql as $$
  insert into events (id, league_id, owner_id, name, format, courts, scoring, player_ids, player_names, rounds, scores)
  values (u(eid), u(19), u(1), 'G', fmt, 1, '{}', array[u(161),u(162),u(163),u(164),u(165)], '{A,B,C,D,E}', r, s) $$;
create function g(eid int) returns events language sql as $$ select * from events where id = u(eid) $$;
create function rest(r jsonb, who text) returns jsonb language sql as
  $$ select r || jsonb_build_object('resting', jsonb_build_array(who)) $$;

set role authenticated;
do $$
declare
  r jsonb;
  r0 jsonb := rest(rnd(0,'A','B','C','D'), 'E');
  r1 jsonb := rest(rnd(1,'B','C','D','E'), 'A');
  r2 jsonb := rest(rnd(2,'B','A','C','E'), 'D');
  -- dua lapangan, hanya satu berskor
  two jsonb := jsonb_build_object('index', 0, 'resting', '[]'::jsonb, 'matches',
    (rnd(0,'A','B','C','D') -> 'matches') || jsonb_build_array(jsonb_build_object(
      'court', 2, 'teamA', '["E","F"]'::jsonb, 'teamB', '["G","H"]'::jsonb)));
begin
  perform login(1);
  perform ganti(90, 'americano', jsonb_build_array(r0, r1, r2), sc('0-1',15,9) || sc('1-1',0,0));
  perform rejects('select replace_player(u(90), 7, u(161), u(166))', 'schedule changed');
  perform rejects('select replace_player(u(90), 0, u(166), u(167))', 'isn.t playing');
  perform rejects('select replace_player(u(90), 0, u(161), u(162))', 'B is already in this session');
  perform rejects('select replace_player(u(90), 0, u(162), u(168))', 'someone named');
  perform rejects('select replace_player(u(90), 0, u(161), u(999))', 'not found');
  perform login(6);
  perform rejects('select replace_player(u(90), 0, u(161), u(166))', 'no longer have access');

  -- Admin liga yang bukan pembuat sesi
  perform login(2);
  r := replace_player(u(90), 0, u(161), u(166));
  assert r -> 'changed' = '[1, 2]', r::text;
  assert (g(90)).rounds = jsonb_build_array(r0,
    rest(rnd(1,'B','C','D','E'), 'X'), rest(rnd(2,'B','X','C','E'), 'D')), (g(90)).rounds::text;
  assert (g(90)).rounds_version = 1;
  assert (g(90)).player_names = '{A,B,C,D,E,X}' and (g(90)).inactive_ids = array[u(161)];
  assert (g(90)).scores ? '0-1', 'skor tetap';

  -- Berantai, dan yang keluar tidak bisa kembali
  perform replace_player(u(90), 1, u(166), u(167));
  assert (g(90)).inactive_ids = array[u(161), u(166)];
  assert (g(90)).player_ids[6:7] = array[u(166), u(167)];
  perform rejects('select replace_player(u(90), 2, u(167), u(161))', 'A is already in');
  perform rejects('select replace_player(u(90), 2, u(161), u(169))', 'isn.t playing');

  -- Semua berskor / sebagian berskor: ronde tetap, versi tetap naik
  perform login(1);
  perform ganti(91, 'mexicano', jsonb_build_array(r0), sc('0-1',15,9));
  assert replace_player(u(91), 0, u(161), u(166)) -> 'changed' = '[]';
  assert (g(91)).rounds = jsonb_build_array(r0) and (g(91)).rounds_version = 1, 'HP lain dimuat ulang';
  perform rejects('select save_session(u(91), 0, ''{}'', ''{}'')', 'schedule changed');
  perform ganti(92, 'americano', jsonb_build_array(two), sc('0-2',15,9));
  assert replace_player(u(92), 0, u(161), u(166)) -> 'changed' = '[]';
  -- Jadwal belum dibuat
  perform ganti(93, 'americano', '[]');
  assert replace_player(u(93), 0, u(161), u(166)) -> 'changed' = '[]';

  perform ganti(94, 'team_americano', jsonb_build_array(r0));
  perform rejects('select replace_player(u(94), 0, u(161), u(166))', 'fixed partners');
  perform ganti(95, 'mixicano', jsonb_build_array(r0));
  perform rejects('select replace_player(u(95), 0, u(161), u(169))', 'same gender');
  perform rejects('select replace_player(u(95), 0, u(161), u(167))', 'same gender'); -- kosong
  perform replace_player(u(95), 0, u(161), u(166));

  update events set status = 'finished' where id = u(91);
  perform rejects('select replace_player(u(91), 1, u(162), u(167))', 'finished');
end $$;
reset role;

-- Matchday: yang keluar masih anggota divisi, penggantinya bukan.
select login(1);
insert into league_divisions (id, league_id, name, level, swap_down) values
  (u(61), u(19), 'Atas', 1, 1), (u(62), u(19), 'Bawah', 2, 1);
insert into league_members (league_id, player_id, division_id) values
  (u(19), u(161), u(61)), (u(19), u(162), u(61)), (u(19), u(163), u(62)), (u(19), u(164), u(62)), (u(19), u(166), null);
create function seen19() returns jsonb language sql as
  $$ select coalesce(jsonb_object_agg(id, updated_at), '{}') from events where league_id = u(19) and stage is not null $$;
set role authenticated;
do $$ begin
  perform ganti(96, 'americano', jsonb_build_array(rnd(0,'A','B','C','D')), sc('0-1',15,9));
  update events set division_id = u(61), stage = 1 where id = u(96);
  perform ganti(97, 'americano', '[]');
  update events set division_id = u(62), stage = 1 where id = u(97);
  perform replace_player(u(96), 0, u(161), u(166));
  update events set status = 'finished' where id in (u(96), u(97));
  perform rejects('select confirm_stage(u(19), 1, mv(166,62, 163,61), seen19())', 'invalid move');
  perform confirm_stage(u(19), 1, mv(161,62, 163,61), seen19());
  perform rejects('select replace_player(u(96), 1, u(162), u(167))', 'finished|locked');
end $$;
reset role;
do $$ begin
  assert not has_function_privilege('anon', 'replace_player(uuid,int,uuid,uuid)', 'execute');
end $$;
