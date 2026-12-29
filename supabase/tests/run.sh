#!/usr/bin/env bash
# Uji supabase/schema.sql di Postgres SEMENTARA (tidak menyentuh Supabase).
# Butuh initdb/pg_ctl/psql di PATH. Pakai: bash supabase/tests/run.sh
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
dir="$(mktemp -d /tmp/pdltest.XXXXXX)" # path pendek: socket unix maks ~100 karakter
trap 'pg_ctl -D "$dir/data" -m immediate stop >/dev/null 2>&1 || true; rm -rf "$dir"' EXIT

initdb -D "$dir/data" -U postgres --auth=trust --no-sync >/dev/null
pg_ctl -D "$dir/data" -w -l "$dir/log" -o "-k $dir -c listen_addresses='' -c fsync=off" start >/dev/null
run() { PGOPTIONS='-c client_min_messages=warning' psql -h "$dir" -U postgres -X -q -v ON_ERROR_STOP=1 -f "$1" >/dev/null; }

run "$here/stubs.sql"
run "$here/../schema.sql"
run "$here/../schema.sql" # harus aman dijalankan ulang
run "$here/divisions.sql"
run "$here/sessions.sql"
run "$here/people.sql"
run "$here/league-pages.sql"
run "$here/replace.sql"
run "$here/results.sql"
FIXTURE="$here/ranking-fixture.json" run "$here/ranking.sql"
run "$here/merge.sql"
# Dua orang menekan link yang sama bersamaan: tepat satu yang berhasil.
claim() { psql -h "$dir" -U postgres -X -q -v ON_ERROR_STOP=1 -c "begin; select login($1); select claim_guest('rebutan'); select pg_sleep(0.5); commit" >"$dir/claim$1" 2>&1; }
claim 7 & one=$!
claim 6 & two=$!
ok=0; wait $one && ok=$((ok + 1)); wait $two && ok=$((ok + 1))
[ $ok = 1 ] && grep -q 'already used' "$dir/claim6" "$dir/claim7" || { echo "klaim bersamaan: $ok berhasil"; cat "$dir"/claim?; exit 1; }
# Merge menunggu simpanan skor di sesi yang sama, bukan saling mengunci.
q() { psql -h "$dir" -U postgres -X -q -v ON_ERROR_STOP=1 -c "$1"; }
q "select login(1); insert into players (id, display_name, owner_id) values (u(288), 'Kunci', u(1));
   insert into events (id, owner_id, name, format, courts, scoring, player_ids, player_names, rounds)
   values (u(290), u(1), 'Kunci', 'americano', 1, '{}', array[u(288),u(222),u(223),u(224)], '{Kunci,B,C,D}', jsonb_build_array(rnd(0,'Kunci','B','C','D')))" >/dev/null 2>"$dir/kunci0" || { cat "$dir/kunci0"; exit 1; }
q "begin; select login(1); select 1 from events where id = u(290) for update; select pg_sleep(1);
   select save_session(u(290), 0, sc('0-1', 15, 9), '{}'); commit" >"$dir/kunci1" 2>&1 & one=$!
sleep 0.3
q "select login(3); select admin_merge(u(288), pid(9))" >"$dir/kunci2" 2>&1 & two=$!
wait $one && wait $two || { echo "merge vs simpan skor"; cat "$dir"/kunci?; exit 1; }
run "$here/planned.sql"
# Dua orang berebut tempat terakhir: tepat satu yang masuk.
join() { psql -h "$dir" -U postgres -X -At -q -v ON_ERROR_STOP=1 -c "begin; select login($1); select join_session(u(275)); select pg_sleep(0.5); commit" >"$dir/join$1" 2>&1; }
join 7 & one=$!
join 6 & two=$!
wait $one; wait $two
[ "$(cat "$dir"/join? | grep -c '"in"')" = 1 ] && [ "$(cat "$dir"/join? | grep -c '"full"')" = 1 ] || { echo "join bersamaan"; cat "$dir"/join?; exit 1; }
FIXTURE="$here/club-ranking-fixture.json" run "$here/club.sql"
run "$here/notify.sql"
run "$here/push.sql"
run "$here/preview.sql"
# Club dari versi lama: kodenya masih di kolom leagues.join_code.
q "alter table leagues disable trigger user; delete from club_codes where league_id in (u(10), u(700));
   update leagues set join_code = 'LAMA22' where id = u(700); alter table leagues enable trigger user" >/dev/null
run "$here/../schema.sql" # ...juga saat sudah ada event terkunci
psql -h "$dir" -U postgres -X -q -v ON_ERROR_STOP=1 -c "do \$\$ begin
  assert (select count(*) from notifications) = (select n from jumlah_kabar), 'schema diulang tidak membuat kabar';
  assert kode(700) = 'LAMA22' and length(kode(10)) = 8, 'kode lama pindah';
  assert not exists (select 1 from leagues where join_code is not null), 'kolom lama dikosongkan';
  assert res(114) = '{}' and res(115) = '{\"0-1\":[161,162,163,164,8,4]}', 'pengisian awal: ' || res(115)::text;
end \$\$"
echo "SQL tests: OK"
