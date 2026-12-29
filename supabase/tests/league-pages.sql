-- Uji sesi divisi (division_id tanpa stage) dan league_moves. Setelah people.sql.
select login(1);
insert into leagues (id, name, owner_id) values (u(17), 'Halaman', u(1)), (u(18), 'Tetangga', u(1));
insert into league_divisions (id, league_id, name, level, swap_down) values
  (u(51), u(17), 'Atas', 1, 1), (u(52), u(17), 'Bawah', 2, 1), (u(59), u(18), 'Lain', 1, 0);
insert into players (id, display_name, owner_id)
  select u(140 + n), 'H' || n, u(1) from generate_series(1, 4) n;
insert into league_members (league_id, player_id, division_id) values
  (u(17), u(141), u(51)), (u(17), u(142), u(51)), (u(17), u(143), u(52)), (u(17), u(144), u(52));
create function ses17(eid int, d int, st int, stat text, lid int default 17) returns void language sql as $$
  insert into events (id, league_id, owner_id, name, format, courts, scoring, status, division_id, stage, player_ids)
  values (u(eid), u(lid), auth.uid(), 'E' || eid, 'americano', 1, '{}', stat, u(d), st,
          array[u(141), u(142), u(143), u(144)]) $$;
create function seen17() returns jsonb language sql as
  $$ select coalesce(jsonb_object_agg(id, updated_at), '{}') from events where league_id = u(17) and stage is not null $$;

set role authenticated;
do $$ begin
  perform login(1);
  -- Sesi divisi: boleh lebih dari satu, kapan saja
  perform ses17(81, 51, null, 'live');
  perform ses17(82, 51, null, 'live');
  perform rejects('select ses17(89, 59, null, ''live'')', 'not part of the league');
  perform rejects('select ses17(89, null, 1, ''live'')', 'no longer on that matchday');
  perform login(6);
  perform rejects('select ses17(89, 51, null, ''live'')', 'row-level|Only league admins');
  -- Tanpa liga pun tidak bisa menempel ke divisi
  perform rejects('select ses17(89, 51, null, ''live'', null)', 'Only league admins|not part');

  -- Sesi divisi tidak membekukan penempatan dan aturan
  perform login(1);
  update league_members set division_id = null where league_id = u(17) and player_id = u(141);
  update league_members set division_id = u(51) where league_id = u(17) and player_id = u(141);
  update leagues set match_rules = '{"format":"mexicano"}' where id = u(17);

  -- Matchday selesai, sesi divisi masih berjalan → tetap bisa dikonfirmasi
  perform ses17(83, 51, 1, 'finished');
  perform ses17(84, 52, 1, 'finished');
  perform rejects('select confirm_stage(u(17), 1, mv(142,52), seen17())', 'must match');
  assert (select count(*) from league_moves where league_id = u(17)) = 0, 'gagal tanpa jejak';
  perform confirm_stage(u(17), 1, mv(142,52, 143,51), seen17());
  assert (select count(*) from league_moves where league_id = u(17)) = 2;
  assert exists (select 1 from league_moves where league_id = u(17) and stage = 1 and player_id = u(142)
    and direction = 'down' and from_division_id = u(51) and to_division_id = u(52)
    and (player_name, from_name, to_name) = ('H2', 'Atas', 'Bawah')), 'turun';
  assert exists (select 1 from league_moves where league_id = u(17) and player_id = u(143)
    and direction = 'up' and from_name = 'Bawah' and to_name = 'Atas' and created_by = u(1)), 'naik';

  -- Setelah konfirmasi: hanya Matchday yang terkunci
  update events set scores = '{"0-1":{"a":1,"b":2}}', status = 'finished' where id = u(81);
  delete from events where id = u(82);
  assert not exists (select 1 from events where id = u(82));
  perform rejects('update events set status = ''live'' where id = u(83)', 'locked');

  -- Tanpa perpindahan → tanpa baris
  update league_divisions set swap_down = 0 where id = u(51);
  perform ses17(85, 51, 2, 'finished');
  perform ses17(86, 52, 2, 'finished');
  perform confirm_stage(u(17), 2, '[]', seen17());
  assert not exists (select 1 from league_moves where league_id = u(17) and stage = 2);

  -- Admin liga tidak bisa mengarang riwayat
  perform rejects($q$insert into league_moves (league_id, stage, direction, player_name, from_name, to_name)
    values (u(17), 9, 'up', 'X', 'A', 'B')$q$, 'row-level|permission');
  update league_moves set player_name = 'X' where league_id = u(17);
  delete from league_moves where league_id = u(17);
  assert (select count(*) from league_moves where league_id = u(17) and player_name <> 'X') = 2;
  perform login(3); -- merge tamu
  update league_moves set player_id = u(144) where player_id = u(143);
  assert exists (select 1 from league_moves where player_id = u(144) and player_name = 'H3');
end $$;
reset role;
set role anon;
do $$ begin
  assert (select count(*) from league_moves where league_id = u(17)) = 2, 'baca publik';
end $$;
reset role;

select login(1);
delete from league_divisions where id = u(52);
delete from players where id = u(142);
do $$ begin
  assert exists (select 1 from league_moves where league_id = u(17) and player_id is null
    and to_division_id is null and player_name = 'H2' and to_name = 'Bawah'), 'nama tetap ada';
  delete from leagues where id = u(17);
  assert not exists (select 1 from league_moves where league_id = u(17));
end $$;
