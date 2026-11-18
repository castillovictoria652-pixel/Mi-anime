-- Mi Anime: subtitle_url already exists in public.anime_episodes.
-- Add the preferred subtitle language used by the player/editor.
alter table public.anime_episodes
  add column if not exists subtitle_language text not null default 'es';
notify pgrst, 'reload schema';
