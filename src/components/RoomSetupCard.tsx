import { useState } from 'react';
import { AlertCircle, KeyRound, Lock, LogIn, Plus, UserPlus } from 'lucide-react';
import type { AuthProfile } from '../types';

interface RoomSetupCardProps {
  profile: AuthProfile | null;
  pendingInviteCode: string | null;
  roomError: string | null;
  isBusy: boolean;
  compact?: boolean;
  onOpenAuth: (mode: 'signin' | 'signup') => void;
  onCreateRoom: (roomName: string) => void;
  onJoinRoom: (codeOrLink: string) => void;
  onClearError: () => void;
}

export function RoomSetupCard({
  profile,
  pendingInviteCode,
  roomError,
  isBusy,
  compact = false,
  onOpenAuth,
  onCreateRoom,
  onJoinRoom,
  onClearError,
}: RoomSetupCardProps) {
  const [roomName, setRoomName] = useState('Late Night Session');
  const [inviteDraft, setInviteDraft] = useState<string | null>(null);
  const inviteInput = inviteDraft ?? pendingInviteCode ?? '';

  const idPrefix = compact ? 'panel-room' : 'view-room';

  if (!profile) {
    return (
      <div className="room-onboarding-stack">
        <div className="preview-notice">
          <Lock size={16} style={{ flexShrink: 0, marginBlockStart: '2px' }} aria-hidden="true" />
          <span>
            {pendingInviteCode ? (
              <>
                You were invited to room <strong className="tabular-nums">{pendingInviteCode}</strong>.
                Sign in or create an account to claim seat 2.
              </>
            ) : (
              'Sign in to create a private 2-person room, generate an invite link, and access shared room MP3s.'
            )}
          </span>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-2)' }}>
          <button
            type="button"
            className="btn btn-primary btn-full"
            onClick={() => onOpenAuth('signin')}
          >
            <LogIn size={16} aria-hidden="true" />
            <span>Sign In</span>
          </button>
          <button
            type="button"
            className="btn btn-secondary btn-full"
            onClick={() => onOpenAuth('signup')}
          >
            <UserPlus size={16} aria-hidden="true" />
            <span>Create Account</span>
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className={`room-onboarding-stack${compact ? '' : ' is-wide'}`}>
      {roomError && (
        <div className="status-banner is-error" role="alert">
          <AlertCircle size={16} style={{ flexShrink: 0, marginBlockStart: '2px' }} aria-hidden="true" />
          <span>{roomError}</span>
        </div>
      )}

      <form
        className="onboarding-card"
        onSubmit={(e) => {
          e.preventDefault();
          onCreateRoom(roomName);
        }}
      >
        <h3 className="onboarding-card-title">Create a private room</h3>
        <p className="section-meta" style={{ fontSize: '0.8125rem' }}>
          You&apos;ll get a unique invite code and link for one partner (2 seats max).
        </p>
        <div className="field-group">
          <label htmlFor={`${idPrefix}-create-name`} className="field-label">
            Room name
          </label>
          <input
            id={`${idPrefix}-create-name`}
            type="text"
            className="text-input auth-input"
            maxLength={80}
            value={roomName}
            disabled={isBusy}
            onChange={(e) => {
              setRoomName(e.target.value);
              if (roomError) onClearError();
            }}
          />
        </div>
        <button type="submit" className="btn btn-primary btn-full" disabled={isBusy}>
          <Plus size={16} aria-hidden="true" />
          <span>{isBusy ? 'Working...' : 'Create Room'}</span>
        </button>
      </form>

      <form
        className="onboarding-card"
        onSubmit={(e) => {
          e.preventDefault();
          onJoinRoom(inviteInput);
        }}
      >
        <h3 className="onboarding-card-title">Join with an invite</h3>
        <p className="section-meta" style={{ fontSize: '0.8125rem' }}>
          Paste an invitation code or full invite link from your partner.
        </p>
        <div className="field-group">
          <label htmlFor={`${idPrefix}-invite-code`} className="field-label">
            Invitation code or link
          </label>
          <input
            id={`${idPrefix}-invite-code`}
            type="text"
            className="text-input auth-input"
            placeholder="SYNC-ABCD-1234"
            autoCorrect="off"
            autoCapitalize="characters"
            spellCheck={false}
            value={inviteInput}
            disabled={isBusy}
            onChange={(e) => {
              setInviteDraft(e.target.value);
              if (roomError) onClearError();
            }}
            required
          />
        </div>
        <button type="submit" className="btn btn-secondary btn-full" disabled={isBusy}>
          <KeyRound size={16} aria-hidden="true" />
          <span>{isBusy ? 'Joining...' : 'Join Room'}</span>
        </button>
      </form>
    </div>
  );
}
