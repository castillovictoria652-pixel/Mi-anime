-- MI ANIME: habilitar a la cuenta administradora existente.
-- Ejecutar en Supabase > SQL Editor > New query, dentro del proyecto usado por la aplicación.
-- No crea usuarios, no cambia contraseñas y no elimina contenido.

alter table public.series enable row level security;
grant select, insert, update, delete on public.series to authenticated;

drop policy if exists "Eris can manage series" on public.series;
create policy "Eris can manage series"
on public.series
for all
to authenticated
using (lower(coalesce(auth.jwt() ->> 'email', '')) = 'castillovictoria652@gmail.com')
with check (lower(coalesce(auth.jwt() ->> 'email', '')) = 'castillovictoria652@gmail.com');

-- La cuenta administradora también puede administrar los archivos del bucket privado.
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

notify pgrst, 'reload schema';
