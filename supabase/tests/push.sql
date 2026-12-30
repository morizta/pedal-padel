-- Uji antrean notifikasi HP dan pengingat. Setelah notify.sql; memakai club 205 dan rencana().
create role service_role;
grant usage on schema public to service_role;
grant execute on function push_take(), push_done(jsonb), push_keys(text, text) to service_role;
delete from notifications;
delete from league_users where league_id = u(205) and user_id = u(6);

do $$ begin
  perform login(7); perform accept_club(u(205)); perform login(8); perform accept_club(u(205));
end $$;

-- Belum dipasang dan tanpa skema net: tidak ada antrean yang mengganggu.
set role authenticated;
do $$ begin
  perform login(7);
  assert push_key() is null, 'belum dipasang';
  perform rejects('select setup_push(''https://a.supabase.co'', ''kunci'')', 'superadmin');
  perform login(3);
  perform rejects('select setup_push(''http://a.supabase.co'', ''kunci'')', 'https');
  perform setup_push('https://a.supabase.co/', 'kunci');
end $$;
reset role;
do $$ begin
  assert (select public_key from push_keys('PUB', 'PRIV')) = 'PUB';
  assert (select private_key from push_keys('LAIN', 'LAIN')) = 'PRIV', 'kunci pertama tetap';
end $$;

set role authenticated;
do $$ begin
  perform login(7);
  assert push_key() = 'PUB';
  perform rejects('select * from push_config', 'permission denied');
  perform rejects('select * from push_devices', 'permission denied');
  perform rejects('select * from push_jobs', 'permission denied');
  perform rejects('select * from session_joins', 'permission denied');
  perform rejects('select push_take()', 'permission denied');
  perform rejects('select push_done(''[]'')', 'permission denied');
  perform rejects('select push_keys(''a'', ''b'')', 'permission denied');
  perform rejects('select push_tick()', 'permission denied');
  perform rejects('select push_test()', 'superadmin');
  perform rejects('select save_push(''http://push.example.com/a'', ''p'', ''a'', ''{}'')', 'address');
  perform rejects('select save_push(''https://127.0.0.1/a'', ''p'', ''a'', ''{}'')', 'address');
  perform rejects('select save_push(''https://localhost/a'', ''p'', ''a'', ''{}'')', 'address');
  perform rejects('select save_push(''https://a@127.0.0.1/a.com'', ''p'', ''a'', ''{}'')', 'address');
  perform rejects('select save_push(''https://push.example.com/a'', ''p'', ''a'', ''{lain}'')', 'kind');
  perform save_push('https://push.example.com/7', 'p7', 'a7', '{}');
  perform login(8); perform save_push('https://push.example.com/8', 'p8', 'a8', '{clubs}');
  -- Tanpa skema net: kabar dan simpanannya tetap berhasil
  perform login(1); perform rencana(820, 4, 'anyone', '{261,262,263}');
  assert kabar(7) = 'new_session';
end $$;
reset role;
create function antrean(n int) returns text language sql as $$
  select coalesce(string_agg(o.kind, ',' order by o.kind), '') from push_jobs j
  join push_devices d on d.id = j.device_id join notifications o on o.id = j.notification_id where d.user_id = u(n) $$;
do $$ begin
  assert antrean(7) = 'new_session' and antrean(8) = '', 'kelompok yang dimatikan: ' || antrean(8);
end $$;

create schema net;
create table net.log (url text, headers jsonb);
create function net.http_post(url text, body jsonb default '{}', params jsonb default '{}',
  headers jsonb default '{}', timeout_milliseconds int default 2000) returns bigint language sql security definer as
  $$ insert into net.log values (url, headers) returning 1::bigint $$;

