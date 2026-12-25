-- SyncPlay: Private Two-Person Rooms, Supabase Auth, Strict Member RLS, and Room-Scoped Storage
-- Run AFTER 20261220000000_create_songs_storage.sql.
--
-- What this migration sets up:
--   1. public.profiles table (synced automatically from auth.users via trigger)
--   2. public.rooms table (unique invite_code, strict max_members = 2)
--   3. public.room_members table + FOR UPDATE trigger enforcing max 2 users per room
--   4. SECURITY DEFINER RPC functions: create_room, join_room_by_code, get_my_room, leave_room
--   5. Room-scoped public.songs (room_id column) and strict authenticated-only RLS
--   6. Strict authenticated-only private storage.objects RLS scoped to room membership
--      (replaces all pre-auth anon policies from the previous migration).

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------------
-- 1. Safe UUID Helper (prevents cast crashes in storage RLS checks)
-- ---------------------------------------------------------------------------
create or replace function public.try_cast_uuid(value text)
returns uuid
language plpgsql
immutable
as $$
begin
  if value is null or value !~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$' then
    return null;
  end if;
  return value::uuid;
end;
$$;

-- ---------------------------------------------------------------------------
-- 2. Profiles Table (auto-created from Supabase Auth users)
-- ---------------------------------------------------------------------------
create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text not null check (char_length(btrim(display_name)) between 1 and 80),
  created_at timestamptz not null default now()
);

create or replace function public.handle_new_auth_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  fallback_name text;
begin
  fallback_name := coalesce(
    nullif(btrim(new.raw_user_meta_data ->> 'display_name'), ''),
    nullif(btrim(split_part(coalesce(new.email, ''), '@', 1)), ''),
    'Listener'
  );
  insert into public.profiles (id, display_name)
  values (new.id, left(fallback_name, 80))
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_auth_user();

alter table public.profiles enable row level security;

-- ---------------------------------------------------------------------------
-- 3. Rooms & Room Members Tables (Strictly 2 users max)
-- ---------------------------------------------------------------------------
create table if not exists public.rooms (
  id uuid primary key default gen_random_uuid(),
  name text not null default 'Private Listening Room' check (char_length(btrim(name)) between 1 and 80),
  invite_code text not null unique check (invite_code ~ '^SYNC-[A-Z0-9]{4}-[A-Z0-9]{4}$'),
  created_by uuid not null references auth.users (id) on delete cascade,
  max_members integer not null default 2 check (max_members = 2),
  created_at timestamptz not null default now()
);

