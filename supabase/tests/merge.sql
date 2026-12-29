-- Uji merge, undo, dan klaim tamu. Setelah ranking.sql (memakai ganti, g, res, rest, rnd, sc, mv, rejects, login, pid).
-- User: 1 pemilik club, 2 admin club, 3 superadmin, 6 orang luar, 7 Dika, 8 Eko, 9 anggota biasa.
insert into auth.users (id, email) values (u(7), 'dika@x'), (u(8), 'eko@x'), (u(9), 'nina@x');
select login(1);
insert into leagues (id, name, owner_id) values (u(201), 'Senin', u(1)), (u(202), 'Rabu', u(1));
insert into league_users (league_id, user_id, status, role) values
  (u(201), u(2), 'member', 'admin'), (u(201), u(8), 'member', 'member'), (u(201), u(9), 'member', 'member');
insert into league_divisions (id, league_id, name, level, swap_down) values
  (u(211), u(201), 'Atas', 1, 1), (u(212), u(201), 'Bawah', 2, 1);
insert into players (id, display_name, owner_id)
  select u(220 + n), (array['D','P','Q','R','S','T','V','W'])[n], u(1) from generate_series(1, 8) n;
insert into league_members (league_id, player_id, division_id) values
  (u(201), u(221), u(211)), (u(201), u(222), u(211)), (u(201), u(223), u(212)), (u(201), u(224), u(212)),
  (u(201), pid(8), null), (u(202), u(221), null);

create function sesi(eid int, p int[], nm text default 'Sesi') returns void language sql as $$
  insert into events (id, league_id, owner_id, name, format, courts, scoring, player_ids, player_names, rounds, scores)
  select u(eid), u(201), u(1), nm, 'americano', 1, '{}', array_agg(id order by i), array_agg(display_name order by i),
         jsonb_build_array(rnd(0,'D','P','Q','R')), sc('0-1',15,9)
  from unnest(p) with ordinality x(n, i) join players on id = u(n) $$;
create function divisi(p uuid) returns uuid language sql as
  $$ select division_id from league_members where league_id = u(201) and player_id = p $$;
-- Semua yang boleh berubah karena merge, tanpa stempel waktu.
create function potret() returns jsonb language sql as $$
  select jsonb_build_object(
    'e', (select jsonb_object_agg(id, to_jsonb(e) - '{updated_at,updated_by,rounds_version}'::text[]) from events e),
    'r', (select jsonb_agg(to_jsonb(r) order by event_id, round, court) from match_results r),
    'm', (select jsonb_agg(jsonb_build_array(league_id, player_id, division_id) order by league_id, player_id) from league_members),
    'v', (select jsonb_agg(to_jsonb(v) order by id) from league_moves v),
    'u', (select jsonb_agg(jsonb_build_array(league_id, user_id, status, role) order by league_id, user_id) from league_users),
    'g', (select jsonb_agg(jsonb_build_array(id, display_name, merged_into) order by id) from players)) $$;
-- Bagian sesi yang tidak pernah boleh berubah.
create function isi() returns jsonb language sql as $$
  select jsonb_object_agg(id, jsonb_build_array(rounds, scores, teams, player_names, status)) from events $$;

-- 1. Merge menyeluruh lalu undo, termasuk Matchday terkunci dan yang berjalan
select sesi(231, '{221,222,223,224}');
select sesi(232, '{221,222,223,224}');
update events set status = 'finished' where id = u(232);
select sesi(233, '{221,222}'), sesi(234, '{223,224}');
update events set division_id = u(211), stage = 1, status = 'finished' where id = u(233);
update events set division_id = u(212), stage = 1, status = 'finished' where id = u(234);
select confirm_stage(u(201), 1, mv(221,212, 223,211),
  (select jsonb_object_agg(id, updated_at) from events where league_id = u(201) and stage = 1));
select sesi(235, '{224,221}');
update events set division_id = u(212), stage = 2 where id = u(235); -- sedang berjalan
select sesi(236, '{221,222,223,224}');
select replace_player(u(236), 0, u(221), u(225));

set role authenticated;
do $$
declare
  a jsonb := potret();
  b jsonb := isi();
  m uuid;
