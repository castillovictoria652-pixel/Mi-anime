-- Mi Anime: separar anime y series de TV sin reemplazar ni borrar títulos existentes.
-- Migración aditiva: los títulos de la tabla actual se conservan y se clasifican por defecto como anime.
begin;

alter table public.series
  add column if not exists media_category text;

update public.series
set media_category = case
  when lower(coalesce(type, tipo, 'series')) in ('movie', 'pelicula', 'película') then 'movie'
  else 'anime'
end
where media_category is null
   or media_category not in ('anime', 'series', 'movie');

alter table public.series
  alter column media_category set default 'anime';

alter table public.series
  alter column media_category set not null;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'series_media_category_check'
      and conrelid = 'public.series'::regclass
  ) then
    alter table public.series
      add constraint series_media_category_check
      check (media_category in ('anime', 'series', 'movie')) not valid;
  end if;
end $$;

alter table public.series
  validate constraint series_media_category_check;

create index if not exists series_media_category_created_idx
  on public.series(media_category, created_at desc);

comment on column public.series.media_category is
  'Clasificación de catálogo de Mi Anime: anime, series o movie. No reemplaza la columna type heredada.';

commit;
