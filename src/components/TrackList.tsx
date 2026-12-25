import { AlertCircle, Clock3, Heart, ListPlus, Pause, Play, Trash2, Upload } from 'lucide-react';
import type { Track } from '../types';
import { formatTime, formatUploadDate } from '../utils/format';
import { ArtworkImage } from './ArtworkImage';

interface TrackListProps {
  tracks: Track[];
  currentTrackId: string | null;
  errorTrackId?: string | null;
  isPlaying: boolean;
  likedIds: Set<string>;
  queueLabel?: string;
  onPlayTrack: (trackId: string) => void;
  onToggleLike: (trackId: string) => void;
  onAddToQueue?: (trackId: string) => void;
  onRequestDelete?: (track: Track) => void;
  emptyMessage?: string;
  emptyActionLabel?: string;
  onEmptyAction?: () => void;
  onOpenUpload?: () => void;
}

const MOOD_LABELS: Record<Track['mood'], string> = {
  'night-drive': 'Night Drive',
  chill: 'Chill',
  indie: 'Indie',
  uploaded: 'Uploaded',
};

export function TrackList({
  tracks,
  currentTrackId,
  errorTrackId,
  isPlaying,
  likedIds,
  queueLabel = 'queue',
  onPlayTrack,
  onToggleLike,
  onAddToQueue,
  onRequestDelete,
  emptyMessage = 'No tracks match your search.',
  emptyActionLabel,
  onEmptyAction,
  onOpenUpload,
}: TrackListProps) {
  if (tracks.length === 0) {
    return (
      <div className="empty-state">
        <p>{emptyMessage}</p>
        {emptyActionLabel && onEmptyAction ? (
          <button type="button" className="btn btn-secondary" onClick={onEmptyAction}>
            <span>{emptyActionLabel}</span>
          </button>
        ) : (
          onOpenUpload && (
            <button type="button" className="btn btn-secondary" onClick={onOpenUpload}>
              <Upload size={16} aria-hidden="true" />
              <span>Upload MP3</span>
            </button>
          )
        )}
      </div>
    );
  }

  return (
    <div className="track-table-wrap">
      <div className="track-list-header" aria-hidden="true">
        <span style={{ textAlign: 'center' }}>#</span>
        <span>Title</span>
        <span>Album</span>
        <span>Source</span>
        <span style={{ textAlign: 'center' }}>
          <span className="visually-hidden">Actions</span>
        </span>
        <span style={{ display: 'flex', justifyContent: 'flex-end' }}>
          <Clock3 size={14} />
        </span>
      </div>

      <ol className="track-list" aria-label="Songs">
        {tracks.map((track, idx) => {
          const isCurrent = track.id === currentTrackId;
          const hasError = track.id === errorTrackId;
          const isTrackPlaying = isCurrent && isPlaying;
          const isLiked = likedIds.has(track.id);
          const actionLabel = isTrackPlaying
            ? `Pause ${track.title} by ${track.artist}`
            : `Play ${track.title} by ${track.artist}`;
          const formattedDate = track.isLocalUpload ? formatUploadDate(track.uploadedAt) : '';
          const badgeLabel = hasError
            ? 'Error'
            : track.source === 'supabase'
              ? 'Stored'
              : track.source === 'local'
                ? 'Local'
                : MOOD_LABELS[track.mood];
          const canDelete = track.source === 'supabase' && Boolean(onRequestDelete);

          return (
            <li
              key={track.id}
              className={`track-row${isCurrent ? ' is-active' : ''}${hasError ? ' has-error' : ''}`}
              aria-current={isCurrent ? 'true' : undefined}
            >
              <div className="track-index-cell">
                <button
                  type="button"
                  className="track-play-btn"
                  aria-label={actionLabel}
                  onClick={() => onPlayTrack(track.id)}
                >
                  {hasError ? (
                    <AlertCircle size={15} aria-hidden="true" />
                  ) : isTrackPlaying ? (
                    <span className="eq-bars is-playing" aria-hidden="true">
                      <span />
                      <span />
                      <span />
                    </span>
                  ) : isCurrent ? (
                    <Play size={15} fill="currentColor" aria-hidden="true" />
                  ) : (
                    <span>{idx + 1}</span>
                  )}
                </button>
              </div>

              <div className="track-main-cell">
                <button
                  type="button"
                  className="track-art-btn"
                  aria-label={actionLabel}
                  onClick={() => onPlayTrack(track.id)}
                >
                  <ArtworkImage
                    src={track.artwork}
                    alt={`${track.album} cover art`}
                    className="track-art-img"
                    loading="lazy"
                  />
                  <span className="track-art-overlay" aria-hidden="true">
                    {isTrackPlaying ? (
                      <Pause size={16} fill="currentColor" />
                    ) : (
                      <Play size={16} fill="currentColor" />
                    )}
                  </span>
                </button>

                <div className="track-info">
                  <button
                    type="button"
                    className="track-title-btn"
                    onClick={() => onPlayTrack(track.id)}
                  >
                    {track.title}
                  </button>
                  <span className="track-artist">{track.artist}</span>
                  {track.isLocalUpload && (track.uploader || formattedDate) && (
                    <span className="track-upload-meta">
                      {track.uploader ? `Uploaded by ${track.uploader}` : 'Uploaded'}
                      {formattedDate ? ` · ${formattedDate}` : ''}
                    </span>
                  )}
                </div>
              </div>

              <span className="track-album">{track.album}</span>

              <div className="track-mood-cell">
                <span
                  className={`mood-tag${
                    hasError ? ' is-error' : track.isLocalUpload ? ' is-uploaded' : ''
                  }`}
                >
                  {badgeLabel}
                </span>
              </div>

              <div className="track-like-cell" style={{ display: undefined }}>
                <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.125rem' }}>
                  {onAddToQueue && (
                    <button
                      type="button"
                      className="btn-icon"
                      aria-label={`Add ${track.title} to ${queueLabel}`}
                      onClick={() => onAddToQueue(track.id)}
                    >
                      <ListPlus size={16} aria-hidden="true" />
                    </button>
                  )}
                  <button
                    type="button"
                    className="btn-icon"
                    aria-label={`${isLiked ? 'Remove' : 'Add'} ${track.title} ${isLiked ? 'from' : 'to'} liked songs`}
                    aria-pressed={isLiked}
                    onClick={() => onToggleLike(track.id)}
                  >
                    <Heart
                      size={16}
                      fill={isLiked ? 'currentColor' : 'none'}
                      aria-hidden="true"
                    />
                  </button>
                  {canDelete && (
                    <button
                      type="button"
                      className="btn-icon"
                      aria-label={`Delete ${track.title} from Supabase storage`}
                      onClick={() => onRequestDelete?.(track)}
                    >
                      <Trash2 size={15} aria-hidden="true" />
                    </button>
                  )}
                </div>
              </div>

              <div className="track-trailing">
                {onAddToQueue && (
                  <button
                    type="button"
                    className="btn-icon track-trailing-like"
                    aria-label={`Add ${track.title} to ${queueLabel}`}
                    onClick={() => onAddToQueue(track.id)}
                  >
                    <ListPlus size={16} aria-hidden="true" />
                  </button>
                )}
                <button
                  type="button"
                  className="btn-icon track-trailing-like"
                  aria-label={`${isLiked ? 'Remove' : 'Add'} ${track.title} ${isLiked ? 'from' : 'to'} liked songs`}
                  aria-pressed={isLiked}
                  onClick={() => onToggleLike(track.id)}
                >
                  <Heart
                    size={16}
                    fill={isLiked ? 'currentColor' : 'none'}
                    aria-hidden="true"
                  />
                </button>
                {canDelete && (
                  <button
                    type="button"
                    className="btn-icon track-trailing-like"
                    aria-label={`Delete ${track.title} from Supabase storage`}
                    onClick={() => onRequestDelete?.(track)}
                  >
                    <Trash2 size={15} aria-hidden="true" />
                  </button>
                )}
                <span className="track-duration">{formatTime(track.duration)}</span>
              </div>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