begin
  perform login(1);
  perform rejects('select admin_merge(u(221), pid(7))', 'superadmin');
  perform rejects('select do_merge(u(221), pid(7), null, null, false)', 'permission denied');
  perform rejects('select undo_merge(u(999))', 'not found');
  perform login(3);
  m := admin_merge(u(221), pid(7));
  assert isi() = b, 'jadwal, skor, dan nama tetap';
  assert not exists (select 1 from events where u(221) = any(player_ids || inactive_ids));
  assert (select count(*) from events where pid(7) = any(player_ids)) = 5;
  assert (g(236)).inactive_ids = array[pid(7)];
  assert not exists (select 1 from match_results where u(221) in (a1, a2, b1, b2));
  assert exists (select 1 from match_results where event_id = u(233) and a1 = pid(7)), 'Matchday terkunci ikut';
  assert divisi(pid(7)) = u(212) and divisi(u(221)) is null, 'akun mengambil tempat tamu';
  assert exists (select 1 from league_members where league_id = u(202) and player_id = pid(7));
  assert (select player_id from league_moves where league_id = u(201) and direction = 'down') = pid(7);
  assert (select cardinality(event_ids) from player_merges where id = m) = 5;

  perform rejects('select admin_merge(u(221), pid(8))', 'already merged');
  perform rejects('select admin_merge(u(226), u(221))', 'already merged');
  perform rejects('select admin_merge(pid(8), pid(7))', 'two accounts|only a guest');
  perform rejects('select admin_merge(u(226), u(226))', 'two different');

  -- Tamu yang sudah digabung tidak bisa dipakai lagi, dihapus, atau dilepas lewat API
  perform login(1);
  perform rejects($q$select sesi(239, '{221,222}')$q$, '"D" is now');
  perform rejects('update events set player_ids = player_ids || u(221) where id = u(231)', '"D" is now');
  perform rejects('insert into league_members (league_id, player_id) values (u(201), u(221))', '"D" is now');
  perform rejects('delete from players where id = u(221)', 'merged');
  perform rejects('update players set merged_into = null where id = u(221)', 'merged');
  perform rejects('update players set merged_into = u(222) where id = u(226)', 'merged');

  perform login(6);
  perform rejects(format('select undo_merge(%L)', m), 'can''t undo');
  perform login(7); -- pemilik akun
  perform undo_merge(m);
  assert potret() = a, 'undo sama persis';
  perform rejects(format('select undo_merge(%L)', m), 'already undone');
end $$;

-- 2. Sesi yang sama
do $$
declare a jsonb;
begin
  perform login(1);
  perform sesi(237, '{222,226}', 'Bareng');
  a := potret();
  perform login(3);
  perform rejects('select admin_merge(u(222), u(226))', 'both played in "Bareng"');
  assert potret() = a;
end $$;

-- 3. Keduanya punya divisi; Matchday berjalan
do $$
declare m uuid; a jsonb;
begin
  perform login(3);
  insert into league_members (league_id, player_id, division_id) values (u(201), u(227), u(211));
  a := potret();
  perform rejects('select admin_merge(u(222), u(227))', 'matchday has started');
  assert potret() = a;
  update events set stage = null, division_id = null where id = u(235);
  m := admin_merge(u(222), u(227));
  assert divisi(u(227)) = u(211) and divisi(u(222)) is null;
  update events set stage = 2, division_id = u(212) where id = u(235);
  perform rejects(format('select undo_merge(%L)', m), 'matchday has started');
  update events set stage = null, division_id = null where id = u(235);
  perform undo_merge(m);
  assert divisi(u(227)) = u(211) and divisi(u(222)) = u(211);
end $$;

-- 4. Pindah divisi dan sesi baru sesudah merge; berantai
do $$
declare m uuid; m2 uuid;
begin
  perform login(3);
  m := admin_merge(u(224), pid(8)); -- Eko sudah di roster, tanpa divisi
  assert divisi(pid(8)) = u(212), 'mengisi divisi kosong';
  update league_members set division_id = u(211) where league_id = u(201) and player_id = pid(8);
  insert into events (id, league_id, owner_id, name, format, courts, scoring, player_ids, player_names)
    values (u(238), u(201), u(3), 'Baru', 'americano', 1, '{}', array[pid(8)], '{Eko}');
  perform undo_merge(m);
  assert divisi(u(224)) = u(211), 'tamu mendapat tempat yang sekarang';
  assert exists (select 1 from league_members where league_id = u(201) and player_id = pid(8)) and divisi(pid(8)) is null;
  assert (g(238)).player_ids = array[pid(8)], 'sesi baru tetap milik akun';

  m := admin_merge(u(226), u(227));
  m2 := admin_merge(u(227), pid(8));
  assert (g(237)).player_ids[2] = pid(8);
  perform rejects(format('select undo_merge(%L)', m), 'Undo the merge into "eko" first');
  perform undo_merge(m2);
  perform undo_merge(m);
  assert (g(237)).player_ids[2] = u(226);

  -- Akun keluar dari club sesudah merge: tamu kembali, tanpa divisi
  m := admin_merge(u(223), pid(7));
  delete from league_members where league_id = u(201) and player_id = pid(7);
  perform undo_merge(m);
  assert exists (select 1 from league_members where league_id = u(201) and player_id = u(223)) and divisi(u(223)) is null;
  update league_members set division_id = u(211) where league_id = u(201) and player_id = u(223);
