import { supabase } from '../lib/supabase';
import type { Playlist, RecentlyPlayedEntry } from '../types';

const LOCAL_FAVORITES_KEY = 'syncplay:local-favorites:v1';
const LOCAL_RECENTS_KEY = 'syncplay:local-recents:v1';

// ---------------------------------------------------------------------------
// Personal Favorites (private per user)
// ---------------------------------------------------------------------------
export function readLocalFavorites(fallback: string[] = []): Set<string> {
  try {
    const raw = localStorage.getItem(LOCAL_FAVORITES_KEY);
    if (!raw) return new Set(fallback);
    const parsed = JSON.parse(raw);
    return new Set(Array.isArray(parsed) ? parsed.map(String) : fallback);
  } catch {
    return new Set(fallback);
  }
}

export function writeLocalFavorites(ids: Set<string>): void {
  try {
    localStorage.setItem(LOCAL_FAVORITES_KEY, JSON.stringify([...ids]));
  } catch {
    // Ignore storage quota / privacy mode errors
  }
}

export async function fetchMyFavorites(): Promise<Set<string>> {
  if (!supabase) return readLocalFavorites();
  const { data, error } = await supabase
    .from('user_favorites')
    .select('song_id')
    .order('created_at', { ascending: false });
  if (error) {
    throw new Error(error.message || 'Could not load your favorites.');
  }
  return new Set((data ?? []).map((row) => String((row as { song_id: string }).song_id)));
}

export async function setMyFavorite(
  userId: string,
  songId: string,
  shouldFavorite: boolean,
): Promise<void> {
  if (!supabase) return;
  if (shouldFavorite) {
    const { error } = await supabase
      .from('user_favorites')
      .insert({ user_id: userId, song_id: songId });
    if (error && !error.message.toLowerCase().includes('duplicate')) {
      throw new Error(error.message || 'Could not save favorite.');
    }
  } else {
    const { error } = await supabase
      .from('user_favorites')
      .delete()
      .eq('user_id', userId)
      .eq('song_id', songId);
    if (error) {
      throw new Error(error.message || 'Could not remove favorite.');
    }
  }
}

