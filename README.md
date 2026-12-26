# SyncPlay

A responsive dark-charcoal and purple music player designed for two people to listen together in private rooms.

**Tech Stack:** React 19 · TypeScript · Vite 8 · Supabase (Auth, Postgres RLS, Private Storage, Realtime Presence & Broadcast) · `music-metadata` · `lucide-react`

## Quick Start

```bash
git clone https://github.com/samirakash248-max/SyncPlay.git
cd SyncPlay
npm install
cp .env.example .env.local   # fill in your Supabase URL & publishable key
npm run dev
```

*(On Windows PowerShell, use `Copy-Item .env.example .env.local` instead of `cp`.)*

## Project Structure

```text
├── public/                 # Static assets (favicon, _redirects for SPA routing)
├── scripts/                # Supabase diagnostic script (see note below)
├── src/
│   ├── audio/              # Client-side ambient preview synth (dev/sample mode only)
│   ├── components/         # UI views, player bar, queue drawer, modals, artwork fallback
│   ├── data/               # Sample tracks (excluded from prod builds) & empty prod stub
│   ├── hooks/              # Realtime presence/sync & HTML5 audio playback hooks
│   ├── lib/                # Supabase client & env config
│   ├── services/           # Auth, rooms, songs/storage, playback sync, queue, playlists
│   ├── styles/             # Design tokens & component CSS
│   └── utils/              # Formatting, MP3 validation, ID3 metadata extraction
├── supabase/
│   ├── config.toml         # Local Supabase CLI config
│   └── migrations/         # 5 ordered SQL migrations (Auth, RLS, Storage, Realtime)
├── .env.example            # Environment variable template (safe to commit)
├── vercel.json             # SPA rewrite & security headers for Vercel
└── vite.config.ts          # Strips sample data & artwork from production builds
```

## Features
- Responsive desktop 3-column layout (`Sidebar`, `Library / Playlists / Shared Room`, persistent `Shared Room` panel) with a swipeable mobile navigation drawer.
- **Supabase Auth**: Email/password account creation, sign-in, sign-out, persisted sessions, accessible password reveal toggle, and automatic `?invite=` preservation through onboarding.
- **Private 2-Person Rooms**:
  - Atomic `create_room()` RPC generates a unique invitation code (`SYNC-XXXX-XXXX`) and shareable invite link (`/?invite=SYNC-XXXX-XXXX`).
  - Atomic `join_room_by_code()` RPC with row-level `FOR UPDATE` locking **plus** a `BEFORE INSERT` Postgres trigger (`enforce_room_capacity`) strictly cap every room at **2 users** — even under concurrent joins.
  - Real-time member status (**Waiting**, **Connected**, **Disconnected**) powered by **Supabase Realtime Presence** (`room:<room_id>` channel).
  - Room membership and room songs persist across page refreshes and sign-out/sign-in.
  - Host promotion or empty-room cleanup handled atomically via `leave_room()`.
- **Room-Scoped Permanent MP3 Storage**:
  - Pre-upload validation (`.mp3` extension, `audio/mpeg` MIME check, `<= 50 MB` limit, and ID3/MPEG magic-byte signature verification).
  - Browser-side ID3 metadata extraction (`music-metadata`) for title, artist, album, release year, duration, and embedded cover art.
  - True byte-level upload progress (`XMLHttpRequest` -> native `<progress>` bar) with automatic storage rollback on database errors.
  - Private `songs` Supabase Storage bucket (`uploads/<room_id>/...` and `covers/<room_id>/...`) restricted strictly to authorized room members via RLS and played back through short-lived signed URLs.