end $$;
reset role;
do $$ begin
  assert not has_table_privilege('authenticated', 'player_merges', 'insert,update,delete');
  assert not has_function_privilege('anon', 'undo_merge(uuid)', 'execute');
end $$;

-- 5. Klaim. Club 203: 1 pemilik, 2 admin, 8 Eko anggota. Tamu 241 X, 242 Y, 243 Z, 244 milik user 6.
select login(1);
insert into leagues (id, name, owner_id) values (u(203), 'Jumat', u(1)), (u(204), 'Lain', u(4));
insert into league_users (league_id, user_id, status, role) values
  (u(203), u(2), 'member', 'admin'), (u(203), u(8), 'member', 'member'), (u(203), u(9), 'member', 'member');
insert into players (id, display_name, owner_id)
  select u(240 + n), (array['X','Y','Z','Tamu6','X2'])[n], case when n = 4 then u(6) else u(1) end from generate_series(1, 5) n;
insert into league_members (league_id, player_id) values
  (u(203), u(241)), (u(203), u(242)), (u(203), u(243)), (u(203), u(245)), (u(204), u(243));
insert into events (id, league_id, owner_id, name, format, courts, scoring, player_ids, player_names, rounds, scores)
  values (u(251), u(203), u(1), 'Jumatan', 'americano', 1, '{}', array[u(241),u(242),u(243),u(245)], '{X,Y,Z,X2}',
          jsonb_build_array(rnd(0,'X','Y','Z','X2'), rnd(1,'Z','X','Y','X2')), sc('0-1',15,9) || sc('1-1',10,14));
create function tutup(kode text, q text) returns void language plpgsql security definer as
  $$ begin execute format('update guest_claims set %s where code = %L', q, kode); end $$;

set role authenticated;
do $$
declare
  a jsonb := potret();
  c text;
  c2 text;
  i jsonb;
  m uuid;
begin
  -- Siapa yang boleh membuat link
  perform login(9);
  perform rejects('select create_claim(u(203), u(241))', 'can''t');
  perform login(4); -- admin club lain
  perform rejects('select create_claim(u(203), u(241))', 'can''t');
  perform rejects('select create_claim(u(204), u(241))', 'can''t');
  perform login(2);
  perform rejects('select create_claim(u(203), u(243))', 'another club');
  perform rejects('select create_claim(null, u(241))', 'can''t'); -- bukan penambahnya
  perform rejects('select create_claim(u(203), pid(8))', 'can''t');
  perform rejects('select * from guest_claims', 'permission denied');
  c := create_claim(u(203), u(241));
  assert c ~ '^[0-9a-f]{32}$', c;
  c2 := create_claim(u(203), u(241));

  -- Dilihat tanpa login
  set local role anon;
  perform set_config('test.uid', '', false);
  perform rejects('select * from guest_claims', 'permission denied');
  perform rejects(format('select claim_info(%L)', c), 'newer link');
  perform rejects($q$select claim_info('salah')$q$, 'not valid');
  perform rejects(format('select claim_guest(%L)', c2), 'permission denied');
  i := claim_info(c2);
  assert i ->> 'name' = 'X' and i ->> 'club' = 'Jumat' and (i ->> 'matches')::int = 2, i::text;
  assert i -> 'recent' -> 0 @> '{"session":"Jumatan","partner":"Z","opponents":["Y","X2"],"for":14,"against":10}'
      or i -> 'recent' -> 0 @> '{"session":"Jumatan","partner":"Z","opponents":["Y","X2"],"for":10,"against":14}', i::text;
  assert i::text !~ '00000000-0000' and i::text !~ '@', 'tanpa ID atau email';
  set local role authenticated;

  -- Klaim, menjadi anggota, sekali pakai, lalu undo
  perform login(7);
  m := claim_guest(c2);
  assert (g(251)).player_ids[1] = pid(7);
  assert exists (select 1 from league_users where league_id = u(203) and user_id = u(7) and status = 'member');
  assert (select joined and started_by = u(2) and merged_by = u(7) from player_merges where id = m);
  perform login(6);
  perform rejects(format('select claim_guest(%L)', c2), 'already used');
  perform login(2); -- admin club
  perform undo_merge(m);
  assert potret() = a, 'klaim lalu undo sama persis';

  -- Sudah anggota: tetap anggota setelah undo
  c := create_claim(u(203), u(241));
  perform login(8);
  m := claim_guest(c);
  assert not (select joined from player_merges where id = m);
  perform undo_merge(m);
  assert potret() = a;

  -- Kedaluwarsa, dan tamu yang sudah dikeluarkan dari club
  perform login(2);
  c := create_claim(u(203), u(241));
  perform tutup(c, 'expires_at = now() - interval ''1 second''');
  perform rejects(format('select claim_info(%L)', c), 'expired');
  perform login(7);
  perform rejects(format('select claim_guest(%L)', c), 'expired');
  perform login(2);
  c := create_claim(u(203), u(241));
  delete from league_members where league_id = u(203) and player_id = u(241);
  perform login(7);
  perform rejects(format('select claim_guest(%L)', c), 'no longer in');
  perform login(1);
  insert into league_members (league_id, player_id) values (u(203), u(241));

  -- Penambah tamu tanpa club: tidak memasukkan ke club mana pun
  perform login(6);
  c := create_claim(null, u(244));
  perform login(7);
  m := claim_guest(c);
  assert not (select joined from player_merges where id = m);
  perform login(6); -- yang memulai
  perform undo_merge(m);
  assert potret() = a;
