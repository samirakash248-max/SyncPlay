import { supabase } from '../lib/supabase';
import type { RoomSnapshot } from '../types';

export function buildInviteLink(inviteCode: string): string {
  if (typeof window === 'undefined') return `/?invite=${encodeURIComponent(inviteCode)}`;
  const url = new URL(window.location.href);
  url.search = '';
  url.hash = '';
  url.searchParams.set('invite', inviteCode);
  return url.toString();
}

export function extractInviteCodeFromUrl(): string | null {
  if (typeof window === 'undefined') return null;
  const params = new URLSearchParams(window.location.search);
  const raw = params.get('invite');
  return raw ? normalizeInviteCode(raw) : null;
}

export function clearInviteFromUrl(): void {
  if (typeof window === 'undefined') return;
  const url = new URL(window.location.href);
  if (!url.searchParams.has('invite')) return;
  url.searchParams.delete('invite');
  window.history.replaceState({}, '', url.toString());
}

/**
 * Accepts either a raw invitation code (e.g. "SYNC-AB12-CD34") or a full invite link
 * containing `?invite=SYNC-AB12-CD34`.
 */
export function normalizeInviteCode(rawInput: string): string {
  const trimmed = rawInput.trim();
  if (!trimmed) return '';
  if (trimmed.includes('invite=')) {
    try {
      const url = new URL(trimmed);
      const param = url.searchParams.get('invite');
      if (param) {
        return param.replace(/\s+/g, '').toUpperCase();
      }
    } catch {
      const match = trimmed.match(/invite=([^&\s]+)/i);
      if (match?.[1]) {
        return decodeURIComponent(match[1]).replace(/\s+/g, '').toUpperCase();
      }
    }
  }
  return trimmed.replace(/\s+/g, '').toUpperCase();
}

function formatRoomRpcError(message: string): string {
  if (message.includes('ROOM_FULL')) {
    return 'This room is already full (2/2 participants). Ask your partner to create a new room.';
  }
  if (message.includes('INVALID_INVITE')) {
    return 'Invitation code not found. Double-check the code (format: SYNC-XXXX-XXXX) and try again.';
  }
  if (message.includes('AUTH_REQUIRED')) {
    return 'Please sign in before creating or joining a private room.';
  }
  return message || 'Room request failed. Please try again.';
}

function parseSnapshot(data: unknown): RoomSnapshot | null {
  if (!data || typeof data !== 'object') return null;
  const maybe = data as Partial<RoomSnapshot>;
  if (!maybe.room || !Array.isArray(maybe.members)) return null;
  return {
    room: maybe.room,
    members: maybe.members,
  };
}

export async function fetchMyRoom(): Promise<RoomSnapshot | null> {
  if (!supabase) return null;
  const { data, error } = await supabase.rpc('get_my_room');
  if (error) {
    throw new Error(formatRoomRpcError(error.message));
  }
  return parseSnapshot(data);
}

export async function createPrivateRoom(name: string): Promise<RoomSnapshot> {
  if (!supabase) {
    throw new Error('Supabase is not configured.');
  }
  const { data, error } = await supabase.rpc('create_room', {
    p_name: name.trim() || 'Private Listening Room',
  });
  if (error) {
    throw new Error(formatRoomRpcError(error.message));
  }
  const snapshot = parseSnapshot(data);
  if (!snapshot) {
    throw new Error('Room was created, but its details could not be loaded.');
  }
  return snapshot;
}

export async function joinRoomByInviteCode(rawInput: string): Promise<RoomSnapshot> {
  if (!supabase) {
    throw new Error('Supabase is not configured.');
  }
  const normalized = normalizeInviteCode(rawInput);
  if (!/^SYNC-[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(normalized)) {
    throw new Error('Enter a valid invitation code (format: SYNC-XXXX-XXXX) or full invite link.');
  }
  const { data, error } = await supabase.rpc('join_room_by_code', {
    p_invite_code: normalized,
  });
  if (error) {
    throw new Error(formatRoomRpcError(error.message));
  }
  const snapshot = parseSnapshot(data);
  if (!snapshot) {
    throw new Error('Joined room, but room details could not be loaded.');
  }
  return snapshot;
}

export async function leavePrivateRoom(roomId: string): Promise<void> {
  if (!supabase) {
    throw new Error('Supabase is not configured.');
  }
  const { error } = await supabase.rpc('leave_room', {
    p_room_id: roomId,
  });
  if (error) {
    throw new Error(formatRoomRpcError(error.message));
  }
}
