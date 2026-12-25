import { supabase } from '../lib/supabase';
import type { RoomPlaybackSnapshot, RoomQueueItem } from '../types';
import { estimateServerOffsetMs } from './playbackSyncService';

function parseQueueItems(data: unknown): RoomQueueItem[] {
  if (!Array.isArray(data)) return [];
  return data
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
    .map((item) => ({
      id: String(item.id),
      room_id: String(item.room_id),
      song_id: String(item.song_id),
      position: Number(item.position) || 0,
      added_by: item.added_by ? String(item.added_by) : null,
      added_by_name: String(item.added_by_name || 'Listener'),
      created_at: String(item.created_at || new Date().toISOString()),
    }))
    .sort((a, b) => a.position - b.position || a.created_at.localeCompare(b.created_at));
}

export async function fetchRoomQueue(roomId: string): Promise<RoomQueueItem[]> {
  if (!supabase || !roomId) return [];
  const { data, error } = await supabase.rpc('get_room_queue', {
    p_room_id: roomId,
  });
  if (error) {
    throw new Error(error.message || 'Could not load shared room queue.');
  }
  return parseQueueItems(data);
}

export async function addSongToRoomQueue(
  roomId: string,
  songId: string,
  actorName?: string | null,
): Promise<RoomQueueItem[]> {
  if (!supabase) throw new Error('Supabase is not configured.');
  const { data, error } = await supabase.rpc('add_to_room_queue', {
    p_room_id: roomId,
    p_song_id: songId,
    p_actor_name: actorName ?? null,
  });
  if (error) {
    throw new Error(error.message || 'Could not add song to shared queue.');
  }
  return parseQueueItems(data);
}

export async function removeItemFromRoomQueue(
  roomId: string,
  itemId: string,
): Promise<RoomQueueItem[]> {
  if (!supabase) throw new Error('Supabase is not configured.');
  const { data, error } = await supabase.rpc('remove_from_room_queue', {
    p_room_id: roomId,
    p_item_id: itemId,
  });
  if (error) {
    throw new Error(error.message || 'Could not remove song from shared queue.');
  }
  return parseQueueItems(data);
}

export async function reorderRoomQueueItems(
  roomId: string,
  orderedIds: string[],
): Promise<RoomQueueItem[]> {
  if (!supabase) throw new Error('Supabase is not configured.');
  const { data, error } = await supabase.rpc('reorder_room_queue', {
    p_room_id: roomId,
    p_ordered_ids: orderedIds,
  });
  if (error) {
    throw new Error(error.message || 'Could not reorder shared queue.');
  }
  return parseQueueItems(data);
}

export async function clearRoomQueueItems(roomId: string): Promise<RoomQueueItem[]> {
  if (!supabase) throw new Error('Supabase is not configured.');
  const { data, error } = await supabase.rpc('clear_room_queue', {
    p_room_id: roomId,
  });
  if (error) {
    throw new Error(error.message || 'Could not clear shared queue.');
  }
  return parseQueueItems(data);
}

export interface AdvanceRoomQueueResult {
  applied: boolean;
  snapshot: RoomPlaybackSnapshot;
  queue: RoomQueueItem[];
  offsetMs: number;
}

export async function advanceRoomQueue(
  roomId: string,
  expectedVersion: number | null,
  actorName?: string | null,
): Promise<AdvanceRoomQueueResult> {
  if (!supabase) throw new Error('Supabase is not configured.');
  const t0 = Date.now();
  const { data, error } = await supabase.rpc('advance_room_queue', {
    p_room_id: roomId,
    p_expected_version: expectedVersion,
    p_actor_name: actorName ?? null,
  });
  const t1 = Date.now();
  if (error) {
    throw new Error(error.message || 'Could not advance shared queue.');
  }
  const maybe = (data ?? {}) as {
    applied?: boolean;
    state?: RoomPlaybackSnapshot['state'];
    queue?: unknown;
    server_now?: string;
  };
  const serverNow = typeof maybe.server_now === 'string' ? maybe.server_now : new Date().toISOString();
  return {
    applied: maybe.applied !== false,
    snapshot: {
      state: maybe.state ?? null,
      server_now: serverNow,
      applied: maybe.applied,
    },
    queue: parseQueueItems(maybe.queue),
    offsetMs: estimateServerOffsetMs(t0, t1, serverNow),
  };
}