end $$;

-- Permintaan ke akun, dan gabung dua tamu
do $$
declare a jsonb := potret(); q jsonb; m uuid;
begin
  perform login(2);
  perform rejects('select create_claim(u(203), u(241), u(7))', 'isn''t a member');
  assert create_claim(u(203), u(241), u(8)) is null;
  perform login(9);
  assert my_claims() = '[]';
  perform login(8);
  q := my_claims();
  assert jsonb_array_length(q) = 1 and q -> 0 @> '{"guest":"X","club":"Jumat","matches":2}', q::text;
  perform login(9);
  perform rejects(format('select answer_claim(%L, true)', q -> 0 ->> 'id'), 'not found');
  perform login(8);
  assert answer_claim((q -> 0 ->> 'id')::uuid, false) is null;
  assert my_claims() = '[]' and potret() = a;
  perform rejects(format('select answer_claim(%L, true)', q -> 0 ->> 'id'), 'already answered');
  perform login(2);
  perform create_claim(u(203), u(241), u(8));
  perform login(8);
  m := answer_claim((my_claims() -> 0 ->> 'id')::uuid, true);
  assert (g(251)).player_ids[1] = pid(8) and my_claims() = '[]';
  perform undo_merge(m);
  assert potret() = a;

  -- Tamu dan akun di sesi yang sama: ditolak sejak permintaan dibuat
  perform login(1);
  insert into events (id, league_id, owner_id, name, format, courts, scoring, player_ids, player_names)
    values (u(252), u(203), u(1), 'Berdua', 'americano', 1, '{}', array[u(242), pid(8)], '{Y,eko}');
  perform login(2);
  perform rejects('select create_claim(u(203), u(242), u(8))', 'both played in "Berdua"');

  perform login(9);
  perform rejects('select merge_guests(u(203), u(245), u(226))', 'can''t');
  perform login(2);
  perform rejects('select merge_guests(u(203), u(241), pid(8))', 'their approval');
  perform rejects('select merge_guests(u(203), u(241), u(226))', 'can''t'); -- bukan di club ini
  perform rejects('select merge_guests(u(203), u(241), u(242))', 'both played in "Jumatan"');
  perform login(1);
  insert into players (id, display_name, owner_id) values (u(246), 'X lama', u(1));
  insert into league_members (league_id, player_id) values (u(203), u(246));
  a := potret();
  perform login(2);
  m := merge_guests(u(203), u(246), u(241));
  assert (select merged_into from players where id = u(246)) = u(241);
  perform undo_merge(m);
  assert potret() = a;
end $$;
reset role;
do $$ begin
  assert not has_function_privilege('anon', 'my_claims()', 'execute');
  assert not has_function_privilege('authenticated', 'self_player(uuid)', 'execute');
end $$;

-- 6. Temuan review. Club 206: 1 pemilik, 2 admin, 9 anggota. Divisi 216 Atas, 217 Bawah.
select login(1);
insert into leagues (id, name, owner_id) values (u(206), 'Sabtu', u(1));
insert into league_users (league_id, user_id, status, role) values
  (u(206), u(2), 'member', 'admin'), (u(206), u(7), 'pending', 'member');
insert into league_divisions (id, league_id, name, level, swap_down) values
  (u(216), u(206), 'Atas', 1, 1), (u(217), u(206), 'Bawah', 2, 1);
