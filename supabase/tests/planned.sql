-- Uji sesi terencana. Setelah merge.sql (memakai u, login, rejects, pid, rnd, sc, potret).
-- User: 1 pemilik club 205, 2 admin, 7 dan 8 anggota, 6 orang luar, 9 pending.
select login(1);
insert into leagues (id, name, owner_id) values (u(205), 'Rencana', u(1));
insert into league_users (league_id, user_id, status, role) values
  (u(205), u(2), 'member', 'admin'), (u(205), u(7), 'member', 'member'),
  (u(205), u(8), 'member', 'member'), (u(205), u(9), 'pending', 'member');
insert into players (id, display_name, owner_id)
  select u(260 + n), (array['Budi','G2','G3','G4','G5'])[n], u(1) from generate_series(1, 5) n;
insert into players (id, display_name, owner_id) values (u(266), 'Tamu orang', u(6));
insert into league_members (league_id, player_id) select u(205), u(260 + n) from generate_series(1, 4) n;

create function rencana(eid int, cap int, acc text, p int[] default '{}') returns void language plpgsql as $$
declare x int;
begin
  insert into events (id, league_id, owner_id, name, format, courts, scoring, status, start_at, place, capacity, access)
  values (u(eid), u(205), u(1), 'Rencana', 'americano', 1, '{}', 'planned', now() + interval '1 day', 'GOR', cap, acc);
  foreach x in array p loop perform add_to_session(u(eid), u(x)); end loop;
end $$;
create function ikut(eid int) returns uuid[] language sql as $$ select player_ids from events where id = u(eid) $$;
create function antre(eid int) returns uuid[] language sql as $$ select wait_ids from events where id = u(eid) $$;

set role authenticated;
do $$
declare e text := 'select %s(u(261), %s)';
begin
  -- Penuh, antrean, batal
  perform login(1);
  perform rencana(271, 4, 'anyone', '{261,262}');
  perform login(6);
  assert join_session(u(271)) = '{"state":"in"}' and join_session(u(271)) = '{"state":"in"}';
  perform login(7);
  assert join_session(u(271)) ->> 'state' = 'in';
  assert ikut(271) = array[u(261), u(262), pid(6), pid(7)];
  assert not exists (select 1 from league_users where league_id = u(205) and user_id = u(6)), 'bukan anggota club';
  perform login(8);
  assert join_session(u(271)) ->> 'state' = 'full' and antre(271) = '{}';
  assert join_session(u(271), true) ->> 'state' = 'waiting' and join_session(u(271)) ->> 'state' = 'waiting';
  perform login(9);
  perform join_session(u(271), true);
  assert antre(271) = array[pid(8), pid(9)];
  perform leave_session(u(271)); -- dari antrean
  assert antre(271) = array[pid(8)] and cardinality(ikut(271)) = 4;
  perform join_session(u(271), true);
  perform login(6);
  perform leave_session(u(271));
  assert ikut(271) = array[u(261), u(262), pid(7), pid(8)] and antre(271) = array[pid(9)], 'antrean naik';
  assert (select cardinality(player_names) from events where id = u(271)) = 4;
  perform leave_session(u(271)); -- sudah tidak ikut: tidak apa-apa

  -- Bukan pengelola
  perform rejects('select add_to_session(u(271), pid(6))', 'Only the host');
  perform rejects('select remove_from_session(u(271), pid(7))', 'Only the host');
  perform rejects($q$select edit_plan(u(271), '{"name":"x"}')$q$, 'Only the host');
  perform rejects('select cancel_plan(u(271))', 'Only the host');
  perform rejects('select start_plan(u(271), ikut(271), ikut(271), ''{}'')', 'Only the host');

  -- Admin club: kapasitas dan orang
  perform login(2);
  perform rejects($q$select edit_plan(u(271), '{"capacity":3}')$q$, '4 to 32');
  perform edit_plan(u(271), '{"capacity":6,"place":" Senayan "}');
  assert cardinality(ikut(271)) = 5 and antre(271) = '{}', 'kapasitas dibesarkan';
  assert (select place from events where id = u(271)) = 'Senayan';
  perform rejects($q$select edit_plan(u(271), '{"capacity":4}')$q$, 'already joined');
  perform rejects($q$select edit_plan(u(271), '{"owner_id":"x"}')$q$, 'cannot be changed');
  perform add_to_session(u(271), u(263));
  perform rejects('select add_to_session(u(271), u(264))', 'full');
  perform rejects('select add_to_session(u(271), u(263))', 'already');
  perform remove_from_session(u(271), u(263));
  perform rejects('select add_to_session(u(271), pid(6))', 'join themselves');
  perform rejects('select add_to_session(u(271), u(266))', 'join themselves');
  perform rejects('select add_to_session(u(271), u(265))', 'join themselves'); -- tamu user 1, bukan di club
  perform login(1);
  perform add_to_session(u(271), u(265));
