-- MI ANIME: múltiples pistas de audio por episodio (cada idioma puede usar su propio MP4/HLS).
-- Ejecutar una sola vez en Supabase > SQL Editor.
alter table public.anime_episodes
  add column if not exists audio_sources jsonb not null default '{}'::jsonb;

-- Los episodios existentes conservan source_url y siguen reproduciéndose.
update public.anime_episodes
set audio_sources = jsonb_build_object('es', source_url)
where (audio_sources is null or audio_sources = '{}'::jsonb)
  and coalesce(source_url, '') <> '';

comment on column public.anime_episodes.audio_sources is
  'URLs por idioma: {"es":"https://...mp4","en":"https://...mp4"}. source_url queda como respaldo heredado.';