insert into players (id, display_name, owner_id)
  select u(280 + n), (array['A1','A2','B1','B2','Lepas'])[n], u(1) from generate_series(1, 5) n;
insert into league_members (league_id, player_id, division_id) values
  (u(206), u(281), null), (u(206), u(282), u(216)), (u(206), u(283), u(216)), (u(206), u(284), u(217));
create function main(eid int, d int, p int[]) returns void language sql as $$
  insert into events (id, league_id, owner_id, name, format, courts, scoring, status, division_id, stage, player_ids)
  values (u(eid), u(206), u(1), 'MD', 'americano', 1, '{}', 'finished', u(d), 1, (select array_agg(u(x)) from unnest(p) x)) $$;

set role authenticated;
do $$
declare a jsonb := potret(); m1 uuid; m2 uuid;
begin
  -- Mencaplok tamu orang lain lewat UPDATE roster
  perform login(6);
  insert into leagues (id, name, owner_id) values (u(207), 'Pencuri', u(6));
  insert into players (id, display_name, owner_id) values (u(287), 'Umpan', u(6));
  insert into league_members (league_id, player_id) values (u(207), u(287));
  perform rejects('update league_members set player_id = u(285) where league_id = u(207)', 'only add your own guests');
  delete from leagues where id = u(207);
  delete from players where id = u(287);
  -- Menautkan tamu ke akun orang lain tanpa persetujuannya
  perform rejects('update players set user_id = u(7) where id = u(244)', 'their approval');
  perform rejects($q$insert into players (display_name, owner_id, user_id) values ('Palsu', u(6), u(7))$q$, 'their approval');
  assert potret() = a;

  -- Satu akun mengklaim dua tamu di club yang sama; permintaan gabungnya kembali
  perform login(2);
  perform set_config('test.kode1', create_claim(u(206), u(281)), false);
  perform set_config('test.kode2', create_claim(u(206), u(282)), false);
  perform login(7);
  m1 := claim_guest(current_setting('test.kode1'));
  m2 := claim_guest(current_setting('test.kode2'));
  perform rejects(format('select undo_merge(%L)', m1), 'Undo the merge of "A2" first');
  perform undo_merge(m2);
  perform undo_merge(m1);
  assert potret() = a, 'dua klaim lalu undo, termasuk status pending';

  -- Link tanpa club: admin club yang tempatnya berubah tetap bisa membatalkan
  perform login(1);
  perform set_config('test.kode1', create_claim(null, u(282)), false);
  perform login(7);
  m1 := claim_guest(current_setting('test.kode1'));
  perform login(4);
  perform rejects(format('select undo_merge(%L)', m1), 'can''t undo');
  perform login(2);
  perform undo_merge(m1);
  assert potret() = a;

  -- Link dari admin yang sudah bukan admin
  perform set_config('test.kode1', create_claim(u(206), u(281)), false);
  perform login(1);
  update league_users set role = 'member' where league_id = u(206) and user_id = u(2);
  perform login(7);
  perform rejects(format('select claim_guest(%L)', current_setting('test.kode1')), 'can no longer');
  perform login(1);
  update league_users set role = 'admin' where league_id = u(206) and user_id = u(2);

  -- Tamu tujuan tidak bisa dihapus selama ada yang digabung ke dalamnya
  m1 := merge_guests(u(206), u(281), u(284));
  perform rejects('delete from players where id = u(284)', 'Undo the merge of "A1" first');
  perform undo_merge(m1);
end $$;

-- Klaim di tengah Matchday, promosi dikonfirmasi, lalu undo: riwayatnya ikut tamu
select login(1);
select main(261, 216, '{282,283}'), main(262, 217, '{284}');
do $$ begin
  perform login(3);
  perform set_config('test.m', admin_merge(u(283), pid(9))::text, false);
end $$;
select login(1);
select confirm_stage(u(206), 1, jsonb_build_array(
    jsonb_build_object('player_id', pid(9), 'to_division_id', u(217)),
    jsonb_build_object('player_id', u(284), 'to_division_id', u(216))),
  (select jsonb_object_agg(id, updated_at) from events where league_id = u(206)));
select undo_merge(current_setting('test.m')::uuid);
do $$ begin
  assert (select player_id from league_moves where league_id = u(206) and direction = 'down') = u(283), 'riwayat ikut tamu';
  assert (select division_id from league_members where league_id = u(206) and player_id = u(283)) = u(217);
end $$;
reset role;

-- Untuk uji dua sambungan di run.sh
select login(1);
insert into guest_claims (code, player_id, league_id, created_by) values ('rebutan', u(241), u(203), u(1));
