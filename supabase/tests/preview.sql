-- Uji pratinjau link. Setelah push.sql; memakai club 205 dan rencana().
create function lihat(p text) returns text language sql as $$ select link_preview(p)::text $$;
create function og(p text, k text) returns text language sql as
  $$ select substring(lihat(p) from 'property="og:' || k || '" content="([^"]*)"') $$;
grant execute on function lihat(text), og(text, text) to anon, authenticated;

do $$
declare s text := '/session/' || u(830); umum text;
begin
  perform login(1);
  perform rencana(830, 4, 'anyone', '{261}');
  set local session_replication_role = replica; -- isi kolomnya langsung, tanpa penjaga
  update events set name = 'Friday Night Padel', place = 'GOR', start_at = '2027-01-01 12:00+00' where id = u(830);
  umum := og('/session/new', 'title');
  assert umum like 'SICOPA%', umum;

  set local role anon;
  assert og(s, 'title') = 'Friday Night Padel', og(s, 'title');
  assert og(s, 'description') = 'Friday 1 January, 19:00 WIB · GOR · 3 spots left', og(s, 'description');
  assert og(s, 'image') = 'https://sicopa.cloud/og.jpg' and og(s, 'url') = 'https://sicopa.cloud' || s, og(s, 'url');
  reset role;

  -- 00.30 WIB sudah hari berikutnya; satu slot; tanpa tempat
  update events set start_at = '2027-01-01 17:30+00', place = null,
    player_ids = (select array_agg(pid(g)) from generate_series(261, 263) g) where id = u(830);
  assert og(s, 'description') = 'Saturday 2 January, 00:30 WIB · 1 spot left', og(s, 'description');
  update events set player_ids = player_ids || pid(264) where id = u(830);
  assert og(s, 'description') = 'Saturday 2 January, 00:30 WIB · Full, waitlist open', og(s, 'description');

  update events set name = '<b>"A&B"</b>' where id = u(830);
  assert og(s, 'title') = '&lt;b&gt;&quot;A&amp;B&quot;&lt;/b&gt;', og(s, 'title');
  assert lihat(s) not like '%<b>%';

  update events set status = 'cancelled' where id = u(830);
  assert og(s, 'description') = 'This session was cancelled.', og(s, 'description');
  -- tidak ada, bukan uuid, halaman lain, ngawur, null
  assert og('/session/' || u(999), 'title') = umum and og('/session/abc', 'title') = umum
     and og('/club/' || u(999), 'title') = umum and og('/join/SALAH', 'title') = umum
     and og('/club/new', 'title') = umum and og('"><script>', 'title') = umum and og(null, 'title') = umum;
  assert og('"><script>', 'url') = 'https://sicopa.cloud/';
  assert lihat(s || '/"><script>x</script>') not like '%<script%' and og(s || '/x', 'url') = 'https://sicopa.cloud' || s;
end $$;

do $$
declare s text := '/session/' || u(831); c text := '/club/' || u(205); k text; n int; m int;
begin
  perform login(1);
  set local session_replication_role = replica; -- isi kolomnya langsung, tanpa penjaga
  insert into events (id, owner_id, name, format, courts, scoring, place, start_at)
    values (u(831), u(1), 'Main', 'americano', 1, '{}', 'GOR', now() - interval '1 hour');
  assert og(s, 'description') = 'Playing now · GOR', og(s, 'description');
  update events set start_at = '2099-01-01 12:00+00' where id = u(831);
  assert og(s, 'description') = 'Thursday 1 January, 19:00 WIB · GOR', og(s, 'description');
  update events set status = 'finished' where id = u(831);
  assert og(s, 'description') = 'Finished. See the result.', og(s, 'description');

  update leagues set name = 'Senayan', place = 'GOR Bulungan' where id = u(205);
  select count(*) into n from league_members where league_id = u(205);
  assert og(c, 'title') = 'Senayan' and og(c, 'description') = 'GOR Bulungan · ' || n || ' people', og(c, 'description');
  update leagues set place = null where id = u(205);
  assert og(c, 'description') = n || ' people', og(c, 'description');

  insert into club_codes (league_id, code) values (u(205), 'PREV12') on conflict (league_id) do update set code = 'PREV12';
  select members into m from club_invite('PREV12');
  assert lihat('/join/PREV12/"><script>') not like '%<script%';
  assert og('/join/PREV12', 'title') = 'Join Senayan on SICOPA', og('/join/PREV12', 'title');
  assert og('/join/prev12', 'description') = m || ' ' || case m when 1 then 'member' else 'members' end, og('/join/prev12', 'description');
end $$;
drop table jumlah_kabar; -- pembanding di akhir run.sh
create table jumlah_kabar as select count(*) n from notifications;
