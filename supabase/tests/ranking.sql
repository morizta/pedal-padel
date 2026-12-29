-- Uji global_ranking() terhadap ranking-fixture.json. Setelah results.sql.
\set fx `cat "$FIXTURE"`
begin;
truncate match_results;
select set_config('test.fx', :'fx', false), login(1);
do $$ begin assert (select count(*) from global_ranking()) = 0, 'kosong'; end $$;

-- Pemain 1..5 dan 7 punya akun; 6 tamu.
insert into auth.users (id, email) select u(300 + n), 'r' || n || '@x' from unnest(array[1,2,3,4,5,7]) n;
update players set id = user_id, display_name = 'R' || right(user_id::text, 1) where user_id between u(301) and u(307);
insert into players (id, display_name, owner_id) values (u(306), 'R6', u(1));

-- Satu sesi per match, dimasukkan dari yang terbaru.
insert into events (id, owner_id, name, format, courts, scoring, created_at, player_ids, player_names, rounds, scores)
select u(400 + i::int), u(1), 'F' || i, 'americano', 1, '{}', '2026-01-01'::timestamptz + i * interval '1 hour',
       array(select u(300 + (m ->> k)::int) from generate_series(0, 3) k),
       array(select 'R' || (m ->> k) from generate_series(0, 3) k),
       jsonb_build_array(rnd(0, 'R' || (m ->> 0), 'R' || (m ->> 1), 'R' || (m ->> 2), 'R' || (m ->> 3))),
       sc('0-1', (m ->> 4)::int, (m ->> 5)::int)
from jsonb_array_elements(current_setting('test.fx')::jsonb -> 'matches') with ordinality t(m, i)
order by i desc;

set local role anon;
do $$
declare
  fx jsonb := current_setting('test.fx')::jsonb;
  bad text;
begin
  select string_agg(format('%s: %s bukan %s', r.name, r.rating, fx -> 'ratings' ->> right(r.name, 1)), '; ') into bad
  from global_ranking() r
  where abs(r.rating - (fx -> 'ratings' ->> right(r.name, 1))::float8) > 1e-6;
  assert bad is null, bad;
  assert (select array_agg(name order by name) from global_ranking()) = '{R1,R2,R3,R4,R5}', 'tamu tidak tampil';
  assert (select array_agg(rank) = '{1,2,3,4,5}' and min(total) = 5 and max(total) = 5
            and array_agg(rating) = array_agg(rating order by rating desc) from global_ranking());
  assert not exists (
    select 1 from global_ranking() r,
      lateral (select count(*) n, count(*) filter (where d > 0) w, count(*) filter (where d < 0) l
               from (select case when r.player_id in (a1, a2) then score_a - score_b else score_b - score_a end d
                     from match_results where r.player_id in (a1, a2, b1, b2)) x) c
    where (r.matches, r.wins, r.losses, r.ties) is distinct from (c.n::int, c.w::int, c.l::int, (c.n - c.w - c.l)::int));
  assert (select sum(ties) from global_ranking()) > 0, 'contohnya memuat seri';
end $$;
reset role;

-- Tiga pemain tak dikenal dianggap 1000: 1000 + 40 × (1 − 0,5).
insert into events (id, owner_id, name, format, courts, scoring, player_ids, player_names, rounds, scores)
values (u(450), u(1), 'Asing', 'americano', 1, '{}', array[u(307)], '{R7}',
        jsonb_build_array(rnd(0, 'R7', 'x', 'y', 'z')), sc('0-1', 24, 0));
do $$ begin
  assert (select abs(rating - 1020) < 1e-6 and wins = 1 from global_ranking() where player_id = u(307));
end $$;
rollback;
