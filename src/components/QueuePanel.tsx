import { useEffect, useRef } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Headphones,
  ListMusic,
  Play,
  Plus,
  Repeat,
  Repeat1,
  Shuffle,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import type { ListeningMode, RepeatMode, Track } from '../types';
import { formatTime } from '../utils/format';
import { ArtworkImage } from './ArtworkImage';

export interface DisplayQueueItem {
  id: string;
  songId: string;
  title: string;
  artist: string;
  artwork: string;
  duration: number;
  addedByName: string;
}

interface QueuePanelProps {
  open: boolean;
  listeningMode: ListeningMode;
  isSyncedRoomQueue: boolean;
  currentTrack: Track | null;
  isPlaying: boolean;
  items: DisplayQueueItem[];
  availableTracks: Track[];
  repeatMode: RepeatMode;
  isShuffled: boolean;
  isBusy?: boolean;
  onClose: () => void;
  onPlayQueueItem: (item: DisplayQueueItem) => void;
  onAddTrack: (trackId: string) => void;
  onRemoveItem: (itemId: string) => void;
  onMoveItem: (itemId: string, direction: 'up' | 'down') => void;
  onClearQueue: () => void;
  onToggleShuffle: () => void;
  onSetRepeatMode: (mode: RepeatMode) => void;
}

