import { useCallback, useEffect, useRef, useState } from 'react';
import { ambientSynth } from '../audio/ambientSynth';
import { refreshSignedAudioUrl } from '../services/songService';
import type { RepeatMode, Track } from '../types';

export interface PlaybackErrorState {
  trackId: string;
  message: string;
  canRetry: boolean;
}

interface UseSoloAudioPlayerOptions {
  tracks: Track[];
  currentTrack: Track | null;
  currentTrackIndex: number;
  isPlaying: boolean;
  setIsPlaying: React.Dispatch<React.SetStateAction<boolean>>;
  volume: number;
  isMuted: boolean;
  repeatMode: RepeatMode;
  isShuffled: boolean;
  onTrackIdChange: (trackId: string) => void;
  onTrackAudioUrlRefreshed: (trackId: string, freshUrl: string) => void;
  onNotify: (msg: string) => void;
  onTrackEndedOverride?: () => boolean; // returns true if caller handled end-of-track (Listen Together)
  onAutoplayBlocked?: () => void;
  onPlaybackStarted?: () => void;
}

function describeMediaError(mediaError: MediaError | null): { message: string; canRetry: boolean } {
  if (!mediaError) {
    return {
      message: 'Playback failed. Check your connection or try another track.',
      canRetry: true,
    };
  }
  switch (mediaError.code) {
    case MediaError.MEDIA_ERR_ABORTED:
      return {
        message: 'Playback was interrupted before the audio finished loading.',
        canRetry: true,
      };
    case MediaError.MEDIA_ERR_NETWORK:
      return {
        message: 'Network error while streaming this MP3. Check your connection and retry.',
        canRetry: true,
      };
    case MediaError.MEDIA_ERR_DECODE:
      return {
        message: 'This MP3 could not be decoded. The file may be corrupted or unsupported.',
        canRetry: false,
      };
    case MediaError.MEDIA_ERR_SRC_NOT_SUPPORTED:
      return {
        message: 'Audio file is missing, inaccessible, or not a supported MP3 format.',
        canRetry: true,
      };
    default:
      return {
        message: 'Unable to play this song right now.',
        canRetry: true,
      };
  }
}

function describeRefreshError(err: unknown): string {
  const raw = err instanceof Error ? err.message : '';
  const lower = raw.toLowerCase();
  if (lower.includes('not found') || lower.includes('404')) {
    return 'This audio file is missing from Supabase Storage. It may have been deleted.';
  }
  if (lower.includes('denied') || lower.includes('403') || lower.includes('401')) {
    return 'You no longer have permission to stream this file. Sign in and check room membership.';
  }
  return raw || 'Could not retrieve a playback URL for this song.';
}

