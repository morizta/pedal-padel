-- Uji save_session, versi ronde, dan kunci sesi selesai. Setelah divisions.sql.
select login(1);
insert into leagues (id, name, owner_id) values (u(12), 'Sesi', u(1));

create function rnd(i int, a text, b text, c text, d text) returns jsonb language sql as $$
  select jsonb_build_object('index', i, 'resting', '[]'::jsonb, 'matches', jsonb_build_array(
    jsonb_build_object('court', 1, 'teamA', jsonb_build_array(a, b), 'teamB', jsonb_build_array(c, d)))) $$;
create function sc(k text, a int, b int) returns jsonb language sql as
  $$ select jsonb_build_object(k, jsonb_build_object('a', a, 'b', b)) $$;
create function ses() returns events language sql as $$ select * from events where id = u(60) $$;

insert into events (id, league_id, owner_id, name, format, courts, scoring, player_ids, player_names)
  values (u(60), u(12), u(1), 'S', 'americano', 1, '{}', array[u(101), u(102)], '{A,B,C,D}');

set role authenticated;
do $$
declare r jsonb; r0 jsonb := rnd(0,'A','B','C','D'); r1 jsonb := rnd(1,'A','C','B','D');
        r1x jsonb := rnd(1,'A','D','B','C');
begin
  -- Jadwal awal
  r := save_session(u(60), 0, '{}', '{}', jsonb_build_array(r0, r1), '[]');
  assert (r->>'version')::int = 1, 'versi naik';
  perform rejects($q$select save_session(u(60), 0, '{}', '{}', '[]', '[]')$q$, 'schedule changed');

  -- Dua pencatat, match berbeda, versi sama
  r := save_session(u(60), 1, sc('0-1', 15, 9), '{}');
  r := save_session(u(60), 1, sc('1-1', 10, 14), '{}');
  assert r->'scores' = sc('0-1', 15, 9) || sc('1-1', 10, 14), 'keduanya ada';
  assert (r->>'version')::int = 1, 'skor tak menaikkan versi';
  assert (ses()).scores = r->'scores';

  perform rejects($q$select save_session(u(60), 1, sc('9-9', 1, 2), '{}')$q$, 'unknown match');
  perform rejects($q$select save_session(u(60), 0, sc('0-1', 1, 2), '{}')$q$, 'schedule changed');

  -- Ronde berskor tak boleh berubah/hilang
  perform rejects(format('select save_session(u(60), 1, ''{}'', ''{}'', %L, ''[]'')',
    jsonb_build_array(r0, r1x)), 'with scores');
  perform rejects(format('select save_session(u(60), 1, ''{}'', ''{}'', %L, ''[]'')',
    jsonb_build_array(r0)), 'with scores');
  assert jsonb_array_length((ses()).rounds) = 2;

  -- Hapus skor lalu ronde dalam satu simpanan
  r := save_session(u(60), 1, '{}', '{1-1}', jsonb_build_array(r0), '[]');
  assert r->'scores' = sc('0-1', 15, 9), 'hanya satu skor terhapus';
  assert (r->>'version')::int = 2;

  -- Tambah ronde + langsung skornya; 0-0 dianggap belum ada skor
  r := save_session(u(60), 2, sc('1-1', 0, 0), '{}', jsonb_build_array(r0, r1), '[]');
  r := save_session(u(60), 3, '{}', '{}', jsonb_build_array(r0, r1x), '[]');
  assert r->'scores' = sc('0-1', 15, 9), '0-0 ikut dibuang';

  -- Hapus skor + ronde, tambah ronde baru di nomor yang sama, langsung diisi
  r := save_session(u(60), 4, sc('1-1', 3, 5), '{}');
  r := save_session(u(60), 4, sc('1-1', 20, 4), '{1-1}', jsonb_build_array(r0, r1), '[]');
  assert r->'scores' = sc('0-1', 15, 9) || sc('1-1', 20, 4), 'skor ronde baru';
  r := save_session(u(60), 5, '{}', '{1-1}', jsonb_build_array(r0, r1x), '[]');

  -- Cara simpan aplikasi lama
  update events set rounds = jsonb_build_array(r0, r1), scores = sc('0-1', 15, 9) where id = u(60);
  assert (ses()).rounds_version = 7, 'cara lama menaikkan versi';
  update events set rounds_version = 99, name = 'S2' where id = u(60);
  assert (ses()).rounds_version = 7, 'versi tak bisa diatur dari luar';

  -- Bukan admin
  perform login(2);
  perform rejects($q$select save_session(u(60), 7, sc('0-1', 1, 2), '{}')$q$, 'no longer have access');
  perform login(1);

  -- Selesai = terkunci sampai Reopen
  update events set status = 'finished' where id = u(60);
  perform rejects($q$select save_session(u(60), 7, sc('0-1', 1, 2), '{}')$q$, 'finished');
  perform rejects($q$update events set scores = '{}' where id = u(60)$q$, 'finished');
  perform rejects($q$update events set rounds = '[]' where id = u(60)$q$, 'finished');
  update events set name = 'Nama', notes = 'x' where id = u(60);
  update events set rounds = jsonb_build_array(r0), player_ids = array[u(110), u(102)] where id = u(60); -- merge
  update events set status = 'live' where id = u(60);
  r := save_session(u(60), 8, sc('0-1', 1, 2), '{}');
  assert r->'scores' = sc('0-1', 1, 2);
end $$;
reset role;
do $$ begin
  assert not has_function_privilege('anon', 'save_session(uuid,int,jsonb,text[],jsonb,jsonb)', 'execute');
end $$;
