-- Mi Anime: hardening de RLS, permisos mínimos e índices de relaciones.
-- Aplicada también al proyecto Supabase conectado mediante la migración mianime_performance_security.

begin;

revoke all on table public.series, public.anime_seasons, public.anime_episodes from anon;
grant select on table public.series, public.anime_seasons, public.anime_episodes to anon;
revoke all on table public.anime_profiles, public.anime_watchlist, public.anime_watch_history from anon;
grant select, insert, update, delete on table public.series, public.anime_seasons, public.anime_episodes to authenticated;
grant select, insert, update, delete on table public.anime_profiles, public.anime_watchlist, public.anime_watch_history to authenticated;

alter table public.series enable row level security;
alter table public.anime_seasons enable row level security;
alter table public.anime_episodes enable row level security;
alter table public.anime_profiles enable row level security;
alter table public.anime_watchlist enable row level security;
alter table public.anime_watch_history enable row level security;

drop policy if exists "public read series" on public.series;
drop policy if exists "Public read anime catalog" on public.series;
drop policy if exists "Eris manages anime catalog" on public.series;
drop policy if exists "admin manage series" on public.series;
drop policy if exists "admin insert series" on public.series;
drop policy if exists "admin update series" on public.series;
drop policy if exists "admin delete series" on public.series;
create policy "public read series" on public.series
  for select to anon, authenticated using (true);
create policy "admin insert series" on public.series
  for insert to authenticated
  with check (lower(coalesce((select auth.jwt())->>'email',''))='castillovictoria652@gmail.com');
create policy "admin update series" on public.series
  for update to authenticated
  using (lower(coalesce((select auth.jwt())->>'email',''))='castillovictoria652@gmail.com')
  with check (lower(coalesce((select auth.jwt())->>'email',''))='castillovictoria652@gmail.com');
create policy "admin delete series" on public.series
  for delete to authenticated
  using (lower(coalesce((select auth.jwt())->>'email',''))='castillovictoria652@gmail.com');

drop policy if exists "public read seasons" on public.anime_seasons;
drop policy if exists "Public read anime seasons" on public.anime_seasons;
drop policy if exists "Eris manage anime seasons" on public.anime_seasons;
drop policy if exists "admin manage seasons" on public.anime_seasons;
drop policy if exists "admin insert seasons" on public.anime_seasons;
drop policy if exists "admin update seasons" on public.anime_seasons;
drop policy if exists "admin delete seasons" on public.anime_seasons;
create policy "public read seasons" on public.anime_seasons
  for select to anon, authenticated using (true);
create policy "admin insert seasons" on public.anime_seasons
  for insert to authenticated
  with check (lower(coalesce((select auth.jwt())->>'email',''))='castillovictoria652@gmail.com');
create policy "admin update seasons" on public.anime_seasons
  for update to authenticated
  using (lower(coalesce((select auth.jwt())->>'email',''))='castillovictoria652@gmail.com')
  with check (lower(coalesce((select auth.jwt())->>'email',''))='castillovictoria652@gmail.com');
create policy "admin delete seasons" on public.anime_seasons
  for delete to authenticated
  using (lower(coalesce((select auth.jwt())->>'email',''))='castillovictoria652@gmail.com');

drop policy if exists "public read episodes" on public.anime_episodes;
drop policy if exists "Public read anime episodes" on public.anime_episodes;
drop policy if exists "Eris manage anime episodes" on public.anime_episodes;
drop policy if exists "admin manage episodes" on public.anime_episodes;
drop policy if exists "admin insert episodes" on public.anime_episodes;
drop policy if exists "admin update episodes" on public.anime_episodes;
drop policy if exists "admin delete episodes" on public.anime_episodes;
create policy "public read episodes" on public.anime_episodes
  for select to anon, authenticated using (true);
create policy "admin insert episodes" on public.anime_episodes
  for insert to authenticated
  with check (lower(coalesce((select auth.jwt())->>'email',''))='castillovictoria652@gmail.com');
create policy "admin update episodes" on public.anime_episodes
  for update to authenticated
  using (lower(coalesce((select auth.jwt())->>'email',''))='castillovictoria652@gmail.com')
  with check (lower(coalesce((select auth.jwt())->>'email',''))='castillovictoria652@gmail.com');
create policy "admin delete episodes" on public.anime_episodes
  for delete to authenticated
  using (lower(coalesce((select auth.jwt())->>'email',''))='castillovictoria652@gmail.com');

drop policy if exists "users own anime profile" on public.anime_profiles;
drop policy if exists "Users manage own anime profile" on public.anime_profiles;
drop policy if exists "admin read anime profiles" on public.anime_profiles;
drop policy if exists "users read own or admin anime profiles" on public.anime_profiles;
drop policy if exists "users insert own anime profile" on public.anime_profiles;
drop policy if exists "users update own anime profile" on public.anime_profiles;
drop policy if exists "users delete own anime profile" on public.anime_profiles;
create policy "users read own or admin anime profiles" on public.anime_profiles
  for select to authenticated
  using ((select auth.uid())=id or lower(coalesce((select auth.jwt())->>'email',''))='castillovictoria652@gmail.com');
create policy "users insert own anime profile" on public.anime_profiles
  for insert to authenticated with check ((select auth.uid())=id);
create policy "users update own anime profile" on public.anime_profiles
  for update to authenticated using ((select auth.uid())=id) with check ((select auth.uid())=id);
create policy "users delete own anime profile" on public.anime_profiles
  for delete to authenticated using ((select auth.uid())=id);

drop policy if exists "users own watchlist" on public.anime_watchlist;
drop policy if exists "Users manage own anime watchlist" on public.anime_watchlist;
drop policy if exists "users manage own watchlist" on public.anime_watchlist;
create policy "users manage own watchlist" on public.anime_watchlist
  for all to authenticated using ((select auth.uid())=user_id) with check ((select auth.uid())=user_id);

drop policy if exists "users own watch history" on public.anime_watch_history;
drop policy if exists "Users manage own anime history" on public.anime_watch_history;
drop policy if exists "users manage own watch history" on public.anime_watch_history;
create policy "users manage own watch history" on public.anime_watch_history
  for all to authenticated using ((select auth.uid())=user_id) with check ((select auth.uid())=user_id);

create index if not exists anime_episodes_series_id_idx on public.anime_episodes(series_id);
create index if not exists anime_watch_history_episode_id_idx on public.anime_watch_history(episode_id);
create index if not exists anime_watch_history_series_id_idx on public.anime_watch_history(series_id);
create index if not exists anime_watchlist_series_id_idx on public.anime_watchlist(series_id);

commit;
