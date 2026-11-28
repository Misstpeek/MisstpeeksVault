-- Misstpeek's Vault: initial schema and security
-- Run this in the Supabase SQL Editor or as a Supabase CLI migration.

create schema if not exists private;

create table if not exists private.vault_admins (
  user_id uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);

revoke all on schema private from public;
grant usage on schema private to anon, authenticated;

create or replace function public.is_vault_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from private.vault_admins
    where user_id = (select auth.uid())
  );
$$;

revoke all on function public.is_vault_admin() from public;
grant execute on function public.is_vault_admin() to anon, authenticated;

create table if not exists public.albums (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(title) between 1 and 160),
  description text not null default '',
  release_type text not null default 'Original Works',
  release_date date,
  artwork_path text,
  status text not null default 'draft' check (status in ('draft','published','unlisted')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.tracks (
  id uuid primary key default gen_random_uuid(),
  album_id uuid not null references public.albums(id) on delete cascade,
  title text not null check (char_length(title) between 1 and 200),
  audio_path text not null unique,
  track_number integer not null check (track_number > 0),
  duration_seconds integer check (duration_seconds is null or duration_seconds >= 0),
  mime_type text,
  created_at timestamptz not null default now(),
  unique (album_id, track_number)
);

create table if not exists public.playlists (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  description text not null default '',
  artwork_path text,
  status text not null default 'draft' check (status in ('draft','published','unlisted')),
  created_at timestamptz not null default now()
);

create table if not exists public.playlist_tracks (
  playlist_id uuid not null references public.playlists(id) on delete cascade,
  track_id uuid not null references public.tracks(id) on delete cascade,
  position integer not null check (position > 0),
  primary key (playlist_id, track_id),
  unique (playlist_id, position)
);

create index if not exists albums_status_release_date_idx on public.albums(status, release_date desc);
create index if not exists tracks_album_track_number_idx on public.tracks(album_id, track_number);

alter table public.albums enable row level security;
alter table public.tracks enable row level security;
alter table public.playlists enable row level security;
alter table public.playlist_tracks enable row level security;

-- Explicit grants: visitors can read catalogue rows; only authenticated admins can mutate.
revoke all on public.albums, public.tracks, public.playlists, public.playlist_tracks from anon, authenticated;
grant select on public.albums, public.tracks, public.playlists, public.playlist_tracks to anon, authenticated;
grant insert, update, delete on public.albums, public.tracks, public.playlists, public.playlist_tracks to authenticated;

create policy "Public can read published albums"
on public.albums for select to anon, authenticated
using (status = 'published' or public.is_vault_admin());

create policy "Admins can insert albums"
on public.albums for insert to authenticated
with check (public.is_vault_admin());

create policy "Admins can update albums"
on public.albums for update to authenticated
using (public.is_vault_admin())
with check (public.is_vault_admin());

create policy "Admins can delete albums"
on public.albums for delete to authenticated
using (public.is_vault_admin());

create policy "Public can read tracks from published albums"
on public.tracks for select to anon, authenticated
using (
  public.is_vault_admin()
  or exists (
    select 1 from public.albums a
    where a.id = tracks.album_id and a.status = 'published'
  )
);

create policy "Admins can insert tracks"
on public.tracks for insert to authenticated
with check (public.is_vault_admin());

create policy "Admins can update tracks"
on public.tracks for update to authenticated
using (public.is_vault_admin())
with check (public.is_vault_admin());

create policy "Admins can delete tracks"
on public.tracks for delete to authenticated
using (public.is_vault_admin());

create policy "Public can read published playlists"
on public.playlists for select to anon, authenticated
using (status = 'published' or public.is_vault_admin());

create policy "Admins can insert playlists"
on public.playlists for insert to authenticated
with check (public.is_vault_admin());

create policy "Admins can update playlists"
on public.playlists for update to authenticated
using (public.is_vault_admin())
with check (public.is_vault_admin());

create policy "Admins can delete playlists"
on public.playlists for delete to authenticated
using (public.is_vault_admin());

create policy "Public can read tracks in published playlists"
on public.playlist_tracks for select to anon, authenticated
using (
  public.is_vault_admin()
  or exists (
    select 1
    from public.playlists p
    join public.tracks t on t.id = playlist_tracks.track_id
    join public.albums a on a.id = t.album_id
    where p.id = playlist_tracks.playlist_id
      and p.status = 'published'
      and a.status = 'published'
  )
);

create policy "Admins can insert playlist tracks"
on public.playlist_tracks for insert to authenticated
with check (public.is_vault_admin());

create policy "Admins can update playlist tracks"
on public.playlist_tracks for update to authenticated
using (public.is_vault_admin())
with check (public.is_vault_admin());

create policy "Admins can delete playlist tracks"
on public.playlist_tracks for delete to authenticated
using (public.is_vault_admin());

-- Private bucket: only published album assets can be signed/read by visitors.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'vault-media',
  'vault-media',
  false,
  1073741824,
  array[
    'audio/mpeg','audio/mp3','audio/wav','audio/x-wav','audio/wave',
    'audio/flac','audio/x-flac','audio/aac','audio/mp4','audio/x-m4a',
    'audio/ogg','audio/opus','audio/aiff','audio/x-aiff',
    'image/jpeg','image/png','image/webp','image/avif'
  ]
)
on conflict (id) do nothing;

create policy "Admins can read all Vault media"
on storage.objects for select to authenticated
using (bucket_id = 'vault-media' and public.is_vault_admin());

create policy "Visitors can read published Vault media"
on storage.objects for select to anon, authenticated
using (
  bucket_id = 'vault-media'
  and (
    exists (
      select 1 from public.tracks t
      join public.albums a on a.id = t.album_id
      where t.audio_path = storage.objects.name and a.status = 'published'
    )
    or exists (
      select 1 from public.albums a
      where a.artwork_path = storage.objects.name and a.status = 'published'
    )
    or exists (
      select 1 from public.playlists p
      where p.artwork_path = storage.objects.name and p.status = 'published'
    )
  )
);

create policy "Admins can upload Vault media"
on storage.objects for insert to authenticated
with check (bucket_id = 'vault-media' and public.is_vault_admin());

create policy "Admins can update Vault media"
on storage.objects for update to authenticated
using (bucket_id = 'vault-media' and public.is_vault_admin())
with check (bucket_id = 'vault-media' and public.is_vault_admin());

create policy "Admins can delete Vault media"
on storage.objects for delete to authenticated
using (bucket_id = 'vault-media' and public.is_vault_admin());

-- BOOTSTRAP:
-- 1. Create your own user in Supabase Authentication.
-- 2. Copy that user's UUID.
-- 3. Run this separately after replacing the value:
-- insert into private.vault_admins (user_id) values ('YOUR-AUTH-USER-UUID');
--
-- Do not add a public sign-up form. Create the administrator account yourself
-- from Supabase Dashboard > Authentication > Users.