- **Listen Solo & Listen Together Playback**:
  - Real HTML5 `<audio>` playback streaming signed room MP3s, with seeking, elapsed/total duration, next/previous, shuffle, repeat, volume/mute, active track highlight, error recovery (including automatic signed-URL refresh), and continuous playback across navigation.
  - **Listen Solo** (default) keeps playback 100% independent per device and never modifies shared room state.
  - **Listen Together** persists shared playback state (`current_song_id`, `is_playing`, `position_seconds`, server `updated_at`, monotonic `version`, `repeat_mode`, `is_shuffled`) in `public.room_playback_state`, broadcasts live updates over Supabase Realtime, computes expected position from server time with periodic drift correction, prevents loops and simultaneous double-skips via atomic versioned RPCs, resyncs on reconnect or late join, and surfaces a **Join Listening** button when browser autoplay blocks playback. Volume always stays independent per user.
- **Persistent Shared Queue**:
  - Dedicated queue drawer opened from the bottom player (`Shared Queue` in Listen Together mode, separate local `Solo Queue` in Listen Solo mode).
  - Both room members can add, remove, clear, and reorder upcoming songs with `Added by <name>` attribution synced in real time via `public.room_queue_items`.
  - Version-guarded `advance_room_queue()` RPC guarantees a single queue advance when both devices reach the end simultaneously, and supports **Repeat Song**, **Repeat Queue**, and **Shuffle**.
- **Favorites, Shared Playlists, Discovery & Mobile Polish**:
  - **Personal Favorites** (`public.user_favorites`): strictly private per user (`auth.uid() = user_id` RLS); partners cannot view or modify each other's favorites.
  - **Recently Played** (`public.user_recently_played` + `record_recently_played()`): private per-user history shown as a quick-play strip and filterable tab (up to 25 recent songs).
  - **Shared Playlists** (`public.room_playlists` & `public.room_playlist_tracks`): both room members can create, rename/edit descriptions, add songs, reorder, remove, and delete room playlists synced in real time.
  - **Search & Sorting**: filter by song title or artist (plus album/uploader) and sort by upload date (newest/oldest), title (A–Z / Z–A), or artist (A–Z / Z–A).
  - **Artwork Fallback & Loading/Empty States**: reusable `ArtworkImage` falls back to an inline vinyl SVG on missing or broken covers; actionable empty states (`Clear Search`, `Browse All Songs`, `Join a Room`) and loading progress indicators across Library and Playlists.
  - **Compact Mobile Player**: streamlined bottom player layout below `900px` keeping artwork, title, play/pause, queue, and progress accessible without horizontal overflow.

## Environment Variables

Copy [.env.example](.env.example) to `.env.local`:

```bash
cp .env.example .env.local
```

| Variable | Required | Description |
| --- | --- | --- |
| `VITE_SUPABASE_URL` | Yes | Your Supabase project URL (`https://<project-ref>.supabase.co` or `http://127.0.0.1:54321` for local CLI). |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | Yes* | Modern client publishable key (`sb_publishable_...`). **Public browser key only** — never use a `service_role` / `sb_secret_...` key. |
| `VITE_SUPABASE_ANON_KEY` | Fallback* | Legacy public `anon` key — used automatically only if `VITE_SUPABASE_PUBLISHABLE_KEY` is omitted. |
| `VITE_SUPABASE_SONGS_BUCKET` | No | Private storage bucket name (defaults to `songs`). Keep as `songs` unless you also update `bucket_id = 'songs'` in migrations #1 and #2. |
| `VITE_SHOW_SAMPLE_DATA` | No | Show built-in sample songs alongside uploaded room songs. Defaults to `true` in `npm run dev` and `false` in **all** `npm run build` production builds. Set to `false` in `.env.local` to test with uploaded room songs only. |

\* Provide either `VITE_SUPABASE_PUBLISHABLE_KEY` or `VITE_SUPABASE_ANON_KEY`. Do not set both to secret keys, and never commit `.env.local` (it is ignored by `.gitignore`).

## Database & Storage Migrations

Run all five migrations **strictly in order** — migration #1 temporarily creates pre-auth `anon` policies that migration #2 immediately drops and replaces with strict `authenticated` room-member policies. **Do not stop after migration #1.**

