import type { ChannelConnectionState } from '../hooks/useRoomPresence';
import type { ListeningMode, Participant, RoomMemberRecord } from '../types';

/**
 * Builds two participant slots for the unconfigured UI preview mode.
 */
export function buildParticipants(
  listeningMode: ListeningMode,
  partnerConnected: boolean,
  isPlaying: boolean,
): Participant[] {
  const host: Participant = {
    id: 'host-maya',
    slot: 1,
    name: 'Maya',
    initials: 'M',
    role: 'Host',
    status: isPlaying ? 'listening' : 'ready',
    connectionState: 'connected',
    accentGradient: 'linear-gradient(135deg, #7c3aed, #a78bfa)',
    volumeLabel: listeningMode === 'together' ? 'Leading playback (preview)' : 'Solo listening',
  };

  if (!partnerConnected) {
    return [
      host,
      {
        id: 'slot-2-empty',
        slot: 2,
        name: 'Waiting for partner',
        initials: '+',
        role: 'Partner',
        status: 'empty',
        connectionState: 'waiting',
        accentGradient: '',
        volumeLabel: 'Invite a friend to fill seat 2',
      },
    ];
  }

  return [
    host,
    {
      id: 'partner-alex',
      slot: 2,
      name: 'Alex',
      initials: 'A',
      role: 'Partner',
      status: listeningMode === 'together' ? (isPlaying ? 'listening' : 'ready') : 'paused',
      connectionState: listeningMode === 'together' ? 'connected' : 'disconnected',
      accentGradient: 'linear-gradient(135deg, #4f46e5, #c084fc)',
      volumeLabel:
        listeningMode === 'together'
          ? isPlaying
            ? 'Connected · In sync (preview)'
            : 'Connected · Ready'
          : 'Disconnected · Solo mode',
    },
  ];
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
}

/**
 * Builds two real participant slots from Postgres `room_members` combined with
 * Supabase Realtime Presence (`onlineUserIds`) and channel connection health.
 */
export function buildRoomParticipants(
  members: RoomMemberRecord[],
  currentUserId: string,
  onlineUserIds: Set<string>,
  channelState: ChannelConnectionState,
  isPlaying: boolean,
): Participant[] {
  const sorted = [...members].sort((a, b) => {
    if (a.role !== b.role) return a.role === 'host' ? -1 : 1;
    return a.joined_at.localeCompare(b.joined_at);
  });

  const makeSlot = (member: RoomMemberRecord | undefined, slot: 1 | 2): Participant => {
    if (!member) {
      return {
        id: `empty-slot-${slot}`,
        slot,
        name: 'Waiting for partner',
        initials: '+',
        role: slot === 1 ? 'Host' : 'Partner',
        status: 'empty',
        connectionState: 'waiting',
        accentGradient: '',
        volumeLabel: 'Share the invitation code or link to fill seat 2',
      };
    }

    const isSelf = member.user_id === currentUserId;
    const isOnline =
      channelState === 'connected' &&
      (onlineUserIds.has(member.user_id) || isSelf);
    const connectionState =
      channelState === 'disconnected'
        ? 'disconnected'
        : isOnline
          ? 'connected'
          : 'disconnected';

    const isSelfListening = isSelf && isPlaying;

    return {
      id: member.user_id,
      slot,
      name: member.display_name,
      initials: getInitials(member.display_name),
      role: member.role === 'host' ? 'Host' : 'Partner',
      status: isOnline ? (isSelfListening ? 'listening' : 'ready') : 'paused',
      connectionState,
      isCurrentUser: isSelf,
      accentGradient:
        slot === 1
          ? 'linear-gradient(135deg, #7c3aed, #a78bfa)'
          : 'linear-gradient(135deg, #4f46e5, #c084fc)',
      volumeLabel:
        connectionState === 'connected'
          ? isSelfListening
            ? 'Connected · Listening (local)'
            : 'Connected · Online'
          : 'Disconnected · Offline',
    };
  };

  return [makeSlot(sorted[0], 1), makeSlot(sorted[1], 2)];
}
