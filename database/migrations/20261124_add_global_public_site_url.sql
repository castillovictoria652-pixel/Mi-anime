-- Global public website URL managed from the Mi Anime admin panel.
create table if not exists public.app_settings (
  setting_key text primary key,
  setting_value text not null default '',
  updated_at timestamptz not null default now()
);
alter table public.app_settings enable row level security;
grant select on public.app_settings to anon, authenticated;
grant insert, update on public.app_settings to authenticated;
drop policy if exists "Public can read app settings" on public.app_settings;
create policy "Public can read app settings" on public.app_settings for select to anon, authenticated using (true);
drop policy if exists "Mi Anime admin can insert app settings" on public.app_settings;
create policy "Mi Anime admin can insert app settings" on public.app_settings for insert to authenticated with check (lower(coalesce(auth.jwt() ->> 'email', '')) = 'castillovictoria652@gmail.com');
drop policy if exists "Mi Anime admin can update app settings" on public.app_settings;
create policy "Mi Anime admin can update app settings" on public.app_settings for update to authenticated using (lower(coalesce(auth.jwt() ->> 'email', '')) = 'castillovictoria652@gmail.com') with check (lower(coalesce(auth.jwt() ->> 'email', '')) = 'castillovictoria652@gmail.com');
insert into public.app_settings (setting_key, setting_value) values ('public_site_url', '') on conflict (setting_key) do nothing;
notify pgrst, 'reload schema';