end $$;

-- Sesi club, nama kembar
do $$ begin
  perform login(1);
  perform rencana(272, 4, 'club', '{261}');
  perform login(6);
  perform rejects('select join_session(u(272))', 'club members');
  perform login(9);
  perform rejects('select join_session(u(272))', 'club members');
  perform login(7);
  update players set display_name = ' budi ' where id = pid(7);
  perform join_session(u(272));
  perform login(8);
  update players set display_name = 'BUDI' where id = pid(8);
  perform join_session(u(272));
  assert (select player_names from events where id = u(272)) = '{Budi,"budi 2","BUDI 3"}',
    (select player_names::text from events where id = u(272));
end $$;

-- PATCH langsung
do $$ begin
  perform login(1);
  perform rejects($q$update events set rounds = jsonb_build_array(rnd(0,'A','B','C','D')) where id = u(272)$q$, 'has not started');
  perform rejects($q$update events set status = 'live' where id = u(272)$q$, 'has not started');
  perform rejects($q$update events set status = 'finished' where id = u(272)$q$, 'has not started');
  perform rejects($q$update events set player_ids = '{}' where id = u(272)$q$, 'has not started');
  update events set description = 'Bawa bola' where id = u(272);
  perform rejects($q$update events set status = 'planned' where id = u(231)$q$, 'cannot be planned');
  perform rejects($q$insert into events (league_id, owner_id, name, format, courts, scoring, status, start_at, capacity, access, stage, division_id)
    values (u(201), u(1), 'x', 'americano', 1, '{}', 'planned', now(), 4, 'club', 3, u(211))$q$, 'matchday|division');
  perform rejects($q$insert into events (owner_id, name, format, courts, scoring, status) values (u(1), 'x', 'americano', 1, '{}', 'planned')$q$, 'needs a start');
end $$;

-- Mulai
do $$
declare s jsonb := '{"format":"mexicano","courts":1,"scoring":{"type":"point","points":24},"randomize_start":false,"standings_sort":"wins","tiebreak":"allow","compensate":false,"target_rounds":5}';
begin
  perform login(1);
  perform add_to_session(u(272), u(262));
  perform login(9);
  perform rejects('select join_session(u(272), true)', 'club members');
  perform login(1);
  perform edit_plan(u(272), '{"capacity":5}');
  perform add_to_session(u(272), u(263));
  perform rejects(format('select start_plan(u(272), array[u(261)], ikut(272), %L)', s), 'players changed');
  perform rejects(format('select start_plan(u(272), ikut(272), ikut(272) || u(264), %L)', s), 'players changed');
  perform rejects(format('select start_plan(u(272), ikut(272), (ikut(272))[1:3], %L)', s), 'at least 4');
  perform start_plan(u(272), ikut(272), array[pid(7), u(261), u(262), u(263)], s);
  assert (select status = 'live' and format = 'mexicano' and standings_sort = 'wins' and not compensate and target_rounds = 5 and wait_ids = '{}'
          from events where id = u(272));
  assert (select player_names from events where id = u(272)) = '{"budi 2",Budi,G2,G3}', 'nama mengikuti ID';
  assert (select start_at <= now() from events where id = u(272)), 'mulai lebih awal dari rencana';
  perform login(8);
  perform rejects('select join_session(u(272))', 'already started');
  perform rejects('select leave_session(u(272))', 'already started');
  perform login(1);
  perform rejects('select add_to_session(u(272), u(264))', 'already started');
  perform rejects('select cancel_plan(u(272))', 'already started');
  perform save_session(u(272), 0, sc('0-1', 15, 9), '{}', jsonb_build_array(rnd(0, 'budi 2', 'Budi', 'G2', 'G3')));
  assert (select a1 from match_results where event_id = u(272)) = pid(7), 'hasil masuk ke akun yang benar';
  update events set status = 'finished' where id = u(272);

  perform rencana(273, 4, 'anyone', '{261}');
  perform rejects($q$select edit_plan(u(273), '{"format":"mixicano","end_at":"2020-01-01"}')$q$, 'after it starts');
  perform edit_plan(u(273), '{"format":"mixicano","access":"anyone"}');
  assert (select visibility from events where id = u(273)) = 'public', 'sesi terbuka tampil di Explore';
  perform login(6);
  perform rejects('select join_session(u(273))', 'gender');
  perform login(1);
  perform cancel_plan(u(273));
  assert (select status from events where id = u(273)) = 'cancelled';
  perform rejects('select join_session(u(273))', 'was cancelled');
  perform rejects($q$update events set status = 'live' where id = u(273)$q$, 'cancelled');
