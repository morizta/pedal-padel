-- Uji notifikasi. Setelah club.sql; memakai club 205, tamu 261-264, dan rencana() dari planned.sql.
-- User: 1 pemilik, 2 admin, 7 dan 8 anggota, 6 orang luar, 9 pending.
do $$ begin
  assert not exists (select 1 from league_users where league_id = u(205) and user_id = u(6)), 'syarat awal';
end $$;
insert into players (id, display_name, owner_id) values (u(270), 'Tamu Kabar', u(1));
insert into league_members (league_id, player_id) values (u(205), u(270));
truncate notifications cascade;
-- Yang belum dibaca, urut abjad. security definer: memeriksa milik orang lain.
create function kabar(n int) returns text language sql security definer set search_path = public as $$
  select coalesce(string_agg(kind, ',' order by kind), '') from notifications where user_id = u(n) and read_at is null $$;
create function isi_kabar(n int, k text) returns jsonb language sql security definer set search_path = public as $$
  select data from notifications where user_id = u(n) and kind = k and read_at is null $$;
create function kosongkan() returns void language sql security definer set search_path = public as $$ delete from notifications $$;

set role authenticated;
do $$
declare t timestamptz := date_trunc('hour', now()) + interval '3 days';
begin
  -- Rencana baru di club: anggota saja, bukan pembuatnya, bukan yang pending
  perform login(1);
  perform rencana(801, 4, 'anyone', '{261,262,263}');
  assert kabar(1) = '' and kabar(2) = 'new_session' and kabar(7) = 'new_session' and kabar(9) = '' and kabar(6) = '';
  assert isi_kabar(2, 'new_session') @> '{"name":"Rencana","place":"GOR","club":"Rencana"}';
  perform kosongkan();

  -- Naik dari antrean; yang batal sendiri tidak diberi tahu
  perform login(7); perform join_session(u(801));
  perform login(8); perform join_session(u(801), true);
  assert kabar(7) = '' and kabar(8) = '';
  perform login(7); perform leave_session(u(801));
  assert kabar(8) = 'spot' and kabar(7) = '' and kabar(1) = '', kabar(8) || '/' || kabar(7);

  -- Diubah sebelum dibaca: kabar lama ikut benar, tanpa kabar kedua
  perform login(1);
  perform edit_plan(u(801), jsonb_build_object('place', 'Z', 'start_at', t + interval '1 hour'));
  assert kabar(8) = 'spot' and isi_kabar(8, 'spot') @> '{"place":"Z"}'
     and (isi_kabar(8, 'spot') ->> 'start_at')::timestamptz = t + interval '1 hour', kabar(8);
  perform login(8); perform read_notifications(array(select id from notifications));

  -- Perubahan beruntun memperbarui satu baris
  perform login(1);
  perform edit_plan(u(801), '{"place":"A"}');
  assert isi_kabar(8, 'changed') @> '{"place":"A","time":false}';
  perform edit_plan(u(801), jsonb_build_object('place', 'B', 'start_at', t));
  assert isi_kabar(8, 'changed') @> '{"place":"B","time":true}' and kabar(1) = '';
  -- Hanya tempat yang berubah lagi: jam baru yang belum dibaca tetap disebut
  perform edit_plan(u(801), '{"place":"C"}');
  assert isi_kabar(8, 'changed') @> '{"place":"C","time":true}', 'jam yang belum dibaca';
  perform edit_plan(u(801), '{"notes":"x"}');
  assert kabar(8) = 'changed';

  -- Hak: hanya miliknya, tanpa tulis langsung
  perform login(7);
  assert (select count(*) from notifications) = 0, 'milik orang lain';
  perform read_notifications(array(select id from notifications));
  perform login(8);
  assert (select count(*) from notifications) = 2;
  perform rejects('update notifications set read_at = now()', 'permission denied');
  perform rejects('insert into notifications (user_id, kind, ref) values (u(8), ''x'', ''x'')', 'permission denied');
  perform rejects('delete from notifications', 'permission denied');
  perform rejects('select notify_users(array[u(7)], ''x'', ''x'', null, null, ''{}'')', 'permission denied');
  perform rejects('select users_of(array[pid(7)])', 'permission denied');
  perform read_notifications(array(select id from notifications));
  assert kabar(8) = '';
  perform login(1);
  perform edit_plan(u(801), '{"place":"D"}');
  assert isi_kabar(8, 'changed') @> '{"place":"D","time":false}', 'baris baru setelah dibaca';

  -- Dikeluarkan: kabar lama tentang tempatnya tidak berlaku lagi
  perform remove_from_session(u(801), pid(8));
  assert kabar(8) = 'removed', kabar(8);
  -- Kembali ikut, lewat cara apa pun: "removed" tidak berlaku lagi
  perform add_to_session(u(801), pid(8));
  assert kabar(8) = '', 'ditambahkan lagi: ' || kabar(8);
  perform remove_from_session(u(801), pid(8));
  perform login(8); perform join_session(u(801));
  assert kabar(8) = '', 'join lagi: ' || kabar(8);
  perform login(1); perform remove_from_session(u(801), pid(8));
  perform cancel_plan(u(801));
  assert kabar(8) = 'removed' and kabar(1) = '';

  -- Anggota yang belum ikut: ajakannya mengikuti jadwal terbaru
  perform kosongkan();
  perform rencana(807, 4, 'anyone');
  perform edit_plan(u(807), jsonb_build_object('place', 'Baru', 'start_at', t));
  assert kabar(2) = 'new_session' and isi_kabar(2, 'new_session') @> '{"place":"Baru","club":"Rencana"}'
     and (isi_kabar(2, 'new_session') ->> 'start_at')::timestamptz = t, 'ajakan lama';

  -- Tambah tempat dan ubah jam sekaligus: satu kabar saja
  perform kosongkan();
  perform rencana(802, 4, 'anyone', '{261,262,263}');
  perform login(7); perform join_session(u(802));
  perform login(8); perform join_session(u(802), true);
  perform login(1);
  perform kosongkan();
  perform edit_plan(u(802), jsonb_build_object('capacity', 8, 'start_at', t));
  assert kabar(8) = 'spot' and (isi_kabar(8, 'spot') ->> 'start_at')::timestamptz = t, kabar(8);
  assert kabar(7) = 'changed' and kabar(2) = '';
  -- Dibatalkan: ajakan yang belum dibaca ikut hilang
  perform cancel_plan(u(802));
  assert kabar(8) = 'cancelled' and kabar(7) = 'cancelled' and kabar(1) = '';

  -- Finish sekali saja, juga setelah dibaca
  perform kosongkan();
  insert into events (id, owner_id, name, format, courts, scoring, player_ids, player_names)
    values (u(803), u(1), 'Selesai', 'americano', 1, '{}', array[pid(1), pid(7), pid(8), u(261)], '{A,B,C,D}');
  update events set status = 'finished' where id = u(803);
  assert kabar(7) = 'finished' and kabar(8) = 'finished' and kabar(1) = '';
  perform login(7); perform read_notifications(array(select id from notifications));
  perform login(1);
  update events set status = 'live' where id = u(803);
  update events set status = 'finished' where id = u(803);
  assert kabar(7) = '' and kabar(8) = 'finished';

  -- Permintaan masuk club
  perform kosongkan();
  update leagues set visibility = 'public' where id = u(205);
  perform login(6); perform request_join(u(205));
  assert kabar(1) = 'join_request' and kabar(2) = 'join_request' and kabar(7) = '' and kabar(6) = '';
  assert isi_kabar(1, 'join_request') ? 'who';
  perform login(2);
  update league_users set status = 'member' where league_id = u(205) and user_id = u(6);
  assert kabar(1) = '' and kabar(2) = '' and kabar(6) = 'accepted', kabar(1) || '/' || kabar(6);
  delete from league_users where league_id = u(205) and user_id = u(6);
  perform login(6); perform request_join(u(205));
  perform login(1);
  delete from league_users where league_id = u(205) and user_id = u(6);
  assert kabar(2) = '', 'ditolak';
  -- Diundang langsung; bergabung sendiri lewat kode tidak
  perform kosongkan();
  perform invite_user(u(205), u(6));
  assert kabar(6) = 'accepted' and kabar(2) = '';
  delete from league_users where league_id = u(205) and user_id = u(6);

  -- "Is this you?"
  perform kosongkan();
  perform create_claim(u(205), u(270), u(8));
  assert isi_kabar(8, 'claim') @> '{"guest":"Tamu Kabar","club":"Rencana"}' and kabar(1) = '';
  perform create_claim(u(205), u(270), u(7));
  assert kabar(8) = '' and kabar(7) = 'claim', 'diganti';
