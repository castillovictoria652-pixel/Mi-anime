-- Mi Anime: soporte para subtítulos externos alojados en pCloud.
-- Ejecutar una vez en Supabase > SQL Editor.
alter table public.anime_episodes
  add column if not exists subtitle_url text,
  add column if not exists subtitle_language text not null default 'es';
notify pgrst, 'reload schema';