end $$;

-- Merge tamu yang ikut dan yang mengantre
do $$
declare a jsonb; m uuid;
begin
  perform login(1);
  perform rencana(274, 4, 'anyone', '{261,262,263,264}');
  perform login(8);
  perform join_session(u(274), true);
  perform login(3);
  perform rejects('select admin_merge(u(264), pid(8))', 'both');
  a := potret();
  m := admin_merge(u(264), pid(7));
  assert pid(7) = any(ikut(274));
  perform undo_merge(m);
  assert potret() = a;
end $$;
reset role;
-- Tamu di antrean (hanya lewat data langsung: pengelola menambah ke tempat kosong)
begin;
select set_config('sicopa.plan', 'on', true);
update events set wait_ids = wait_ids || u(265) where id = u(274);
commit;
do $$
declare a jsonb := potret(); m uuid;
begin
  perform login(3);
  m := admin_merge(u(265), pid(6));
  assert antre(274) = array[pid(8), pid(6)];
  perform undo_merge(m);
  assert potret() = a;
end $$;
do $$ begin
  assert not has_function_privilege('anon', 'join_session(uuid,boolean)', 'execute');
  assert not has_function_privilege('authenticated', 'plan_save(events)', 'execute');
end $$;

-- Antrean sesi club hanya untuk anggota, juga bila keluar atau aksesnya diubah belakangan
do $$
begin
  perform login(1);
  perform rencana(276, 4, 'club', '{261,262,263,264}');
  perform login(7); perform join_session(u(276), true);
  perform login(8); perform join_session(u(276), true);
  update league_users set status = 'pending' where league_id = u(205) and user_id = u(7);
  perform login(1);
  perform remove_from_session(u(276), u(264));
  assert ikut(276) = array[u(261), u(262), u(263), pid(8)] and antre(276) = '{}', 'yang sudah keluar club tidak naik';
  update league_users set status = 'member' where league_id = u(205) and user_id = u(7);

  perform rencana(277, 4, 'anyone', '{261,262,263,264}');
  perform login(6); perform join_session(u(277), true);
  perform login(7); perform join_session(u(277), true);
  perform login(1);
  perform edit_plan(u(277), '{"access":"club"}');
  assert antre(277) = array[pid(7)], 'orang luar keluar dari antrean';
end $$;

-- Rencana baru hanya boleh memuat pembuatnya sendiri
set role authenticated;
do $$
declare q text := $q$insert into events (owner_id, name, format, courts, scoring, status, start_at, capacity, access, player_ids, player_names, inactive_ids, teams)
  values (u(6), 'x', 'americano', 1, '{}', 'planned', now(), 4, 'anyone', %L, %L, %L, %L)$q$;
begin
  perform login(6);
  perform rejects(format(q, array[pid(7)], '{Palsu}', '{}', '[]'), 'only include you');
  perform rejects(format(q, array[pid(6), pid(6)], '{a,b}', '{}', '[]'), 'only include you');
  perform rejects(format(q, array[pid(6)], '{a}', array[pid(6)], '[]'), 'can''t have matches');
  perform rejects(format(q, array[pid(6)], '{a}', '{}', '[["a","b"]]'), 'can''t have matches');
  execute format(q, array[pid(6)], '{a}', '{}', '[]');
end $$;
reset role;

-- Pasangan tim memakai nama lama → periksa ulang, bukan mulai dengan nama yang tidak ada
do $$
begin
  perform login(1);
  perform rencana(278, 4, 'anyone', '{261,262,263,264}');
  perform rejects($q$select start_plan(u(278), ikut(278), ikut(278), '{"format":"team_americano","teams":[["Budi","G2"],["G3","Lama"]]}')$q$, 'players changed');
  -- Tab lama menganggap PT409 "jadwal berubah" lalu memuat ulang tanpa henti.
  begin
    update events set rounds = '[1]' where id = u(278);
    assert false;
  exception when others then
    assert sqlstate <> 'PT409', 'tab lama berputar';
  end;
end $$;
-- Untuk uji dua sambungan di run.sh: satu tempat tersisa
select login(1);
select rencana(275, 4, 'anyone', '{261,262,263}');