-- Ambil, kirim, lapor
do $$
declare r record; n int;
begin
  perform login(null);
  select * into r from push_take();
  assert r.endpoint = 'https://push.example.com/7' and r.p256dh = 'p7' and r.auth = 'a7' and r.ttl = 86400;
  assert r.payload @> jsonb_build_object('kind', 'new_session', 'ref', u(820), 'eventId', u(820), 'leagueId', u(205))
     and r.payload -> 'data' ->> 'name' = 'Rencana';
  assert not exists (select 1 from push_take()), 'sedang dikirim';
  -- Gagal sesaat: tiga kali, lalu menyerah
  for n in 2..3 loop
    perform push_done(jsonb_build_array(jsonb_build_object('n', r.notification_id, 'd', r.device_id, 'r', 'retry')));
    update push_jobs set next_at = now();
    assert (select count(*) from push_take()) = 1, 'percobaan ' || n;
  end loop;
  perform push_done(jsonb_build_array(jsonb_build_object('n', r.notification_id, 'd', r.device_id, 'r', 'retry')));
  assert not exists (select 1 from push_jobs), 'menyerah';

  -- Diperbarui selagi dikirim: laporan yang lama tidak menghapus antrean yang baru
  perform login(1);
  delete from notifications;
  perform add_to_session(u(820), pid(7));
  perform edit_plan(u(820), '{"place":"A"}');
  assert (select count(*) from net.log) = 1 and (select url from net.log) = 'https://a.supabase.co/functions/v1/push', 'sekali per transaksi';
  assert (select headers from net.log) @> '{"apikey":"kunci","Authorization":"Bearer kunci"}';
  select * into r from push_take();
  perform edit_plan(u(820), '{"place":"B"}');
  perform push_done(jsonb_build_array(jsonb_build_object('n', r.notification_id, 'd', r.device_id, 'r', 'ok')));
  select * into r from push_take();
  assert r.payload -> 'data' ->> 'place' = 'B', 'yang baru tetap dikirim';
  perform push_done(jsonb_build_array(jsonb_build_object('n', r.notification_id, 'd', r.device_id, 'r', 'ok')));
  assert not exists (select 1 from push_jobs);

  -- Sudah dibaca, atau terlalu lama: tidak dikirim
  perform edit_plan(u(820), '{"place":"C"}');
  update notifications set read_at = now() where user_id = u(7);
  assert not exists (select 1 from push_take()), 'sudah dibaca';
  assert not exists (select 1 from push_jobs), 'sudah dibaca: antreannya';
  perform edit_plan(u(820), '{"place":"D"}');
  update notifications set created_at = now() - interval '3 hours' where user_id = u(7) and read_at is null;
  delete from push_jobs; insert into push_jobs (notification_id, device_id)
    select n.id, d.id from notifications n join push_devices d using (user_id) where n.read_at is null and d.user_id = u(7);
  assert not exists (select 1 from push_take()), 'kabar lama';
  assert not exists (select 1 from push_jobs), 'kabar lama: antreannya';

  -- "You're in" yang belum dibaca: HP mendapat jam barunya; ajakan club tidak diulang
  perform login(8); perform join_session(u(820), true);
  perform login(1); delete from notifications;
  perform remove_from_session(u(820), u(261));
  perform push_take(); delete from push_jobs;
  perform edit_plan(u(820), '{"place":"E"}');
  assert antrean(8) = 'spot', antrean(8);

  -- HP yang sudah tidak terdaftar
  select * into r from push_take() where endpoint like '%/8';
  perform push_done(jsonb_build_array(jsonb_build_object('n', r.notification_id, 'd', r.device_id, 'r', 'gone')));
  assert not exists (select 1 from push_devices where user_id = u(8));
end $$;

-- HP berpindah akun, batas 10 HP, dan mematikan
set role authenticated;
do $$ begin
  perform login(1); perform edit_plan(u(820), '{"place":"F"}');
  perform login(8); perform save_push('https://push.example.com/7', 'p7b', 'a7b', '{}');
end $$;
reset role;
do $$ begin
  assert (select user_id from push_devices where endpoint like '%/7') = u(8) and not exists (select 1 from push_jobs), 'antrean akun lama';
  perform login(8);
  update push_devices set created_at = now() - interval '1 day';
  for n in 1..11 loop
    perform save_push('https://push.example.com/x' || n, 'p', 'a', '{}');
    update push_devices set created_at = now() - (20 - n) * interval '1 minute' where endpoint = 'https://push.example.com/x' || n;
  end loop;
  assert (select count(*) from push_devices where user_id = u(8)) = 10;
  assert exists (select 1 from push_devices where endpoint like '%/x11') and not exists (select 1 from push_devices where endpoint like '%/x1');
  perform login(7); perform drop_push('https://push.example.com/x11');
  assert exists (select 1 from push_devices where endpoint like '%/x11'), 'milik orang lain';
  perform login(8); perform drop_push('https://push.example.com/x11');
  assert not exists (select 1 from push_devices where endpoint like '%/x11');
  delete from push_devices; delete from notifications;
