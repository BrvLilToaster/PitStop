-- Pit Stop database. Paste into Supabase -> SQL Editor -> Run.

create table if not exists spots (
  id          text primary key,
  name        text not null check (char_length(name) between 1 and 80),
  lat         double precision not null check (lat between -90 and 90),
  lng         double precision not null check (lng between -180 and 180),
  kind        text not null check (kind in ('public','business','portable','library')),
  access      text not null check (access in ('open','ask','customers','code')),
  access_note text check (char_length(access_note) <= 140),
  hours       text check (char_length(hours) <= 60),
  truck       boolean not null default false,
  boots       boolean not null default false,
  source      text not null default 'user' check (source in ('user','osm','city')),
  created_at  timestamptz not null default now()
);
create index if not exists spots_lat_lng on spots (lat, lng);

create table if not exists ratings (
  id         uuid primary key default gen_random_uuid(),
  spot_id    text not null references spots(id) on delete cascade,
  clean      int not null check (clean between 1 and 5),
  privacy    int not null check (privacy between 1 and 5),
  vibes      int not null check (vibes between 1 and 5),
  best_for   text not null check (best_for in ('quick','sit','both')),
  let_in     boolean,
  comment    text check (char_length(comment) <= 400),
  created_at timestamptz not null default now()
);
create index if not exists ratings_spot on ratings (spot_id, created_at desc);

-- Featured: rating tags and your own picks. Safe to re-run on an existing database.
alter table ratings add column if not exists tags text[] not null default '{}';
alter table ratings drop constraint if exists ratings_tags_ok;
alter table ratings add constraint ratings_tags_ok
  check (tags <@ array['peaceful','view','design','backcountry']::text[]);
-- To make a spot a "Pit Stop pick", type a short blurb in this column
-- in Supabase -> Table Editor -> spots. Clear it to un-feature the spot.
-- Allow library spots and spots from city open data (for databases made with an older version).
alter table spots drop constraint if exists spots_kind_check;
alter table spots add constraint spots_kind_check check (kind in ('public','business','portable','library'));
alter table spots drop constraint if exists spots_source_check;
alter table spots add constraint spots_source_check check (source in ('user','osm','city'));
alter table spots add column if not exists details text check (char_length(details) <= 140);
alter table spots add column if not exists featured text check (char_length(featured) <= 200);

drop view if exists spot_board;
drop view if exists spot_scores;
create view spot_scores with (security_invoker = on) as
select spot_id,
       count(*)::int                                   as n,
       round(avg(clean)::numeric, 2)                   as clean,
       round(avg(privacy)::numeric, 2)                 as privacy,
       round(avg(vibes)::numeric, 2)                   as vibes,
       count(*) filter (where best_for in ('quick','both'))::int as quick,
       count(*) filter (where best_for in ('sit','both'))::int   as sit,
       count(*) filter (where let_in)::int             as let_in_yes,
       count(*) filter (where let_in = false)::int     as let_in_no,
       count(*) filter (where 'peaceful'    = any(tags))::int as peaceful,
       count(*) filter (where 'view'        = any(tags))::int as view_tags,
       count(*) filter (where 'design'      = any(tags))::int as design,
       count(*) filter (where 'backcountry' = any(tags))::int as backcountry
from ratings group by spot_id;

-- Every rated or featured spot with its scores: feeds the Featured screen and the Top 10 pages.
create or replace view spot_board with (security_invoker = on) as
select s.*, coalesce(sc.n, 0) as n, sc.clean, sc.privacy, sc.vibes, sc.quick, sc.sit,
       sc.let_in_yes, sc.let_in_no, sc.peaceful, sc.view_tags, sc.design, sc.backcountry
from spots s left join spot_scores sc on sc.spot_id = s.id
where sc.n > 0 or s.featured is not null;

-- Anyone can read and add. Nobody can edit or delete from the app
-- (you can still clean up spam in the Supabase dashboard).
alter table spots   enable row level security;
alter table ratings enable row level security;
drop policy if exists "read spots" on spots;
drop policy if exists "add spots" on spots;
drop policy if exists "read ratings" on ratings;
drop policy if exists "add ratings" on ratings;
create policy "read spots"   on spots   for select using (true);
-- New spots can't arrive already featured: only you set that, in the dashboard.
create policy "add spots"    on spots   for insert with check (featured is null);
create policy "read ratings" on ratings for select using (true);
create policy "add ratings"  on ratings for insert with check (true);
grant select on spot_scores, spot_board to anon, authenticated;
