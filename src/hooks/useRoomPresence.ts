import { useCallback, useEffect, useRef, useState } from 'react';
import type { RealtimeChannel } from '@supabase/supabase-js';
import { supabase } from '../lib/supabase';
import type { AuthProfile, RoomMemberRecord, RoomPlaybackState, RoomQueueItem } from '../types';

export type ChannelConnectionState = 'idle' | 'connecting' | 'connected' | 'disconnected';

interface PresencePayload {
  user_id: string;
  display_name: string;
  role: 'host' | 'member';
  online_at: string;
}

interface BroadcastPlaybackPayload {
  state: RoomPlaybackState;
  server_now: string;
}

interface UseRoomPresenceOptions {
  roomId: string | null;
  profile: AuthProfile | null;
  members: RoomMemberRecord[];
  onMemberListChanged: () => void;
  onSongsChanged?: () => void;
  onPlaybackStateReceived?: (payload: BroadcastPlaybackPayload) => void;
  onQueueUpdated?: (queue?: RoomQueueItem[]) => void;
  onPlaylistsUpdated?: () => void;
  onChannelReconnected?: () => void;
}

/**
 * Tracks live member online/offline status using Supabase Realtime Presence
 * on channel `room:<roomId>`, relays room library & shared queue changes, and distributes
 * Listen Together shared playback updates via Broadcast + postgres_changes.
 */
