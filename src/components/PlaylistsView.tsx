import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  Check,
  Edit3,
  Heart,
  ListPlus,
  Play,
  Plus,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { useState } from 'react';
import type { Playlist, Track } from '../types';
import { formatTime, formatTotalMinutes } from '../utils/format';
import { ArtworkImage } from './ArtworkImage';

interface PlaylistsViewProps {
  playlists: Playlist[];
  allTracks: Track[];
  selectedPlaylistId: string | null;
  currentTrackId: string;
  isPlaying: boolean;
  likedIds: Set<string>;
  isSharedMode: boolean;
  isLoadingPlaylists?: boolean;
  canCreateSharedPlaylist?: boolean;
  onRequireRoom?: () => void;
  onSelectPlaylist: (id: string | null) => void;
  onPlayTrack: (trackId: string) => void;
  onToggleLike: (trackId: string) => void;
  onAddToQueue?: (trackId: string) => void;
  queueLabel?: string;
  onCreatePlaylist: (name: string, description: string) => void;
  onUpdatePlaylist: (playlistId: string, name: string, description: string) => void;
  onDeletePlaylist: (playlistId: string) => void;
  onAddTrackToPlaylist: (playlistId: string, songId: string) => void;
  onRemoveTrackFromPlaylist: (playlistId: string, songId: string) => void;
  onMovePlaylistTrack: (playlistId: string, songId: string, direction: 'up' | 'down') => void;
}

function PlaylistMosaic({ tracks, className = '' }: { tracks: Track[]; className?: string }) {
  const images = tracks.slice(0, 4);
  if (images.length === 0) {
    return (
      <div className={`playlist-mosaic ${className}`}>
        <ArtworkImage src={null} alt="" className="playlist-mosaic-fallback" />
      </div>
    );
  }
  const fillItems = [...images];
  while (fillItems.length < 4) {
    fillItems.push(images[fillItems.length % images.length]);
  }

  return (
    <div className={`playlist-mosaic ${className}`}>
      {fillItems.map((t, i) => (
        <ArtworkImage key={`${t.id}-${i}`} src={t.artwork} alt="" loading="lazy" />
      ))}
    </div>
  );
}