end $$;
reset role;

-- Menjawab klaim menghapus kabarnya; merge dan undo tidak membuat kabar baru
do $$
declare c uuid; m uuid;
begin
  perform login(1);
  insert into events (id, owner_id, league_id, name, format, courts, scoring, status, start_at, capacity, access)
    values (u(804), u(1), u(205), 'Tamu', 'americano', 1, '{}', 'planned', now() + interval '1 day', 4, 'anyone');
  perform add_to_session(u(804), u(270));
  perform kosongkan();
  perform create_claim(u(205), u(270), u(7));
  select id into c from guest_claims where player_id = u(270) and closed_at is null;
  perform login(7);
  m := answer_claim(c, true);
  assert (select count(*) from notifications) = 0, 'merge: ' || (select string_agg(kind, ',') from notifications);
  perform undo_merge(m);
  assert (select count(*) from notifications) = 0, 'undo';

  -- Naik divisi
  perform login(1);
  insert into league_moves (league_id, stage, player_id, direction, player_name, from_name, to_name)
    values (u(205), 1, pid(7), 'up', 'x', 'Lower', 'Upper'), (u(205), 1, u(261), 'down', 'y', 'Upper', 'Lower');
  assert kabar(7) = 'moved' and isi_kabar(7, 'moved') @> '{"to":"Upper","direction":"up","club":"Rencana"}';
  assert (select count(*) from notifications) = 1, 'tamu dilewati';

  -- Yang lama dibersihkan saat ada kabar baru
  update notifications set created_at = now() - interval '61 days', kind = 'lama';
  perform cancel_plan(u(804));
  perform invite_user(u(205), u(7));
  insert into league_moves (league_id, stage, player_id, direction, player_name, from_name, to_name)
    values (u(205), 2, pid(7), 'down', 'x', 'Upper', 'Lower');
  assert kabar(7) = 'moved', kabar(7);