export function useSoloAudioPlayer({
  tracks,
  currentTrack,
  currentTrackIndex,
  isPlaying,
  setIsPlaying,
  volume,
  isMuted,
  repeatMode,
  isShuffled,
  onTrackIdChange,
  onTrackAudioUrlRefreshed,
  onNotify,
  onTrackEndedOverride,
  onAutoplayBlocked,
  onPlaybackStarted,
}: UseSoloAudioPlayerOptions) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const loadedTrackIdRef = useRef<string | null>(null);
  const loadedUrlRef = useRef<string>('');
  const pendingSeekRef = useRef<number | null>(null);
  const currentTimeRef = useRef(0);
  const retriedTrackIdsRef = useRef<Set<string>>(new Set());
  const refreshingTrackIdsRef = useRef<Set<string>>(new Set());
  const isPlayingRef = useRef(isPlaying);
  const activeTrackIdRef = useRef<string | null>(currentTrack?.id ?? null);

  const [currentTime, setCurrentTimeState] = useState(0);
  const [decodedDuration, setDecodedDuration] = useState<{ trackId: string; seconds: number } | null>(
    null,
  );
  const [isBuffering, setIsBuffering] = useState(false);
  const [playbackError, setPlaybackError] = useState<PlaybackErrorState | null>(null);

  const setCurrentTime = useCallback((value: number) => {
    currentTimeRef.current = value;
    setCurrentTimeState(value);
  }, []);

  useEffect(() => {
    isPlayingRef.current = isPlaying;
  }, [isPlaying]);

  useEffect(() => {
    activeTrackIdRef.current = currentTrack?.id ?? null;
  }, [currentTrack?.id]);

  const effectiveDuration =
    currentTrack && decodedDuration?.trackId === currentTrack.id && decodedDuration.seconds > 0
      ? decodedDuration.seconds
      : currentTrack?.duration ?? 0;

  const pickNextTrack = useCallback(
    (direction: 1 | -1): string | null => {
      if (tracks.length === 0) return null;
      if (isShuffled && tracks.length > 1) {
        let nextIdx = currentTrackIndex;
        while (nextIdx === currentTrackIndex) {
          nextIdx = Math.floor(Math.random() * tracks.length);
        }
        return tracks[nextIdx].id;
      }
      const base = Math.max(0, currentTrackIndex);
      const nextIdx = (base + direction + tracks.length) % tracks.length;
      return tracks[nextIdx].id;
    },
    [tracks, currentTrackIndex, isShuffled],
  );

  const resetForTrackSwitch = useCallback(() => {
    pendingSeekRef.current = 0;
    setCurrentTime(0);
    setPlaybackError(null);
    setIsBuffering(false);
  }, [setCurrentTime]);

  const clearAudio = useCallback(() => {
    ambientSynth.stop();
    const audioEl = audioRef.current;
    if (audioEl) {
      audioEl.pause();
      audioEl.removeAttribute('src');
      audioEl.load();
    }
    loadedTrackIdRef.current = null;
    loadedUrlRef.current = '';
    pendingSeekRef.current = null;
    setCurrentTime(0);
    setDecodedDuration(null);
    setIsBuffering(false);
    setPlaybackError(null);
  }, [setCurrentTime]);

  const attemptSignedUrlRefresh = useCallback(
    (track: Track, preserveTime: boolean) => {
      if (!track.storagePath || refreshingTrackIdsRef.current.has(track.id)) return;
      refreshingTrackIdsRef.current.add(track.id);
      if (preserveTime && currentTimeRef.current > 0) {
        pendingSeekRef.current = currentTimeRef.current;
      }
      setIsBuffering(true);
      void refreshSignedAudioUrl(track.storagePath)
        .then((freshUrl) => {
          refreshingTrackIdsRef.current.delete(track.id);
          onTrackAudioUrlRefreshed(track.id, freshUrl);
          if (activeTrackIdRef.current === track.id) {
            setPlaybackError((prev) => (prev?.trackId === track.id ? null : prev));
          }
        })
        .catch((err) => {
          refreshingTrackIdsRef.current.delete(track.id);
          // Ignore stale refresh failure if the user already switched to another track
          if (activeTrackIdRef.current !== track.id) return;
          const message = describeRefreshError(err);
          setIsBuffering(false);
          setIsPlaying(false);
          setPlaybackError({ trackId: track.id, message, canRetry: true });
          onNotify(message);
        });
    },
    [onNotify, onTrackAudioUrlRefreshed, setIsPlaying],
  );

  // Sync volume & mute directly to audio element and ambient fallback synth
  useEffect(() => {
    ambientSynth.setVolume(volume, isMuted);
    const audioEl = audioRef.current;
    if (audioEl) {
      audioEl.volume = Math.max(0, Math.min(1, volume));
      audioEl.muted = isMuted;
    }
  }, [volume, isMuted]);

  // Drive HTML5 <audio> playback (real MP3 files) or Web Audio preview synth (sample tracks)
  useEffect(() => {
    const audioEl = audioRef.current;
    if (!currentTrack) {
      ambientSynth.stop();
      if (audioEl) {
        audioEl.pause();
      }
      return;
    }

    const trackChanged = loadedTrackIdRef.current !== currentTrack.id;
    const urlChanged = Boolean(currentTrack.audioUrl && loadedUrlRef.current !== currentTrack.audioUrl);

    if (currentTrack.audioUrl && audioEl) {
      ambientSynth.stop();

      if (trackChanged || urlChanged) {
        loadedTrackIdRef.current = currentTrack.id;
        loadedUrlRef.current = currentTrack.audioUrl;
        audioEl.src = currentTrack.audioUrl;
        audioEl.load();
        if (trackChanged && pendingSeekRef.current === null) {
          pendingSeekRef.current = 0;
        }
      }

      audioEl.volume = Math.max(0, Math.min(1, volume));
      audioEl.muted = isMuted;

      if (!isPlaying) {
        audioEl.pause();
        return;
      }

      if (audioEl.ended) {
        audioEl.currentTime = 0;
      }

      const playPromise = audioEl.play();
      if (playPromise) {
        playPromise
          .then(() => {
            if (activeTrackIdRef.current === currentTrack.id) {
              onPlaybackStarted?.();
            }
          })
          .catch((err: unknown) => {
            const domErr = err as { name?: string };
            if (domErr?.name === 'AbortError') return;
            if (!isPlayingRef.current || activeTrackIdRef.current !== currentTrack.id) return;
            if (domErr?.name === 'NotAllowedError' && onAutoplayBlocked) {
              setIsBuffering(false);
              setIsPlaying(false);
              onAutoplayBlocked();
              return;
            }
            const message =
              domErr?.name === 'NotAllowedError'
                ? 'Browser blocked automatic playback. Press Play again to start audio.'
                : 'Unable to start audio playback for this track.';
            setIsBuffering(false);
            setIsPlaying(false);
            setPlaybackError({ trackId: currentTrack.id, message, canRetry: true });
            onNotify(message);
          });
      }
      return;
    }

    // Track is stored in Supabase but currently lacks a signed URL
    if (currentTrack.source === 'supabase' && currentTrack.storagePath) {
      if (audioEl) {
        audioEl.pause();
      }
      ambientSynth.stop();
      if (isPlaying && !playbackError) {
        attemptSignedUrlRefresh(currentTrack, false);
      }
      return;
    }

    // Sample track preview fallback (development / unconfigured mode)
    if (audioEl) {
      audioEl.pause();
      if (loadedUrlRef.current) {
        audioEl.removeAttribute('src');
        loadedUrlRef.current = '';
      }
    }
    loadedTrackIdRef.current = currentTrack.id;
    if (isPlaying) {
      ambientSynth.start(currentTrack.chords, currentTrack.bpm, volume, isMuted);
    } else {
      ambientSynth.stop();
    }
  }, [
    attemptSignedUrlRefresh,
    currentTrack,
    isMuted,
    isPlaying,
    onAutoplayBlocked,
    onNotify,
    onPlaybackStarted,
    playbackError,
    setIsPlaying,
    volume,
  ]);

  // Simulated timer for sample preview tracks without real audioUrl
  useEffect(() => {
    if (!isPlaying || !currentTrack || currentTrack.audioUrl || currentTrack.source === 'supabase') {
      return;
    }
    const id = window.setInterval(() => {
      const next = currentTimeRef.current + 1;
      if (next >= currentTrack.duration) {
        if (repeatMode === 'one') {
          setCurrentTime(0);
          return;
        }
        if (repeatMode === 'all' || currentTrackIndex < tracks.length - 1 || (isShuffled && tracks.length > 1)) {
          const nextId = pickNextTrack(1);
          if (nextId && nextId !== currentTrack.id) {
            resetForTrackSwitch();
            onTrackIdChange(nextId);
            return;
          }
          if (repeatMode === 'all') {
            setCurrentTime(0);
            return;
          }
        }
        setIsPlaying(false);
        setCurrentTime(currentTrack.duration);
        return;
      }
      setCurrentTime(next);
    }, 1000);
    return () => window.clearInterval(id);
  }, [
    currentTrack,
    currentTrackIndex,
    isPlaying,
    isShuffled,
    onTrackIdChange,
    pickNextTrack,
    repeatMode,
    resetForTrackSwitch,
    setCurrentTime,
    setIsPlaying,
    tracks.length,
  ]);

  // Stop ambient synth cleanly on unmount
  useEffect(() => {
    return () => {
      ambientSynth.stop();
    };
  }, []);

  const seek = useCallback(
    (seconds: number) => {
      const maxDuration = Math.max(0, effectiveDuration);
      const clamped = Math.max(0, maxDuration > 0 ? Math.min(seconds, maxDuration) : seconds);
      setCurrentTime(clamped);

      const audioEl = audioRef.current;
      if (!audioEl || !currentTrack?.audioUrl) return;
      if (audioEl.readyState >= 1) {
        try {
          audioEl.currentTime = clamped;
          pendingSeekRef.current = null;
        } catch {
          pendingSeekRef.current = clamped;
        }
      } else {
        pendingSeekRef.current = clamped;
      }
    },
    [currentTrack?.audioUrl, effectiveDuration, setCurrentTime],
  );

  const selectTrackAndSeek = useCallback(
    (trackId: string, targetSeconds: number, autoPlay: boolean) => {
      activeTrackIdRef.current = trackId;
      retriedTrackIdsRef.current.delete(trackId);
      const clampedTarget = Math.max(0, Number.isFinite(targetSeconds) ? targetSeconds : 0);
      pendingSeekRef.current = clampedTarget;
      setCurrentTime(clampedTarget);
      setPlaybackError(null);
      setIsBuffering(false);
      onTrackIdChange(trackId);
      setIsPlaying(autoPlay);
      const audioEl = audioRef.current;
      if (audioEl && loadedTrackIdRef.current === trackId && audioEl.readyState >= 1) {
        try {
          audioEl.currentTime =
            Number.isFinite(audioEl.duration) && audioEl.duration > 0
              ? Math.min(clampedTarget, audioEl.duration)
              : clampedTarget;
          pendingSeekRef.current = null;
        } catch {
          pendingSeekRef.current = clampedTarget;
        }
      }
    },
    [onTrackIdChange, setCurrentTime, setIsPlaying],
  );

  const getActualTime = useCallback((): number => {
    const audioEl = audioRef.current;
    if (audioEl && currentTrack?.audioUrl && audioEl.readyState >= 1 && Number.isFinite(audioEl.currentTime)) {
      return audioEl.currentTime;
    }
    return currentTimeRef.current;
  }, [currentTrack?.audioUrl]);

  const joinListeningNow = useCallback(
    (targetSeconds: number) => {
      const clamped = Math.max(0, Number.isFinite(targetSeconds) ? targetSeconds : 0);
      seek(clamped);
      setPlaybackError(null);
      setIsPlaying(true);
      const audioEl = audioRef.current;
      if (audioEl && currentTrack?.audioUrl) {
        void audioEl.play().catch(() => {
          // Handled cleanly by audio effect/error listeners
        });
      }
    },
    [currentTrack?.audioUrl, seek, setIsPlaying],
  );

  const selectTrackAndReset = useCallback(
    (trackId: string, autoPlay: boolean) => {
      activeTrackIdRef.current = trackId;
      retriedTrackIdsRef.current.delete(trackId);
      resetForTrackSwitch();
      onTrackIdChange(trackId);
      setIsPlaying(autoPlay);
    },
    [onTrackIdChange, resetForTrackSwitch, setIsPlaying],
  );

  const playNext = useCallback(() => {
    const nextId = pickNextTrack(1);
    if (!nextId) return;
    if (nextId === currentTrack?.id) {
      seek(0);
      if (isPlaying && audioRef.current && currentTrack?.audioUrl) {
        void audioRef.current.play().catch(() => {
          // Handled by audio effect/error listener
        });
      }
      return;
    }
    selectTrackAndReset(nextId, isPlaying);
  }, [currentTrack?.audioUrl, currentTrack?.id, isPlaying, pickNextTrack, seek, selectTrackAndReset]);

  const playPrev = useCallback(() => {
    if (currentTimeRef.current > 3) {
      seek(0);
      return;
    }
    const prevId = pickNextTrack(-1);
    if (!prevId) return;
    if (prevId === currentTrack?.id) {
      seek(0);
      return;
    }
    selectTrackAndReset(prevId, isPlaying);
  }, [currentTrack?.id, isPlaying, pickNextTrack, seek, selectTrackAndReset]);

  const retryCurrentTrack = useCallback(() => {
    if (!currentTrack) return;
    retriedTrackIdsRef.current.delete(currentTrack.id);
    setPlaybackError(null);
    setIsBuffering(true);
    setIsPlaying(true);

    if (currentTrack.source === 'supabase' && currentTrack.storagePath) {
      // Force reload from a fresh signed URL
      loadedUrlRef.current = '';
      attemptSignedUrlRefresh(currentTrack, true);
      return;
    }
    const audioEl = audioRef.current;
    if (audioEl && currentTrack.audioUrl) {
      audioEl.load();
      void audioEl.play().catch(() => {
        // Error handler handles failure cleanly
      });
    }
  }, [attemptSignedUrlRefresh, currentTrack, setIsPlaying]);

  const handleLoadedMetadata = useCallback(
    (e: React.SyntheticEvent<HTMLAudioElement>) => {
      const audioEl = e.currentTarget;
      if (currentTrack && Number.isFinite(audioEl.duration) && audioEl.duration > 0) {
        setDecodedDuration({ trackId: currentTrack.id, seconds: audioEl.duration });
      }
      if (pendingSeekRef.current !== null) {
        const target =
          Number.isFinite(audioEl.duration) && audioEl.duration > 0
            ? Math.min(pendingSeekRef.current, audioEl.duration)
            : pendingSeekRef.current;
        try {
          audioEl.currentTime = target;
          setCurrentTime(target);
        } catch {
          // Ignore seek errors on unseekable streams
        }
        pendingSeekRef.current = null;
      }
      setIsBuffering(false);
    },
    [currentTrack, setCurrentTime],
  );

  const handleDurationChange = useCallback(
    (e: React.SyntheticEvent<HTMLAudioElement>) => {
      const d = e.currentTarget.duration;
      if (currentTrack && Number.isFinite(d) && d > 0) {
        setDecodedDuration({ trackId: currentTrack.id, seconds: d });
      }
    },
    [currentTrack],
  );

  const handleTimeUpdate = useCallback(
    (e: React.SyntheticEvent<HTMLAudioElement>) => {
      if (pendingSeekRef.current !== null) return;
      const t = e.currentTarget.currentTime;
      if (Number.isFinite(t)) {
        setCurrentTime(t);
      }
    },
    [setCurrentTime],
  );

  const handleEnded = useCallback(() => {
    setIsBuffering(false);
    if (onTrackEndedOverride?.()) {
      return;
    }
    const audioEl = audioRef.current;

    if (repeatMode === 'one' || (repeatMode === 'all' && tracks.length === 1)) {
      setCurrentTime(0);
      if (audioEl) {
        audioEl.currentTime = 0;
        void audioEl.play().catch(() => {
          setIsPlaying(false);
        });
      }
      return;
    }

    const isLastTrack = currentTrackIndex >= tracks.length - 1;
    if (repeatMode === 'off' && isLastTrack && !isShuffled) {
      setIsPlaying(false);
      setCurrentTime(effectiveDuration);
      return;
    }

    const nextId = pickNextTrack(1);
    if (nextId && nextId !== currentTrack?.id) {
      resetForTrackSwitch();
      onTrackIdChange(nextId);
      setIsPlaying(true);
    } else {
      setIsPlaying(false);
    }
  }, [
    currentTrack?.id,
    currentTrackIndex,
    effectiveDuration,
    isShuffled,
    onTrackEndedOverride,
    onTrackIdChange,
    pickNextTrack,
    repeatMode,
    resetForTrackSwitch,
    setCurrentTime,
    setIsPlaying,
    tracks.length,
  ]);

  const handleError = useCallback(
    (e: React.SyntheticEvent<HTMLAudioElement>) => {
      if (!currentTrack || !currentTrack.audioUrl) return;
      if (activeTrackIdRef.current !== currentTrack.id) return;
      const mediaError = e.currentTarget.error;

      // Attempt one automatic signed-URL refresh for Supabase tracks unless decode failed
      if (
        currentTrack.source === 'supabase' &&
        currentTrack.storagePath &&
        mediaError?.code !== MediaError.MEDIA_ERR_DECODE &&
        !retriedTrackIdsRef.current.has(currentTrack.id)
      ) {
        retriedTrackIdsRef.current.add(currentTrack.id);
        loadedUrlRef.current = '';
        attemptSignedUrlRefresh(currentTrack, true);
        return;
      }

      const { message, canRetry } = describeMediaError(mediaError);
      setIsBuffering(false);
      setIsPlaying(false);
      setPlaybackError({ trackId: currentTrack.id, message, canRetry });
      onNotify(message);
    },
    [attemptSignedUrlRefresh, currentTrack, onNotify, setIsPlaying],
  );

  const handleCanPlay = useCallback(() => {
    setIsBuffering(false);
    setPlaybackError((prev) => (currentTrack && prev?.trackId === currentTrack.id ? null : prev));
  }, [currentTrack]);

  const handlePlaying = useCallback(() => {
    setIsBuffering(false);
    setPlaybackError((prev) => (currentTrack && prev?.trackId === currentTrack.id ? null : prev));
  }, [currentTrack]);

  const handleLoadStart = useCallback(() => {
    if (isPlayingRef.current && currentTrack?.audioUrl) {
      setIsBuffering(true);
    }
  }, [currentTrack?.audioUrl]);

  const handleWaiting = useCallback(() => {
    if (isPlayingRef.current && currentTrack?.audioUrl) {
      setIsBuffering(true);
    }
  }, [currentTrack?.audioUrl]);

  const activePlaybackError =
    currentTrack && playbackError?.trackId === currentTrack.id ? playbackError : null;

  return {
    audioRef,
    currentTime,
    duration: effectiveDuration,
    isBuffering,
    playbackError: activePlaybackError,
    errorTrackId: playbackError?.trackId ?? null,
    seek,
    getActualTime,
    playNext,
    playPrev,
    selectTrackAndReset,
    selectTrackAndSeek,
    joinListeningNow,
    retryCurrentTrack,
    clearAudio,
    audioHandlers: {
      onLoadedMetadata: handleLoadedMetadata,
      onDurationChange: handleDurationChange,
      onTimeUpdate: handleTimeUpdate,
      onLoadStart: handleLoadStart,
      onWaiting: handleWaiting,
      onCanPlay: handleCanPlay,
      onPlaying: handlePlaying,
      onEnded: handleEnded,
      onError: handleError,
    },
  };
}