export function PlaylistsView({
  playlists,
  allTracks,
  selectedPlaylistId,
  currentTrackId,
  isPlaying,
  likedIds,
  isSharedMode,
  isLoadingPlaylists = false,
  canCreateSharedPlaylist = true,
  onRequireRoom,
  onSelectPlaylist,
  onPlayTrack,
  onToggleLike,
  onAddToQueue,
  queueLabel = 'queue',
  onCreatePlaylist,
  onUpdatePlaylist,
  onDeletePlaylist,
  onAddTrackToPlaylist,
  onRemoveTrackFromPlaylist,
  onMovePlaylistTrack,
}: PlaylistsViewProps) {
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [newName, setNewName] = useState('');
  const [newDesc, setNewDesc] = useState('');

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [editDesc, setEditDesc] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const trackMap = new Map(allTracks.map((t) => [t.id, t]));
  const selected = selectedPlaylistId
    ? playlists.find((p) => p.id === selectedPlaylistId) ?? null
    : null;

  const handleSubmitCreate = (event: React.FormEvent) => {
    event.preventDefault();
    const trimmed = newName.trim();
    if (!trimmed) return;
    onCreatePlaylist(
      trimmed,
      newDesc.trim() || (isSharedMode ? 'Shared playlist for your room.' : 'Custom playlist for your SyncPlay session.'),
    );
    setNewName('');
    setNewDesc('');
    setShowCreateForm(false);
  };

  const handleStartEdit = (playlist: Playlist) => {
    setEditingId(playlist.id);
    setEditName(playlist.name);
    setEditDesc(playlist.description);
    setConfirmDeleteId(null);
  };

  const handleSaveEdit = (event: React.FormEvent, playlistId: string) => {
    event.preventDefault();
    const trimmed = editName.trim();
    if (!trimmed) return;
    onUpdatePlaylist(playlistId, trimmed, editDesc.trim());
    setEditingId(null);
  };

  if (selected) {
    const playlistTracks = selected.trackIds
      .map((id) => trackMap.get(id))
      .filter((t): t is Track => Boolean(t));
    const includedIds = new Set(selected.trackIds);
    const addableTracks = allTracks.filter((t) => !includedIds.has(t.id));
    const isEditing = editingId === selected.id;
    const isConfirmingDelete = confirmDeleteId === selected.id;

    return (
      <section style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-5)' }}>
        <div className="playlist-top-nav">
          <button type="button" className="btn btn-ghost" onClick={() => onSelectPlaylist(null)}>
            <ArrowLeft size={16} aria-hidden="true" />
            <span>All Playlists</span>
          </button>

          <div className="playlist-detail-tools">
            {!isEditing && (
              <button
                type="button"
                className="btn btn-secondary btn-compact"
                onClick={() => handleStartEdit(selected)}
              >
                <Edit3 size={14} aria-hidden="true" />
                <span>Edit</span>
              </button>
            )}
            {isConfirmingDelete ? (
              <>
                <button
                  type="button"
                  className="btn btn-danger btn-compact"
                  onClick={() => {
                    onDeletePlaylist(selected.id);
                    setConfirmDeleteId(null);
                  }}
                >
                  <span>Confirm Delete</span>
                </button>
                <button
                  type="button"
                  className="btn btn-ghost btn-compact"
                  onClick={() => setConfirmDeleteId(null)}
                >
                  <span>Cancel</span>
                </button>
              </>
            ) : (
              <button
                type="button"
                className="btn btn-ghost btn-compact"
                aria-label={`Delete playlist ${selected.name}`}
                onClick={() => setConfirmDeleteId(selected.id)}
              >
                <Trash2 size={14} aria-hidden="true" />
                <span>Delete</span>
              </button>
            )}
          </div>
        </div>

        <div className="playlist-detail-header">
          <PlaylistMosaic tracks={playlistTracks} className="playlist-detail-mosaic" />
          <div className="hero-body">
            <div className="eyebrow-row">
              <span className="pill-badge is-purple">
                {selected.isShared || isSharedMode ? (
                  <>
                    <Users size={12} aria-hidden="true" />
                    <span>Shared Playlist</span>
                  </>
                ) : (
                  'Playlist'
                )}
              </span>
              <span className="pill-badge">Created by {selected.curator}</span>
            </div>

            {isEditing ? (
              <form
                onSubmit={(e) => handleSaveEdit(e, selected.id)}
                style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-2)' }}
              >
                <label htmlFor="edit-playlist-name" className="visually-hidden">
                  Playlist name
                </label>
                <input
                  id="edit-playlist-name"
                  type="text"
                  className="text-input auth-input"
                  value={editName}
                  maxLength={80}
                  onChange={(e) => setEditName(e.target.value)}
                  required
                />
                <label htmlFor="edit-playlist-desc" className="visually-hidden">
                  Playlist description
                </label>
                <input
                  id="edit-playlist-desc"
                  type="text"
                  className="text-input auth-input"
                  placeholder="Short description..."
                  value={editDesc}
                  maxLength={300}
                  onChange={(e) => setEditDesc(e.target.value)}
                />
                <div style={{ display: 'flex', gap: 'var(--space-2)' }}>
                  <button type="submit" className="btn btn-primary btn-compact">
                    <Check size={14} aria-hidden="true" />
                    <span>Save</span>
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost btn-compact"
                    onClick={() => setEditingId(null)}
                  >
                    <X size={14} aria-hidden="true" />
                    <span>Cancel</span>
                  </button>
                </div>
              </form>
            ) : (
              <>
                <h1 className="hero-title" id="main-heading" tabIndex={-1}>
                  {selected.name}
                </h1>
                <p className="hero-subtitle">
                  {selected.description || 'Both room members can add, remove, and reorder songs.'}
                </p>
              </>
            )}

            <div className="hero-actions">
              {playlistTracks.length > 0 && (
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => onPlayTrack(playlistTracks[0].id)}
                >
                  <Play size={16} fill="currentColor" aria-hidden="true" />
                  <span>Play All</span>
                </button>
              )}
              <span className="section-meta">
                {playlistTracks.length} {playlistTracks.length === 1 ? 'song' : 'songs'} ·{' '}
                {formatTotalMinutes(playlistTracks)}
              </span>
            </div>
          </div>
        </div>

        <section aria-label="Playlist songs" style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-3)' }}>
          <h2 className="section-title">Songs in Playlist</h2>
          {playlistTracks.length === 0 ? (
            <div className="empty-state">
              <p>This playlist has no songs yet. Add tracks from your room library below.</p>
            </div>
          ) : (
            <ol className="playlist-edit-list">
              {playlistTracks.map((track, idx) => {
                const isCurrent = track.id === currentTrackId;
                const isLiked = likedIds.has(track.id);
                return (
                  <li
                    key={track.id}
                    className={`playlist-edit-row${isCurrent ? ' is-active' : ''}`}
                  >
                    <span className="queue-order-num tabular-nums" aria-hidden="true">
                      {idx + 1}
                    </span>
                    <button
                      type="button"
                      className="queue-row-main"
                      onClick={() => onPlayTrack(track.id)}
                      aria-label={`Play ${track.title} by ${track.artist}`}
                    >
                      <ArtworkImage src={track.artwork} alt="" className="queue-thumb" />
                      <span className="queue-text">
                        <span
                          className="queue-title"
                          style={isCurrent ? { color: 'var(--accent-bright)' } : undefined}
                        >
                          {track.title}
                        </span>
                        <span className="queue-artist">
                          {track.artist} · {formatTime(track.duration)}
                        </span>
                      </span>
                      {isCurrent && isPlaying && (
                        <span className="eq-bars is-playing" aria-hidden="true">
                          <span />
                          <span />
                          <span />
                        </span>
                      )}
                    </button>

                    <div className="queue-row-actions">
                      {onAddToQueue && (
                        <button
                          type="button"
                          className="btn-icon queue-action-btn"
                          aria-label={`Add ${track.title} to ${queueLabel}`}
                          onClick={() => onAddToQueue(track.id)}
                        >
                          <ListPlus size={14} aria-hidden="true" />
                        </button>
                      )}
                      <button
                        type="button"
                        className="btn-icon queue-action-btn"
                        aria-label={`${isLiked ? 'Remove' : 'Add'} ${track.title} ${isLiked ? 'from' : 'to'} favorites`}
                        aria-pressed={isLiked}
                        onClick={() => onToggleLike(track.id)}
                      >
                        <Heart size={14} fill={isLiked ? 'currentColor' : 'none'} aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        className="btn-icon queue-action-btn"
                        aria-label={`Move ${track.title} up`}
                        disabled={idx === 0}
                        onClick={() => onMovePlaylistTrack(selected.id, track.id, 'up')}
                      >
                        <ArrowUp size={14} aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        className="btn-icon queue-action-btn"
                        aria-label={`Move ${track.title} down`}
                        disabled={idx === playlistTracks.length - 1}
                        onClick={() => onMovePlaylistTrack(selected.id, track.id, 'down')}
                      >
                        <ArrowDown size={14} aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        className="btn-icon queue-action-btn"
                        aria-label={`Remove ${track.title} from ${selected.name}`}
                        onClick={() => onRemoveTrackFromPlaylist(selected.id, track.id)}
                      >
                        <Trash2 size={14} aria-hidden="true" />
                      </button>
                    </div>
                  </li>
                );
              })}
            </ol>
          )}
        </section>

        {addableTracks.length > 0 && (
          <section aria-label="Add songs to playlist" style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-3)' }}>
            <h2 className="section-title">Add Songs</h2>
            <ul className="queue-add-list">
              {addableTracks.map((track) => (
                <li key={track.id} className="queue-add-row">
                  <ArtworkImage src={track.artwork} alt="" className="queue-thumb" />
                  <div className="queue-text">
                    <span className="queue-title">{track.title}</span>
                    <span className="queue-artist">
                      {track.artist} · {formatTime(track.duration)}
                    </span>
                  </div>
                  <button
                    type="button"
                    className="btn btn-secondary btn-compact"
                    aria-label={`Add ${track.title} to ${selected.name}`}
                    onClick={() => onAddTrackToPlaylist(selected.id, track.id)}
                  >
                    <Plus size={13} aria-hidden="true" />
                    <span>Add</span>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}
      </section>
    );
  }

  return (
    <section style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-5)' }}>
      <div className="section-header">
        <div>
          <h1
            className="hero-title"
            id="main-heading"
            tabIndex={-1}
            style={{ fontSize: 'clamp(1.5rem, 1.2rem + 1vw, 2rem)' }}
          >
            {isSharedMode ? 'Shared Playlists' : 'Playlists'}
          </h1>
          <p className="section-meta">
            {isSharedMode
              ? 'Collaborative playlists synced live — both room members can create and edit.'
              : 'Curated mixes for solo listening or late-night duo sessions.'}
          </p>
        </div>
        {canCreateSharedPlaylist ? (
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => setShowCreateForm((prev) => !prev)}
            aria-expanded={showCreateForm}
          >
            <Plus size={16} aria-hidden="true" />
            <span>{isSharedMode ? 'New Shared Playlist' : 'New Playlist'}</span>
          </button>
        ) : (
          onRequireRoom && (
            <button type="button" className="btn btn-primary" onClick={onRequireRoom}>
              <Users size={16} aria-hidden="true" />
              <span>Join a Room</span>
            </button>
          )
        )}
      </div>

      {showCreateForm && (
        <form onSubmit={handleSubmitCreate} className="onboarding-card">
          <h2 className="room-panel-title">
            {isSharedMode ? 'Create Shared Playlist' : 'Create Local Playlist'}
          </h2>
          <div className="field-group">
            <label htmlFor="playlist-name-input" className="field-label">
              Playlist name
            </label>
            <input
              id="playlist-name-input"
              type="text"
              className="text-input auth-input"
              placeholder="e.g. Sunday Rain"
              maxLength={80}
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              required
            />
          </div>
          <div className="field-group">
            <label htmlFor="playlist-desc-input" className="field-label">
              Description (optional)
            </label>
            <input
              id="playlist-desc-input"
              type="text"
              className="text-input auth-input"
              placeholder="Short note about the vibe..."
              maxLength={300}
              value={newDesc}
              onChange={(e) => setNewDesc(e.target.value)}
            />
          </div>
          <div style={{ display: 'flex', gap: 'var(--space-2)', justifyContent: 'flex-end' }}>
            <button
              type="button"
              className="btn btn-ghost"
              onClick={() => setShowCreateForm(false)}
            >
              Cancel
            </button>
            <button type="submit" className="btn btn-primary">
              Create Playlist
            </button>
          </div>
        </form>
      )}

      {isLoadingPlaylists && playlists.length === 0 ? (
        <div className="upload-progress-box" role="status">
          <span className="section-meta" style={{ fontSize: '0.8125rem' }}>
            Loading playlists...
          </span>
          <progress className="sync-progress" aria-label="Loading playlists" />
        </div>
      ) : playlists.length === 0 ? (
        <div className="empty-state">
          <p>
            {isSharedMode && !canCreateSharedPlaylist
              ? 'Sign in and join or create a private room to collaborate on shared playlists.'
              : isSharedMode
                ? 'No shared playlists yet. Create your first playlist to organize songs together.'
                : 'No playlists yet. Create a playlist to group your favorite tracks.'}
          </p>
          {canCreateSharedPlaylist ? (
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => setShowCreateForm(true)}
            >
              <Plus size={16} aria-hidden="true" />
              <span>{isSharedMode ? 'Create Shared Playlist' : 'Create Playlist'}</span>
            </button>
          ) : (
            onRequireRoom && (
              <button type="button" className="btn btn-primary" onClick={onRequireRoom}>
                <Users size={16} aria-hidden="true" />
                <span>Open Shared Room</span>
              </button>
            )
          )}
        </div>
      ) : (
        <div className="playlists-grid">
          {playlists.map((playlist) => {
            const playlistTracks = playlist.trackIds
              .map((id) => trackMap.get(id))
              .filter((t): t is Track => Boolean(t));

            return (
              <article key={playlist.id} className="playlist-card">
                <button
                  type="button"
                  onClick={() => onSelectPlaylist(playlist.id)}
                  aria-label={`Open playlist ${playlist.name}`}
                  style={{ padding: 0, border: 0, background: 'transparent', textAlign: 'start' }}
                >
                  <PlaylistMosaic tracks={playlistTracks} />
                </button>

                <div className="playlist-card-body">
                  <button
                    type="button"
                    onClick={() => onSelectPlaylist(playlist.id)}
                    style={{
                      padding: 0,
                      border: 0,
                      background: 'transparent',
                      textAlign: 'start',
                    }}
                  >
                    <h2 className="playlist-card-title">{playlist.name}</h2>
                  </button>
                  <p className="playlist-card-desc">
                    {playlist.description || 'Shared room playlist'}
                  </p>
                </div>

                <div className="playlist-card-footer">
                  <span className="playlist-meta">
                    {playlistTracks.length} {playlistTracks.length === 1 ? 'song' : 'songs'} ·{' '}
                    {formatTotalMinutes(playlistTracks)}
                    {playlist.isShared ? ` · ${playlist.curator}` : ''}
                  </span>
                  {playlistTracks.length > 0 && (
                    <button
                      type="button"
                      className="btn-icon"
                      aria-label={`Play ${playlist.name}`}
                      onClick={() => onPlayTrack(playlistTracks[0].id)}
                      style={{
                        background: 'var(--accent)',
                        color: '#ffffff',
                      }}
                    >
                      <Play size={15} fill="currentColor" aria-hidden="true" />
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