end $$;

-- "You're now a member": ke HP hanya bila ia sendiri yang meminta. Tes admin.
do $$ begin
  perform login(6); perform save_push('https://push.example.com/6', 'p', 'a', '{}');
  perform login(1); perform invite_user(u(205), u(6));
  assert kabar(6) = 'accepted' and antrean(6) = '', 'ditambahkan langsung';
  delete from league_users where league_id = u(205) and user_id = u(6); delete from notifications;
  perform login(6); perform request_join(u(205));
  perform login(1); update league_users set status = 'member' where league_id = u(205) and user_id = u(6);
  assert antrean(6) = 'accepted', 'permintaannya diterima';
  delete from league_users where league_id = u(205) and user_id = u(6); delete from notifications;
  perform login(3); perform save_push('https://push.example.com/3', 'p', 'a', '{sessions,clubs,admin}');
  perform push_test(); perform push_test();
  assert antrean(3) = 'test';
  delete from push_devices; delete from notifications;
end $$;

insert into auth.users (id, email) values (u(290), 'asing@x.test');
-- Dimasukkan orang lain: kabarnya di lonceng saja, sampai ia sendiri yang mengizinkan.
do $$ begin
  perform login(6); perform save_push('https://push.example.com/6', 'p', 'a', '{}');
  perform login(1); perform invite_user(u(205), u(6));
  perform rencana(825, 4, 'anyone', '{}');
  perform add_to_session(u(825), pid(6));
  perform edit_plan(u(825), '{"place":"IKLAN"}');
  perform create_claim(u(205), u(270), u(6));
  assert kabar(6) like '%changed%' and kabar(6) like '%claim%' and kabar(6) like '%new_session%', kabar(6);
  assert antrean(6) = '', 'dimasukkan orang: ' || antrean(6);
  -- Admin tidak bisa mengizinkan untuknya
  update league_users set status = 'pending' where league_id = u(205) and user_id = u(6);
  update league_users set status = 'member', opted_in = true where league_id = u(205) and user_id = u(6);
  assert antrean(6) = '', 'dibolak-balik admin: ' || antrean(6);
  perform login(8); perform accept_club(u(205));
  assert not (select opted_in from league_users where league_id = u(205) and user_id = u(6)), 'izin orang lain';
  perform login(6); perform accept_club(u(205));
  perform login(1); perform edit_plan(u(825), '{"place":"B"}');
  assert antrean(6) = 'changed', 'diizinkan: ' || antrean(6);
  -- Keluar lalu dimasukkan lagi: izinnya tidak terbawa
  delete from league_users where league_id = u(205) and user_id = u(6);
  perform invite_user(u(205), u(6));
  delete from push_jobs; perform edit_plan(u(825), '{"place":"C"}');
  assert antrean(6) = '', 'izin lama: ' || antrean(6);
  -- Baris anggota milik sendiri tidak bisa dipindahkan ke orang lain beserta izinnya
  delete from league_users where league_id = u(205) and user_id = u(6);
  perform login(6); perform request_join(u(205));
  perform login(1); update league_users set status = 'member' where league_id = u(205) and user_id = u(6);
  assert (select opted_in from league_users where league_id = u(205) and user_id = u(6)), 'meminta sendiri';
  update league_users set user_id = u(290) where league_id = u(205) and user_id = u(6);
  assert not (select opted_in from league_users where league_id = u(205) and user_id = u(290)), 'dipindahkan';
  delete from league_users where league_id = u(205) and user_id = u(290);
  -- Bukan anggota, tetapi menekan Join sendiri di sesinya
  perform remove_from_session(u(825), pid(6));
  perform login(6); perform join_session(u(825));
  delete from push_jobs; perform login(1); perform edit_plan(u(825), '{"place":"D"}');
  assert antrean(6) = 'changed', 'Join sendiri: ' || antrean(6);
  perform cancel_plan(u(825));
  update guest_claims set closed_at = now() where for_user = u(6) and closed_at is null;
  delete from push_devices; delete from notifications;
end $$;

