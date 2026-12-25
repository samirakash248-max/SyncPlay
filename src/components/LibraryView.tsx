import {
  AlertCircle,
  ArrowUpDown,
  Clock3,
  Cloud,
  Headphones,
  Heart,
  Lock,
  Pause,
  Play,
  RefreshCw,
  Search,
  Upload,
  Users,
  X,
} from 'lucide-react';
import { isSupabaseConfigured, shouldShowSampleData } from '../lib/supabase';
import type { LibraryFilter, LibrarySortOption, ListeningMode, Track } from '../types';
import { formatTotalMinutes } from '../utils/format';
import { ArtworkImage } from './ArtworkImage';
import { TrackList } from './TrackList';

interface LibraryViewProps {
  allTracks: Track[];
  filteredTracks: Track[];
  recentlyPlayedTracks: Track[];
  currentTrack: Track | null;
  errorTrackId?: string | null;
  isPlaying: boolean;
  listeningMode: ListeningMode;
  partnerConnected: boolean;
  occupiedSeats: number;
  roomName: string | null;
  searchQuery: string;
  activeFilter: LibraryFilter;
  sortBy: LibrarySortOption;
  likedIds: Set<string>;
  isLoadingSongs: boolean;
  loadError: string | null;
  onRefreshSongs: () => void;
  onSearchChange: (q: string) => void;
  onFilterChange: (filter: LibraryFilter) => void;
  onSortChange: (sort: LibrarySortOption) => void;
  onPlayTrack: (trackId: string) => void;
  onTogglePlayPause: () => void;
  onToggleLike: (trackId: string) => void;
  onAddToQueue?: (trackId: string) => void;
  queueLabel?: string;
  onRequestDelete: (track: Track) => void;
  onOpenUpload: () => void;
  onSwitchToRoom: () => void;
}

const FILTERS: { id: LibraryFilter; label: string }[] = [
  { id: 'all', label: 'All Songs' },
  { id: 'uploaded', label: 'Uploaded' },
  { id: 'liked', label: 'Favorites' },
  { id: 'recent', label: 'Recently Played' },
  { id: 'night-drive', label: 'Night Drive' },
  { id: 'chill', label: 'Chill' },
  { id: 'indie', label: 'Indie' },
];

