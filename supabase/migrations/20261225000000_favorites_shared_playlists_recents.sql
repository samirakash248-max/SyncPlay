-- SyncPlay: Personal Favorites, Private Recently Played, and Shared Room Playlists
-- Run AFTER:
--   1. 20261220000000_create_songs_storage.sql
--   2. 20261220010000_private_rooms_auth.sql
--   3. 20261220020000_listen_together_playback.sql
--   4. 20261220030000_shared_queue.sql
--
-- Creates:
--   1. public.user_favorites (STRICTLY PRIVATE per user via auth.uid() = user_id RLS)
--   2. public.user_recently_played (STRICTLY PRIVATE per user via auth.uid() = user_id RLS)
--   3. public.room_playlists & public.room_playlist_tracks (SHARED between both room members)
--   4. Atomic RPCs for favorites, recents, and shared playlist CRUD/reordering
--   5. Adds room_playlists & room_playlist_tracks to supabase_realtime (idempotent)

-- ---------------------------------------------------------------------------
-- 1. Personal Favorites (private per user — partner CANNOT read or modify)
-- ---------------------------------------------------------------------------
create table if not exists public.user_favorites (
  user_id uuid not null references auth.users (id) on delete cascade,
  song_id uuid not null references public.songs (id) on delete cascade,
  created_at timestamptz not null default clock_timestamp(),
  primary key (user_id, song_id)
);

create index if not exists user_favorites_user_created_idx
  on public.user_favorites (user_id, created_at desc);

alter table public.user_favorites enable row level security;

drop policy if exists "user_favorites_select_own" on public.user_favorites;
drop policy if exists "user_favorites_insert_own" on public.user_favorites;
drop policy if exists "user_favorites_delete_own" on public.user_favorites;

create policy "user_favorites_select_own"
  on public.user_favorites
  for select
  to authenticated
  using (user_id = auth.uid());

create policy "user_favorites_insert_own"
  on public.user_favorites
  for insert
  to authenticated
  with check (
    user_id = auth.uid()
    and exists (
      select 1 from public.songs s
      where s.id = song_id
        and s.room_id is not null
        and public.is_room_member(s.room_id)
    )
  );

create policy "user_favorites_delete_own"
  on public.user_favorites
  for delete
  to authenticated
  using (user_id = auth.uid());

-- ---------------------------------------------------------------------------
-- 2. Recently Played Songs (private per user)
-- ---------------------------------------------------------------------------
create table if not exists public.user_recently_played (
  user_id uuid not null references auth.users (id) on delete cascade,
  song_id uuid not null references public.songs (id) on delete cascade,
  played_at timestamptz not null default clock_timestamp(),
  primary key (user_id, song_id)
);

create index if not exists user_recently_played_user_time_idx
  on public.user_recently_played (user_id, played_at desc);

alter table public.user_recently_played enable row level security;

drop policy if exists "user_recently_played_select_own" on public.user_recently_played;
drop policy if exists "user_recently_played_insert_own" on public.user_recently_played;
drop policy if exists "user_recently_played_update_own" on public.user_recently_played;
drop policy if exists "user_recently_played_delete_own" on public.user_recently_played;

create policy "user_recently_played_select_own"
  on public.user_recently_played
  for select
  to authenticated
  using (user_id = auth.uid());

create policy "user_recently_played_insert_own"
  on public.user_recently_played
  for insert
  to authenticated
  with check (
    user_id = auth.uid()
    and exists (
      select 1 from public.songs s
      where s.id = song_id
        and s.room_id is not null
        and public.is_room_member(s.room_id)
    )
  );

create policy "user_recently_played_update_own"
  on public.user_recently_played
  for update
  to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

create policy "user_recently_played_delete_own"
  on public.user_recently_played
  for delete
  to authenticated
  using (user_id = auth.uid());

