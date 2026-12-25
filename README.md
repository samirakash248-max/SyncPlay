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
| `VITE_SUPABASE_PUBLISHABLE_KEY` | Yes* | Modern client publishable key (`sb_publishable_...`). |
| `VITE_SUPABASE_ANON_KEY` | Fallback* | Legacy anon key — used automatically if `VITE_SUPABASE_PUBLISHABLE_KEY` is omitted. |
| `VITE_SUPABASE_SONGS_BUCKET` | No | Private storage bucket name (defaults to `songs`). |
| `VITE_SHOW_SAMPLE_DATA` | No | Show built-in sample songs alongside uploaded room songs. Defaults to `true` in dev and `false` in configured production builds. |

\* Provide either `VITE_SUPABASE_PUBLISHABLE_KEY` or `VITE_SUPABASE_ANON_KEY`.

## Database & Storage Migrations

Run all five migrations **in order**:
1. [`supabase/migrations/20261220000000_create_songs_storage.sql`](supabase/migrations/20261220000000_create_songs_storage.sql) — creates `public.songs` and the private `songs` storage bucket.
2. [`supabase/migrations/20261220010000_private_rooms_auth.sql`](supabase/migrations/20261220010000_private_rooms_auth.sql) — creates `public.profiles`, `public.rooms`, `public.room_members`, 2-user capacity trigger, atomic RPCs (`create_room`, `join_room_by_code`, `get_my_room`, `leave_room`), room-scoped `songs.room_id`, and replaces all pre-auth policies with strict `authenticated` member-only RLS on database tables and `storage.objects`.
3. [`supabase/migrations/20261220020000_listen_together_playback.sql`](supabase/migrations/20261220020000_listen_together_playback.sql) — creates `public.room_playback_state`, strict member-only RLS, atomic RPCs (`get_room_playback_state`, `update_room_playback_state`), and adds the table to `supabase_realtime`.
4. [`supabase/migrations/20261220030000_shared_queue.sql`](supabase/migrations/20261220030000_shared_queue.sql) — creates `public.room_queue_items`, adds `repeat_mode` / `is_shuffled` to `room_playback_state`, adds queue & mode RPCs (`get_room_queue`, `add_to_room_queue`, `remove_from_room_queue`, `reorder_room_queue`, `clear_room_queue`, `update_room_playback_modes`, `advance_room_queue`), and adds `room_queue_items` to `supabase_realtime`.
5. [`supabase/migrations/20261225000000_favorites_shared_playlists_recents.sql`](supabase/migrations/20261225000000_favorites_shared_playlists_recents.sql) — creates private per-user `public.user_favorites` and `public.user_recently_played` (`record_recently_played()` RPC), collaborative room-scoped `public.room_playlists` and `public.room_playlist_tracks` with atomic CRUD/reorder RPCs, and adds the shared playlist tables to `supabase_realtime`.

Apply via Supabase CLI:
```bash
npx supabase link --project-ref <your-project-ref>
npx supabase db push
```
Or paste each migration file sequentially into the Supabase SQL Editor and click **Run**.

> For immediate testing without email verification delays during local development, you can disable "Confirm email" under **Authentication → Providers → Email** in Supabase.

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