export function LibraryView({
  allTracks,
  filteredTracks,
  recentlyPlayedTracks,
  currentTrack,
  errorTrackId,
  isPlaying,
  listeningMode,
  partnerConnected,
  occupiedSeats,
  roomName,
  searchQuery,
  activeFilter,
  sortBy,
  likedIds,
  isLoadingSongs,
  loadError,
  onRefreshSongs,
  onSearchChange,
  onFilterChange,
  onSortChange,
  onPlayTrack,
  onTogglePlayPause,
  onToggleLike,
  onAddToQueue,
  queueLabel,
  onRequestDelete,
  onOpenUpload,
  onSwitchToRoom,
}: LibraryViewProps) {
  const uploadedCount = allTracks.filter((t) => t.isLocalUpload).length;
  const persistedCount = allTracks.filter((t) => t.source === 'supabase').length;
  const favoritesCount = allTracks.filter((t) => likedIds.has(t.id)).length;
  const showRecentStrip =
    recentlyPlayedTracks.length > 0 && activeFilter === 'all' && !searchQuery.trim();

  return (
    <>
      <div className="mobile-search-bar">
        <Search size={16} className="search-icon" aria-hidden="true" />
        <label htmlFor="mobile-library-search" className="visually-hidden">
          Search songs or artists
        </label>
        <input
          id="mobile-library-search"
          type="search"
          className="search-input"
          placeholder="Search by title or artist..."
          value={searchQuery}
          onChange={(e) => onSearchChange(e.target.value)}
        />
        {searchQuery && (
          <button
            type="button"
            className="search-clear-btn"
            aria-label="Clear search"
            onClick={() => onSearchChange('')}
          >
            <X size={15} aria-hidden="true" />
          </button>
        )}
      </div>

      {currentTrack ? (
        <section
          className={`hero-card${listeningMode === 'together' ? ' is-together' : ''}`}
          aria-label="Now spotlighted track"
        >
          <div className="hero-artwork-wrap">
            <ArtworkImage
              src={currentTrack.artwork}
              alt={`${currentTrack.album} album cover`}
              className="hero-artwork"
              loading="eager"
            />
          </div>

          <div className="hero-body">
            <div className="eyebrow-row">
              <span
                className={`pill-badge${listeningMode === 'together' ? ' is-purple' : ''}`}
              >
                {listeningMode === 'together' ? (
                  <>
                    <Users size={13} aria-hidden="true" />
                    <span>
                      {partnerConnected
                        ? 'Listen Together · 2/2 online'
                        : occupiedSeats >= 2
                          ? 'Listen Together · Partner offline'
                          : 'Listen Together · Waiting for partner'}
                    </span>
                  </>
                ) : (
                  <>
                    <Headphones size={13} aria-hidden="true" />
                    <span>Listen Solo · Private session</span>
                  </>
                )}
              </span>
              <span className="pill-badge">
                {allTracks.length} tracks · {formatTotalMinutes(allTracks)}
              </span>
              {isSupabaseConfigured && (
                <span className="pill-badge is-live">
                  <Cloud size={12} aria-hidden="true" />
                  <span>{persistedCount} stored</span>
                </span>
              )}
              {roomName && (
                <span className="pill-badge is-purple">{roomName}</span>
              )}
            </div>

            <h1 className="hero-title" id="main-heading" tabIndex={-1}>
              {currentTrack.title}
            </h1>

            <p className="hero-subtitle">
              {currentTrack.artist} · {currentTrack.album} ({currentTrack.year}) —{' '}
              {currentTrack.source === 'supabase'
                ? `Uploaded by ${currentTrack.uploader || 'SyncPlay member'} to private storage.`
                : listeningMode === 'together'
                  ? 'Queued for both seats in your shared room preview.'
                  : 'Playing locally in your personal library.'}
            </p>

            <div className="hero-actions">
              <button type="button" className="btn btn-primary" onClick={onTogglePlayPause}>
                {isPlaying ? (
                  <>
                    <Pause size={16} fill="currentColor" aria-hidden="true" />
                    <span>{listeningMode === 'together' ? 'Pause Together' : 'Pause'}</span>
                  </>
                ) : (
                  <>
                    <Play size={16} fill="currentColor" aria-hidden="true" />
                    <span>{listeningMode === 'together' ? 'Play Together' : 'Play Track'}</span>
                  </>
                )}
              </button>

              <button type="button" className="btn btn-secondary" onClick={onOpenUpload}>
                <Upload size={16} aria-hidden="true" />
                <span>Upload MP3</span>
              </button>

              {listeningMode === 'together' && (
                <button type="button" className="btn btn-ghost" onClick={onSwitchToRoom}>
                  <Users size={16} aria-hidden="true" />
                  <span>Open Room</span>
                </button>
              )}
            </div>
          </div>
        </section>
      ) : (
        <section className="hero-card" aria-label="Empty music library">
          <div className="hero-body" style={{ gridColumn: '1 / -1' }}>
            {isSupabaseConfigured && (
              <div className="eyebrow-row">
                <span className="pill-badge is-live">
                  <Cloud size={12} aria-hidden="true" />
                  <span>{persistedCount} stored</span>
                </span>
                {roomName && <span className="pill-badge is-purple">{roomName}</span>}
              </div>
            )}
            <h1 className="hero-title" id="main-heading" tabIndex={-1}>
              Your SyncPlay Library
            </h1>
            <p className="hero-subtitle">
              Upload your first MP3 file to store it privately in Supabase Storage and share it with
              your listening room.
            </p>
            <div className="hero-actions">
              <button type="button" className="btn btn-primary" onClick={onOpenUpload}>
                <Upload size={16} aria-hidden="true" />
                <span>Upload First MP3</span>
              </button>
            </div>
          </div>
        </section>
      )}

      {showRecentStrip && (
        <section className="recent-strip-section" aria-label="Recently played songs">
          <div className="recent-strip-head">
            <h2 className="section-title" style={{ display: 'inline-flex', alignItems: 'center', gap: '0.45rem' }}>
              <Clock3 size={17} aria-hidden="true" />
              <span>Recently Played</span>
            </h2>
            <button
              type="button"
              className="btn btn-ghost btn-compact"
              onClick={() => onFilterChange('recent')}
            >
              See all
            </button>
          </div>
          <div className="recent-strip-row">
            {recentlyPlayedTracks.slice(0, 6).map((track) => (
              <button
                key={track.id}
                type="button"
                className={`recent-chip-card${currentTrack?.id === track.id ? ' is-active' : ''}`}
                onClick={() => onPlayTrack(track.id)}
              >
                <ArtworkImage src={track.artwork} alt="" className="recent-chip-art" />
                <span className="recent-chip-text">
                  <span className="recent-chip-title">{track.title}</span>
                  <span className="recent-chip-artist">{track.artist}</span>
                </span>
              </button>
            ))}
          </div>
        </section>
      )}

      <section style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-4)' }}>
        <div className="section-header">
          <div>
            <h2 className="section-title">
              {activeFilter === 'liked' ? (
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.45rem' }}>
                  <Heart size={18} aria-hidden="true" />
                  <span>Personal Favorites</span>
                  <span className="pill-badge" style={{ fontSize: '0.72rem' }}>
                    <Lock size={11} aria-hidden="true" /> Private
                  </span>
                </span>
              ) : activeFilter === 'recent' ? (
                'Recently Played'
              ) : (
                'Library'
              )}
            </h2>
            <p className="section-meta">
              Showing {filteredTracks.length} of {allTracks.length}{' '}
              {allTracks.length === 1 ? 'song' : 'songs'}
              {activeFilter === 'liked'
                ? ' · Visible only to your account'
                : isSupabaseConfigured
                  ? ` · ${persistedCount} saved in Supabase`
                  : ' · Connect Supabase in .env.local for permanent uploads'}
              {shouldShowSampleData && activeFilter !== 'liked' && ' · Sample tracks shown for dev'}
            </p>
          </div>

          <div className="library-toolbar-actions">
            <label htmlFor="library-sort-select" className="visually-hidden">
              Sort songs
            </label>
            <div className="sort-select-wrap">
              <ArrowUpDown size={14} className="sort-select-icon" aria-hidden="true" />
              <select
                id="library-sort-select"
                className="sort-select"
                value={sortBy}
                onChange={(e) => onSortChange(e.target.value as LibrarySortOption)}
              >
                <option value="newest">Newest uploaded</option>
                <option value="oldest">Oldest uploaded</option>
                <option value="title-asc">Title (A–Z)</option>
                <option value="title-desc">Title (Z–A)</option>
                <option value="artist-asc">Artist (A–Z)</option>
                <option value="artist-desc">Artist (Z–A)</option>
              </select>
            </div>

            {isSupabaseConfigured && (
              <button
                type="button"
                className="btn btn-secondary"
                onClick={onRefreshSongs}
                disabled={isLoadingSongs}
                style={{ minBlockSize: '2.25rem', padding: '0.35rem 0.85rem', fontSize: '0.8125rem' }}
              >
                <RefreshCw size={14} aria-hidden="true" />
                <span>{isLoadingSongs ? 'Syncing...' : 'Refresh'}</span>
              </button>
            )}
          </div>
        </div>

        {loadError && (
          <div className="status-banner is-error" role="alert">
            <AlertCircle size={16} style={{ flexShrink: 0, marginBlockStart: '2px' }} aria-hidden="true" />
            <div style={{ flex: 1 }}>
              <strong>Could not load songs from Supabase</strong>
              <p>{loadError}</p>
            </div>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={onRefreshSongs}
              style={{ minBlockSize: '2rem', padding: '0.25rem 0.75rem', fontSize: '0.8rem' }}
            >
              Retry
            </button>
          </div>
        )}

        <div className="filter-row" role="group" aria-label="Filter songs by mood or source">
          {FILTERS.filter((filter) => {
            if (filter.id === 'night-drive' || filter.id === 'chill' || filter.id === 'indie') {
              return shouldShowSampleData || allTracks.some((t) => t.mood === filter.id);
            }
            return true;
          }).map((filter) => {
            const label =
              filter.id === 'uploaded' && uploadedCount > 0
                ? `${filter.label} (${uploadedCount})`
                : filter.id === 'liked' && favoritesCount > 0
                  ? `${filter.label} (${favoritesCount})`
                  : filter.id === 'recent' && recentlyPlayedTracks.length > 0
                    ? `${filter.label} (${recentlyPlayedTracks.length})`
                    : filter.label;
            return (
              <button
                key={filter.id}
                type="button"
                className="filter-pill"
                aria-pressed={activeFilter === filter.id}
                onClick={() => onFilterChange(filter.id)}
              >
                {label}
              </button>
            );
          })}
        </div>

        {isLoadingSongs && uploadedCount === 0 && (
          <div className="upload-progress-box" role="status">
            <span className="section-meta" style={{ fontSize: '0.8125rem' }}>
              Loading uploaded songs from Supabase...
            </span>
            <progress className="sync-progress" aria-label="Loading songs from Supabase" />
          </div>
        )}

        <TrackList
          tracks={filteredTracks}
          currentTrackId={currentTrack?.id ?? null}
          errorTrackId={errorTrackId}
          isPlaying={isPlaying}
          likedIds={likedIds}
          queueLabel={queueLabel}
          onPlayTrack={onPlayTrack}
          onToggleLike={onToggleLike}
          onAddToQueue={onAddToQueue}
          onRequestDelete={onRequestDelete}
          emptyMessage={
            searchQuery.trim()
              ? `No songs found for "${searchQuery.trim()}". Try searching another title or artist.`
              : activeFilter === 'uploaded'
                ? isSupabaseConfigured
                  ? 'No MP3 files uploaded yet. Upload your first MP3 to store it permanently.'
                  : 'No MP3 files uploaded yet. Configure Supabase in .env.local or preview locally in dev mode.'
                : activeFilter === 'liked'
                  ? 'No personal favorites yet. Tap the heart icon next to any song — favorites stay private to you.'
                  : activeFilter === 'recent'
                    ? 'You have not played any songs yet. Play a song to see your listening history here.'
                    : 'Your library is empty. Upload an MP3 to get started.'
          }
          emptyActionLabel={
            searchQuery.trim()
              ? 'Clear Search'
              : activeFilter === 'liked' || activeFilter === 'recent'
                ? 'Browse All Songs'
                : undefined
          }
          onEmptyAction={
            searchQuery.trim()
              ? () => onSearchChange('')
              : activeFilter === 'liked' || activeFilter === 'recent'
                ? () => onFilterChange('all')
                : undefined
          }
          onOpenUpload={
            !searchQuery.trim() && (activeFilter === 'uploaded' || allTracks.length === 0)
              ? onOpenUpload
              : undefined
          }
        />
      </section>
    </>
  );
}