create table if not exists public.room_members (
  room_id uuid not null references public.rooms (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  role text not null check (role in ('host', 'member')),
  joined_at timestamptz not null default now(),
  primary key (room_id, user_id)
);

create index if not exists room_members_user_id_idx
  on public.room_members (user_id, joined_at desc);

-- Database-level guard preventing a 3rd distinct user even under concurrent inserts
create or replace function public.enforce_room_capacity()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  current_count integer;
begin
  perform 1 from public.rooms where id = new.room_id for update;

  select count(*) into current_count
  from public.room_members
  where room_id = new.room_id;

  if current_count >= 2 then
    raise exception 'ROOM_FULL: This room is already full (2/2 participants).'
      using errcode = 'P0001';
  end if;

  return new;
end;
$$;

drop trigger if exists enforce_room_capacity_trg on public.room_members;
create trigger enforce_room_capacity_trg
  before insert on public.room_members
  for each row execute function public.enforce_room_capacity();

alter table public.rooms enable row level security;
alter table public.room_members enable row level security;

-- ---------------------------------------------------------------------------
-- 4. Security Definer Membership Helpers (avoid infinite RLS recursion)
-- ---------------------------------------------------------------------------
create or replace function public.is_room_member(target_room_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.room_members rm
    where rm.room_id = target_room_id
      and rm.user_id = auth.uid()
  );
$$;

create or replace function public.shares_room_with(target_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.room_members me
    join public.room_members other on other.room_id = me.room_id
    where me.user_id = auth.uid()
      and other.user_id = target_user_id
  );
$$;

revoke all on function public.is_room_member(uuid) from public;
grant execute on function public.is_room_member(uuid) to authenticated;

revoke all on function public.shares_room_with(uuid) from public;
grant execute on function public.shares_room_with(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- 5. RLS Policies for Profiles, Rooms, and Room Members
-- ---------------------------------------------------------------------------
drop policy if exists "profiles_select_self_or_roommate" on public.profiles;
drop policy if exists "profiles_update_self" on public.profiles;
drop policy if exists "profiles_insert_self" on public.profiles;

create policy "profiles_select_self_or_roommate"
  on public.profiles
  for select
  to authenticated
  using (id = auth.uid() or public.shares_room_with(id));

create policy "profiles_insert_self"
  on public.profiles
  for insert
  to authenticated
  with check (id = auth.uid());

create policy "profiles_update_self"
  on public.profiles
  for update
  to authenticated
  using (id = auth.uid())
  with check (id = auth.uid());

drop policy if exists "rooms_select_member_only" on public.rooms;
drop policy if exists "rooms_update_host_only" on public.rooms;
drop policy if exists "rooms_delete_host_only" on public.rooms;

create policy "rooms_select_member_only"
  on public.rooms
  for select
  to authenticated
  using (public.is_room_member(id));

create policy "rooms_update_host_only"
  on public.rooms
  for update
  to authenticated
  using (created_by = auth.uid())
  with check (created_by = auth.uid());

create policy "rooms_delete_host_only"
  on public.rooms
  for delete
  to authenticated
  using (created_by = auth.uid());

drop policy if exists "room_members_select_member_only" on public.room_members;
drop policy if exists "room_members_delete_self_or_host" on public.room_members;

create policy "room_members_select_member_only"
  on public.room_members
  for select
  to authenticated
  using (public.is_room_member(room_id));

create policy "room_members_delete_self_or_host"
  on public.room_members
  for delete
  to authenticated
  using (
    user_id = auth.uid()
    or exists (
      select 1 from public.rooms r
      where r.id = room_members.room_id and r.created_by = auth.uid()
    )
  );

-- ---------------------------------------------------------------------------
-- 6. Room RPC Functions (atomic invite generation & race-safe joins)
-- ---------------------------------------------------------------------------
create or replace function public.generate_invite_code()
returns text
language plpgsql
volatile
set search_path = public, extensions
as $$
declare
  alphabet constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  bytes bytea := gen_random_bytes(8);
  part1 text := '';
  part2 text := '';
  i integer;
begin
  for i in 0..3 loop
    part1 := part1 || substr(alphabet, (get_byte(bytes, i) % length(alphabet)) + 1, 1);
  end loop;
  for i in 4..7 loop
    part2 := part2 || substr(alphabet, (get_byte(bytes, i) % length(alphabet)) + 1, 1);
  end loop;
  return 'SYNC-' || part1 || '-' || part2;
end;
$$;

create or replace function public.build_room_payload(target_room_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object(
    'room', jsonb_build_object(
      'id', r.id,
      'name', r.name,
      'invite_code', r.invite_code,
      'created_by', r.created_by,
      'max_members', r.max_members,
      'created_at', r.created_at
    ),
    'members', coalesce(
      (
        select jsonb_agg(
          jsonb_build_object(
            'user_id', rm.user_id,
            'role', rm.role,
            'joined_at', rm.joined_at,
            'display_name', coalesce(p.display_name, 'Listener')
          )
          order by rm.role desc, rm.joined_at asc
        )
        from public.room_members rm
        left join public.profiles p on p.id = rm.user_id
        where rm.room_id = r.id
      ),
      '[]'::jsonb
    )
  )
  from public.rooms r
  where r.id = target_room_id;
$$;

revoke all on function public.build_room_payload(uuid) from public;

create or replace function public.ensure_current_profile()
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  u record;
begin
  select id, email, raw_user_meta_data into u
  from auth.users
  where id = auth.uid();

  if u.id is null then
    return;
  end if;

  insert into public.profiles (id, display_name)
  values (
    u.id,
    left(
      coalesce(
        nullif(btrim(u.raw_user_meta_data ->> 'display_name'), ''),
        nullif(btrim(split_part(coalesce(u.email, ''), '@', 1)), ''),
        'Listener'
      ),
      80
    )
  )
  on conflict (id) do nothing;
end;
$$;

revoke all on function public.ensure_current_profile() from public;

create or replace function public.create_room(p_name text default 'Private Listening Room')
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  uid uuid := auth.uid();
  clean_name text := left(coalesce(nullif(btrim(p_name), ''), 'Private Listening Room'), 80);
  new_code text;
  new_room_id uuid;
  attempts integer := 0;
begin
  if uid is null then
    raise exception 'AUTH_REQUIRED: Please sign in to create a room.' using errcode = '42501';
  end if;

  perform public.ensure_current_profile();

  loop
    attempts := attempts + 1;
    new_code := public.generate_invite_code();
    begin
      insert into public.rooms (name, invite_code, created_by, max_members)
      values (clean_name, new_code, uid, 2)
      returning id into new_room_id;
      exit;
    exception when unique_violation then
      if attempts >= 10 then
        raise exception 'Could not generate a unique room code. Please try again.';
      end if;
    end;
  end loop;

  insert into public.room_members (room_id, user_id, role)
  values (new_room_id, uid, 'host');

  return public.build_room_payload(new_room_id);
end;
$$;

revoke all on function public.create_room(text) from public;
grant execute on function public.create_room(text) to authenticated;

create or replace function public.join_room_by_code(p_invite_code text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  uid uuid := auth.uid();
  normalized_code text := upper(regexp_replace(coalesce(p_invite_code, ''), '\s+', '', 'g'));
  target_room public.rooms%rowtype;
  existing_count integer;
begin
  if uid is null then
    raise exception 'AUTH_REQUIRED: Please sign in to join a room.' using errcode = '42501';
  end if;

  if normalized_code !~ '^SYNC-[A-Z0-9]{4}-[A-Z0-9]{4}$' then
    raise exception 'INVALID_INVITE: Enter a valid invitation code (e.g. SYNC-ABCD-1234).'
      using errcode = 'P0001';
  end if;

  -- Lock the room row so simultaneous joins serialize cleanly
  select * into target_room
  from public.rooms
  where invite_code = normalized_code
  for update;

  if not found then
    raise exception 'INVALID_INVITE: No room matches that invitation code.'
      using errcode = 'P0001';
  end if;

  perform public.ensure_current_profile();

  -- Idempotent re-entry if this user already belongs to the room
  if exists (
    select 1 from public.room_members
    where room_id = target_room.id and user_id = uid
  ) then
    return public.build_room_payload(target_room.id);
  end if;

  select count(*) into existing_count
  from public.room_members
  where room_id = target_room.id;

  if existing_count >= 2 then
    raise exception 'ROOM_FULL: This room is already full (2/2 participants).'
      using errcode = 'P0001';
  end if;

  insert into public.room_members (room_id, user_id, role)
  values (target_room.id, uid, 'member');

  return public.build_room_payload(target_room.id);
end;
$$;

revoke all on function public.join_room_by_code(text) from public;
grant execute on function public.join_room_by_code(text) to authenticated;

create or replace function public.get_my_room()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  uid uuid := auth.uid();
  active_room_id uuid;
begin
  if uid is null then
    return null;
  end if;

  select rm.room_id into active_room_id
  from public.room_members rm
  where rm.user_id = uid
  order by rm.joined_at desc
  limit 1;

  if active_room_id is null then
    return null;
  end if;

  return public.build_room_payload(active_room_id);
end;
$$;

revoke all on function public.get_my_room() from public;
grant execute on function public.get_my_room() to authenticated;

create or replace function public.leave_room(p_room_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  uid uuid := auth.uid();
  remaining_user uuid;
begin
  if uid is null then
    raise exception 'AUTH_REQUIRED: Please sign in first.' using errcode = '42501';
  end if;

  perform 1 from public.rooms where id = p_room_id for update;

  if not public.is_room_member(p_room_id) then
    raise exception 'FORBIDDEN: You are not a member of this room.' using errcode = '42501';
  end if;

  delete from public.room_members
  where room_id = p_room_id and user_id = uid;

  select user_id into remaining_user
  from public.room_members
  where room_id = p_room_id
  order by joined_at asc
  limit 1;

  if remaining_user is null then
    delete from public.rooms where id = p_room_id;
  else
    update public.room_members
    set role = 'host'
    where room_id = p_room_id and user_id = remaining_user;

    update public.rooms
    set created_by = remaining_user
    where id = p_room_id;
  end if;
end;
$$;

revoke all on function public.leave_room(uuid) from public;
grant execute on function public.leave_room(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- 7. Room-Scope public.songs & Replace Pre-Auth Policies with Strict RLS
-- ---------------------------------------------------------------------------
alter table public.songs
  add column if not exists room_id uuid references public.rooms (id) on delete cascade;

create index if not exists songs_room_uploaded_at_idx
  on public.songs (room_id, uploaded_at desc);

drop policy if exists "songs_select_preauth" on public.songs;
drop policy if exists "songs_insert_preauth" on public.songs;
drop policy if exists "songs_delete_preauth" on public.songs;
drop policy if exists "songs_select_room_member" on public.songs;
drop policy if exists "songs_insert_room_member" on public.songs;
drop policy if exists "songs_delete_room_member" on public.songs;

create policy "songs_select_room_member"
  on public.songs
  for select
  to authenticated
  using (room_id is not null and public.is_room_member(room_id));

create policy "songs_insert_room_member"
  on public.songs
  for insert
  to authenticated
  with check (
    room_id is not null
    and public.is_room_member(room_id)
    and uploaded_by = auth.uid()
    and storage_path like ('uploads/' || room_id::text || '/%')
    and (cover_path is null or cover_path like ('covers/' || room_id::text || '/%'))
    and file_size_bytes > 0
    and file_size_bytes <= 52428800
    and mime_type in ('audio/mpeg', 'audio/mp3')
  );

create policy "songs_delete_room_member"
  on public.songs
  for delete
  to authenticated
  using (room_id is not null and public.is_room_member(room_id));

-- ---------------------------------------------------------------------------
-- 8. Replace Storage Policies with Strict Member-Only Private Bucket Access
-- ---------------------------------------------------------------------------
drop policy if exists "songs_bucket_select_preauth" on storage.objects;
drop policy if exists "songs_bucket_insert_audio_preauth" on storage.objects;
drop policy if exists "songs_bucket_insert_cover_preauth" on storage.objects;
drop policy if exists "songs_bucket_delete_preauth" on storage.objects;
drop policy if exists "songs_bucket_select_room_member" on storage.objects;
drop policy if exists "songs_bucket_insert_audio_room_member" on storage.objects;
drop policy if exists "songs_bucket_insert_cover_room_member" on storage.objects;
drop policy if exists "songs_bucket_delete_room_member" on storage.objects;

create policy "songs_bucket_select_room_member"
  on storage.objects
  for select
  to authenticated
  using (
    bucket_id = 'songs'
    and (storage.foldername(name))[1] in ('uploads', 'covers')
    and public.is_room_member(public.try_cast_uuid((storage.foldername(name))[2]))
  );

create policy "songs_bucket_insert_audio_room_member"
  on storage.objects
  for insert
  to authenticated
  with check (
    bucket_id = 'songs'
    and (storage.foldername(name))[1] = 'uploads'
    and public.is_room_member(public.try_cast_uuid((storage.foldername(name))[2]))
    and lower(right(name, 4)) = '.mp3'
  );

create policy "songs_bucket_insert_cover_room_member"
  on storage.objects
  for insert
  to authenticated
  with check (
    bucket_id = 'songs'
    and (storage.foldername(name))[1] = 'covers'
    and public.is_room_member(public.try_cast_uuid((storage.foldername(name))[2]))
    and (
      lower(right(name, 4)) in ('.jpg', '.png')
      or lower(right(name, 5)) in ('.jpeg', '.webp')
    )
  );

create policy "songs_bucket_delete_room_member"
  on storage.objects
  for delete
  to authenticated
  using (
    bucket_id = 'songs'
    and (storage.foldername(name))[1] in ('uploads', 'covers')
    and public.is_room_member(public.try_cast_uuid((storage.foldername(name))[2]))
  );
