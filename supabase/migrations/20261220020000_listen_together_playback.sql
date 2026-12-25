-- SyncPlay: Listen Together Persistent Shared Playback State
-- Run AFTER 20261220000000_create_songs_storage.sql and 20261220010000_private_rooms_auth.sql.
--
-- Creates:
--   1. public.room_playback_state table (persistent per-room playback snapshot)
--   2. Strict member-only RLS policies (select only; all writes go through atomic RPCs)
--   3. Atomic RPCs: get_room_playback_state, update_room_playback_state
--      using row-level FOR UPDATE locking, monotonic version, and server clock_timestamp()
--   4. Realtime publication entry so subscribed room members receive live updates

create table if not exists public.room_playback_state (
  room_id uuid primary key references public.rooms (id) on delete cascade,
  current_song_id uuid references public.songs (id) on delete set null,
  is_playing boolean not null default false,
  position_seconds double precision not null default 0 check (position_seconds >= 0),
  updated_at timestamptz not null default clock_timestamp(),
  version bigint not null default 0 check (version >= 0),
  updated_by uuid references auth.users (id) on delete set null,
  updated_by_name text check (updated_by_name is null or char_length(updated_by_name) <= 80)
);

alter table public.room_playback_state enable row level security;

drop policy if exists "room_playback_select_member_only" on public.room_playback_state;
create policy "room_playback_select_member_only"
  on public.room_playback_state
  for select
  to authenticated
  using (public.is_room_member(room_id));

-- Helper to serialize playback row JSON consistently
create or replace function public.serialize_playback_state(row_val public.room_playback_state)
returns jsonb
language sql
immutable
as $$
  select jsonb_build_object(
    'room_id', row_val.room_id,
    'current_song_id', row_val.current_song_id,
    'is_playing', row_val.is_playing,
    'position_seconds', row_val.position_seconds,
    'updated_at', row_val.updated_at,
    'version', row_val.version,
    'updated_by', row_val.updated_by,
    'updated_by_name', row_val.updated_by_name
  );
$$;

revoke all on function public.serialize_playback_state(public.room_playback_state) from public;

-- Reads the current shared playback snapshot alongside authoritative server time
create or replace function public.get_room_playback_state(p_room_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  uid uuid := auth.uid();
  rec public.room_playback_state%rowtype;
begin
  if uid is null then
    raise exception 'AUTH_REQUIRED: Please sign in first.' using errcode = '42501';
  end if;

  if not public.is_room_member(p_room_id) then
    raise exception 'FORBIDDEN: Only members of this room can read shared playback state.'
      using errcode = '42501';
  end if;

  select * into rec
  from public.room_playback_state
  where room_id = p_room_id;

  if not found then
    return jsonb_build_object(
      'state', null,
      'server_now', clock_timestamp()
    );
  end if;

  return jsonb_build_object(
    'state', public.serialize_playback_state(rec),
    'server_now', clock_timestamp()
  );
end;
$$;

revoke all on function public.get_room_playback_state(uuid) from public;
grant execute on function public.get_room_playback_state(uuid) to authenticated;

-- Atomically updates shared playback state.
-- * Explicit user controls (p_only_if_version is null) serialize via FOR UPDATE
--   and increment version monotonically so both devices always converge identically.
-- * Automatic end-of-track transitions pass p_only_if_version = current version so
--   simultaneous onEnded events from both devices only advance once.
create or replace function public.update_room_playback_state(
  p_room_id uuid,
  p_current_song_id uuid,
  p_is_playing boolean,
  p_position_seconds double precision,
  p_only_if_version bigint default null,
  p_actor_name text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  uid uuid := auth.uid();
  existing public.room_playback_state%rowtype;
  saved public.room_playback_state%rowtype;
  clean_pos double precision := greatest(0, coalesce(p_position_seconds, 0));
  clean_actor text := left(nullif(btrim(coalesce(p_actor_name, '')), ''), 80);
  now_ts timestamptz := clock_timestamp();
begin
  if uid is null then
    raise exception 'AUTH_REQUIRED: Please sign in first.' using errcode = '42501';
  end if;

  if not public.is_room_member(p_room_id) then
    raise exception 'FORBIDDEN: Only members of this room can control shared playback.'
      using errcode = '42501';
  end if;

  if p_current_song_id is not null and not exists (
    select 1 from public.songs s
    where s.id = p_current_song_id and s.room_id = p_room_id
  ) then
    raise exception 'INVALID_SONG: Selected song does not belong to this room.'
      using errcode = 'P0001';
  end if;

  -- Lock the room row first so concurrent initial inserts serialize cleanly
  perform 1 from public.rooms where id = p_room_id for update;

  select * into existing
  from public.room_playback_state
  where room_id = p_room_id
  for update;

  if clean_actor is null then
    select display_name into clean_actor
    from public.profiles
    where id = uid;
  end if;

  if not found then
    if p_only_if_version is not null and p_only_if_version <> 0 then
      return jsonb_build_object(
        'applied', false,
        'state', null,
        'server_now', now_ts
      );
    end if;

    insert into public.room_playback_state (
      room_id,
      current_song_id,
      is_playing,
      position_seconds,
      updated_at,
      version,
      updated_by,
      updated_by_name
    )
    values (
      p_room_id,
      p_current_song_id,
      coalesce(p_is_playing, false),
      clean_pos,
      now_ts,
      1,
      uid,
      clean_actor
    )
    returning * into saved;
  else
    if p_only_if_version is not null and existing.version <> p_only_if_version then
      return jsonb_build_object(
        'applied', false,
        'state', public.serialize_playback_state(existing),
        'server_now', now_ts
      );
    end if;

    update public.room_playback_state
    set
      current_song_id = p_current_song_id,
      is_playing = coalesce(p_is_playing, false),
      position_seconds = clean_pos,
      updated_at = now_ts,
      version = existing.version + 1,
      updated_by = uid,
      updated_by_name = clean_actor
    where room_id = p_room_id
    returning * into saved;
  end if;

  return jsonb_build_object(
    'applied', true,
    'state', public.serialize_playback_state(saved),
    'server_now', now_ts
  );
end;
$$;

revoke all on function public.update_room_playback_state(uuid, uuid, boolean, double precision, bigint, text) from public;
grant execute on function public.update_room_playback_state(uuid, uuid, boolean, double precision, bigint, text) to authenticated;

-- Enable Supabase Realtime postgres_changes safely (idempotent)
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (
       select 1
       from pg_publication_tables
       where pubname = 'supabase_realtime'
         and schemaname = 'public'
         and tablename = 'room_playback_state'
     ) then
    alter publication supabase_realtime add table public.room_playback_state;
  end if;
end;
$$;
