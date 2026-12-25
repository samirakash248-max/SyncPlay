import { supabase } from '../lib/supabase';
import type { RepeatMode, RoomPlaybackSnapshot, RoomPlaybackState } from '../types';

export interface SyncCallResult {
  snapshot: RoomPlaybackSnapshot;
  offsetMs: number;
  applied: boolean;
}

/**
 * Computes client <-> server clock offset in milliseconds using NTP-style midpoint RTT:
 * `estimatedServerNow ≈ serverNow + (t1 - t0) / 2`, so `offsetMs = estimatedServerNow - t1`.
 */
export function estimateServerOffsetMs(t0: number, t1: number, serverNowIso: string): number {
  const serverMs = Date.parse(serverNowIso);
  if (!Number.isFinite(serverMs)) return 0;
  const rtt = Math.max(0, t1 - t0);
  const estimatedServerNow = serverMs + rtt / 2;
  return estimatedServerNow - t1;
}

/**
 * Calculates the expected playback position using authoritative server time and clock offset.
 */
export function computeExpectedPosition(
  state: RoomPlaybackState,
  serverOffsetMs: number,
  maxDurationSeconds?: number,
): number {
  const basePos = Math.max(0, Number(state.position_seconds) || 0);
  if (!state.is_playing) {
    return maxDurationSeconds && maxDurationSeconds > 0
      ? Math.min(basePos, maxDurationSeconds)
      : basePos;
  }

  const updatedAtMs = Date.parse(state.updated_at);
  if (!Number.isFinite(updatedAtMs)) {
    return basePos;
  }

  const serverNowEstimateMs = Date.now() + serverOffsetMs;
  const elapsedSeconds = Math.max(0, (serverNowEstimateMs - updatedAtMs) / 1000);
  const rawPos = basePos + elapsedSeconds;

  if (maxDurationSeconds && maxDurationSeconds > 0) {
    return Math.min(rawPos, maxDurationSeconds);
  }
  return rawPos;
}

function parseSnapshot(data: unknown): RoomPlaybackSnapshot | null {
  if (!data || typeof data !== 'object') return null;
  const maybe = data as Partial<RoomPlaybackSnapshot>;
  if (typeof maybe.server_now !== 'string') return null;
  const rawState = maybe.state;
  const state: RoomPlaybackState | null =
    rawState && typeof rawState === 'object'
      ? {
          room_id: String(rawState.room_id),
          current_song_id: rawState.current_song_id ? String(rawState.current_song_id) : null,
          is_playing: Boolean(rawState.is_playing),
          position_seconds: Math.max(0, Number(rawState.position_seconds) || 0),
          updated_at: String(rawState.updated_at),
          version: Number(rawState.version) || 0,
          updated_by: rawState.updated_by ? String(rawState.updated_by) : null,
          updated_by_name: rawState.updated_by_name ? String(rawState.updated_by_name) : null,
          repeat_mode:
            rawState.repeat_mode === 'all' || rawState.repeat_mode === 'one' || rawState.repeat_mode === 'off'
              ? rawState.repeat_mode
              : undefined,
          is_shuffled:
            typeof rawState.is_shuffled === 'boolean' ? rawState.is_shuffled : undefined,
        }
      : null;

  return {
    state,
    server_now: maybe.server_now,
    applied: maybe.applied,
  };
}

export async function fetchRoomPlaybackState(roomId: string): Promise<SyncCallResult | null> {
  if (!supabase || !roomId) return null;
  const t0 = Date.now();
  const { data, error } = await supabase.rpc('get_room_playback_state', {
    p_room_id: roomId,
  });
  const t1 = Date.now();

  if (error) {
    throw new Error(error.message || 'Could not load shared playback state.');
  }

  const snapshot = parseSnapshot(data);
  if (!snapshot) return null;

  return {
    snapshot,
    offsetMs: estimateServerOffsetMs(t0, t1, snapshot.server_now),
    applied: true,
  };
}

export interface PushPlaybackStateInput {
  roomId: string;
  currentSongId: string | null;
  isPlaying: boolean;
  positionSeconds: number;
  onlyIfVersion?: number | null;
  actorName?: string | null;
}

export async function pushRoomPlaybackState(
  input: PushPlaybackStateInput,
): Promise<SyncCallResult> {
  if (!supabase) {
    throw new Error('Supabase is not configured.');
  }

  const t0 = Date.now();
  const { data, error } = await supabase.rpc('update_room_playback_state', {
    p_room_id: input.roomId,
    p_current_song_id: input.currentSongId,
    p_is_playing: input.isPlaying,
    p_position_seconds: Math.max(0, input.positionSeconds),
    p_only_if_version: input.onlyIfVersion ?? null,
    p_actor_name: input.actorName ?? null,
  });
  const t1 = Date.now();

  if (error) {
    throw new Error(error.message || 'Could not update shared playback state.');
  }

  const snapshot = parseSnapshot(data);
  if (!snapshot) {
    throw new Error('Server returned an invalid playback state snapshot.');
  }

  return {
    snapshot,
    offsetMs: estimateServerOffsetMs(t0, t1, snapshot.server_now),
    applied: snapshot.applied !== false,
  };
}

export async function pushRoomPlaybackModes(input: {
  roomId: string;
  repeatMode?: RepeatMode | null;
  isShuffled?: boolean | null;
  actorName?: string | null;
}): Promise<SyncCallResult> {
  if (!supabase) {
    throw new Error('Supabase is not configured.');
  }

  const t0 = Date.now();
  const { data, error } = await supabase.rpc('update_room_playback_modes', {
    p_room_id: input.roomId,
    p_repeat_mode: input.repeatMode ?? null,
    p_is_shuffled: input.isShuffled ?? null,
    p_actor_name: input.actorName ?? null,
  });
  const t1 = Date.now();

  if (error) {
    throw new Error(error.message || 'Could not update shared playback modes.');
  }

  const snapshot = parseSnapshot(data);
  if (!snapshot) {
    throw new Error('Server returned an invalid playback mode snapshot.');
  }

  return {
    snapshot,
    offsetMs: estimateServerOffsetMs(t0, t1, snapshot.server_now),
    applied: snapshot.applied !== false,
  };
}
