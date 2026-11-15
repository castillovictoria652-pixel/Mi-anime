-- MI ANIME: configuración inicial para Supabase
-- Ejecuta TODO este archivo en Supabase > SQL Editor > New query.

create extension if not exists pgcrypto;

create table if not exists public.series (
  id uuid primary key default gen_random_uuid(),
  type text not null check (type in ('series', 'movie')),
  name text not null,
  description text not null default '',
  poster text not null default '',
  url text not null default '',
  storage_path text,
  episodes jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now()
);

-- IMPORTANTE: CREATE TABLE IF NOT EXISTS no modifica tablas que ya existían.
-- Estas columnas se agregan de forma segura si faltan en una tabla previa.
alter table public.series add column if not exists description text not null default '';
alter table public.series add column if not exists poster text not null default '';
alter table public.series add column if not exists url text not null default '';
alter table public.series add column if not exists storage_path text;
alter table public.series add column if not exists episodes jsonb not null default '[]'::jsonb;
alter table public.series add column if not exists created_at timestamptz not null default now();

alter table public.series enable row level security;
grant select, insert, update, delete on public.series to authenticated;

-- Cualquier usuario autenticado puede ver la biblioteca.
drop policy if exists "Authenticated users can read series" on public.series;
create policy "Authenticated users can read series"
on public.series for select to authenticated
using (true);

-- Solo la cuenta de Eris puede crear, editar o borrar contenido.
drop policy if exists "Eris can manage series" on public.series;
create policy "Eris can manage series"
on public.series for all to authenticated
using (lower(coalesce(auth.jwt() ->> 'email', '')) = 'castillovictoria652@gmail.com')
with check (lower(coalesce(auth.jwt() ->> 'email', '')) = 'castillovictoria652@gmail.com');

-- Bucket privado para vídeos subidos desde la aplicación.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('mi-anime', 'mi-anime', false, 52428800,
        array['video/mp4','video/webm','video/ogg','video/quicktime','video/x-m4v'])
on conflict (id) do update set
  public = false,
  file_size_limit = 52428800,
  allowed_mime_types = excluded.allowed_mime_types;

-- Los usuarios autenticados pueden obtener enlaces firmados para reproducir.
drop policy if exists "Authenticated users can read mi anime files" on storage.objects;
create policy "Authenticated users can read mi anime files"
on storage.objects for select to authenticated
using (bucket_id = 'mi-anime');

-- Solo Eris puede subir, modificar o eliminar archivos.
drop policy if exists "Eris can upload mi anime files" on storage.objects;
create policy "Eris can upload mi anime files"
on storage.objects for insert to authenticated
with check (
  bucket_id = 'mi-anime'
  and lower(coalesce(auth.jwt() ->> 'email', '')) = 'castillovictoria652@gmail.com'
);

drop policy if exists "Eris can update mi anime files" on storage.objects;
create policy "Eris can update mi anime files"
on storage.objects for update to authenticated
using (
  bucket_id = 'mi-anime'
  and lower(coalesce(auth.jwt() ->> 'email', '')) = 'castillovictoria652@gmail.com'
)
with check (
  bucket_id = 'mi-anime'
  and lower(coalesce(auth.jwt() ->> 'email', '')) = 'castillovictoria652@gmail.com'
);

drop policy if exists "Eris can delete mi anime files" on storage.objects;
create policy "Eris can delete mi anime files"
on storage.objects for delete to authenticated
using (
  bucket_id = 'mi-anime'
  and lower(coalesce(auth.jwt() ->> 'email', '')) = 'castillovictoria652@gmail.com'
);

-- Habilita cambios en tiempo real para la tabla (si aún no está publicada).
do $$
begin
  alter publication supabase_realtime add table public.series;
exception
  when duplicate_object then null;
  when others then
    if sqlstate <> '42710' then raise; end if;
end $$;

-- Fuerza a la API REST de Supabase a actualizar su caché de esquema.
notify pgrst, 'reload schema';