1. [`supabase/migrations/20261220000000_create_songs_storage.sql`](supabase/migrations/20261220000000_create_songs_storage.sql) — creates `public.songs` and the private `songs` storage bucket (`public = false`, `50 MiB` limit).
2. [`supabase/migrations/20261220010000_private_rooms_auth.sql`](supabase/migrations/20261220010000_private_rooms_auth.sql) — creates `public.profiles`, `public.rooms`, `public.room_members`, 2-user capacity trigger, atomic RPCs (`create_room`, `join_room_by_code`, `get_my_room`, `leave_room`), room-scoped `songs.room_id`, and replaces all pre-auth policies with strict `authenticated` member-only RLS on database tables and `storage.objects`.
3. [`supabase/migrations/20261220020000_listen_together_playback.sql`](supabase/migrations/20261220020000_listen_together_playback.sql) — creates `public.room_playback_state`, strict member-only RLS, atomic RPCs (`get_room_playback_state`, `update_room_playback_state`), and adds the table to `supabase_realtime`.
4. [`supabase/migrations/20261220030000_shared_queue.sql`](supabase/migrations/20261220030000_shared_queue.sql) — creates `public.room_queue_items`, adds `repeat_mode` / `is_shuffled` to `room_playback_state`, adds queue & mode RPCs (`get_room_queue`, `add_to_room_queue`, `remove_from_room_queue`, `reorder_room_queue`, `clear_room_queue`, `update_room_playback_modes`, `advance_room_queue`), and adds `room_queue_items` to `supabase_realtime`.
5. [`supabase/migrations/20261225000000_favorites_shared_playlists_recents.sql`](supabase/migrations/20261225000000_favorites_shared_playlists_recents.sql) — creates private per-user `public.user_favorites` and `public.user_recently_played` (`record_recently_played()` RPC), collaborative room-scoped `public.room_playlists` and `public.room_playlist_tracks` with atomic CRUD/reorder RPCs, and adds the shared playlist tables to `supabase_realtime`.

Apply via Supabase CLI:
```bash
npx supabase link --project-ref <your-project-ref>
npx supabase db push
```
Or paste each migration file **one by one (1 → 5)** into the Supabase **SQL Editor** and click **Run** after each file succeeds.

### Verify Migrations (SQL Editor)
Run this read-only check after applying migrations 1–5:
```sql
-- 1. Confirm private bucket
select id, public, file_size_limit, allowed_mime_types
from storage.buckets
where id = 'songs';

-- 2. Confirm RLS is enabled on all app tables
select tablename, rowsecurity
from pg_tables
where schemaname = 'public'
  and tablename in (
    'profiles', 'rooms', 'room_members', 'songs',
    'room_playback_state', 'room_queue_items',
    'user_favorites', 'user_recently_played',
    'room_playlists', 'room_playlist_tracks'
  )
order by tablename;

-- 3. Confirm Realtime publication includes the 4 live tables
select tablename
from pg_publication_tables
where pubname = 'supabase_realtime'
  and schemaname = 'public'
order by tablename;
```
Expected results: `songs` has `public = false` and `file_size_limit = 52428800`; all 10 tables show `rowsecurity = true`; `supabase_realtime` includes `room_playback_state`, `room_playlists`, `room_playlist_tracks`, and `room_queue_items`.

## Supabase Dashboard Settings & Auth Redirects

Configure these in the Supabase Dashboard before running a live test:

1. **Authentication → Providers → Email**:
   - Ensure **Email** provider is enabled.
   - For a fast manual smoke test without waiting for inbox confirmation, you may temporarily turn **Confirm email** OFF; turn it back **ON** for production.