export function useRoomPresence({
  roomId,
  profile,
  members,
  onMemberListChanged,
  onSongsChanged,
  onPlaybackStateReceived,
  onQueueUpdated,
  onPlaylistsUpdated,
  onChannelReconnected,
}: UseRoomPresenceOptions) {
  const [onlineUserIds, setOnlineUserIds] = useState<Set<string>>(() => new Set());
  const [connectionState, setConnectionState] = useState<ChannelConnectionState>('idle');

  const membersRef = useRef(members);
  const channelRef = useRef<RealtimeChannel | null>(null);
  const onMemberListChangedRef = useRef(onMemberListChanged);
  const onSongsChangedRef = useRef(onSongsChanged);
  const onPlaybackStateReceivedRef = useRef(onPlaybackStateReceived);
  const onQueueUpdatedRef = useRef(onQueueUpdated);
  const onPlaylistsUpdatedRef = useRef(onPlaylistsUpdated);
  const onChannelReconnectedRef = useRef(onChannelReconnected);

  useEffect(() => {
    membersRef.current = members;
  }, [members]);

  useEffect(() => {
    onMemberListChangedRef.current = onMemberListChanged;
  }, [onMemberListChanged]);

  useEffect(() => {
    onSongsChangedRef.current = onSongsChanged;
  }, [onSongsChanged]);

  useEffect(() => {
    onPlaybackStateReceivedRef.current = onPlaybackStateReceived;
  }, [onPlaybackStateReceived]);

  useEffect(() => {
    onQueueUpdatedRef.current = onQueueUpdated;
  }, [onQueueUpdated]);

  useEffect(() => {
    onPlaylistsUpdatedRef.current = onPlaylistsUpdated;
  }, [onPlaylistsUpdated]);

  useEffect(() => {
    onChannelReconnectedRef.current = onChannelReconnected;
  }, [onChannelReconnected]);

  useEffect(() => {
    if (!supabase || !roomId || !profile) {
      return;
    }

    const client = supabase;
    const myRole: 'host' | 'member' =
      membersRef.current.find((m) => m.user_id === profile.id)?.role ?? 'member';

    const channel = client.channel(`room:${roomId}`, {
      config: {
        presence: { key: profile.id },
      },
    });
    channelRef.current = channel;

    const syncPresence = () => {
      const state = channel.presenceState<PresencePayload>();
      const nextOnline = new Set<string>();
      for (const [key, presences] of Object.entries(state)) {
        if (presences.length > 0) {
          const userId = presences[0]?.user_id || key;
          nextOnline.add(userId);
        }
      }
      setOnlineUserIds(nextOnline);

      // If someone joined the room channel who isn't yet in our loaded member list, refresh membership
      const knownIds = new Set(membersRef.current.map((m) => m.user_id));
      for (const uid of nextOnline) {
        if (!knownIds.has(uid)) {
          onMemberListChangedRef.current();
          break;
        }
      }
    };

    channel
      .on('presence', { event: 'sync' }, syncPresence)
      .on('presence', { event: 'join' }, syncPresence)
      .on('presence', { event: 'leave' }, syncPresence)
      .on('broadcast', { event: 'library_updated' }, () => {
        onSongsChangedRef.current?.();
      })
      .on('broadcast', { event: 'queue_updated' }, (message) => {
        const payload = message?.payload as { queue?: RoomQueueItem[] } | undefined;
        onQueueUpdatedRef.current?.(Array.isArray(payload?.queue) ? payload.queue : undefined);
      })
      .on('broadcast', { event: 'playlists_updated' }, () => {
        onPlaylistsUpdatedRef.current?.();
      })
      .on('broadcast', { event: 'playback_updated' }, (message) => {
        const payload = message?.payload as Partial<BroadcastPlaybackPayload> | undefined;
        if (payload?.state && typeof payload.server_now === 'string') {
          onPlaybackStateReceivedRef.current?.({
            state: payload.state,
            server_now: payload.server_now,
          });
        }
      })
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'room_playback_state',
          filter: `room_id=eq.${roomId}`,
        },
        (payload) => {
          const row = payload.new as RoomPlaybackState | undefined;
          if (row && typeof row.version === 'number' && typeof row.updated_at === 'string') {
            onPlaybackStateReceivedRef.current?.({
              state: row,
              server_now: row.updated_at,
            });
          }
        },
      )
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'room_queue_items',
          filter: `room_id=eq.${roomId}`,
        },
        () => {
          onQueueUpdatedRef.current?.(undefined);
        },
      )
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'room_playlists',
          filter: `room_id=eq.${roomId}`,
        },
        () => {
          onPlaylistsUpdatedRef.current?.();
        },
      )
      .subscribe(async (status) => {
        if (status === 'SUBSCRIBED') {
          setConnectionState('connected');
          const payload: PresencePayload = {
            user_id: profile.id,
            display_name: profile.displayName,
            role: myRole,
            online_at: new Date().toISOString(),
          };
          await channel.track(payload);
          onChannelReconnectedRef.current?.();
        } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
          setConnectionState('disconnected');
        }
      });

    const handleOffline = () => setConnectionState('disconnected');
    const handleOnline = () => {
      if (channel.state === 'joined') {
        setConnectionState('connected');
      }
      onChannelReconnectedRef.current?.();
    };
    window.addEventListener('offline', handleOffline);
    window.addEventListener('online', handleOnline);

    return () => {
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener('online', handleOnline);
      channelRef.current = null;
      setOnlineUserIds(new Set());
      setConnectionState('idle');
      void client.removeChannel(channel);
    };
  }, [roomId, profile]);

  const notifyLibraryUpdated = useCallback(() => {
    const channel = channelRef.current;
    if (!channel) return;
    void channel.send({
      type: 'broadcast',
      event: 'library_updated',
      payload: { at: Date.now() },
    });
  }, []);

  const broadcastPlaybackState = useCallback((state: RoomPlaybackState, serverNow: string) => {
    const channel = channelRef.current;
    if (!channel) return;
    void channel.send({
      type: 'broadcast',
      event: 'playback_updated',
      payload: { state, server_now: serverNow },
    });
  }, []);

  const broadcastQueueUpdated = useCallback((queue: RoomQueueItem[]) => {
    const channel = channelRef.current;
    if (!channel) return;
    void channel.send({
      type: 'broadcast',
      event: 'queue_updated',
      payload: { queue, at: Date.now() },
    });
  }, []);

  const notifyPlaylistsUpdated = useCallback(() => {
    const channel = channelRef.current;
    if (!channel) return;
    void channel.send({
      type: 'broadcast',
      event: 'playlists_updated',
      payload: { at: Date.now() },
    });
  }, []);

  const effectiveConnectionState: ChannelConnectionState =
    !supabase || !roomId || !profile ? 'idle' : connectionState;

  return {
    onlineUserIds,
    connectionState: effectiveConnectionState,
    notifyLibraryUpdated,
    broadcastPlaybackState,
    broadcastQueueUpdated,
    notifyPlaylistsUpdated,
  };
}
