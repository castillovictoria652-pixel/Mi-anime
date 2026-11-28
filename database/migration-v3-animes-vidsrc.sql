-- Mi Anime: IDs externos de AniList/IMDb/TMDB y enlace alternativo VidSrc.
-- Las URLs VidSrc se guardan aparte: el proveedor no confirma audio latino.
alter table public.series
  add column if not exists anilist_id integer,
  add column if not exists imdb_id text,
  add column if not exists tmdb_id text;

alter table public.anime_episodes
  add column if not exists vidsrc_url text;

create index if not exists series_anilist_id_idx
  on public.series(anilist_id)
  where anilist_id is not null;

notify pgrst, 'reload schema';