-- Pengingat
do $$
declare t timestamptz;
begin
  perform login(7); perform save_push('https://push.example.com/7', 'p', 'a', '{}');
  perform login(1); perform rencana(821, 4, 'anyone', '{261,262}');
  perform add_to_session(u(821), pid(1));
  perform login(7); perform join_session(u(821));
  perform login(8); perform join_session(u(821), true);
  perform login(1); delete from notifications;
  foreach t in array array[now() + interval '125 min', now() + interval '90 min'] loop
    perform edit_plan(u(821), jsonb_build_object('start_at', t)); delete from notifications;
    perform push_tick();
    assert not exists (select 1 from notifications), 'di luar waktunya';
  end loop;
  t := now() + interval '110 min';
  perform edit_plan(u(821), jsonb_build_object('start_at', t)); delete from notifications;
  perform login(null); perform push_tick(); perform push_tick();
  assert kabar(1) = 'reminder' and kabar(7) = 'reminder' and kabar(8) = '', kabar(1) || '/' || kabar(7);
  -- sampai sesinya mulai, tidak lebih
  assert (select ttl from push_take()) = 6600;
  update notifications set read_at = now(); perform push_tick();
  assert (select count(*) from notifications) = 2, 'sekali saja';
  -- Diundur, lalu waktunya tiba lagi; yang lama belum dibaca ikut hilang
  update notifications set read_at = null;
  perform login(1); perform edit_plan(u(821), jsonb_build_object('start_at', now() + interval '1 day'));
  assert kabar(7) = 'changed', kabar(7);
  perform edit_plan(u(821), jsonb_build_object('start_at', now() + interval '115 min'));
  perform login(null); perform push_tick();
  assert kabar(7) = 'changed,reminder', kabar(7);
  perform login(1); perform cancel_plan(u(821));
  assert kabar(7) = 'cancelled', kabar(7);
  delete from notifications; perform push_tick();
  assert not exists (select 1 from notifications), 'dibatalkan';
end $$;
-- Tidak ada antrean yang waktunya tiba: fungsi tidak dibangunkan
truncate net.log;
do $$ begin perform push_tick(); assert not exists (select 1 from net.log); end $$;

-- "Sesi selesai": satu club dengan pembuatnya, atau Join sendiri
do $$ begin
  perform login(290);
  insert into events (id, owner_id, name, format, courts, scoring, capacity, access, player_ids, player_names)
    values (u(822), u(290), 'WIN A PRIZE', 'americano', 1, '{}', 4, 'anyone', array[pid(290), pid(7), pid(8), pid(1)], '{A,B,C,D}');
  perform login(null);
  update events set status = 'finished' where id = u(822);
  assert kabar(290) = 'finished' and kabar(7) = '' and kabar(1) = '', 'orang asing: ' || kabar(290) || '/' || kabar(7);
  delete from notifications;
  perform login(1); perform rencana(823, 4, 'anyone', '{261,262}');
  perform add_to_session(u(823), pid(8)); -- satu club
  perform login(6); perform join_session(u(823)); -- bukan anggota, Join sendiri
  perform login(1); delete from notifications;
  perform start_plan(u(823), ikut(823), ikut(823), '{}');
  update events set status = 'finished' where id = u(823);
  assert kabar(8) = 'finished' and kabar(6) = 'finished' and kabar(1) = '', kabar(8) || '/' || kabar(6);
end $$;

-- net yang gagal tidak menggagalkan apa pun
create or replace function net.http_post(url text, body jsonb default '{}', params jsonb default '{}',
  headers jsonb default '{}', timeout_milliseconds int default 2000) returns bigint language plpgsql as
  $$ begin raise exception 'net mati'; end $$;
set role authenticated;
do $$ begin
  perform login(1); perform rencana(824, 4, 'anyone', '{261,262,263}');
  perform login(8); perform join_session(u(824));
  perform login(7); perform join_session(u(824), true);
  perform login(1); perform edit_plan(u(824), '{"place":"X"}');
  assert kabar(7) like '%changed%';
end $$;
reset role;
do $$ begin assert antrean(7) like '%changed%', 'antreannya tetap ada'; end $$;
drop schema net cascade;
drop table jumlah_kabar;
create table jumlah_kabar as select count(*) n from notifications;
