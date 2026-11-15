-- MI ANIME · Migración funcional v2
-- Ejecutar en Supabase SQL Editor del proyecto bwtpanqpjioneorjsnxw.
-- Mantiene public.series y su contenido existente. Crea temporadas/episodios relacionales.

create extension if not exists pgcrypto;

alter table public.series add column if not exists name text;
alter table public.series add column if not exists titulo text;
alter table public.series add column if not exists type text;
alter table public.series add column if not exists tipo text;
alter table public.series add column if not exists description text not null default '';
alter table public.series add column if not exists poster text not null default '';
alter table public.series add column if not exists genres text not null default '';
alter table public.series add column if not exists rating numeric(3,1) not null default 0;
alter table public.series add column if not exists url text not null default '';
alter table public.series add column if not exists storage_path text;
alter table public.series add column if not exists episodes jsonb not null default '[]'::jsonb;
alter table public.series add column if not exists created_at timestamptz not null default now();

update public.series set name=coalesce(nullif(name,''),nullif(titulo,''),'Sin título');
update public.series set titulo=coalesce(nullif(titulo,''),nullif(name,''),'Sin título');
update public.series set type=coalesce(nullif(type,''),case lower(coalesce(tipo,'')) when 'pelicula' then 'movie' when 'película' then 'movie' else 'series' end);
update public.series set tipo=case when type='movie' then 'pelicula' else 'serie' end;

create or replace function public.mi_anime_sync_title_columns()
returns trigger language plpgsql as $$
begin
  if new.name is null or new.name='' then new.name:=new.titulo; end if;
  if new.titulo is null or new.titulo='' then new.titulo:=new.name; end if;
  if new.type is null or new.type='' then new.type:=case lower(coalesce(new.tipo,'')) when 'pelicula' then 'movie' when 'película' then 'movie' else 'series' end; end if;
  new.tipo:=case when new.type='movie' then 'pelicula' else 'serie' end;
  return new;
end $$;
drop trigger if exists mi_anime_sync_title_columns on public.series;
create trigger mi_anime_sync_title_columns before insert or update on public.series
for each row execute function public.mi_anime_sync_title_columns();

-- Migra episodios antiguos almacenados en el JSON de public.series sin borrarlos.
do $
declare
  parent_row record;
  ep jsonb;
  s_num integer;
  e_num integer;
  s_id uuid;
  v_url text;\n  v_storage text;
begin
  for parent_row in
    select id::text as parent_id, episodes
    from public.series
    where jsonb_typeof(episodes)='array' and jsonb_array_length(episodes)>0
  loop
    for ep in select value from jsonb_array_elements(parent_row.episodes)
    loop
      s_num := greatest(1,coalesce(nullif(ep->>'season','')::integer,nullif(ep->>'temporada','')::integer,1));
      e_num := greatest(1,coalesce(nullif(ep->>'number','')::integer,nullif(ep->>'episode_number','')::integer,1));
      v_url := coalesce(nullif(ep->>'url',''),nullif(ep->>'source_url',''));
      if v_url is not null then
        insert into public.anime_seasons(series_id,season_number,name)
        values(parent_row.parent_id,s_num,'Temporada '||s_num)
        on conflict(series_id,season_number) do update set name=excluded.name
        returning id into s_id;
        if s_id is null then
          select id into s_id from public.anime_seasons where series_id=parent_row.parent_id and season_number=s_num;
        end if;
        insert into public.anime_episodes(series_id,season_id,episode_number,title,description,source_url,source_type,duration_seconds)
        values(parent_row.parent_id,s_id,e_num,coalesce(nullif(ep->>'name',''),nullif(ep->>'title',''),'Episodio '||e_num),
          coalesce(ep->>'description',''),v_url,
          case when v_url like '%drive.google.com%' then 'google_drive' when v_url like '%res.cloudinary.com%' then 'cloudinary' else 'direct' end,
          coalesce(nullif(ep->>'duration_seconds','')::integer,0))
        on conflict(season_id,episode_number) do nothing;
        s_id := null;
      end if;
    end loop;
  end loop;
end $;

-- Reemplaza políticas anteriores de series para que una política permisiva vieja
-- no permita que usuarios comunes escriban contenido.
do $
declare p record;
begin
  for p in select policyname from pg_policies where schemaname='public' and tablename='series'
  loop
    execute format('drop policy if exists %I on public.series',p.policyname);
  end loop;
end $;

alter table public.series enable row level security;
grant select,insert,update,delete on public.series to authenticated;
drop policy if exists "Authenticated users can read series" on public.series;
create policy "Authenticated users can read series" on public.series for select to authenticated using (true);
drop policy if exists "Eris can manage series" on public.series;
create policy "Eris can manage series" on public.series for all to authenticated
using (lower(coalesce(auth.jwt()->>'email',''))='castillovictoria652@gmail.com')
with check (lower(coalesce(auth.jwt()->>'email',''))='castillovictoria652@gmail.com');