create or replace function public.record_recently_played(p_song_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  uid uuid := auth.uid();
  now_ts timestamptz := clock_timestamp();
begin
  if uid is null then
    raise exception 'AUTH_REQUIRED: Please sign in first.' using errcode = '42501';
  end if;

  if not exists (
    select 1 from public.songs s
    where s.id = p_song_id
      and s.room_id is not null
      and public.is_room_member(s.room_id)
  ) then
    raise exception 'FORBIDDEN: Song is not accessible to this user.' using errcode = '42501';
  end if;

  insert into public.user_recently_played (user_id, song_id, played_at)
  values (uid, p_song_id, now_ts)
  on conflict (user_id, song_id)
  do update set played_at = excluded.played_at;

  return coalesce(
    (
      select jsonb_agg(
        jsonb_build_object('song_id', r.song_id, 'played_at', r.played_at)
        order by r.played_at desc
      )
      from (
        select song_id, played_at
        from public.user_recently_played
        where user_id = uid
        order by played_at desc
        limit 25
      ) r
    ),
    '[]'::jsonb
  );
end;
$$;

revoke all on function public.record_recently_played(uuid) from public;
grant execute on function public.record_recently_played(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- 3. Shared Room Playlists (both room members can create & edit)
-- ---------------------------------------------------------------------------
create table if not exists public.room_playlists (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.rooms (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 80),
  description text not null default '' check (char_length(description) <= 300),
  accent_tint text not null default '#a78bfa',
  created_by uuid references auth.users (id) on delete set null,
  created_by_name text not null default 'Listener' check (char_length(btrim(created_by_name)) between 1 and 80),
  created_at timestamptz not null default clock_timestamp(),
  updated_at timestamptz not null default clock_timestamp()
);

create table if not exists public.room_playlist_tracks (
  playlist_id uuid not null references public.room_playlists (id) on delete cascade,
  song_id uuid not null references public.songs (id) on delete cascade,
  position integer not null check (position >= 0),
  added_by uuid references auth.users (id) on delete set null,
  added_by_name text not null default 'Listener',
  added_at timestamptz not null default clock_timestamp(),
  primary key (playlist_id, song_id)
);

create index if not exists room_playlists_room_idx
  on public.room_playlists (room_id, updated_at desc);

create index if not exists room_playlist_tracks_order_idx
  on public.room_playlist_tracks (playlist_id, position asc, added_at asc);

alter table public.room_playlists enable row level security;
alter table public.room_playlist_tracks enable row level security;

drop policy if exists "room_playlists_select_member" on public.room_playlists;
drop policy if exists "room_playlists_insert_member" on public.room_playlists;
drop policy if exists "room_playlists_update_member" on public.room_playlists;
drop policy if exists "room_playlists_delete_member" on public.room_playlists;

create policy "room_playlists_select_member"
  on public.room_playlists for select to authenticated
  using (public.is_room_member(room_id));

create policy "room_playlists_insert_member"
  on public.room_playlists for insert to authenticated
  with check (public.is_room_member(room_id) and created_by = auth.uid());

create policy "room_playlists_update_member"
  on public.room_playlists for update to authenticated
  using (public.is_room_member(room_id))
  with check (public.is_room_member(room_id));

create policy "room_playlists_delete_member"
  on public.room_playlists for delete to authenticated
  using (public.is_room_member(room_id));

drop policy if exists "room_playlist_tracks_select_member" on public.room_playlist_tracks;
drop policy if exists "room_playlist_tracks_insert_member" on public.room_playlist_tracks;
drop policy if exists "room_playlist_tracks_update_member" on public.room_playlist_tracks;
drop policy if exists "room_playlist_tracks_delete_member" on public.room_playlist_tracks;

create policy "room_playlist_tracks_select_member"
  on public.room_playlist_tracks for select to authenticated
  using (exists (
    select 1 from public.room_playlists p
    where p.id = playlist_id and public.is_room_member(p.room_id)
  ));

create policy "room_playlist_tracks_insert_member"
  on public.room_playlist_tracks for insert to authenticated
  with check (
    (added_by is null or added_by = auth.uid())
    and exists (
      select 1 from public.room_playlists p
      join public.songs s on s.id = song_id and s.room_id = p.room_id
      where p.id = playlist_id and public.is_room_member(p.room_id)
    )
  );

create policy "room_playlist_tracks_update_member"
  on public.room_playlist_tracks for update to authenticated
  using (exists (
    select 1 from public.room_playlists p
    where p.id = playlist_id and public.is_room_member(p.room_id)
  ))
  with check (exists (
    select 1 from public.room_playlists p
    where p.id = playlist_id and public.is_room_member(p.room_id)
  ));

create policy "room_playlist_tracks_delete_member"
  on public.room_playlist_tracks for delete to authenticated
  using (exists (
    select 1 from public.room_playlists p
    where p.id = playlist_id and public.is_room_member(p.room_id)
  ));

-- Serialize all playlists + ordered track IDs for a room
create or replace function public.serialize_room_playlists(p_room_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'id', p.id,
        'room_id', p.room_id,
        'name', p.name,
        'description', p.description,
        'accent_tint', p.accent_tint,
        'created_by_name', p.created_by_name,
        'updated_at', p.updated_at,
        'track_ids', coalesce(
          (
            select jsonb_agg(pt.song_id order by pt.position asc, pt.added_at asc)
            from public.room_playlist_tracks pt
            where pt.playlist_id = p.id
          ),
          '[]'::jsonb
        )
      )
      order by p.updated_at desc, p.created_at desc
    ),
    '[]'::jsonb
  )
  from public.room_playlists p
  where p.room_id = p_room_id;
