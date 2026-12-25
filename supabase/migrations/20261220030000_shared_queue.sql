-- SyncPlay: Persistent Shared Queue & Synced Playback Modes (Repeat Song / Repeat Queue / Shuffle)
-- Run AFTER:
--   1. 20261220000000_create_songs_storage.sql
--   2. 20261220010000_private_rooms_auth.sql
--   3. 20261220020000_listen_together_playback.sql
--
-- Creates:
--   1. public.room_queue_items table with strict member-only RLS
--   2. repeat_mode ('off' | 'all' | 'one') & is_shuffled columns on public.room_playback_state
--   3. Atomic RPCs:
--        - get_room_queue
--        - add_to_room_queue
--        - remove_from_room_queue
--        - reorder_room_queue
--        - clear_room_queue
--        - update_room_playback_modes (repeat_mode & is_shuffled synced in Listen Together)
--        - advance_room_queue (version-guarded single-winner auto-advance for both users)
--   4. Adds public.room_queue_items to supabase_realtime (idempotent)

-- ---------------------------------------------------------------------------
-- 1. Extend room_playback_state with synced repeat_mode & is_shuffled
-- ---------------------------------------------------------------------------
alter table public.room_playback_state
  add column if not exists repeat_mode text not null default 'off'
    check (repeat_mode in ('off', 'all', 'one')),
  add column if not exists is_shuffled boolean not null default false;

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
    'updated_by_name', row_val.updated_by_name,
    'repeat_mode', row_val.repeat_mode,
    'is_shuffled', row_val.is_shuffled
  );
$$;

revoke all on function public.serialize_playback_state(public.room_playback_state) from public;

-- ---------------------------------------------------------------------------
-- 2. Shared Room Queue Table
-- ---------------------------------------------------------------------------
create table if not exists public.room_queue_items (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.rooms (id) on delete cascade,
  song_id uuid not null references public.songs (id) on delete cascade,
  position integer not null check (position >= 0),
  added_by uuid references auth.users (id) on delete set null,
  added_by_name text not null default 'Listener' check (char_length(btrim(added_by_name)) between 1 and 80),
  created_at timestamptz not null default clock_timestamp()
);

create index if not exists room_queue_items_order_idx
  on public.room_queue_items (room_id, position asc, created_at asc);

alter table public.room_queue_items enable row level security;

drop policy if exists "room_queue_select_member_only" on public.room_queue_items;
drop policy if exists "room_queue_insert_member_only" on public.room_queue_items;
drop policy if exists "room_queue_update_member_only" on public.room_queue_items;
drop policy if exists "room_queue_delete_member_only" on public.room_queue_items;

create policy "room_queue_select_member_only"
  on public.room_queue_items
  for select
  to authenticated
  using (public.is_room_member(room_id));

create policy "room_queue_insert_member_only"
  on public.room_queue_items
  for insert
  to authenticated
  with check (
    public.is_room_member(room_id)
    and added_by = auth.uid()
    and exists (
      select 1 from public.songs s
      where s.id = song_id and s.room_id = room_queue_items.room_id
    )
  );

create policy "room_queue_update_member_only"
  on public.room_queue_items
  for update
  to authenticated
  using (public.is_room_member(room_id))
  with check (public.is_room_member(room_id));

create policy "room_queue_delete_member_only"
  on public.room_queue_items
  for delete
  to authenticated
  using (public.is_room_member(room_id));

-- Helper to serialize a room's ordered queue
create or replace function public.serialize_room_queue(p_room_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'id', q.id,
        'room_id', q.room_id,
        'song_id', q.song_id,
        'position', q.position,
        'added_by', q.added_by,
        'added_by_name', q.added_by_name,
        'created_at', q.created_at
      )
      order by q.position asc, q.created_at asc
    ),
    '[]'::jsonb
  )
  from public.room_queue_items q
  where q.room_id = p_room_id;
$$;

revoke all on function public.serialize_room_queue(uuid) from public;

