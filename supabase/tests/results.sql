-- Uji match_results dan global_ranking. Setelah replace.sql (memakai ganti, g, rest, rnd, sc).
-- Hasil satu sesi: "ronde-lapangan" → [a1, a2, b1, b2, skor a, skor b], ID = nomor u().
create function res(eid int) returns jsonb language sql as $$
  select coalesce(jsonb_object_agg(round || '-' || court, jsonb_build_array(
    right(a1::text, 3)::int, right(a2::text, 3)::int, right(b1::text, 3)::int, right(b2::text, 3)::int,
    score_a, score_b)), '{}') from match_results where event_id = u(eid) $$;

set role authenticated;
do $$
declare
  r0 jsonb := rest(rnd(0,'A','B','C','D'), 'E');
  r1 jsonb := rest(rnd(1,'B','C','D','E'), 'A');
begin
  perform login(1);
  perform ganti(110, 'americano', jsonb_build_array(r0, r1), sc('0-1',15,9));
  assert res(110) = '{"0-1":[161,162,163,164,15,9]}', res(110)::text;

  perform save_session(u(110), 0, sc('0-1',10,14), '{}');
  assert res(110) = '{"0-1":[161,162,163,164,10,14]}', 'skor diubah: ' || res(110)::text;
  perform save_session(u(110), 0, sc('0-1',0,0), '{}');
  assert res(110) = '{}', '0-0 belum main';
  perform save_session(u(110), 0, sc('0-1',15,9), '{}');
  perform save_session(u(110), 0, '{}', array['0-1']);
  assert res(110) = '{}', 'skor dihapus';

  perform save_session(u(110), 0, sc('0-1',15,9), '{}');
  perform replace_player(u(110), 0, u(161), u(166));
  perform save_session(u(110), 1, sc('1-1',12,12), '{}');
  assert res(110) = '{"0-1":[161,162,163,164,15,9],"1-1":[162,163,164,165,12,12]}', res(110)::text;

  -- Jadwal diganti: tidak ada sisa ronde lama
  perform ganti(111, 'americano', jsonb_build_array(r0));
  perform save_session(u(111), 0, sc('5-1',7,3), '{}', jsonb_build_array(rnd(5,'E','D','C','B')));
  assert res(111) = '{"5-1":[165,164,163,162,7,3]}', res(111)::text;

  -- Merge tamu: ID diganti, nama ikut
  update events set player_ids[1] = u(166) where id = u(110);
  assert res(110) -> '0-1' -> 0 = '166', 'merge menunjuk akun';

  -- Nama kembar: yang pertama. Tanpa ID: tetap tercatat, tanpa menebak
  insert into events (id, owner_id, name, format, courts, scoring, player_ids, player_names, rounds, scores) values
    (u(112), u(1), 'Kembar', 'americano', 1, '{}', array[u(161),u(162),u(163),u(164),u(165)], '{A,B,C,D,A}',
     jsonb_build_array(rnd(0,'A','B','C','D')), sc('0-1',3,2)),
    (u(113), u(1), 'Lama', 'americano', 1, '{}', '{}', '{}',
     jsonb_build_array(rnd(0,'A','B','C','D')), sc('0-1',3,2));
  assert res(112) -> '0-1' -> 0 = '161';
  assert res(113) = '{"0-1":[null,null,null,null,3,2]}', res(113)::text;

  -- Skor yang tidak mungkin tidak boleh meracuni ranking semua orang
  insert into events (id, owner_id, name, format, courts, scoring, player_ids, player_names, rounds, scores)
  select u(115 + n::int), u(1), 'Mustahil', 'americano', 1, '{}', array[u(161),u(162),u(163),u(164)], '{A,B,C,D}',
         jsonb_build_array(rnd(0,'A','B','C','D')), jsonb_build_object('0-1', x)
  from unnest(array['{"a":1e400,"b":1}','{"a":"NaN","b":1}','{"a":1000001,"b":-1000000}','{"a":24,"b":-1}']::jsonb[])
       with ordinality t(x, n);
  assert res(116) || res(117) || res(118) || res(119) = '{}', 'skor mustahil: ' || (res(116) || res(117) || res(118) || res(119))::text;

  delete from players where id = u(165);
  assert res(111) = '{"5-1":[null,164,163,162,7,3]}', 'pemain dihapus: ' || res(111)::text;
  delete from events where id = u(111);
  assert res(111) = '{}', 'sesi dihapus';

  perform rejects('insert into match_results values (u(110), 9, 1, null, null, null, null, 1, 0)', 'permission denied');
  perform rejects('update match_results set score_a = 99', 'permission denied');
  perform rejects('delete from match_results', 'permission denied');
  perform rejects('select sync_match_results(e) from events e', 'permission denied');
end $$;
reset role;

-- Mengisi ulang tidak menyentuh sesinya.
create temp table before as select id, updated_at, updated_by from events;
select sync_match_results(e) from events e;
do $$ begin
  assert not exists (select 1 from before b join events e using (id)
    where (e.updated_at, e.updated_by) is distinct from (b.updated_at, b.updated_by));
end $$;

-- Data untuk pengisian awal: run.sh menjalankan schema.sql sekali lagi setelah ini.
alter table events disable trigger events_to_results;
insert into events (id, owner_id, name, format, courts, scoring, player_ids, player_names, rounds, scores) values
  (u(114), u(1), 'Rusak', 'americano', 1, '{}', '{}', '{}',
   jsonb_build_array(rnd(0,'A','B','C','D')), '{"0-1":{"a":"x","b":2}}'),
  (u(115), u(1), 'Baik', 'americano', 1, '{}', array[u(161),u(162),u(163),u(164)], '{A,B,C,D}',
   jsonb_build_array(rnd(0,'A','B','C','D')), sc('0-1',8,4));
alter table events enable trigger events_to_results;