2. **Authentication → URL Configuration**:
   - Set **Site URL** to `http://localhost:5173` during local smoke testing (or your deployed HTTPS origin in production).
     *Note:* `signUpWithEmail()` does not pass a per-request `emailRedirectTo`, so email confirmation links redirect to **Site URL**. If an invited user confirms their email via a link, ask them to reopen the room invite link (`/?invite=SYNC-XXXX-XXXX`) after signing in.
   - Add all origins you test with to **Redirect URLs**:
     - `http://localhost:5173/**` (Vite dev server)
     - `http://127.0.0.1:5173/**` (if opened via loopback IP)
     - `http://localhost:4173/**` (Vite preview server)
     - `https://<your-production-domain>/**` (production deploy)
3. **Storage → Buckets**:
   - Confirm bucket `songs` exists with **Public bucket = OFF** and `50 MiB` upload limit.
4. **Database → Replication (Realtime)**:
   - Confirm `room_playback_state`, `room_queue_items`, `room_playlists`, and `room_playlist_tracks` are enabled in `supabase_realtime`.
5. **Project Settings → API**:
   - Copy **Project URL** into `VITE_SUPABASE_URL` and the **publishable** (or legacy `anon`) key into `VITE_SUPABASE_PUBLISHABLE_KEY`. **Never** copy the `service_role` / secret key into `.env.local` or hosting settings.

## Running Locally & Manual Smoke Test (Two Browser Sessions)

1. Create `.env.local` from [.env.example](.env.example) and fill in `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` (also set `VITE_SHOW_SAMPLE_DATA=false` to mirror production).
2. Install and start the dev server:
   ```bash
   npm install
   npm run dev
   ```
   *(Or test the production bundle directly with `npm run build && npm run preview` on `http://localhost:4173`.)*
3. Open **two isolated sessions** (for example, a normal window and an Incognito/Private window, or two different browsers) so `localStorage` auth sessions stay separate:
   - **Session A (Host)** → `http://localhost:5173`
   - **Session B (Partner)** → open the copied invite link from Session A
4. Walk through this checklist:
   1. **Accounts & Room**: Sign up in Session A, create a room (note `SYNC-XXXX-XXXX`), and copy the **Invite Link**. Open the invite link in Session B, sign up as a second user, and join. Both windows should show `2/2` and **Connected**.
   2. **Capacity & Privacy**: (Optional) Try joining with a 3rd account in another private window — it should fail with a room-full message. Also confirm unauthenticated direct requests to `/storage/v1/object/public/songs/<path>` are denied.
   3. **Uploads & Shared Library**: Upload a valid `.mp3` in Session A and a second `.mp3` in Session B. Confirm progress bars complete, metadata loads, and both sessions display both tracks without refreshing.
   4. **Listen Solo**: In Session A (with **Listen Solo** selected), play, seek, and pause a song. Confirm Session B does not start playing or change state.
   5. **Listen Together**: Switch both sessions to **Listen Together**. Click **Play Together** in Session A. If Session B's browser blocks autoplay, click **Join Listening**. Test **pause**, **resume**, **seek**, and **next/previous** from both sessions.
   6. **Shared Queue**: Open the queue drawer from the bottom player on both sessions. Add songs from each session, verify `Added by <name>`, reorder, remove one, toggle **Repeat** / **Shuffle**, and let a short track finish to confirm it advances once for both users.
   7. **Private Favorites & Recently Played**: Favorite a song and play a track in Session A. Confirm it appears in Session A's **Favorites** and **Recently Played**, and does **not** appear in Session B's **Favorites** or **Recently Played**.
   8. **Shared Playlists**: Create a playlist in Session A, verify it appears in Session B, rename/edit description in Session B, add/reorder/remove a song, and delete it (confirm both stay in sync).
   9. **Reconnect & Refresh**: Toggle Offline in Session B DevTools (**Network → Offline**), upload a song or change playback in Session A, then go back Online — confirm Session B catches up. Refresh both browsers and confirm auth sessions, `2/2` membership, library, queue, playlists, and private favorites persist (mode resets safely to **Listen Solo** until re-enabled).
   10. **Cleanup**: Delete a test song from the UI and verify it disappears from both libraries and from the `songs` bucket in Supabase Storage.