// ---------------------------------------------------------------------------
// Recently Played (private per user)
// ---------------------------------------------------------------------------
export function readLocalRecents(): RecentlyPlayedEntry[] {
  try {
    const raw = localStorage.getItem(LOCAL_RECENTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((x): x is RecentlyPlayedEntry => Boolean(x?.songId && x?.playedAt))
      .slice(0, 25);
  } catch {
    return [];
  }
}

export function writeLocalRecents(entries: RecentlyPlayedEntry[]): void {
  try {
    localStorage.setItem(LOCAL_RECENTS_KEY, JSON.stringify(entries.slice(0, 25)));
  } catch {
    // Ignore storage quota errors
  }
}

function parseRecents(data: unknown): RecentlyPlayedEntry[] {
  if (!Array.isArray(data)) return [];
  return data
    .filter((row): row is Record<string, unknown> => Boolean(row && typeof row === 'object'))
    .map((row) => ({
      songId: String(row.song_id ?? row.songId ?? ''),
      playedAt: String(row.played_at ?? row.playedAt ?? new Date().toISOString()),
    }))
    .filter((entry) => Boolean(entry.songId))
    .slice(0, 25);
}

export async function fetchMyRecentlyPlayed(): Promise<RecentlyPlayedEntry[]> {
  if (!supabase) return readLocalRecents();
  const { data, error } = await supabase
    .from('user_recently_played')
    .select('song_id, played_at')
    .order('played_at', { ascending: false })
    .limit(25);
  if (error) {
    throw new Error(error.message || 'Could not load recently played songs.');
  }
  return parseRecents(data);
}

export async function recordRemoteRecentlyPlayed(songId: string): Promise<RecentlyPlayedEntry[]> {
  if (!supabase) return [];
  const { data, error } = await supabase.rpc('record_recently_played', {
    p_song_id: songId,
  });
  if (error) {
    throw new Error(error.message || 'Could not record recently played song.');
  }
  return parseRecents(data);
}

// ---------------------------------------------------------------------------
// Shared Room Playlists (both room members can create & edit)
// ---------------------------------------------------------------------------
function parsePlaylists(data: unknown): Playlist[] {
  if (!Array.isArray(data)) return [];
  return data
    .filter((row): row is Record<string, unknown> => Boolean(row && typeof row === 'object'))
    .map((row) => ({
      id: String(row.id),
      roomId: row.room_id ? String(row.room_id) : null,
      name: String(row.name || 'Untitled Playlist'),
      description: String(row.description || ''),
      accentTint: String(row.accent_tint || '#a78bfa'),
      curator: String(row.created_by_name || 'Room member'),
      trackIds: Array.isArray(row.track_ids) ? row.track_ids.map(String) : [],
      isShared: true,
      updatedAt: row.updated_at ? String(row.updated_at) : undefined,
    }));
}

export async function fetchRoomPlaylists(roomId: string): Promise<Playlist[]> {
  if (!supabase || !roomId) return [];
  const { data, error } = await supabase.rpc('get_room_playlists', { p_room_id: roomId });
  if (error) throw new Error(error.message || 'Could not load shared playlists.');
  return parsePlaylists(data);
}

export async function createSharedRoomPlaylist(
  roomId: string,
  name: string,
  description: string,
  actorName?: string | null,
): Promise<Playlist[]> {
  if (!supabase) throw new Error('Supabase is not configured.');
  const { data, error } = await supabase.rpc('create_room_playlist', {
    p_room_id: roomId,
    p_name: name.trim(),
    p_description: description.trim(),
    p_accent_tint: '#a78bfa',
    p_actor_name: actorName ?? null,
  });
  if (error) throw new Error(error.message || 'Could not create shared playlist.');
  return parsePlaylists(data);
}

export async function updateSharedRoomPlaylist(
  playlistId: string,
  name: string,
  description: string,
): Promise<Playlist[]> {
  if (!supabase) throw new Error('Supabase is not configured.');
  const { data, error } = await supabase.rpc('update_room_playlist', {
    p_playlist_id: playlistId,
    p_name: name.trim(),
    p_description: description.trim(),
  });
  if (error) throw new Error(error.message || 'Could not update shared playlist.');
  return parsePlaylists(data);
}

export async function deleteSharedRoomPlaylist(playlistId: string): Promise<Playlist[]> {
  if (!supabase) throw new Error('Supabase is not configured.');
  const { data, error } = await supabase.rpc('delete_room_playlist', {
    p_playlist_id: playlistId,
  });
  if (error) throw new Error(error.message || 'Could not delete shared playlist.');
  return parsePlaylists(data);
}

export async function addTrackToSharedRoomPlaylist(
  playlistId: string,
  songId: string,
  actorName?: string | null,
): Promise<Playlist[]> {
  if (!supabase) throw new Error('Supabase is not configured.');
  const { data, error } = await supabase.rpc('add_song_to_room_playlist', {
    p_playlist_id: playlistId,
    p_song_id: songId,
    p_actor_name: actorName ?? null,
  });
  if (error) throw new Error(error.message || 'Could not add song to playlist.');
  return parsePlaylists(data);
}

export async function removeTrackFromSharedRoomPlaylist(
  playlistId: string,
  songId: string,
): Promise<Playlist[]> {
  if (!supabase) throw new Error('Supabase is not configured.');
  const { data, error } = await supabase.rpc('remove_song_from_room_playlist', {
    p_playlist_id: playlistId,
    p_song_id: songId,
  });
  if (error) throw new Error(error.message || 'Could not remove song from playlist.');
  return parsePlaylists(data);
}

export async function reorderSharedRoomPlaylistTracks(
  playlistId: string,
  orderedSongIds: string[],
): Promise<Playlist[]> {
  if (!supabase) throw new Error('Supabase is not configured.');
  const { data, error } = await supabase.rpc('reorder_room_playlist_tracks', {
    p_playlist_id: playlistId,
    p_ordered_song_ids: orderedSongIds,
  });
  if (error) throw new Error(error.message || 'Could not reorder playlist tracks.');
  return parsePlaylists(data);
}
