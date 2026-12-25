import {
  AlertCircle,
  Heart,
  ListMusic,
  Loader2,
  Music,
  Pause,
  Play,
  Repeat,
  Repeat1,
  RotateCcw,
  Shuffle,
  SkipBack,
  SkipForward,
  Users,
  Volume1,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type { PlaybackErrorState } from '../hooks/useSoloAudioPlayer';
import type { ListeningMode, RepeatMode, Track } from '../types';
import { formatSpokenDuration, formatTime } from '../utils/format';
import { ArtworkImage } from './ArtworkImage';

interface BottomPlayerProps {
  track: Track | null;
  isPlaying: boolean;
  isBuffering: boolean;
  currentTime: number;
  duration: number;
  volume: number; // 0..1
  isMuted: boolean;
  isLiked: boolean;
  isShuffled: boolean;
  repeatMode: RepeatMode;
  listeningMode: ListeningMode;
  partnerConnected: boolean;
  occupiedSeats: number;
  playbackError: PlaybackErrorState | null;
  needsJoinListening?: boolean;
  joinListeningLabel?: string | null;
  syncStatusLabel?: string | null;
  queueCount?: number;
  queueOpen?: boolean;
  onToggleQueue?: () => void;
  onJoinListening?: () => void;
  onRetry: () => void;
  onTogglePlayPause: () => void;
  onNext: () => void;
  onPrev: () => void;
  onSeek: (seconds: number) => void;
  onVolumeChange: (volume: number) => void;
  onToggleMute: () => void;
  onToggleLike: () => void;
  onToggleShuffle: () => void;
  onCycleRepeat: () => void;
  onOpenRoomSheet: () => void;
}

export function BottomPlayer({
  track,
  isPlaying,
  isBuffering,
  currentTime,
  duration: rawDuration,
  volume,
  isMuted,
  isLiked,
  isShuffled,
  repeatMode,
  listeningMode,
  partnerConnected,
  occupiedSeats,
  playbackError,
  needsJoinListening = false,
  joinListeningLabel = null,
  syncStatusLabel = null,
  queueCount = 0,
  queueOpen = false,
  onToggleQueue,
  onJoinListening,
  onRetry,
  onTogglePlayPause,
  onNext,
  onPrev,
  onSeek,
  onVolumeChange,
  onToggleMute,
  onToggleLike,
  onToggleShuffle,
  onCycleRepeat,
  onOpenRoomSheet,
}: BottomPlayerProps) {
  const hasTrack = Boolean(track);
  const effectiveVolume = isMuted ? 0 : volume;
  const volumePercent = Math.round(effectiveVolume * 100);
  const duration = hasTrack ? Math.max(1, rawDuration || track?.duration || 1) : 1;
  const clampedTime = hasTrack ? Math.min(Math.max(0, currentTime), duration) : 0;

  const sliderStyle = (min: number, max: number, value: number) =>
    ({
      '--attr-min': min,
      '--attr-max': max,
      '--control-value': value,
    }) as React.CSSProperties;

  const VolumeIcon =
    effectiveVolume === 0 ? VolumeX : effectiveVolume < 0.5 ? Volume1 : Volume2;

  const RepeatIcon = repeatMode === 'one' ? Repeat1 : Repeat;
  const repeatLabel =
    repeatMode === 'off'
      ? 'Repeat off (click for repeat queue)'
      : repeatMode === 'all'
        ? 'Repeat queue enabled (click for repeat song)'
        : 'Repeat song enabled (click to turn off)';

  const progressAriaText = `${formatSpokenDuration(clampedTime)} of ${formatSpokenDuration(duration)}`;

  return (
    <footer className="bottom-player" aria-label="Audio player">
      {needsJoinListening && onJoinListening ? (
        <div className="player-join-banner" role="status">
          <span className="player-error-text">
            <Users size={15} style={{ flexShrink: 0 }} aria-hidden="true" />
            <span>
              {joinListeningLabel ||
                'Your browser paused automatic playback. Tap Join Listening to hear the room track in sync.'}
            </span>
          </span>
          <span className="player-error-actions">
            <button type="button" className="btn btn-primary btn-compact" onClick={onJoinListening}>
              <Play size={13} fill="currentColor" aria-hidden="true" />
              <span>Join Listening</span>
            </button>
          </span>
        </div>
      ) : (
        playbackError && (
          <div className="player-error-banner" role="alert">
            <span className="player-error-text">
              <AlertCircle size={15} style={{ flexShrink: 0 }} aria-hidden="true" />
              <span>{playbackError.message}</span>
            </span>
            <span className="player-error-actions">
              {playbackError.canRetry && (
                <button type="button" className="btn btn-secondary btn-compact" onClick={onRetry}>
                  <RotateCcw size={13} aria-hidden="true" />
                  <span>Retry</span>
                </button>
              )}
              <button type="button" className="btn btn-ghost btn-compact" onClick={onNext}>
                <span>Skip Next</span>
              </button>
            </span>
          </div>
        )
      )}

      {/* Mobile progress bar spanning top of footer */}
      <div className="player-progress-mobile">
        <span className="player-time">{formatTime(clampedTime)}</span>
        <label htmlFor="progress-slider-mobile" className="visually-hidden">
          Playback progress
        </label>
        <input
          id="progress-slider-mobile"
          type="range"
          className="sync-slider"
          min={0}
          max={duration}
          step={0.1}
          value={clampedTime}
          disabled={!hasTrack}
          aria-valuetext={hasTrack ? progressAriaText : 'No song loaded'}
          style={sliderStyle(0, duration, clampedTime)}
          onChange={(e) => onSeek(Number(e.target.value))}
        />
        <span className="player-time is-end">{hasTrack ? formatTime(duration) : '0:00'}</span>
      </div>

      {/* Left: Track info */}
      <div className="player-track">
        {track ? (
          <ArtworkImage
            src={track.artwork}
            alt={`${track.album} cover art`}
            className={`player-art${isPlaying ? ' is-playing' : ''}`}
            loading="eager"
          />
        ) : (
          <div className="player-art player-art-empty" aria-hidden="true">
            <Music size={18} />
          </div>
        )}
        <div className="player-meta">
          <span className="player-title">{track ? track.title : 'No song selected'}</span>
          <span className="player-artist">
            <span>{track ? track.artist : 'Upload an MP3 to listen'}</span>
            <span className="player-mode-tag">
              {syncStatusLabel
                ? syncStatusLabel
                : listeningMode === 'together'
                  ? partnerConnected
                    ? 'Together · 2/2 online'
                    : `Together · ${occupiedSeats}/2`
                  : 'Solo · Local'}
            </span>
          </span>
        </div>
        <button
          type="button"
          className="btn-icon player-desktop-only"
          disabled={!hasTrack}
          aria-label={
            track
              ? `${isLiked ? 'Remove' : 'Add'} ${track.title} ${isLiked ? 'from' : 'to'} liked songs`
              : 'Like song'
          }
          aria-pressed={isLiked}
          onClick={onToggleLike}
        >
          <Heart size={17} fill={isLiked ? 'currentColor' : 'none'} aria-hidden="true" />
        </button>
      </div>

      {/* Center: Playback Controls + Desktop Progress */}
      <div className="player-center">
        <div className="player-buttons">
          <button
            type="button"
            className="btn-icon player-desktop-only"
            disabled={!hasTrack}
            aria-label={isShuffled ? 'Disable shuffle' : 'Enable shuffle'}
            aria-pressed={isShuffled}
            onClick={onToggleShuffle}
          >
            <Shuffle size={17} aria-hidden="true" />
          </button>

          <button
            type="button"
            className="btn-icon"
            disabled={!hasTrack}
            aria-label="Previous track"
            onClick={onPrev}
          >
            <SkipBack size={19} fill="currentColor" aria-hidden="true" />
          </button>

          <button
            type="button"
            className="btn-play-main"
            disabled={!hasTrack}
            aria-label={isPlaying ? 'Pause' : 'Play'}
            aria-busy={isBuffering && isPlaying}
            onClick={onTogglePlayPause}
          >
            {isBuffering && isPlaying ? (
              <Loader2 size={20} className="spin-icon" aria-hidden="true" />
            ) : isPlaying ? (
              <Pause size={20} fill="currentColor" aria-hidden="true" />
            ) : (
              <Play size={20} fill="currentColor" style={{ marginInlineStart: '2px' }} aria-hidden="true" />
            )}
          </button>

          <button
            type="button"
            className="btn-icon"
            disabled={!hasTrack}
            aria-label="Next track"
            onClick={onNext}
          >
            <SkipForward size={19} fill="currentColor" aria-hidden="true" />
          </button>

          <button
            type="button"
            className="btn-icon player-desktop-only"
            disabled={!hasTrack}
            aria-label={repeatLabel}
            aria-pressed={repeatMode !== 'off'}
            onClick={onCycleRepeat}
          >
            <RepeatIcon size={17} aria-hidden="true" />
          </button>

          {onToggleQueue && (
            <button
              type="button"
              className="btn-icon player-mobile-only"
              aria-label={`Open queue (${queueCount} songs)`}
              aria-expanded={queueOpen}
              aria-controls="queue-panel-dialog"
              onClick={onToggleQueue}
            >
              <ListMusic size={18} aria-hidden="true" />
            </button>
          )}
        </div>

        <div className="player-progress-desktop">
          <span className="player-time">{formatTime(clampedTime)}</span>
          <label htmlFor="progress-slider-desktop" className="visually-hidden">
            Playback progress
          </label>
          <input
            id="progress-slider-desktop"
            type="range"
            className="sync-slider"
            min={0}
            max={duration}
            step={0.1}
            value={clampedTime}
            disabled={!hasTrack}
            aria-valuetext={hasTrack ? progressAriaText : 'No song loaded'}
            style={sliderStyle(0, duration, clampedTime)}
            onChange={(e) => onSeek(Number(e.target.value))}
          />
          <span className="player-time is-end">{hasTrack ? formatTime(duration) : '0:00'}</span>
        </div>
      </div>

      {/* Right: Queue + Volume + Room quick button */}
      <div className="player-volume-area">
        {onToggleQueue && (
          <button
            type="button"
            className={`btn-icon player-queue-btn${queueOpen ? ' is-active' : ''}`}
            aria-label={`Open ${listeningMode === 'together' ? 'shared' : 'solo'} queue (${queueCount} songs)`}
            aria-expanded={queueOpen}
            aria-controls="queue-panel-dialog"
            onClick={onToggleQueue}
          >
            <ListMusic size={17} aria-hidden="true" />
            {queueCount > 0 && (
              <span className="queue-btn-badge tabular-nums">{queueCount}</span>
            )}
          </button>
        )}

        <button
          type="button"
          className="btn-icon room-drawer-trigger"
          aria-label="Open shared room panel"
          onClick={onOpenRoomSheet}
        >
          <Users size={18} aria-hidden="true" />
        </button>

        <button
          type="button"
          className="btn-icon"
          aria-label={isMuted || effectiveVolume === 0 ? 'Unmute audio' : 'Mute audio'}
          aria-pressed={isMuted || effectiveVolume === 0}
          onClick={onToggleMute}
        >
          <VolumeIcon size={18} aria-hidden="true" />
        </button>

        <div className="volume-slider-wrap">
          <label htmlFor="volume-slider" className="visually-hidden">
            Volume
          </label>
          <input
            id="volume-slider"
            type="range"
            className="sync-slider"
            min={0}
            max={100}
            step={1}
            value={volumePercent}
            aria-valuetext={`${volumePercent}% volume`}
            style={sliderStyle(0, 100, volumePercent)}
            onChange={(e) => onVolumeChange(Number(e.target.value) / 100)}
          />
        </div>

        <span className="volume-percent tabular-nums" aria-hidden="true">
          {volumePercent}%
        </span>
      </div>
    </footer>
  );
}
