import {
  Check,
  Clock,
  Copy,
  Link2,
  LogOut,
  Pause,
  Play,
  Upload,
  UserMinus,
  UserPlus,
  Users,
  Wifi,
  WifiOff,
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
import { buildParticipants, buildRoomParticipants } from '../utils/participants';
import { RoomSetupCard } from './RoomSetupCard';
import { TrackList } from './TrackList';

interface SharedRoomViewProps {
  roomCode: string;
  listeningMode: ListeningMode;
  partnerConnected: boolean;
  isPlaying: boolean;
  currentTrack: Track | null;
  errorTrackId?: string | null;
  queueTracks: Track[];
  likedIds: Set<string>;
  copiedInvite: boolean;
  copiedLink: boolean;
  profile: AuthProfile | null;
  roomSnapshot: RoomSnapshot | null;
  onlineUserIds: Set<string>;
  channelState: ChannelConnectionState;
  pendingInviteCode: string | null;
  roomError: string | null;
  isRoomBusy: boolean;
  needsJoinListening?: boolean;
  syncAttribution?: string | null;
  onJoinListening?: () => void;
  onPlayTogether?: () => void;
  onOpenAuth: (mode: 'signin' | 'signup') => void;
  onCreateRoom: (name: string) => void;
  onJoinRoom: (codeOrLink: string) => void;
  onClearRoomError: () => void;
  onRequestLeaveRoom: () => void;
  onCopyInvite: () => void;
  onCopyInviteLink: () => void;
  onTogglePartnerPreview: () => void;
  onSwitchMode: (mode: ListeningMode) => void;
  onTogglePlayPause: () => void;
  onPlayTrack: (trackId: string) => void;
  onToggleLike: (trackId: string) => void;
  onAddToQueue?: (trackId: string) => void;
  queueLabel?: string;
  onRequestDelete?: (track: Track) => void;
  onOpenUpload: () => void;
}

function renderStatusChip(p: Participant) {
  if (p.connectionState === 'waiting') {
    return (
      <span className="presence-badge is-waiting">
        <Clock size={12} aria-hidden="true" />
        <span>Waiting</span>
      </span>
    );
  }
  if (p.connectionState === 'connected') {
    return (
      <span className="presence-badge is-connected">
        <Wifi size={12} aria-hidden="true" />
        <span>Connected</span>
      </span>
    );
  }
  return (
    <span className="presence-badge is-disconnected">
      <WifiOff size={12} aria-hidden="true" />
      <span>Disconnected</span>
    </span>
  );
}

export function SharedRoomView({
  roomCode,
  listeningMode,
  partnerConnected,
  isPlaying,
  currentTrack,
  errorTrackId,
  queueTracks,
  likedIds,
  copiedInvite,
  copiedLink,
  profile,
  roomSnapshot,
  onlineUserIds,
  channelState,
  pendingInviteCode,
  roomError,
  isRoomBusy,
  needsJoinListening = false,
  syncAttribution = null,
  onJoinListening,
  onPlayTogether,
  onOpenAuth,
  onCreateRoom,
  onJoinRoom,
  onClearRoomError,
  onRequestLeaveRoom,
  onCopyInvite,
  onCopyInviteLink,
  onTogglePartnerPreview,
  onSwitchMode,
  onTogglePlayPause,
  onPlayTrack,
  onToggleLike,
  onAddToQueue,
  queueLabel,
  onRequestDelete,
  onOpenUpload,
}: SharedRoomViewProps) {
  const showRealRoomFlow = isSupabaseConfigured;

  if (showRealRoomFlow && (!profile || !roomSnapshot)) {
    return (
      <section style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-6)' }}>
        <div className="room-hero">
          <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-2)' }}>
            <div className="eyebrow-row">
              <span className="pill-badge is-purple">
                <Users size={13} aria-hidden="true" />
                <span>Private 2-Person Room</span>
              </span>
            </div>
            <h1 className="hero-title" id="main-heading" tabIndex={-1}>
              {profile ? 'Create or join a room' : 'Sign in to listen together'}
            </h1>
            <p className="hero-subtitle">
              Rooms are capped at exactly two authenticated participants at the database level. Only
              room members can view room details or stream uploaded MP3 files.
            </p>
          </div>

          <RoomSetupCard
            profile={profile}
            pendingInviteCode={pendingInviteCode}
            roomError={roomError}
            isBusy={isRoomBusy}
            onOpenAuth={onOpenAuth}
            onCreateRoom={onCreateRoom}
            onJoinRoom={onJoinRoom}
            onClearError={onClearRoomError}
          />
        </div>
      </section>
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
  const connectedCount = participants.filter((p) => p.connectionState === 'connected').length;
  const displayCode = showRealRoomFlow && roomSnapshot ? roomSnapshot.room.invite_code : roomCode;
  const displayName =
    showRealRoomFlow && roomSnapshot ? roomSnapshot.room.name : 'Shared Room';

  const roomStateLabel =
    showRealRoomFlow && roomSnapshot
      ? channelState === 'disconnected'
        ? 'Disconnected'
        : occupiedCount < 2
          ? 'Waiting for Partner (1/2)'
          : connectedCount === 2
            ? 'Connected (2/2 Online)'
            : 'Partner Disconnected (1/2 Online)'
      : listeningMode === 'together' && partnerConnected
        ? 'Duo Session Active (Preview)'
        : partnerConnected
          ? '2 Seats Filled · Solo Mode'
          : 'Waiting for Partner (1/2)';

  const isSynced =
    showRealRoomFlow && roomSnapshot
      ? channelState === 'connected' && connectedCount === 2
      : listeningMode === 'together' && partnerConnected;

  return (
    <section style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-6)' }}>
      <div className="room-hero">
        <div className="room-hero-top">
          <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-2)' }}>
            <div className="eyebrow-row">
              <span className={`pill-badge${isSynced ? ' is-live' : ' is-purple'}`}>
                {isSynced ? (
                  <Wifi size={13} aria-hidden="true" />
                ) : occupiedCount < 2 ? (
                  <Clock size={13} aria-hidden="true" />
                ) : (
                  <WifiOff size={13} aria-hidden="true" />
                )}
                <span>{roomStateLabel}</span>
              </span>
              <span className="pill-badge">
                Invite{' '}
                <strong className="tabular-nums" style={{ color: 'var(--accent-bright)' }}>
                  {displayCode}
                </strong>
              </span>
            </div>

            <h1 className="hero-title" id="main-heading" tabIndex={-1}>
              {displayName}
            </h1>
            <p className="hero-subtitle">
              {occupiedCount >= 2
                ? 'Both private seats are filled. Only you and your partner can view room details and stream this room’s music library.'
                : 'A private room locked to exactly two members. Share the invitation code or link below so your partner can claim seat 2 and access this room’s music library.'}
            </p>
          </div>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 'var(--space-2)' }}>
            <button type="button" className="btn btn-secondary" onClick={onCopyInvite}>
              {copiedInvite ? (
                <>
                  <Check size={16} aria-hidden="true" />
                  <span>Code Copied</span>
                </>
              ) : (
                <>
                  <Copy size={16} aria-hidden="true" />
                  <span>Copy Code</span>
                </>
              )}
            </button>

            {showRealRoomFlow && roomSnapshot && (
              <button type="button" className="btn btn-secondary" onClick={onCopyInviteLink}>
                {copiedLink ? (
                  <>
                    <Check size={16} aria-hidden="true" />
                    <span>Link Copied</span>
                  </>
                ) : (
                  <>
                    <Link2 size={16} aria-hidden="true" />
                    <span>Copy Invite Link</span>
                  </>
                )}
              </button>
            )}

            {currentTrack && (
              needsJoinListening && onJoinListening ? (
                <button type="button" className="btn btn-primary" onClick={onJoinListening}>
                  <Play size={16} fill="currentColor" aria-hidden="true" />
                  <span>Join Listening</span>
                </button>
              ) : listeningMode === 'together' && !isPlaying && onPlayTogether ? (
                <button type="button" className="btn btn-primary" onClick={onPlayTogether}>
                  <Play size={16} fill="currentColor" aria-hidden="true" />
                  <span>Play Together</span>
                </button>
              ) : (
                <button type="button" className="btn btn-primary" onClick={onTogglePlayPause}>
                  {isPlaying ? (
                    <>
                      <Pause size={16} fill="currentColor" aria-hidden="true" />
                      <span>{listeningMode === 'together' ? 'Pause Together' : 'Pause'}</span>
                    </>
                  ) : (
                    <>
                      <Play size={16} fill="currentColor" aria-hidden="true" />
                      <span>Play</span>
                    </>
                  )}
                </button>
              )
            )}
          </div>
        </div>

        {syncAttribution && listeningMode === 'together' && (
          <div className="preview-notice" role="status" style={{ marginBlockStart: 0 }}>
            <Wifi size={15} style={{ flexShrink: 0, marginBlockStart: '2px' }} aria-hidden="true" />
            <span>{syncAttribution} · Volume stays independent on each device.</span>
          </div>
        )}

        <div className="participant-slots is-grid" aria-label="Two participant slots">
          {participants.map((p) => {
            const isEmpty = p.status === 'empty';
            const isOnline = p.connectionState === 'connected';
            const isDisconnected = p.connectionState === 'disconnected';

            return (
              <div
                key={p.id}
                className={`participant-slot${
                  isEmpty
                    ? ' is-empty'
                    : isOnline
                      ? ' is-active'
                      : isDisconnected
                        ? ' is-disconnected'
                        : ''
                }`}
                style={{ padding: 'var(--space-5)' }}
              >
                <div
                  className={`participant-avatar${isEmpty ? ' is-empty' : ''}`}
                  style={{
                    inlineSize: '3.5rem',
                    blockSize: '3.5rem',
                    fontSize: '1.125rem',
                    ...(isEmpty ? {} : { background: p.accentGradient }),
                  }}
                  aria-hidden="true"
                >
                  {isEmpty ? <UserPlus size={20} /> : p.initials}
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
                    <span className="participant-name" style={{ fontSize: '1rem' }}>
                      {p.name}
                    </span>
                    {p.isCurrentUser && <span className="role-chip is-host">You</span>}
                  </div>
                  <div className="participant-name-row" style={{ marginBlockStart: '0.2rem' }}>
                    <span className="role-chip">
                      Seat {p.slot} · {p.role}
                    </span>
                    {renderStatusChip(p)}
                  </div>
                  <span className="participant-status-text">{p.volumeLabel}</span>
                </div>

                {p.status === 'listening' && (
                  <span className="eq-bars is-playing" aria-hidden="true">
                    <span />
                    <span />
                    <span />
                  </span>
                )}
              </div>
            );
          })}
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 'var(--space-3)' }}>
          {!showRealRoomFlow && (
            <button
              type="button"
              className="btn btn-secondary"
              onClick={onTogglePartnerPreview}
            >
              {partnerConnected ? (
                <>
                  <UserMinus size={16} aria-hidden="true" />
                  <span>Simulate Partner Leaving</span>
                </>
              ) : (
                <>
                  <UserPlus size={16} aria-hidden="true" />
                  <span>Simulate Partner Joining</span>
                </>
              )}
            </button>
          )}

          {listeningMode === 'solo' && (
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => onSwitchMode('together')}
            >
              <Users size={16} aria-hidden="true" />
              <span>Enable Listen Together</span>
            </button>
          )}

          <button type="button" className="btn btn-secondary" onClick={onOpenUpload}>
            <Upload size={16} aria-hidden="true" />
            <span>Upload MP3 to Room</span>
          </button>

          {showRealRoomFlow && roomSnapshot && (
            <button type="button" className="btn btn-ghost" onClick={onRequestLeaveRoom}>
              <LogOut size={16} aria-hidden="true" />
              <span>Leave Room</span>
            </button>
          )}
        </div>
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-4)' }}>
        <div className="section-header">
          <div>
            <h2 className="section-title">Room Music Library</h2>
            <p className="section-meta">
              {queueTracks.length} {queueTracks.length === 1 ? 'track' : 'tracks'} accessible only
              to members of this private room.
            </p>
          </div>
        </div>

        <TrackList
          tracks={queueTracks}
          currentTrackId={currentTrack?.id ?? null}
          errorTrackId={errorTrackId}
          isPlaying={isPlaying}
          likedIds={likedIds}
          queueLabel={queueLabel}
          onPlayTrack={onPlayTrack}
          onToggleLike={onToggleLike}
          onAddToQueue={onAddToQueue}
          onRequestDelete={onRequestDelete}
          emptyMessage="No songs in this room yet. Upload an MP3 to share it with your partner."
          onOpenUpload={onOpenUpload}
        />
      </div>
    </section>
  );
}