end $$;

-- Tanda skor live. Sejauh ini tanpa skema realtime, dan semua simpanan berhasil.
create schema realtime;
create table realtime.log (topic text, event text, payload jsonb, private boolean);
create function realtime.send(payload jsonb, event text, topic text, private boolean default true)
  returns void language sql security definer as $$ insert into realtime.log values (topic, event, payload, private) $$;
grant usage on schema realtime to authenticated;
set role authenticated;
do $$ begin
  perform login(1); perform rencana(806, 4, 'anyone', '{261,262,263}');
  perform login(7); perform join_session(u(806));
  perform login(1);
  update events set status = 'live',
    rounds = '[{"index":0,"resting":[],"matches":[{"court":1,"teamA":["A","B"],"teamB":["C","D"]}]}]'
    where id = u(803);
end $$;
reset role;
do $$ begin
  assert (select count(*) from realtime.log where topic = 'session:' || u(806)) = 4, 'tiga tamu dan satu Join';
  assert (select count(*) from realtime.log where topic = 'session:' || u(803)) = 1, 'status';
  assert not exists (select 1 from realtime.log where private or event <> 'changed' or payload <> '{}');
end $$;
truncate realtime.log;
set role authenticated;
do $$ begin
  perform login(1);
  perform save_session(u(803), (select rounds_version from events where id = u(803)), '{"0-1":{"a":11,"b":5}}', '{}');
end $$;
reset role;
do $$ begin
  assert (select count(*) from realtime.log where topic = 'session:' || u(803)) = 1, 'skor';
end $$;
create or replace function realtime.send(payload jsonb, event text, topic text, private boolean default true)
  returns void language plpgsql as $$ begin raise exception 'realtime mati'; end $$;

-- Notifikasi rusak tidak menggagalkan apa pun
alter table notifications add constraint rusak check (false) not valid;
set role authenticated;
do $$ begin
  perform login(1); perform rencana(805, 4, 'anyone', '{261,262,263}');
  perform login(7); assert join_session(u(805)) ->> 'state' = 'in';
  perform login(8); perform join_session(u(805), true);
  perform login(7); perform leave_session(u(805));
  assert pid(8) = any(ikut(805)), 'antrean tetap naik';
  perform login(1);
  update events set status = 'finished' where id = u(803);
  assert (select status from events where id = u(803)) = 'finished';
  perform create_claim(u(205), u(270), u(8));
  perform login(6); perform request_join(u(205));
  assert exists (select 1 from league_users where league_id = u(205) and user_id = u(6) and status = 'pending');
end $$;
reset role;
alter table notifications drop constraint rusak;
drop schema realtime cascade;
create table jumlah_kabar as select count(*) n from notifications;