-- Helper to compact positions sequentially (0, 1, 2, ...)
create or replace function public.compact_room_queue_positions(p_room_id uuid)
returns void
language sql
security definer
set search_path = public
as $$
  with ordered as (
    select id, (row_number() over (order by position asc, created_at asc) - 1)::integer as next_pos
    from public.room_queue_items
    where room_id = p_room_id
  )
  update public.room_queue_items q
  set position = ordered.next_pos
  from ordered
  where q.id = ordered.id;
$$;

revoke all on function public.compact_room_queue_positions(uuid) from public;

-- ---------------------------------------------------------------------------
-- 3. Queue RPCs
-- ---------------------------------------------------------------------------
create or replace function public.get_room_queue(p_room_id uuid)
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
    raise exception 'FORBIDDEN: Only room members can view the shared queue.' using errcode = '42501';
  end if;
  return public.serialize_room_queue(p_room_id);
end;
$$;

revoke all on function public.get_room_queue(uuid) from public;
grant execute on function public.get_room_queue(uuid) to authenticated;

create or replace function public.add_to_room_queue(
  p_room_id uuid,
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
  clean_actor text := left(nullif(btrim(coalesce(p_actor_name, '')), ''), 80);
  next_pos integer;
begin
  if uid is null then
    raise exception 'AUTH_REQUIRED: Please sign in first.' using errcode = '42501';
  end if;
  if not public.is_room_member(p_room_id) then
    raise exception 'FORBIDDEN: Only room members can modify the shared queue.' using errcode = '42501';
  end if;

  perform 1 from public.rooms where id = p_room_id for update;

  if not exists (
    select 1 from public.songs s
    where s.id = p_song_id and s.room_id = p_room_id
  ) then
    raise exception 'INVALID_SONG: Song does not belong to this room.' using errcode = 'P0001';
  end if;

  if clean_actor is null then
    select display_name into clean_actor from public.profiles where id = uid;
    clean_actor := coalesce(nullif(btrim(clean_actor), ''), 'Listener');
  end if;

  select coalesce(max(position), -1) + 1 into next_pos
  from public.room_queue_items
  where room_id = p_room_id;

  insert into public.room_queue_items (room_id, song_id, position, added_by, added_by_name)
  values (p_room_id, p_song_id, next_pos, uid, clean_actor);

  return public.serialize_room_queue(p_room_id);
end;
$$;

revoke all on function public.add_to_room_queue(uuid, uuid, text) from public;
grant execute on function public.add_to_room_queue(uuid, uuid, text) to authenticated;

create or replace function public.remove_from_room_queue(
  p_room_id uuid,
  p_item_id uuid
)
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
    raise exception 'FORBIDDEN: Only room members can modify the shared queue.' using errcode = '42501';
  end if;

  perform 1 from public.rooms where id = p_room_id for update;

  delete from public.room_queue_items
  where id = p_item_id and room_id = p_room_id;

  perform public.compact_room_queue_positions(p_room_id);
  return public.serialize_room_queue(p_room_id);
end;
$$;

revoke all on function public.remove_from_room_queue(uuid, uuid) from public;
grant execute on function public.remove_from_room_queue(uuid, uuid) to authenticated;

create or replace function public.reorder_room_queue(
  p_room_id uuid,
  p_ordered_ids uuid[]
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  idx integer;
  item_uuid uuid;
begin
  if auth.uid() is null then
    raise exception 'AUTH_REQUIRED: Please sign in first.' using errcode = '42501';
  end if;
  if not public.is_room_member(p_room_id) then
    raise exception 'FORBIDDEN: Only room members can reorder the shared queue.' using errcode = '42501';
  end if;

  perform 1 from public.rooms where id = p_room_id for update;

  -- Assign requested ordering first (offset high to avoid collisions if unique constraints are added)
  for idx in 1..coalesce(array_length(p_ordered_ids, 1), 0) loop
    item_uuid := p_ordered_ids[idx];
    update public.room_queue_items
    set position = idx - 1
    where id = item_uuid and room_id = p_room_id;
  end loop;

  -- Place any newly added items not included in p_ordered_ids after requested items
  update public.room_queue_items
  set position = position + 100000
  where room_id = p_room_id
    and not (id = any(coalesce(p_ordered_ids, array[]::uuid[])));

  perform public.compact_room_queue_positions(p_room_id);
  return public.serialize_room_queue(p_room_id);
end;
$$;

revoke all on function public.reorder_room_queue(uuid, uuid[]) from public;
grant execute on function public.reorder_room_queue(uuid, uuid[]) to authenticated;

create or replace function public.clear_room_queue(p_room_id uuid)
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
    raise exception 'FORBIDDEN: Only room members can clear the shared queue.' using errcode = '42501';
  end if;

  perform 1 from public.rooms where id = p_room_id for update;

  delete from public.room_queue_items where room_id = p_room_id;
  return '[]'::jsonb;
end;
$$;

revoke all on function public.clear_room_queue(uuid) from public;
grant execute on function public.clear_room_queue(uuid) to authenticated;

-- Sync repeat_mode ('off' | 'all' | 'one') & is_shuffled without resetting playback position
create or replace function public.update_room_playback_modes(
  p_room_id uuid,
  p_repeat_mode text default null,
  p_is_shuffled boolean default null,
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
  clean_repeat text := coalesce(p_repeat_mode, null);
  clean_actor text := left(nullif(btrim(coalesce(p_actor_name, '')), ''), 80);
  now_ts timestamptz := clock_timestamp();
begin
  if uid is null then
    raise exception 'AUTH_REQUIRED: Please sign in first.' using errcode = '42501';
  end if;
  if not public.is_room_member(p_room_id) then
    raise exception 'FORBIDDEN: Only room members can change shared playback modes.' using errcode = '42501';
  end if;
  if clean_repeat is not null and clean_repeat not in ('off', 'all', 'one') then
    raise exception 'INVALID_REPEAT_MODE: Expected off, all, or one.' using errcode = 'P0001';
  end if;

  perform 1 from public.rooms where id = p_room_id for update;

  select * into existing from public.room_playback_state where room_id = p_room_id for update;

  if clean_actor is null then
    select display_name into clean_actor from public.profiles where id = uid;
  end if;

  if not found then
    insert into public.room_playback_state (
      room_id, current_song_id, is_playing, position_seconds, updated_at, version,
      updated_by, updated_by_name, repeat_mode, is_shuffled
    )
    values (
      p_room_id, null, false, 0, now_ts, 1,
      uid, clean_actor, coalesce(clean_repeat, 'off'), coalesce(p_is_shuffled, false)
    )
    returning * into saved;
  else
    update public.room_playback_state
    set
      repeat_mode = coalesce(clean_repeat, existing.repeat_mode),
      is_shuffled = coalesce(p_is_shuffled, existing.is_shuffled),
      version = existing.version + 1,
      updated_at = case
        when existing.is_playing then now_ts
        else existing.updated_at
      end,
      position_seconds = case
        when existing.is_playing
          then greatest(0, existing.position_seconds + extract(epoch from (now_ts - existing.updated_at)))
        else existing.position_seconds
      end,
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

revoke all on function public.update_room_playback_modes(uuid, text, boolean, text) from public;
grant execute on function public.update_room_playback_modes(uuid, text, boolean, text) to authenticated;

-- Atomic single-winner queue advancement for both natural onEnded and manual Next
create or replace function public.advance_room_queue(
  p_room_id uuid,
  p_expected_version bigint default null,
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
  chosen public.room_queue_items%rowtype;
  clean_actor text := left(nullif(btrim(coalesce(p_actor_name, '')), ''), 80);
  now_ts timestamptz := clock_timestamp();
  next_pos integer;
  requeue_song_id uuid;
  requeue_by uuid;
  requeue_name text;
begin
  if uid is null then
    raise exception 'AUTH_REQUIRED: Please sign in first.' using errcode = '42501';
  end if;
  if not public.is_room_member(p_room_id) then
    raise exception 'FORBIDDEN: Only room members can advance the shared queue.' using errcode = '42501';
  end if;

  perform 1 from public.rooms where id = p_room_id for update;
  select * into existing from public.room_playback_state where room_id = p_room_id for update;

  if not found then
    return jsonb_build_object(
      'applied', false,
      'state', null,
      'queue', public.serialize_room_queue(p_room_id),
      'server_now', now_ts
    );
  end if;

  -- Strictly serialize simultaneous onEnded triggers from both devices
  if p_expected_version is not null and existing.version <> p_expected_version then
    return jsonb_build_object(
      'applied', false,
      'state', public.serialize_playback_state(existing),
      'queue', public.serialize_room_queue(p_room_id),
      'server_now', now_ts
    );
  end if;

  if clean_actor is null then
    select display_name into clean_actor from public.profiles where id = uid;
  end if;

  -- Repeat Song: restart current song without consuming the queue
  if p_expected_version is not null and existing.repeat_mode = 'one' and existing.current_song_id is not null then
    update public.room_playback_state
    set is_playing = true,
        position_seconds = 0,
        updated_at = now_ts,
        version = existing.version + 1,
        updated_by = uid,
        updated_by_name = clean_actor
    where room_id = p_room_id
    returning * into saved;

    return jsonb_build_object(
      'applied', true,
      'state', public.serialize_playback_state(saved),
      'queue', public.serialize_room_queue(p_room_id),
      'server_now', now_ts
    );
  end if;

  -- Pick next queued item (shuffle vs FIFO order)
  if existing.is_shuffled then
    select * into chosen
    from public.room_queue_items
    where room_id = p_room_id
    order by (case when song_id = existing.current_song_id then 1 else 0 end), random()
    limit 1;
  else
    select * into chosen
    from public.room_queue_items
    where room_id = p_room_id
    order by position asc, created_at asc
    limit 1;
  end if;

  if found then
    requeue_song_id := existing.current_song_id;
    requeue_by := existing.updated_by;
    requeue_name := coalesce(nullif(btrim(existing.updated_by_name), ''), clean_actor, 'Listener');

    delete from public.room_queue_items where id = chosen.id;

    -- Repeat Queue: append the finished song to the tail of the queue
    if existing.repeat_mode = 'all' and requeue_song_id is not null then
      select coalesce(max(position), -1) + 1 into next_pos
      from public.room_queue_items
      where room_id = p_room_id;

      insert into public.room_queue_items (room_id, song_id, position, added_by, added_by_name)
      values (p_room_id, requeue_song_id, next_pos, requeue_by, requeue_name);
    end if;

    perform public.compact_room_queue_positions(p_room_id);

    update public.room_playback_state
    set current_song_id = chosen.song_id,
        is_playing = true,
        position_seconds = 0,
        updated_at = now_ts,
        version = existing.version + 1,
        updated_by = uid,
        updated_by_name = clean_actor
    where room_id = p_room_id
    returning * into saved;
  elsif existing.repeat_mode = 'all' and existing.current_song_id is not null then
    -- Empty queue with Repeat Queue loops current song cleanly
    update public.room_playback_state
    set is_playing = true,
        position_seconds = 0,
        updated_at = now_ts,
        version = existing.version + 1,
        updated_by = uid,
        updated_by_name = clean_actor
    where room_id = p_room_id
    returning * into saved;
  else
    -- Queue empty and repeat off: stop cleanly at end
    update public.room_playback_state
    set is_playing = false,
        position_seconds = 0,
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
    'queue', public.serialize_room_queue(p_room_id),
    'server_now', now_ts
  );
end;
$$;

revoke all on function public.advance_room_queue(uuid, bigint, text) from public;
grant execute on function public.advance_room_queue(uuid, bigint, text) to authenticated;

-- Enable Supabase Realtime postgres_changes safely (idempotent)
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (
       select 1
       from pg_publication_tables
       where pubname = 'supabase_realtime'
         and schemaname = 'public'
         and tablename = 'room_queue_items'
     ) then
    alter publication supabase_realtime add table public.room_queue_items;
  end if;
end;
$$;
