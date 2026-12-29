-- Uji update_league_player, remove_from_league, dan match_rules. Setelah sessions.sql.
-- User: 1 pemilik, 4 admin kedua (hanya liga 14), 5 anggota, 6 orang luar.
insert into auth.users (id, email) values (u(4), 'd@x'), (u(5), 'e@x'), (u(6), 'f@x');
create function pid(n int) returns uuid language sql as
  $$ select id from players where user_id = u(n) $$;
create function nama(p uuid) returns text language sql as
  $$ select display_name from players where id = p $$;

select login(1);
insert into leagues (id, name, owner_id) values (u(14), 'Orang', u(1)), (u(15), 'Kedua', u(1));
insert into league_users (league_id, user_id, status, role) values
  (u(14), u(4), 'member', 'admin'), (u(14), u(5), 'member', 'member'), (u(14), u(6), 'pending', 'member');
insert into league_divisions (id, league_id, name, level, swap_down)
  values (u(41), u(14), 'U', 1, 0), (u(42), u(14), 'L', 2, 0);
insert into players (id, display_name, owner_id) values
  (u(121), 'Budi', u(1)), (u(122), 'Cici', u(1)), (u(123), 'Dodi', u(1)), (u(124), 'Luar', u(1));
insert into league_members (league_id, player_id, division_id) values
  (u(14), u(121), u(41)), (u(14), u(122), null), (u(14), pid(5), null),
  (u(15), u(122), null), (u(15), u(123), null);
update players set display_name = 'Eka' where id = pid(5);

set role authenticated;
do $$
declare budi text := 'select update_league_player(u(14), u(121), ';
        cici text := 'select update_league_player(u(14), u(122), ';