export function QueuePanel({
  open,
  listeningMode,
  isSyncedRoomQueue,
  currentTrack,
  isPlaying,
  items,
  availableTracks,
  repeatMode,
  isShuffled,
  isBusy = false,
  onClose,
  onPlayQueueItem,
  onAddTrack,
  onRemoveItem,
  onMoveItem,
  onClearQueue,
  onToggleShuffle,
  onSetRepeatMode,
}: QueuePanelProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  // Safari fallback for closedby="any"
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog || 'closedBy' in HTMLDialogElement.prototype) return;

    const handleClick = (event: MouseEvent) => {
      if (event.target !== dialog) return;
      const rect = dialog.getBoundingClientRect();
      const inside =
        rect.top <= event.clientY &&
        event.clientY <= rect.top + rect.height &&
        rect.left <= event.clientX &&
        event.clientX <= rect.left + rect.width;
      if (!inside) dialog.close();
    };
    dialog.addEventListener('click', handleClick);
    return () => dialog.removeEventListener('click', handleClick);
  }, []);

  const isShared = listeningMode === 'together' && isSyncedRoomQueue;

  return (
    <dialog
      ref={dialogRef}
      id="queue-panel-dialog"
      className="queue-drawer-dialog"
      aria-labelledby="queue-panel-title"
      closedby="any"
      onClose={onClose}
    >
      <div className="queue-panel-inner">
        <div className="queue-panel-header">
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <ListMusic size={18} style={{ color: 'var(--accent-bright)' }} aria-hidden="true" />
              <h2 id="queue-panel-title" className="modal-title" style={{ fontSize: '1.125rem' }}>
                {isShared ? 'Shared Queue' : 'Solo Queue'}
              </h2>
              <span className="nav-badge tabular-nums">{items.length}</span>
            </div>
            <p className="section-meta" style={{ fontSize: '0.78rem', marginBlockStart: '0.2rem' }}>
              {isShared ? (
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.3rem' }}>
                  <Users size={12} aria-hidden="true" /> Synced live with your room
                </span>
              ) : (
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.3rem' }}>
                  <Headphones size={12} aria-hidden="true" /> Local only — separate from shared queue
                </span>
              )}
            </p>
          </div>
          <button
            type="button"
            className="btn-icon"
            aria-label="Close queue panel"
            onClick={onClose}
            autoFocus
          >
            <X size={20} aria-hidden="true" />
          </button>
        </div>

        {/* Playback order modes: Shuffle, Repeat Queue, Repeat Song */}
        <div className="queue-modes-bar" role="group" aria-label="Queue playback modes">
          <button
            type="button"
            className={`queue-mode-chip${isShuffled ? ' is-active' : ''}`}
            aria-pressed={isShuffled}
            onClick={onToggleShuffle}
          >
            <Shuffle size={14} aria-hidden="true" />
            <span>Shuffle</span>
          </button>

          <button
            type="button"
            className={`queue-mode-chip${repeatMode === 'all' ? ' is-active' : ''}`}
            aria-pressed={repeatMode === 'all'}
            onClick={() => onSetRepeatMode(repeatMode === 'all' ? 'off' : 'all')}
          >
            <Repeat size={14} aria-hidden="true" />
            <span>Repeat Queue</span>
          </button>

          <button
            type="button"
            className={`queue-mode-chip${repeatMode === 'one' ? ' is-active' : ''}`}
            aria-pressed={repeatMode === 'one'}
            onClick={() => onSetRepeatMode(repeatMode === 'one' ? 'off' : 'one')}
          >
            <Repeat1 size={14} aria-hidden="true" />
            <span>Repeat Song</span>
          </button>
        </div>

        <div className="queue-panel-scroll">
          {currentTrack && (
            <section aria-label="Now playing">
              <h3 className="sidebar-section-label" style={{ paddingInline: 0 }}>
                Now Playing
              </h3>
              <div className="queue-now-playing">
                <ArtworkImage src={currentTrack.artwork} alt="" className="queue-thumb" />
                <div className="queue-text">
                  <span className="queue-title" style={{ color: 'var(--accent-bright)' }}>
                    {currentTrack.title}
                  </span>
                  <span className="queue-artist">{currentTrack.artist}</span>
                </div>
                {isPlaying && (
                  <span className="eq-bars is-playing" aria-hidden="true">
                    <span />
                    <span />
                    <span />
                  </span>
                )}
              </div>
            </section>
          )}

          <section aria-label="Upcoming songs">
            <div className="queue-section-head">
              <h3 className="sidebar-section-label" style={{ paddingInline: 0, margin: 0 }}>
                Next Up ({items.length})
              </h3>
              {items.length > 0 && (
                <button
                  type="button"
                  className="btn btn-ghost btn-compact"
                  disabled={isBusy}
                  onClick={onClearQueue}
                >
                  Clear
                </button>
              )}
            </div>

            {items.length === 0 ? (
              <div className="queue-empty-box">
                <p>
                  {isShared
                    ? 'The shared queue is empty. Add songs below so both listeners advance automatically.'
                    : 'Your solo queue is empty. Add songs below to build your personal order.'}
                </p>
              </div>
            ) : (
              <ol className="queue-order-list">
                {items.map((item, idx) => (
                  <li key={item.id} className="queue-order-row">
                    <span className="queue-order-num tabular-nums" aria-hidden="true">
                      {idx + 1}
                    </span>
                    <button
                      type="button"
                      className="queue-row-main"
                      aria-label={`Play ${item.title} now`}
                      onClick={() => onPlayQueueItem(item)}
                    >
                      <ArtworkImage src={item.artwork} alt="" className="queue-thumb" />
                      <span className="queue-text">
                        <span className="queue-title">{item.title}</span>
                        <span className="queue-artist">
                          {item.artist} · {formatTime(item.duration)}
                        </span>
                        <span className="queue-added-by">Added by {item.addedByName}</span>
                      </span>
                      <Play size={14} className="queue-hover-play" aria-hidden="true" />
                    </button>

                    <div className="queue-row-actions">
                      <button
                        type="button"
                        className="btn-icon queue-action-btn"
                        aria-label={`Move ${item.title} up`}
                        disabled={idx === 0 || isBusy}
                        onClick={() => onMoveItem(item.id, 'up')}
                      >
                        <ArrowUp size={14} aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        className="btn-icon queue-action-btn"
                        aria-label={`Move ${item.title} down`}
                        disabled={idx === items.length - 1 || isBusy}
                        onClick={() => onMoveItem(item.id, 'down')}
                      >
                        <ArrowDown size={14} aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        className="btn-icon queue-action-btn"
                        aria-label={`Remove ${item.title} from queue`}
                        disabled={isBusy}
                        onClick={() => onRemoveItem(item.id)}
                      >
                        <Trash2 size={14} aria-hidden="true" />
                      </button>
                    </div>
                  </li>
                ))}
              </ol>
            )}
          </section>

          {availableTracks.length > 0 && (
            <section aria-label="Add songs to queue">
              <h3 className="sidebar-section-label" style={{ paddingInline: 0 }}>
                Add to {isShared ? 'Shared Queue' : 'Solo Queue'}
              </h3>
              <ul className="queue-add-list">
                {availableTracks.map((track) => (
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
                      aria-label={`Add ${track.title} to ${isShared ? 'shared' : 'solo'} queue`}
                      disabled={isBusy}
                      onClick={() => onAddTrack(track.id)}
                    >
                      <Plus size={13} aria-hidden="true" />
                      <span>Queue</span>
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      </div>
    </dialog>
  );
}
