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
[ $ok = 1 ] && cat "$dir/claim6" "$dir/claim7" | grep -q 'already used' || { echo "klaim bersamaan: $ok berhasil"; cat "$dir"/claim?; exit 1; }
run "$here/../schema.sql" # ...juga saat sudah ada event terkunci
psql -h "$dir" -U postgres -X -q -v ON_ERROR_STOP=1 -c "do \$\$ begin
  assert res(114) = '{}' and res(115) = '{\"0-1\":[161,162,163,164,8,4]}', 'pengisian awal: ' || res(115)::text;
end \$\$"
echo "SQL tests: OK"