create table if not exists public.anime_seasons(
 id uuid primary key default gen_random_uuid(),
 series_id text not null,
 season_number integer not null check(season_number>0),
 name text not null default '',
 description text not null default '',
 created_at timestamptz not null default now(),
 unique(series_id,season_number)
);
create table if not exists public.anime_episodes(
 id uuid primary key default gen_random_uuid(),
 series_id text not null,
 season_id uuid not null references public.anime_seasons(id) on delete cascade,
 episode_number integer not null check(episode_number>0),
 title text not null,
 description text not null default '',
 source_url text not null,
 source_type text not null default 'direct' check(source_type in ('direct','cloudinary','google_drive','hls')),
 cloudinary_public_id text,
 subtitle_url text,
 duration_seconds integer not null default 0,
 created_at timestamptz not null default now(),
 unique(season_id,episode_number)
);
alter table public.anime_episodes add column if not exists storage_path text;\nalter table public.anime_episodes alter column source_url set default '';\ncreate index if not exists anime_seasons_series_idx on public.anime_seasons(series_id,season_number);
create index if not exists anime_episodes_series_idx on public.anime_episodes(series_id);
create index if not exists anime_episodes_season_idx on public.anime_episodes(season_id,episode_number);

create table if not exists public.anime_profiles(
 id uuid primary key references auth.users(id) on delete cascade,
 display_name text not null default '',
 avatar_url text not null default '',
 created_at timestamptz not null default now()
);
create table if not exists public.anime_watchlist(
 user_id uuid not null references auth.users(id) on delete cascade,
 series_id text not null,
 created_at timestamptz not null default now(),
 primary key(user_id,series_id)
);
create table if not exists public.anime_watch_history(
 user_id uuid not null references auth.users(id) on delete cascade,
 episode_id uuid not null references public.anime_episodes(id) on delete cascade,
 series_id text not null,
 progress_seconds integer not null default 0,
 duration_seconds integer not null default 0,
 updated_at timestamptz not null default now(),
 primary key(user_id,episode_id)
);

alter table public.anime_seasons enable row level security;
alter table public.anime_episodes enable row level security;
alter table public.anime_profiles enable row level security;
alter table public.anime_watchlist enable row level security;
alter table public.anime_watch_history enable row level security;

grant select,insert,update,delete on public.anime_seasons,public.anime_episodes to authenticated;
grant select,insert,update,delete on public.anime_profiles,public.anime_watchlist,public.anime_watch_history to authenticated;

drop policy if exists "Authenticated read anime seasons" on public.anime_seasons;
create policy "Authenticated read anime seasons" on public.anime_seasons for select to authenticated using(true);
drop policy if exists "Eris manage anime seasons" on public.anime_seasons;
create policy "Eris manage anime seasons" on public.anime_seasons for all to authenticated
using(lower(coalesce(auth.jwt()->>'email',''))='castillovictoria652@gmail.com')
with check(lower(coalesce(auth.jwt()->>'email',''))='castillovictoria652@gmail.com');

drop policy if exists "Authenticated read anime episodes" on public.anime_episodes;
create policy "Authenticated read anime episodes" on public.anime_episodes for select to authenticated using(true);
drop policy if exists "Eris manage anime episodes" on public.anime_episodes;
create policy "Eris manage anime episodes" on public.anime_episodes for all to authenticated
using(lower(coalesce(auth.jwt()->>'email',''))='castillovictoria652@gmail.com')
with check(lower(coalesce(auth.jwt()->>'email',''))='castillovictoria652@gmail.com');

drop policy if exists "Users manage own anime profile" on public.anime_profiles;
create policy "Users manage own anime profile" on public.anime_profiles for all to authenticated
using((select auth.uid())=id) with check((select auth.uid())=id);
drop policy if exists "Admin read anime profiles" on public.anime_profiles;
create policy "Admin read anime profiles" on public.anime_profiles for select to authenticated
using(lower(coalesce(auth.jwt()->>'email',''))='castillovictoria652@gmail.com');

drop policy if exists "Users manage own anime watchlist" on public.anime_watchlist;
create policy "Users manage own anime watchlist" on public.anime_watchlist for all to authenticated
using((select auth.uid())=user_id) with check((select auth.uid())=user_id);
drop policy if exists "Users manage own anime history" on public.anime_watch_history;
create policy "Users manage own anime history" on public.anime_watch_history for all to authenticated
using((select auth.uid())=user_id) with check((select auth.uid())=user_id);

insert into public.anime_profiles(id,display_name)
select id,coalesce(raw_user_meta_data->>'name','') from auth.users
on conflict(id) do nothing;

notify pgrst,'reload schema';
