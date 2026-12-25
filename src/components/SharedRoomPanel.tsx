import {
  Check,
  Clock,
  Copy,
  Headphones,
  Link2,
  LogOut,
  UserMinus,
  UserPlus,
  Users,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import type { ChannelConnectionState } from '../hooks/useRoomPresence';
import { isSupabaseConfigured } from '../lib/supabase';
import type {
  AuthProfile,
  ListeningMode,
  Participant,
  RoomSnapshot,
  Track,
} from '../types';
import { formatTime } from '../utils/format';
import { ArtworkImage } from './ArtworkImage';
import { buildParticipants, buildRoomParticipants } from '../utils/participants';
import { RoomSetupCard } from './RoomSetupCard';

interface SharedRoomPanelProps {
  roomCode: string;
  listeningMode: ListeningMode;
  partnerConnected: boolean;
  isPlaying: boolean;
  currentTrack: Track | null;
  upNextTracks: Track[];
  copiedInvite: boolean;
  copiedLink: boolean;
  profile: AuthProfile | null;
  roomSnapshot: RoomSnapshot | null;
  onlineUserIds: Set<string>;
  channelState: ChannelConnectionState;
  pendingInviteCode: string | null;
  roomError: string | null;
  isRoomBusy: boolean;
  onOpenAuth: (mode: 'signin' | 'signup') => void;
  onCreateRoom: (name: string) => void;
  onJoinRoom: (codeOrLink: string) => void;
  onClearRoomError: () => void;
  onRequestLeaveRoom: () => void;
  onCopyInvite: () => void;
  onCopyInviteLink: () => void;
  onTogglePartnerPreview: () => void;
  onPlayTrack: (trackId: string) => void;
  onSwitchMode: (mode: ListeningMode) => void;
  onCloseDrawer?: () => void;
}

function getParticipantStatusBadge(p: Participant) {
  if (p.connectionState === 'waiting') {
    return (
      <span className="presence-badge is-waiting">
        <Clock size={11} aria-hidden="true" />
        <span>Waiting</span>
      </span>
    );
  }
  if (p.connectionState === 'connected') {
    return (
      <span className="presence-badge is-connected">
        <Wifi size={11} aria-hidden="true" />
        <span>Connected</span>
      </span>
    );
  }
  return (
    <span className="presence-badge is-disconnected">
      <WifiOff size={11} aria-hidden="true" />
      <span>Disconnected</span>
    </span>
  );
}

export function SharedRoomContent({
  roomCode,
  listeningMode,
  partnerConnected,
  isPlaying,
  currentTrack,
  upNextTracks,
  copiedInvite,
  copiedLink,
  profile,
  roomSnapshot,
  onlineUserIds,
  channelState,
  pendingInviteCode,
  roomError,
  isRoomBusy,
  onOpenAuth,
  onCreateRoom,
  onJoinRoom,
  onClearRoomError,
  onRequestLeaveRoom,
  onCopyInvite,
  onCopyInviteLink,
  onTogglePartnerPreview,
  onPlayTrack,
  onSwitchMode,
  onCloseDrawer,
}: SharedRoomPanelProps) {
  const showRealRoomFlow = isSupabaseConfigured;

  if (showRealRoomFlow && (!profile || !roomSnapshot)) {
    return (
      <div className="room-panel-inner">
        <div className="room-panel-header">
          <div>
            <h2 className="room-panel-title">Shared Room</h2>
            <p className="section-meta" style={{ fontSize: '0.8125rem' }}>
              {profile ? 'No room active yet' : 'Sign in to join a private room'}
            </p>
          </div>
          {onCloseDrawer && (
            <button
              type="button"
              className="btn-icon"
              aria-label="Close shared room panel"
              onClick={onCloseDrawer}
              autoFocus
            >
              <X size={18} aria-hidden="true" />
            </button>
          )}
        </div>

        <RoomSetupCard
          profile={profile}
          pendingInviteCode={pendingInviteCode}
          roomError={roomError}
          isBusy={isRoomBusy}
          compact
          onOpenAuth={onOpenAuth}
          onCreateRoom={onCreateRoom}
          onJoinRoom={onJoinRoom}
          onClearError={onClearRoomError}
        />
      </div>
    );
  }

  const participants =
    showRealRoomFlow && profile && roomSnapshot
      ? buildRoomParticipants(
          roomSnapshot.members,
          profile.id,
          onlineUserIds,
          channelState,
          isPlaying,
        )
      : buildParticipants(listeningMode, partnerConnected, isPlaying);

  const occupiedCount =
    showRealRoomFlow && roomSnapshot ? roomSnapshot.members.length : partnerConnected ? 2 : 1;
  const displayCode = showRealRoomFlow && roomSnapshot ? roomSnapshot.room.invite_code : roomCode;
  const connectedCount = participants.filter((p) => p.connectionState === 'connected').length;

  const bridgeState =
    showRealRoomFlow && roomSnapshot
      ? channelState === 'disconnected'
        ? { synced: false, label: 'Disconnected — reconnecting to presence', icon: WifiOff }
        : occupiedCount < 2
          ? { synced: false, label: 'Waiting for partner to join', icon: Clock }
          : connectedCount === 2
            ? { synced: true, label: 'Both participants connected', icon: Wifi }
            : { synced: false, label: 'Partner disconnected (offline)', icon: WifiOff }
      : listeningMode === 'together' && partnerConnected
        ? {
            synced: true,
            label: isPlaying ? 'Synced playback (preview)' : 'Both seats ready',
            icon: Link2,
          }
        : listeningMode === 'solo'
          ? { synced: false, label: 'Listen Solo is active', icon: Headphones }
          : { synced: false, label: 'Waiting for seat 2', icon: Clock };

  const BridgeIcon = bridgeState.icon;

  return (
    <div className="room-panel-inner">
      <div className="room-panel-header">
        <div style={{ minInlineSize: 0 }}>
          <h2 className="room-panel-title">
            {showRealRoomFlow && roomSnapshot ? roomSnapshot.room.name : 'Shared Room'}
          </h2>
          <p className="section-meta" style={{ fontSize: '0.8125rem' }}>
            {occupiedCount} of 2 seats occupied · {connectedCount} online
          </p>
        </div>
        {onCloseDrawer && (
          <button
            type="button"
            className="btn-icon"
            aria-label="Close shared room panel"
            onClick={onCloseDrawer}
            autoFocus
          >
            <X size={18} aria-hidden="true" />
          </button>
        )}
      </div>

      <div className="room-code-bar">
        <div style={{ minInlineSize: 0 }}>
          <span
            style={{
              display: 'block',
              fontSize: '0.7rem',
              color: 'var(--text-muted)',
              textTransform: 'uppercase',
              letterSpacing: '0.05em',
              fontWeight: 600,
            }}
          >
            Invitation Code
          </span>
          <span className="room-code-value">{displayCode || 'Not configured'}</span>
        </div>
        <button
          type="button"
          className="btn btn-secondary"
          onClick={onCopyInvite}
          style={{ minBlockSize: '2.125rem', padding: '0.35rem 0.7rem', fontSize: '0.78rem' }}
        >
          {copiedInvite ? (
            <>
              <Check size={14} aria-hidden="true" />
              <span>Copied</span>
            </>
          ) : (
            <>
              <Copy size={14} aria-hidden="true" />
              <span>Code</span>
            </>
          )}
        </button>
      </div>

      {showRealRoomFlow && roomSnapshot && (
        <button
          type="button"
          className="btn btn-secondary btn-full"
          onClick={onCopyInviteLink}
          style={{ minBlockSize: '2.25rem', fontSize: '0.8125rem' }}
        >
          {copiedLink ? (
            <>
              <Check size={15} aria-hidden="true" />
              <span>Invite Link Copied</span>
            </>
          ) : (
            <>
              <Link2 size={15} aria-hidden="true" />
              <span>Copy Invite Link</span>
            </>
          )}
        </button>
      )}

      <div className="participant-slots" aria-label="Room participants">
        {participants.map((p, idx) => {
          const isEmpty = p.status === 'empty';
          const isOnline = p.connectionState === 'connected';
          const isDisconnected = p.connectionState === 'disconnected';

          return (
            <div key={p.id}>
              {idx === 1 && (
                <div
                  className={`sync-bridge${bridgeState.synced ? ' is-synced' : ''}${
                    bridgeState.label.toLowerCase().includes('disconnected') ? ' is-disconnected' : ''
                  }`}
                  style={{ marginBlockEnd: 'var(--space-3)' }}
                >
                  <BridgeIcon size={14} aria-hidden="true" />
                  <span>{bridgeState.label}</span>
                </div>
              )}

              <div
                className={`participant-slot${
                  isEmpty
                    ? ' is-empty'
                    : isOnline
                      ? ' is-active'
                      : isDisconnected
                        ? ' is-disconnected'
                        : ''
                }`}
              >
                <div
                  className={`participant-avatar${isEmpty ? ' is-empty' : ''}`}
                  style={isEmpty ? undefined : { background: p.accentGradient }}
                  aria-hidden="true"
                >
                  {isEmpty ? <UserPlus size={18} /> : p.initials}
                  {!isEmpty && (
                    <span
                      className={`avatar-status-dot${
                        isOnline ? ' is-live' : isDisconnected ? ' is-offline' : ''
                      }`}
                    />
                  )}
                </div>

                <div className="participant-info">
                  <div className="participant-name-row">
                    <span className="participant-name">{p.name}</span>
                    {p.isCurrentUser && <span className="role-chip is-host">You</span>}
                  </div>
                  <div className="participant-name-row" style={{ marginBlockStart: '0.15rem' }}>
                    <span className="role-chip">
                      Seat {p.slot} · {p.role}
                    </span>
                    {getParticipantStatusBadge(p)}
                  </div>
                  <span className="participant-status-text">{p.volumeLabel}</span>
                </div>

                {isOnline && isPlaying && (
                  <span className="eq-bars is-playing" aria-hidden="true">
                    <span />
                    <span />
                    <span />
                  </span>
                )}
              </div>
            </div>
          );
        })}
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-2)' }}>
        {!showRealRoomFlow && (
          <button
            type="button"
            className="btn btn-secondary btn-full"
            onClick={onTogglePartnerPreview}
          >
            {partnerConnected ? (
              <>
                <UserMinus size={15} aria-hidden="true" />
                <span>Preview Empty Seat 2</span>
              </>
            ) : (
              <>
                <UserPlus size={15} aria-hidden="true" />
                <span>Preview Partner Joined</span>
              </>
            )}
          </button>
        )}

        {listeningMode === 'solo' && (
          <button
            type="button"
            className="btn btn-primary btn-full"
            onClick={() => onSwitchMode('together')}
          >
            <Users size={15} aria-hidden="true" />
            <span>Switch to Listen Together</span>
          </button>
        )}

        {showRealRoomFlow && roomSnapshot && (
          <button
            type="button"
            className="btn btn-ghost btn-full"
            onClick={onRequestLeaveRoom}
            style={{ color: 'var(--text-secondary)' }}
          >
            <LogOut size={15} aria-hidden="true" />
            <span>Leave Room</span>
          </button>
        )}
      </div>

      {!showRealRoomFlow && (
        <p className="room-notice">
          UI preview only — add Supabase env vars in <code>.env.local</code> to enable real
          accounts, private 2-person rooms, and Realtime Presence.
        </p>
      )}

      {upNextTracks.length > 0 && (
        <div>
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              marginBlockEnd: 'var(--space-2)',
            }}
          >
            <h3 className="sidebar-section-label" style={{ paddingInline: 0, margin: 0 }}>
              Up Next
            </h3>
            <span className="section-meta" style={{ fontSize: '0.75rem' }}>
              {listeningMode === 'together' ? (
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.25rem' }}>
                  <Users size={12} aria-hidden="true" /> Synced · Local vol
                </span>
              ) : (
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.25rem' }}>
                  <Headphones size={12} aria-hidden="true" /> Solo · Independent
                </span>
              )}
            </span>
          </div>

          <ul className="queue-list" aria-label="Up next queue">
            {upNextTracks.map((track) => {
              const isCurrent = currentTrack?.id === track.id;
              return (
                <li key={track.id}>
                  <button
                    type="button"
                    className={`queue-item${isCurrent ? ' is-active' : ''}`}
                    aria-current={isCurrent ? 'true' : undefined}
                    onClick={() => onPlayTrack(track.id)}
                  >
                    <ArtworkImage src={track.artwork} alt="" className="queue-thumb" />
                    <span className="queue-text">
                      <span className="queue-title">{track.title}</span>
                      <span className="queue-artist">{track.artist}</span>
                    </span>
                    {isCurrent && isPlaying ? (
                      <span className="eq-bars is-playing" aria-hidden="true" style={{ inlineSize: '14px', blockSize: '12px' }}>
                        <span />
                        <span />
                        <span />
                      </span>
                    ) : (
                      <span
                        className="tabular-nums"
                        style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}
                      >
                        {formatTime(track.duration)}
                      </span>
                    )}
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </div>
  );
}
