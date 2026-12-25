-- SyncPlay: Permanent MP3 Music Storage Migration
-- Creates:
--   1. public.songs table for song metadata
--   2. private "songs" Supabase Storage bucket (50 MiB limit, MP3 + optional cover art)
--   3. Row Level Security (RLS) policies for both public.songs and storage.objects
--
-- Security note for the current pre-auth stage:
--   SyncPlay does not have user sign-in enabled yet, so policies below allow
--   scoped anon + authenticated access to rows and objects under "uploads/" and "covers/".
--   The storage bucket remains PRIVATE (public = false) and playback uses short-lived
--   signed URLs. Once Supabase Auth is added, replace `anon, authenticated` with
--   `authenticated` and add `uploaded_by = auth.uid()` ownership checks (examples below).

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------------
-- 1. Songs Metadata Table
-- ---------------------------------------------------------------------------
create table if not exists public.songs (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(btrim(title)) between 1 and 200),
  artist text not null check (char_length(btrim(artist)) between 1 and 200),
  album text not null default 'Uploaded Singles' check (char_length(btrim(album)) between 1 and 200),
  duration_seconds integer not null check (duration_seconds > 0 and duration_seconds <= 86400),
  storage_path text not null unique check (
    storage_path ~ '^uploads/[a-zA-Z0-9._-]+/[a-zA-Z0-9._-]+\.mp3$'
  ),
  cover_path text check (
    cover_path is null
    or cover_path ~ '^covers/[a-zA-Z0-9._-]+/[a-zA-Z0-9._-]+\.(jpg|jpeg|png|webp)$'
  ),
  uploader text not null default 'Maya' check (char_length(btrim(uploader)) between 1 and 80),
  uploaded_by uuid references auth.users (id) on delete set null,
  file_size_bytes bigint not null check (file_size_bytes > 0 and file_size_bytes <= 52428800),
  mime_type text not null default 'audio/mpeg' check (mime_type in ('audio/mpeg', 'audio/mp3')),
  release_year integer check (release_year is null or (release_year >= 1900 and release_year <= 2100)),
  uploaded_at timestamptz not null default now()
);

create index if not exists songs_uploaded_at_idx
  on public.songs (uploaded_at desc);

create index if not exists songs_uploaded_by_idx
  on public.songs (uploaded_by)
  where uploaded_by is not null;

comment on table public.songs is 'Uploaded MP3 track metadata pointing to objects in the private songs storage bucket.';
comment on column public.songs.storage_path is 'Object key inside the private songs bucket (e.g. uploads/<folder>/<uuid>-track.mp3).';
comment on column public.songs.cover_path is 'Optional extracted ID3 cover art object key inside the private songs bucket.';
comment on column public.songs.uploader is 'Display name of the uploader (e.g. Maya or Alex).';
comment on column public.songs.uploaded_by is 'Optional Supabase Auth user ID for future per-user ownership enforcement.';

alter table public.songs enable row level security;

-- Drop existing policies so the migration stays safely re-runnable
drop policy if exists "songs_select_preauth" on public.songs;
drop policy if exists "songs_insert_preauth" on public.songs;
drop policy if exists "songs_delete_preauth" on public.songs;

create policy "songs_select_preauth"
  on public.songs
  for select
  to anon, authenticated
  using (true);

create policy "songs_insert_preauth"
  on public.songs
  for insert
  to anon, authenticated
  with check (
    char_length(btrim(title)) > 0
    and char_length(btrim(artist)) > 0
    and file_size_bytes > 0
    and file_size_bytes <= 52428800
    and mime_type in ('audio/mpeg', 'audio/mp3')
    and (uploaded_by is null or uploaded_by = auth.uid())
  );

create policy "songs_delete_preauth"
  on public.songs
  for delete
  to anon, authenticated
  using (true);

-- Future Auth tightening example (uncomment after enabling Supabase Auth):
-- drop policy if exists "songs_select_preauth" on public.songs;
-- drop policy if exists "songs_insert_preauth" on public.songs;
-- drop policy if exists "songs_delete_preauth" on public.songs;
-- create policy "songs_select_auth" on public.songs for select to authenticated using (true);
-- create policy "songs_insert_auth" on public.songs for insert to authenticated with check (uploaded_by = auth.uid());
-- create policy "songs_delete_own" on public.songs for delete to authenticated using (uploaded_by = auth.uid());

-- ---------------------------------------------------------------------------
-- 2. Private Storage Bucket: "songs"
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'songs',
  'songs',
  false,
  52428800, -- 50 MiB
  array['audio/mpeg', 'audio/mp3', 'image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do update
set
  public = false,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

-- ---------------------------------------------------------------------------
-- 3. Storage Object RLS Policies (Private bucket, signed URL reads)
-- ---------------------------------------------------------------------------
drop policy if exists "songs_bucket_select_preauth" on storage.objects;
drop policy if exists "songs_bucket_insert_audio_preauth" on storage.objects;
drop policy if exists "songs_bucket_insert_cover_preauth" on storage.objects;
drop policy if exists "songs_bucket_delete_preauth" on storage.objects;

create policy "songs_bucket_select_preauth"
  on storage.objects
  for select
  to anon, authenticated
  using (
    bucket_id = 'songs'
    and (storage.foldername(name))[1] in ('uploads', 'covers')
  );

create policy "songs_bucket_insert_audio_preauth"
  on storage.objects
  for insert
  to anon, authenticated
  with check (
    bucket_id = 'songs'
    and (storage.foldername(name))[1] = 'uploads'
    and lower(right(name, 4)) = '.mp3'
  );

create policy "songs_bucket_insert_cover_preauth"
  on storage.objects
  for insert
  to anon, authenticated
  with check (
    bucket_id = 'songs'
    and (storage.foldername(name))[1] = 'covers'
    and (
      lower(right(name, 4)) in ('.jpg', '.png')
      or lower(right(name, 5)) in ('.jpeg', '.webp')
    )
  );

create policy "songs_bucket_delete_preauth"
  on storage.objects
  for delete
  to anon, authenticated
  using (
    bucket_id = 'songs'
    and (storage.foldername(name))[1] in ('uploads', 'covers')
  );
