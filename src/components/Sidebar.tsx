import { Library, ListMusic, LogIn, LogOut, Upload, Users } from 'lucide-react';
import { isSupabaseConfigured } from '../lib/supabase';
import type { AuthProfile, ListeningMode, NavView, Playlist } from '../types';
import { SyncPlayLogo } from './Logo';

interface SidebarContentProps {
  activeView: NavView;
  selectedPlaylistId: string | null;
  playlists: Playlist[];
  listeningMode: ListeningMode;
  occupiedSeats: number;
  roomCode: string | null;
  profile: AuthProfile | null;
  onNavigate: (view: NavView) => void;
  onSelectPlaylist: (playlistId: string) => void;
  onOpenUpload: () => void;
  onOpenAuth: (mode: 'signin' | 'signup') => void;
  onSignOut: () => void;
  showBrand?: boolean;
}

export function SidebarContent({
  activeView,
  selectedPlaylistId,
  playlists,
  listeningMode,
  occupiedSeats,
  roomCode,
  profile,
  onNavigate,
  onSelectPlaylist,
  onOpenUpload,
  onOpenAuth,
  onSignOut,
  showBrand = true,
}: SidebarContentProps) {
  return (
    <div className="sidebar-inner">
      {showBrand && (
        <div className="brand">
          <div className="brand-mark">
            <SyncPlayLogo size={22} />
          </div>
          <div className="brand-text">
            <span className="brand-name">SyncPlay</span>
            <span className="brand-tagline">Two seats, one track</span>
          </div>
        </div>
      )}

      <nav aria-label="Primary">
        <p className="sidebar-section-label">Menu</p>
        <ul className="nav-list">
          <li>
            <button
              type="button"
              className="nav-item"
              aria-current={activeView === 'library' ? 'page' : undefined}
              onClick={() => onNavigate('library')}
            >
              <Library size={18} aria-hidden="true" />
              <span>Library</span>
            </button>
          </li>
          <li>
            <button
              type="button"
              className="nav-item"
              aria-current={activeView === 'playlists' ? 'page' : undefined}
              onClick={() => onNavigate('playlists')}
            >
              <ListMusic size={18} aria-hidden="true" />
              <span>Playlists</span>
              <span className="nav-badge">{playlists.length}</span>
            </button>
          </li>
          <li>
            <button
              type="button"
              className="nav-item"
              aria-current={activeView === 'room' ? 'page' : undefined}
              onClick={() => onNavigate('room')}
            >
              <Users size={18} aria-hidden="true" />
              <span>Shared Room</span>
              <span className={`nav-badge${occupiedSeats === 2 ? ' is-live' : ''}`}>
                {occupiedSeats}/2
              </span>
            </button>
          </li>
        </ul>
      </nav>

      {playlists.length > 0 && (
        <div>
          <p className="sidebar-section-label">
            {isSupabaseConfigured ? 'Shared Playlists' : 'Playlists'}
          </p>
          <ul className="sidebar-playlists">
            {playlists.map((playlist) => {
              const isSelected = activeView === 'playlists' && selectedPlaylistId === playlist.id;
              return (
                <li key={playlist.id}>
                  <button
                    type="button"
                    className={`sidebar-playlist-btn${isSelected ? ' is-active' : ''}`}
                    onClick={() => onSelectPlaylist(playlist.id)}
                  >
                    <span
                      className="sidebar-playlist-dot"
                      style={{ backgroundColor: playlist.accentTint }}
                      aria-hidden="true"
                    />
                    <span className="sidebar-playlist-name">{playlist.name}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      )}

      <div className="sidebar-footer">
        <button type="button" className="btn btn-secondary btn-full" onClick={onOpenUpload}>
          <Upload size={16} aria-hidden="true" />
          <span>Upload MP3</span>
        </button>

        {isSupabaseConfigured && (
          profile ? (
            <div className="account-chip">
              <div className="account-chip-text">
                <span className="account-name">{profile.displayName}</span>
                <span className="account-email">{profile.email}</span>
              </div>
              <button
                type="button"
                className="btn-icon"
                aria-label="Sign out"
                onClick={onSignOut}
              >
                <LogOut size={16} aria-hidden="true" />
              </button>
            </div>
          ) : (
            <button
              type="button"
              className="btn btn-primary btn-full"
              onClick={() => onOpenAuth('signin')}
            >
              <LogIn size={16} aria-hidden="true" />
              <span>Sign In</span>
            </button>
          )
        )}

        <div className={`sidebar-room-pill${listeningMode === 'together' && roomCode ? ' is-together' : ''}`}>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem', flexShrink: 0 }}>
            <span
              className={`status-dot${
                occupiedSeats === 2
                  ? ' is-live'
                  : roomCode
                    ? ' is-purple'
                    : ''
              }`}
              aria-hidden="true"
            />
            <span>{roomCode ? 'Room' : 'No room'}</span>
          </span>
          <span
            className="tabular-nums"
            style={{
              color: 'var(--accent-bright)',
              fontWeight: 600,
              fontSize: '0.6875rem',
              letterSpacing: '0.02em',
              whiteSpace: 'nowrap',
            }}
          >
            {roomCode ?? '—'}
          </span>
        </div>
      </div>
    </div>
  );
}