$$;

revoke all on function public.serialize_room_playlists(uuid) from public;

create or replace function public.get_room_playlists(p_room_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then
    raise exception 'AUTH_REQUIRED: Please sign in first.' using errcode = '42501';
  end if;
  if not public.is_room_member(p_room_id) then
    raise exception 'FORBIDDEN: Only room members can view shared playlists.' using errcode = '42501';
  end if;
  return public.serialize_room_playlists(p_room_id);
end;
$$;

revoke all on function public.get_room_playlists(uuid) from public;
grant execute on function public.get_room_playlists(uuid) to authenticated;

create or replace function public.create_room_playlist(
  p_room_id uuid,
  p_name text,
  p_description text default '',
  p_accent_tint text default '#a78bfa',
  p_actor_name text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  uid uuid := auth.uid();
  clean_name text := left(nullif(btrim(coalesce(p_name, '')), ''), 80);
  clean_desc text := left(btrim(coalesce(p_description, '')), 300);
  clean_actor text := left(nullif(btrim(coalesce(p_actor_name, '')), ''), 80);
begin
  if uid is null then
    raise exception 'AUTH_REQUIRED: Please sign in first.' using errcode = '42501';
  end if;
  if not public.is_room_member(p_room_id) then
    raise exception 'FORBIDDEN: Only room members can create shared playlists.' using errcode = '42501';
  end if;
  if clean_name is null then
    raise exception 'Playlist name is required.' using errcode = 'P0001';
  end if;
  if clean_actor is null then
    select display_name into clean_actor from public.profiles where id = uid;
    clean_actor := coalesce(nullif(btrim(clean_actor), ''), 'Listener');
  end if;

  insert into public.room_playlists (room_id, name, description, accent_tint, created_by, created_by_name)
  values (p_room_id, clean_name, clean_desc, coalesce(nullif(btrim(p_accent_tint), ''), '#a78bfa'), uid, clean_actor);

  return public.serialize_room_playlists(p_room_id);
end;
$$;

revoke all on function public.create_room_playlist(uuid, text, text, text, text) from public;
grant execute on function public.create_room_playlist(uuid, text, text, text, text) to authenticated;

create or replace function public.update_room_playlist(
  p_playlist_id uuid,
  p_name text,
  p_description text default ''
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  target_room uuid;
  clean_name text := left(nullif(btrim(coalesce(p_name, '')), ''), 80);
  clean_desc text := left(btrim(coalesce(p_description, '')), 300);
begin
  if auth.uid() is null then
    raise exception 'AUTH_REQUIRED: Please sign in first.' using errcode = '42501';
  end if;
  select room_id into target_room from public.room_playlists where id = p_playlist_id;
  if target_room is null or not public.is_room_member(target_room) then
    raise exception 'FORBIDDEN: Only room members can edit this playlist.' using errcode = '42501';
  end if;
  if clean_name is null then
    raise exception 'Playlist name is required.' using errcode = 'P0001';
  end if;

  update public.room_playlists
  set name = clean_name, description = clean_desc, updated_at = clock_timestamp()
  where id = p_playlist_id;

  return public.serialize_room_playlists(target_room);
end;
$$;

revoke all on function public.update_room_playlist(uuid, text, text) from public;
grant execute on function public.update_room_playlist(uuid, text, text) to authenticated;

create or replace function public.delete_room_playlist(p_playlist_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  target_room uuid;
begin
  if auth.uid() is null then
    raise exception 'AUTH_REQUIRED: Please sign in first.' using errcode = '42501';
  end if;
  select room_id into target_room from public.room_playlists where id = p_playlist_id;
  if target_room is null or not public.is_room_member(target_room) then
    raise exception 'FORBIDDEN: Only room members can delete this playlist.' using errcode = '42501';
  end if;
  delete from public.room_playlists where id = p_playlist_id;
  return public.serialize_room_playlists(target_room);
end;
$$;

revoke all on function public.delete_room_playlist(uuid) from public;
grant execute on function public.delete_room_playlist(uuid) to authenticated;

create or replace function public.add_song_to_room_playlist(
  p_playlist_id uuid,
  p_song_id uuid,
  p_actor_name text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  uid uuid := auth.uid();
  target_room uuid;
  next_pos integer;
  clean_actor text := left(nullif(btrim(coalesce(p_actor_name, '')), ''), 80);
begin
  if uid is null then
    raise exception 'AUTH_REQUIRED: Please sign in first.' using errcode = '42501';
  end if;
  select room_id into target_room from public.room_playlists where id = p_playlist_id for update;
  if target_room is null or not public.is_room_member(target_room) then
    raise exception 'FORBIDDEN: Only room members can edit this playlist.' using errcode = '42501';
  end if;
  if not exists (select 1 from public.songs s where s.id = p_song_id and s.room_id = target_room) then
    raise exception 'INVALID_SONG: Song does not belong to this room.' using errcode = 'P0001';
  end if;
  if clean_actor is null then
    select display_name into clean_actor from public.profiles where id = uid;
    clean_actor := coalesce(nullif(btrim(clean_actor), ''), 'Listener');
  end if;

  select coalesce(max(position), -1) + 1 into next_pos
  from public.room_playlist_tracks where playlist_id = p_playlist_id;

  insert into public.room_playlist_tracks (playlist_id, song_id, position, added_by, added_by_name)
  values (p_playlist_id, p_song_id, next_pos, uid, clean_actor)
  on conflict (playlist_id, song_id) do nothing;

  update public.room_playlists set updated_at = clock_timestamp() where id = p_playlist_id;
  return public.serialize_room_playlists(target_room);
end;
$$;

revoke all on function public.add_song_to_room_playlist(uuid, uuid, text) from public;
grant execute on function public.add_song_to_room_playlist(uuid, uuid, text) to authenticated;

create or replace function public.remove_song_from_room_playlist(
  p_playlist_id uuid,
  p_song_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  target_room uuid;
begin
  if auth.uid() is null then
    raise exception 'AUTH_REQUIRED: Please sign in first.' using errcode = '42501';
  end if;
  select room_id into target_room from public.room_playlists where id = p_playlist_id for update;
  if target_room is null or not public.is_room_member(target_room) then
    raise exception 'FORBIDDEN: Only room members can edit this playlist.' using errcode = '42501';
  end if;

  delete from public.room_playlist_tracks
  where playlist_id = p_playlist_id and song_id = p_song_id;

  with ordered as (
    select song_id, (row_number() over (order by position asc, added_at asc) - 1)::integer as next_pos
    from public.room_playlist_tracks
    where playlist_id = p_playlist_id
  )
  update public.room_playlist_tracks pt
  set position = ordered.next_pos
  from ordered
  where pt.playlist_id = p_playlist_id and pt.song_id = ordered.song_id;

  update public.room_playlists set updated_at = clock_timestamp() where id = p_playlist_id;
  return public.serialize_room_playlists(target_room);
end;
$$;

revoke all on function public.remove_song_from_room_playlist(uuid, uuid) from public;
grant execute on function public.remove_song_from_room_playlist(uuid, uuid) to authenticated;

create or replace function public.reorder_room_playlist_tracks(
  p_playlist_id uuid,
  p_ordered_song_ids uuid[]
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  target_room uuid;
  idx integer;
begin
  if auth.uid() is null then
    raise exception 'AUTH_REQUIRED: Please sign in first.' using errcode = '42501';
  end if;
  select room_id into target_room from public.room_playlists where id = p_playlist_id for update;
  if target_room is null or not public.is_room_member(target_room) then
    raise exception 'FORBIDDEN: Only room members can reorder this playlist.' using errcode = '42501';
  end if;

  for idx in 1..coalesce(array_length(p_ordered_song_ids, 1), 0) loop
    update public.room_playlist_tracks
    set position = idx - 1
    where playlist_id = p_playlist_id and song_id = p_ordered_song_ids[idx];
  end loop;

  update public.room_playlists set updated_at = clock_timestamp() where id = p_playlist_id;
  return public.serialize_room_playlists(target_room);
end;
$$;

revoke all on function public.reorder_room_playlist_tracks(uuid, uuid[]) from public;
grant execute on function public.reorder_room_playlist_tracks(uuid, uuid[]) to authenticated;

-- Enable Supabase Realtime safely (idempotent)
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'room_playlists'
    ) then
      alter publication supabase_realtime add table public.room_playlists;
    end if;
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'room_playlist_tracks'
    ) then
      alter publication supabase_realtime add table public.room_playlist_tracks;
    end if;
  end if;
end;
$$;