## Deployment Instructions

1. **Apply all 5 database migrations** in Supabase (in order) using `npx supabase db push` or the SQL Editor.
2. **Verify Supabase Auth settings** (**Authentication → URL Configuration**):
   - Set **Site URL** to your deployed domain (e.g. `https://syncplay.example.com`).
   - Add `https://syncplay.example.com/**` (and `http://localhost:5173/**` for local dev) to **Redirect URLs**.
   - Decide whether **Confirm email** should be enabled for production (recommended) or disabled for instant sign-up testing.
3. **Verify private storage bucket**:
   - Confirm bucket `songs` exists with **Public = OFF** and `50 MiB` file limit.
4. **Deploy the frontend** (static SPA — both [vercel.json](vercel.json) and [public/_redirects](public/_redirects) are included so `/?invite=SYNC-XXXX-XXXX` and deep links route cleanly to `index.html`):
   - **Vercel**: Import the repository, keep framework preset `Vite` (`npm run build`, output `dist`), add `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` (leave `VITE_SHOW_SAMPLE_DATA` unset or `false`), and deploy.
   - **Netlify / Cloudflare Pages**: Build command `npm run build`, publish directory `dist`, set the same environment variables (`VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`), and deploy.
   - Only `VITE_*` public client variables belong in frontend hosting — **never** expose the Supabase `service_role` / secret key in the browser bundle.

## Production Bundle Notes
- Sample tracks, sample playlists, hardcoded preview room codes, and the 4.7 MB of sample cover art under `public/artwork/` are **automatically excluded from production builds** via [vite.config.ts](vite.config.ts) unless `VITE_SHOW_SAMPLE_DATA=true` is explicitly set.
- Note: [scripts/verify-supabase.mjs](scripts/verify-supabase.mjs) is an older pre-auth smoke test targeting migration #1 only (it does not sign in, join a room, or send `room_id`). Verify live projects directly through two authenticated browser sessions after applying all 5 migrations.

## Known Limitations
- **Browser autoplay restrictions**: Desktop and mobile browsers (especially Safari/iOS and Chrome before user interaction) block programmatic audio playback until a user gesture occurs. When a partner triggers **Listen Together** remotely, SyncPlay displays a **Join Listening** banner so the listener can tap once to unlock audio at the current shared position.
- **Synchronization delay & minor drift**: SyncPlay uses server-time offset estimation plus Realtime Broadcast/`postgres_changes` and checks drift every `1.5s` (correcting offsets larger than `0.35s`). Typical alignment is roughly `100–400ms` on good broadband, but mobile networks, background tab throttling, or high latency can briefly widen drift until the next correction tick.
- **Audio codec & file limits**: Uploads are restricted to MP3 (`audio/mpeg`, `<= 50 MB`) with browser-side ID3 extraction; corrupted or variable-bitrate MP3s without frame headers can show approximate durations until decoded.
- **Orphaned storage cleanup**: Deleting an individual song deletes both its DB row and Storage objects. When the **last** member leaves a room, Postgres cascades away `songs`, `room_queue_items`, `room_playlists`, etc., while orphaned objects under `uploads/<room_id>/` in Storage should be cleaned periodically via a Supabase Edge Function or Storage cleanup job if needed.
- **Reload mode default**: After a browser refresh, auth session, room membership, shared library, queue, playlists, and private favorites persist automatically; listening mode safely resets to **Listen Solo** until the user taps **Listen Together** (preventing unexpected auto-playback on reload).

## Commands

```bash
npm run dev       # Start Vite dev server
npm run build     # Type-check and build production bundle
npm run lint      # Run oxlint
npm run preview   # Serve dist/ locally
```