begin
  -- Admin kedua: tamu milik pemilik, hanya di liga ini
  perform login(4);
  perform update_league_player(u(14), u(121), '  Budi S ', 'male');
  assert nama(u(121)) = 'Budi S', 'nama di-trim';
  assert (select gender from players where id = u(121)) = 'male';
  perform update_league_player(u(14), u(121), 'budi s');  -- ganti kapital namanya sendiri
  perform update_league_player(u(14), u(121), 'Budi');
  assert (select gender from players where id = u(121)) = 'male', 'null = tidak diubah';

  -- Tamu yang juga di liga lain
  perform rejects(cici || $q$'Baru')$q$, 'another league');
  perform rejects(cici || $q$null, 'female')$q$, 'another league');
  assert nama(u(122)) = 'Cici';

  -- Nama kembar: roster, akun, dan liga kedua
  perform rejects(budi || $q$' EKA ')$q$, 'already used');
  perform rejects(budi || $q$'cici')$q$, 'already used');
  perform rejects(budi || $q$'  ')$q$, 'empty');
  perform login(1);
  perform rejects(cici || $q$' BUDI ')$q$, 'already used');
  perform rejects(cici || $q$'dodi')$q$, 'already used'); -- hanya ada di liga 15
  perform update_league_player(u(14), u(122), 'Cica');

  -- Bukan orang liga ini (termasuk yang masih pending)
  perform rejects($q$select update_league_player(u(14), u(124), 'X')$q$, 'not in this league');
  perform rejects($q$select update_league_player(u(14), pid(6), null, 'male')$q$, 'not in this league');

  -- Akun: nama milik sendiri; gender hanya bila kosong
  perform rejects($q$select update_league_player(u(14), pid(5), 'X')$q$, 'Profile');
  perform update_league_player(u(14), pid(5), null, 'female');
  assert (select gender from players where id = pid(5)) = 'female';
  perform rejects($q$select update_league_player(u(14), pid(5), null, 'male')$q$, 'Profile');

  -- Anggota biasa & orang luar
  perform login(5);
  perform rejects(budi || $q$'X')$q$, 'Only league admins');
  perform rejects('select remove_from_league(u(14), u(122))', 'Only league admins');
  perform login(6);
  perform rejects('select remove_from_league(u(14), u(122))', 'Only league admins');

  -- Keluarkan
  perform login(4);
  perform rejects('select remove_from_league(u(14), pid(1))', 'owner');
  perform rejects('select remove_from_league(u(14), pid(4))', 'yourself');
  perform remove_from_league(u(14), u(122));
  assert not exists (select 1 from league_members where league_id = u(14) and player_id = u(122));
  assert exists (select 1 from league_members where league_id = u(15) and player_id = u(122)), 'liga lain utuh';

  -- Aturan Matchday & orang berdivisi dibekukan selama putaran berjalan
  update league_members set division_id = u(42) where league_id = u(14) and player_id = pid(5);
  update leagues set match_rules = '{"format":"mexicano"}' where id = u(14);
  insert into events (id, league_id, owner_id, name, format, courts, scoring, status, division_id, stage, player_ids)
    values (u(71), u(14), u(4), 'U1', 'americano', 1, '{}', 'finished', u(41), 1, array[u(121), pid(5)]);
  perform rejects($q$update leagues set match_rules = null where id = u(14)$q$, 'rules cannot change');
  update leagues set name = 'Orang 2', match_rules = '{"format":"mexicano"}' where id = u(14);
  perform rejects('select remove_from_league(u(14), pid(5))', 'matchday has started');
  assert exists (select 1 from league_users where league_id = u(14) and user_id = u(5)), 'akses tak ikut terhapus';

  insert into events (id, league_id, owner_id, name, format, courts, scoring, status, division_id, stage, player_ids)
    values (u(72), u(14), u(4), 'L1', 'americano', 1, '{}', 'finished', u(42), 1, array[pid(5)]);
  perform confirm_stage(u(14), 1, '[]',
    (select jsonb_object_agg(id, updated_at) from events where league_id = u(14)));
  update leagues set match_rules = null where id = u(14);
  perform remove_from_league(u(14), pid(5));
  assert not exists (select 1 from league_users where league_id = u(14) and user_id = u(5));
  assert not exists (select 1 from league_members where league_id = u(14) and player_id = pid(5));
  assert (select pid(5) = any(player_ids) from events where id = u(72)), 'hasil tetap ada';

  -- Orang luar tidak bisa mencaplok tamu/akun orang lain lewat liganya sendiri
  perform login(6);
  insert into leagues (id, name, owner_id) values (u(16), 'Milik 6', u(6));
  perform rejects('insert into league_members (league_id, player_id) values (u(16), u(124))', 'your own guests');
  perform rejects('insert into league_members (league_id, player_id) values (u(16), pid(5))', 'your own guests');
  insert into players (id, display_name, owner_id) values (u(126), 'Tamu 6', u(6));
  insert into league_members (league_id, player_id) values (u(16), u(126)), (u(16), pid(6));
  -- Admin kedua tetap bisa memindahkan tamu pemilik yang sudah di roster (upsert)
  perform login(4);
  insert into league_members (league_id, player_id, division_id) values (u(14), u(121), u(42))
    on conflict (league_id, player_id) do update set division_id = excluded.division_id;
  -- Akun yang sudah keluar tetapi masih di roster: gendernya bukan urusan admin
  perform login(1);
  perform invite_user(u(14), u(2));
  insert into league_members (league_id, player_id) values (u(14), pid(2));
  delete from league_users where league_id = u(14) and user_id = u(2);
  perform rejects($q$select update_league_player(u(14), pid(2), null, 'male')$q$, 'not in this league');

  -- Superadmin selalu boleh
  perform login(3);
  perform update_league_player(u(15), u(122), 'Cici');
end $$;
reset role;
do $$ begin
  assert not has_function_privilege('anon', 'update_league_player(uuid,uuid,text,text)', 'execute');
  assert not has_function_privilege('anon', 'remove_from_league(uuid,uuid)', 'execute');
end $$;
