import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { LogIn, LogOut, Menu, Search, Trash2, Upload, Users, X } from 'lucide-react';
import {
  INITIAL_LIKED_IDS,
  ROOM_CODE,
  SAMPLE_PLAYLISTS,
  SAMPLE_TRACKS,
} from './data/sampleData';
import { isSupabaseConfigured, shouldShowSampleData, supabase } from './lib/supabase';
import {
  getActiveSessionProfile,
  mapUserToProfile,
  signOutUser,
} from './services/authService';
import {
  buildInviteLink,
  clearInviteFromUrl,
  createPrivateRoom,
  extractInviteCodeFromUrl,
  fetchMyRoom,
  joinRoomByInviteCode,
  leavePrivateRoom,
} from './services/roomService';
import {
  deleteUploadedSong,
  fetchUploadedSongs,
} from './services/songService';
import {
  computeExpectedPosition,
  fetchRoomPlaybackState,
  pushRoomPlaybackModes,
  pushRoomPlaybackState,
} from './services/playbackSyncService';
import {
  addSongToRoomQueue,
  advanceRoomQueue,
  clearRoomQueueItems,
  fetchRoomQueue,
  removeItemFromRoomQueue,
  reorderRoomQueueItems,
} from './services/queueService';
import {
  addTrackToSharedRoomPlaylist,
  createSharedRoomPlaylist,
  deleteSharedRoomPlaylist,
  fetchMyFavorites,
  fetchMyRecentlyPlayed,
  fetchRoomPlaylists,
  readLocalFavorites,
  readLocalRecents,
  recordRemoteRecentlyPlayed,
  removeTrackFromSharedRoomPlaylist,
  reorderSharedRoomPlaylistTracks,
  setMyFavorite,
  updateSharedRoomPlaylist,
  writeLocalFavorites,
  writeLocalRecents,
} from './services/libraryExtrasService';
import { useRoomPresence } from './hooks/useRoomPresence';
import { useSoloAudioPlayer } from './hooks/useSoloAudioPlayer';
import type {
  AuthProfile,
  LibraryFilter,
  LibrarySortOption,
  ListeningMode,
  NavView,
  Playlist,
  RecentlyPlayedEntry,
  RepeatMode,
  RoomPlaybackSnapshot,
  RoomPlaybackState,
  RoomQueueItem,
  RoomSnapshot,
  Track,
} from './types';
import { SyncPlayLogo } from './components/Logo';
import { ModeToggle } from './components/ModeToggle';
import { SidebarContent } from './components/Sidebar';
import { MobileNavDrawer } from './components/MobileNavDrawer';
import { LibraryView } from './components/LibraryView';
import { PlaylistsView } from './components/PlaylistsView';
import { SharedRoomView } from './components/SharedRoomView';
import { SharedRoomContent } from './components/SharedRoomPanel';
import { BottomPlayer } from './components/BottomPlayer';
import { QueuePanel, type DisplayQueueItem } from './components/QueuePanel';
import { UploadModal } from './components/UploadModal';
import { AuthModal } from './components/AuthModal';

const INITIAL_SAMPLE_TRACKS: Track[] = shouldShowSampleData
  ? SAMPLE_TRACKS.map((track) => ({ ...track, source: 'sample' }))
  : [];

export default function App() {
  const [sampleTracks] = useState<Track[]>(INITIAL_SAMPLE_TRACKS);
  const [uploadedTracks, setUploadedTracks] = useState<Track[]>([]);
  const [isLoadingSongs, setIsLoadingSongs] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [profile, setProfile] = useState<AuthProfile | null>(null);
  const [roomSnapshot, setRoomSnapshot] = useState<RoomSnapshot | null>(null);
  const [pendingInviteCode, setPendingInviteCode] = useState<string | null>(() =>
    extractInviteCodeFromUrl(),
  );
  const [roomError, setRoomError] = useState<string | null>(null);
  const [isRoomBusy, setIsRoomBusy] = useState(false);

  const tracks = useMemo(
    () => [...uploadedTracks, ...sampleTracks],
    [uploadedTracks, sampleTracks],
  );

  const [playlists, setPlaylists] = useState<Playlist[]>(
    shouldShowSampleData && !isSupabaseConfigured ? SAMPLE_PLAYLISTS : [],
  );
  const [isLoadingPlaylists, setIsLoadingPlaylists] = useState(false);
  const [likedIds, setLikedIds] = useState<Set<string>>(() =>
    isSupabaseConfigured
      ? new Set()
      : readLocalFavorites(shouldShowSampleData ? INITIAL_LIKED_IDS : []),
  );
  const [recentlyPlayed, setRecentlyPlayed] = useState<RecentlyPlayedEntry[]>(() =>
    isSupabaseConfigured ? [] : readLocalRecents(),
  );

  const [activeView, setActiveView] = useState<NavView>(() =>
    extractInviteCodeFromUrl() ? 'room' : 'library',
  );
  const [selectedPlaylistId, setSelectedPlaylistId] = useState<string | null>(null);
  const [listeningMode, setListeningMode] = useState<ListeningMode>('solo');
  const [partnerConnectedPreview, setPartnerConnectedPreview] = useState(true);

  const [searchQuery, setSearchQuery] = useState('');
  const [activeFilter, setActiveFilter] = useState<LibraryFilter>('all');
  const [sortBy, setSortBy] = useState<LibrarySortOption>('newest');

  const [currentTrackId, setCurrentTrackId] = useState<string | null>(
    INITIAL_SAMPLE_TRACKS[0]?.id ?? null,
  );
  const [isPlaying, setIsPlaying] = useState(false);
  const [volume, setVolume] = useState(0.72);
  const [isMuted, setIsMuted] = useState(false);
  const [isShuffled, setIsShuffled] = useState(false);
  const [repeatMode, setRepeatMode] = useState<RepeatMode>('all');

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [roomSheetOpen, setRoomSheetOpen] = useState(false);
  const [uploadModalOpen, setUploadModalOpen] = useState(false);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authModalMode, setAuthModalMode] = useState<'signin' | 'signup'>('signin');
  const [pendingDeleteTrack, setPendingDeleteTrack] = useState<Track | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [leaveConfirmOpen, setLeaveConfirmOpen] = useState(false);
  const [isLeavingRoom, setIsLeavingRoom] = useState(false);

  const [sharedPlayback, setSharedPlayback] = useState<RoomPlaybackState | null>(null);
  const [sharedQueue, setSharedQueue] = useState<RoomQueueItem[]>([]);
  const [soloQueue, setSoloQueue] = useState<Array<{ id: string; songId: string; addedByName: string }>>([]);
  const [queueOpen, setQueueOpen] = useState(false);
  const [isQueueBusy, setIsQueueBusy] = useState(false);
  const [needsJoinListening, setNeedsJoinListening] = useState(false);
  const [syncAttribution, setSyncAttribution] = useState<string | null>(null);

  const [copiedInvite, setCopiedInvite] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [announcement, setAnnouncement] = useState('');

  const roomDialogRef = useRef<HTMLDialogElement>(null);
  const deleteDialogRef = useRef<HTMLDialogElement>(null);
  const leaveDialogRef = useRef<HTMLDialogElement>(null);
  const toastTimerRef = useRef<number | null>(null);
  const createdUrlsRef = useRef<string[]>([]);
  const clearAudioRef = useRef<() => void>(() => {});
  const seekSyncTimerRef = useRef<number | null>(null);
  const pendingSeekUntilRef = useRef(0);
  const serverOffsetMsRef = useRef(0);
  const lastAppliedVersionRef = useRef(0);
  const sharedPlaybackRef = useRef<RoomPlaybackState | null>(null);
  const sharedQueueRef = useRef<RoomQueueItem[]>([]);
  const soloQueueRef = useRef<Array<{ id: string; songId: string; addedByName: string }>>([]);
  const broadcastPlaybackRef = useRef<(state: RoomPlaybackState, serverNow: string) => void>(
    () => {},
  );
  const broadcastQueueRef = useRef<(queue: RoomQueueItem[]) => void>(() => {});
  const applyRemoteSnapshotRef = useRef<
    (snapshot: RoomPlaybackSnapshot, options?: { forceReconcile?: boolean; offsetOverrideMs?: number }) => void
  >(() => {});
  const resyncSharedPlaybackRef = useRef<(forceReconcile?: boolean) => void>(() => {});
  const loadRoomQueueRef = useRef<(roomId: string) => void>(() => {});
  const loadRoomSongsRef = useRef<(roomId: string) => void>(() => {});
  const loadRoomPlaylistsRef = useRef<(roomId: string) => void>(() => {});
  const notifyPlaylistsRef = useRef<() => void>(() => {});
  const togglePlayPauseRef = useRef<() => void>(() => {});

  const activeRoomId = roomSnapshot?.room.id ?? null;
  const isSyncActive =
    listeningMode === 'together' && isSupabaseConfigured && Boolean(activeRoomId && profile);
  const isSyncActiveRef = useRef(isSyncActive);

  useEffect(() => {
    isSyncActiveRef.current = isSyncActive;
  }, [isSyncActive]);

  useEffect(() => {
    sharedPlaybackRef.current = sharedPlayback;
  }, [sharedPlayback]);

  useEffect(() => {
    sharedQueueRef.current = sharedQueue;
  }, [sharedQueue]);

  useEffect(() => {
    soloQueueRef.current = soloQueue;
  }, [soloQueue]);

  const cancelPendingSeekSync = useCallback(() => {
    if (seekSyncTimerRef.current !== null) {
      window.clearTimeout(seekSyncTimerRef.current);
      seekSyncTimerRef.current = null;
    }
    pendingSeekUntilRef.current = 0;
  }, []);

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
    setAnnouncement(msg);
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToastMessage(null);
    }, 3000);
  }, []);

  // Load room songs helper (manual refresh + broadcast updates)
  const loadRoomSongs = useCallback(async (roomId: string) => {
    if (!isSupabaseConfigured || !roomId) {
      setIsLoadingSongs(false);
      return;
    }
    setIsLoadingSongs(true);
    setLoadError(null);
    try {
      const persisted = await fetchUploadedSongs(roomId);
      setUploadedTracks((prev) => {
        const localOnly = prev.filter((t) => t.source === 'local');
        return [...localOnly, ...persisted];
      });
      if (persisted.length > 0) {
        setCurrentTrackId((prev) => prev ?? persisted[0].id);
      }
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Unable to fetch room songs.');
    } finally {
      setIsLoadingSongs(false);
    }
  }, []);

  useEffect(() => {
    loadRoomSongsRef.current = (roomId: string) => {
      void loadRoomSongs(roomId);
    };
  }, [loadRoomSongs]);

  // Refresh active room membership snapshot
  const refreshMyRoom = useCallback(async () => {
    if (!isSupabaseConfigured) return;
    try {
      const snapshot = await fetchMyRoom();
      setRoomSnapshot(snapshot);
      if (!snapshot) {
        setUploadedTracks((prev) => prev.filter((t) => t.source === 'local'));
      }
    } catch (err) {
      setRoomError(err instanceof Error ? err.message : 'Unable to load room details.');
    }
  }, []);

  // Load room-scoped shared queue
  const loadRoomQueue = useCallback(async (roomId: string) => {
    if (!isSupabaseConfigured || !roomId) return;
    try {
      const items = await fetchRoomQueue(roomId);
      setSharedQueue(items);
    } catch {
      // Keep current queue state on transient network errors
    }
  }, []);

  useEffect(() => {
    loadRoomQueueRef.current = (roomId: string) => {
      void loadRoomQueue(roomId);
    };
  }, [loadRoomQueue]);

  // Load room-scoped shared playlists
  const loadRoomPlaylists = useCallback(async (roomId: string) => {
    if (!isSupabaseConfigured || !roomId) return;
    setIsLoadingPlaylists(true);
    try {
      const next = await fetchRoomPlaylists(roomId);
      setPlaylists(next);
    } catch {
      // Keep current playlists on transient errors
    } finally {
      setIsLoadingPlaylists(false);
    }
  }, []);

  useEffect(() => {
    loadRoomPlaylistsRef.current = (roomId: string) => {
      void loadRoomPlaylists(roomId);
    };
  }, [loadRoomPlaylists]);

  // Real-time presence + Listen Together playback, shared queue & playlist updates
  const {
    onlineUserIds,
    connectionState,
    notifyLibraryUpdated,
    broadcastPlaybackState,
    broadcastQueueUpdated,
    notifyPlaylistsUpdated,
  } = useRoomPresence({
    roomId: activeRoomId,
    profile,
    members: roomSnapshot?.members ?? [],
    onMemberListChanged: () => {
      void refreshMyRoom();
    },
    onSongsChanged: () => {
      if (activeRoomId) {
        void loadRoomSongs(activeRoomId);
      }
    },
    onPlaybackStateReceived: (payload) => {
      applyRemoteSnapshotRef.current({
        state: payload.state,
        server_now: payload.server_now,
      });
    },
    onQueueUpdated: (incomingQueue) => {
      if (Array.isArray(incomingQueue)) {
        setSharedQueue(incomingQueue);
      } else if (activeRoomId) {
        loadRoomQueueRef.current(activeRoomId);
      }
    },
    onPlaylistsUpdated: () => {
      if (activeRoomId) {
        loadRoomPlaylistsRef.current(activeRoomId);
      }
    },
    onChannelReconnected: () => {
      resyncSharedPlaybackRef.current(true);
      if (activeRoomId) {
        loadRoomSongsRef.current(activeRoomId);
        loadRoomQueueRef.current(activeRoomId);
        loadRoomPlaylistsRef.current(activeRoomId);
      }
    },
  });

  useEffect(() => {
    notifyPlaylistsRef.current = notifyPlaylistsUpdated;
  }, [notifyPlaylistsUpdated]);

  useEffect(() => {
    broadcastPlaybackRef.current = broadcastPlaybackState;
  }, [broadcastPlaybackState]);

  useEffect(() => {
    broadcastQueueRef.current = broadcastQueueUpdated;
  }, [broadcastQueueUpdated]);

  // Hydrate Supabase Auth session & listen to sign-in/sign-out changes
  useEffect(() => {
    if (!isSupabaseConfigured || !supabase) return;
    let cancelled = false;

    getActiveSessionProfile()
      .then((userProfile) => {
        if (cancelled) return;
        setProfile(userProfile);
      })
      .catch(() => {
        if (!cancelled) setProfile(null);
      });

    const { data: listener } = supabase.auth.onAuthStateChange((_event, session) => {
      if (cancelled) return;
      if (session?.user) {
        setProfile(mapUserToProfile(session.user));
      } else {
        setProfile(null);
        setRoomSnapshot(null);
        setSharedPlayback(null);
        setSharedQueue([]);
        if (isSupabaseConfigured) {
          setPlaylists([]);
          setLikedIds(new Set());
          setRecentlyPlayed([]);
        }
        setNeedsJoinListening(false);
        setSyncAttribution(null);
        cancelPendingSeekSync();
        lastAppliedVersionRef.current = 0;
        sharedPlaybackRef.current = null;
        setUploadedTracks((prev) => prev.filter((t) => t.source === 'local'));
        setIsPlaying(false);
        clearAudioRef.current();
      }
    });

    return () => {
      cancelled = true;
      listener.subscription.unsubscribe();
    };
  }, [cancelPendingSeekSync]);

  // Remember room membership after refreshing or signing back in
  useEffect(() => {
    if (!isSupabaseConfigured || !profile) return;
    let cancelled = false;

    fetchMyRoom()
      .then((snapshot) => {
        if (cancelled) return;
        setRoomSnapshot(snapshot);
        setRoomError(null);
      })
      .catch((err) => {
        if (cancelled) return;
        setRoomError(err instanceof Error ? err.message : 'Could not restore room membership.');
      });

    return () => {
      cancelled = true;
    };
  }, [profile]);

  // Load room-scoped songs & shared playlists whenever the active room changes
  useEffect(() => {
    if (!isSupabaseConfigured || !activeRoomId) return;
    let cancelled = false;

    fetchUploadedSongs(activeRoomId)
      .then((persisted) => {
        if (cancelled) return;
        setUploadedTracks((prev) => {
          const localOnly = prev.filter((t) => t.source === 'local');
          return [...localOnly, ...persisted];
        });
        if (persisted.length > 0) {
          setCurrentTrackId((prev) => prev ?? persisted[0].id);
        }
        setLoadError(null);
      })
      .catch((err) => {
        if (cancelled) return;
        setLoadError(err instanceof Error ? err.message : 'Unable to fetch room songs.');
      });

    fetchRoomPlaylists(activeRoomId)
      .then((next) => {
        if (!cancelled) setPlaylists(next);
      })
      .catch(() => {
        // Keep current state on transient failure
      });

    return () => {
      cancelled = true;
    };
  }, [activeRoomId]);

  // Load private per-user favorites & recently played songs when authenticated
  useEffect(() => {
    if (!isSupabaseConfigured || !profile) return;
    let cancelled = false;

    fetchMyFavorites()
      .then((favSet) => {
        if (!cancelled) setLikedIds(favSet);
      })
      .catch(() => {
        // Keep current state on transient error
      });

    fetchMyRecentlyPlayed()
      .then((recents) => {
        if (!cancelled) setRecentlyPlayed(recents);
      })
      .catch(() => {
        // Keep current state on transient error
      });

    return () => {
      cancelled = true;
    };
  }, [profile]);

  const currentTrackIndex = useMemo(() => {
    if (!currentTrackId || tracks.length === 0) return -1;
    const idx = tracks.findIndex((t) => t.id === currentTrackId);
    return idx >= 0 ? idx : 0;
  }, [tracks, currentTrackId]);

  const currentTrack: Track | null =
    currentTrackIndex >= 0 ? tracks[currentTrackIndex] : tracks[0] ?? null;

  const handleTrackAudioUrlRefreshed = useCallback((trackId: string, freshUrl: string) => {
    setUploadedTracks((prev) =>
      prev.map((t) => (t.id === trackId ? { ...t, audioUrl: freshUrl } : t)),
    );
  }, []);

  const handleTrackEndedOverrideRef = useRef<() => boolean>(() => false);

  const handleAutoplayBlocked = useCallback(() => {
    if (!isSyncActiveRef.current) return;
    setNeedsJoinListening(true);
    const actor = sharedPlaybackRef.current?.updated_by_name;
    setAnnouncement(
      actor
        ? `${actor} started listening together. Tap Join Listening to sync your audio.`
        : 'Browser blocked autoplay. Tap Join Listening to hear the room track in sync.',
    );
  }, []);

  const handlePlaybackStarted = useCallback(() => {
    setNeedsJoinListening(false);
    if (currentTrackId) {
      const target = tracks.find((t) => t.id === currentTrackId);
      if (target) {
        const entry: RecentlyPlayedEntry = { songId: currentTrackId, playedAt: new Date().toISOString() };
        setRecentlyPlayed((prev) => {
          const next = [entry, ...prev.filter((e) => e.songId !== currentTrackId)].slice(0, 25);
          if (!isSupabaseConfigured) writeLocalRecents(next);
          return next;
        });
        if (isSupabaseConfigured && profile && target.source === 'supabase') {
          void recordRemoteRecentlyPlayed(currentTrackId)
            .then((serverRecents) => {
              if (serverRecents.length > 0) setRecentlyPlayed(serverRecents);
            })
            .catch(() => {
              // Ignore transient history error
            });
        }
      }
    }
  }, [currentTrackId, profile, tracks]);

  const {
    audioRef,
    currentTime,
    duration: playbackDuration,
    isBuffering,
    playbackError,
    errorTrackId,
    seek: localSeek,
    getActualTime,
    playNext: localPlayNext,
    playPrev: localPlayPrev,
    selectTrackAndReset,
    selectTrackAndSeek,
    joinListeningNow,
    retryCurrentTrack,
    clearAudio,
    audioHandlers,
  } = useSoloAudioPlayer({
    tracks,
    currentTrack,
    currentTrackIndex,
    isPlaying,
    setIsPlaying,
    volume,
    isMuted,
    repeatMode,
    isShuffled,
    onTrackIdChange: setCurrentTrackId,
    onTrackAudioUrlRefreshed: handleTrackAudioUrlRefreshed,
    onNotify: setAnnouncement,
    onTrackEndedOverride: () => handleTrackEndedOverrideRef.current(),
    onAutoplayBlocked: handleAutoplayBlocked,
    onPlaybackStarted: handlePlaybackStarted,
  });

  useEffect(() => {
    clearAudioRef.current = clearAudio;
  }, [clearAudio]);

  // Apply an incoming authoritative shared playback snapshot without triggering any outgoing RPC
  const applyRemoteSnapshot = useCallback(
    (
      snapshot: RoomPlaybackSnapshot,
      options?: { forceReconcile?: boolean; offsetOverrideMs?: number },
    ) => {
      if (typeof options?.offsetOverrideMs === 'number' && Number.isFinite(options.offsetOverrideMs)) {
        serverOffsetMsRef.current = options.offsetOverrideMs;
      }
      const incoming = snapshot.state;
      if (!incoming) return;

      const force = Boolean(options?.forceReconcile);
      if (incoming.version < lastAppliedVersionRef.current) {
        return;
      }
      if (incoming.version === lastAppliedVersionRef.current && !force) {
        return;
      }

      lastAppliedVersionRef.current = incoming.version;
      sharedPlaybackRef.current = incoming;
      setSharedPlayback(incoming);

      if (incoming.updated_by_name) {
        const isSelfAction = Boolean(profile && incoming.updated_by === profile.id);
        const label = incoming.is_playing
          ? `${isSelfAction ? 'You' : incoming.updated_by_name} playing together`
          : `${isSelfAction ? 'You' : incoming.updated_by_name} paused playback`;
        setSyncAttribution(label);
      }

      // Listen Solo stays 100% independent — cache shared state without touching local playback
      if (!isSyncActiveRef.current) return;

      const targetId = incoming.current_song_id;
      if (!targetId) {
        setIsPlaying(false);
        return;
      }

      const targetTrack = tracks.find((t) => t.id === targetId);
      if (!targetTrack) {
        if (activeRoomId) {
          void loadRoomSongs(activeRoomId);
        }
        return;
      }

      const expectedPos = computeExpectedPosition(
        incoming,
        serverOffsetMsRef.current,
        targetTrack?.duration,
      );

      const sameTrack = currentTrack?.id === targetId;
      const actualTime = getActualTime();
      const drift = Math.abs(actualTime - expectedPos);

      if (!incoming.is_playing) {
        setNeedsJoinListening(false);
      }

      if (!sameTrack) {
        selectTrackAndSeek(targetId, expectedPos, incoming.is_playing);
      } else {
        if (drift > 0.35 || !incoming.is_playing || force) {
          localSeek(expectedPos);
        }
        setIsPlaying(incoming.is_playing);
      }
    },
    [
      activeRoomId,
      currentTrack?.id,
      getActualTime,
      loadRoomSongs,
      localSeek,
      profile,
      selectTrackAndSeek,
      tracks,
    ],
  );

  useEffect(() => {
    applyRemoteSnapshotRef.current = applyRemoteSnapshot;
  }, [applyRemoteSnapshot]);

  // Fetch authoritative shared playback state & clock offset from server
  const resyncSharedPlayback = useCallback(
    async (forceReconcile = true) => {
      if (!isSupabaseConfigured || !activeRoomId || !profile) return;
      try {
        const [result, queueItems] = await Promise.all([
          fetchRoomPlaybackState(activeRoomId),
          fetchRoomQueue(activeRoomId).catch(() => null),
        ]);
        if (queueItems !== null) {
          setSharedQueue(queueItems);
        }
        if (!result) return;
        serverOffsetMsRef.current = result.offsetMs;
        if (result.snapshot.state) {
          applyRemoteSnapshotRef.current(result.snapshot, {
            forceReconcile,
            offsetOverrideMs: result.offsetMs,
          });
        }
      } catch {
        // Offline / temporary reconnect failure handled by connection badge & next reconnect
      }
    },
    [activeRoomId, profile],
  );

  useEffect(() => {
    resyncSharedPlaybackRef.current = (forceReconcile = true) => {
      void resyncSharedPlayback(forceReconcile);
    };
  }, [resyncSharedPlayback]);

  // Push an explicit Listen Together user action atomically & distribute via Realtime broadcast
  const pushSyncAction = useCallback(
    async (params: {
      songId: string | null;
      isPlaying: boolean;
      positionSeconds: number;
      onlyIfVersion?: number | null;
    }) => {
      if (!isSupabaseConfigured || !activeRoomId || !profile) return;
      try {
        const result = await pushRoomPlaybackState({
          roomId: activeRoomId,
          currentSongId: params.songId,
          isPlaying: params.isPlaying,
          positionSeconds: Math.max(0, params.positionSeconds),
          onlyIfVersion: params.onlyIfVersion ?? null,
          actorName: profile.displayName,
        });
        serverOffsetMsRef.current = result.offsetMs;
        if (result.snapshot.state) {
          applyRemoteSnapshotRef.current(result.snapshot, {
            forceReconcile: !result.applied,
            offsetOverrideMs: result.offsetMs,
          });
          if (result.applied) {
            broadcastPlaybackRef.current(result.snapshot.state, result.snapshot.server_now);
          }
        }
      } catch (err) {
        setAnnouncement(
          err instanceof Error ? err.message : 'Unable to sync playback with the room right now.',
        );
      }
    },
    [activeRoomId, profile],
  );

  // Version-guarded end-of-track auto-advance for Listen Together AND local solo queue advancement
  useEffect(() => {
    handleTrackEndedOverrideRef.current = () => {
      if (!isSyncActiveRef.current) {
        // Listen Solo: honor solo repeat_mode & separate solo queue
        if (repeatMode === 'one') return false;
        const queue = soloQueueRef.current;
        if (queue.length === 0) return false;

        const pickIdx =
          isShuffled && queue.length > 1
            ? (() => {
                const nonSame = queue
                  .map((item, i) => ({ item, i }))
                  .filter(({ item }) => item.songId !== currentTrack?.id);
                const pool = nonSame.length > 0 ? nonSame : queue.map((item, i) => ({ item, i }));
                return pool[Math.floor(Math.random() * pool.length)].i;
              })()
            : 0;
        const chosen = queue[pickIdx];
        const remaining = queue.filter((_, i) => i !== pickIdx);
        const nextSoloQueue =
          repeatMode === 'all' && currentTrack
            ? [
                ...remaining,
                {
                  id: `solo-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
                  songId: currentTrack.id,
                  addedByName: profile?.displayName || 'You',
                },
              ]
            : remaining;
        setSoloQueue(nextSoloQueue);
        selectTrackAndReset(chosen.songId, true);
        return true;
      }

      if (!activeRoomId || !profile || tracks.length === 0) return true;
      const expectedVersion = lastAppliedVersionRef.current;

      // Single-winner atomic server queue advancement (prevents double-skip when both devices finish together)
      void advanceRoomQueue(activeRoomId, expectedVersion, profile.displayName)
        .then((res) => {
          serverOffsetMsRef.current = res.offsetMs;
          if (!res.snapshot.state || res.snapshot.state.version >= lastAppliedVersionRef.current) {
            setSharedQueue(res.queue);
          }
          if (res.snapshot.state) {
            applyRemoteSnapshotRef.current(res.snapshot, {
              forceReconcile: !res.applied,
              offsetOverrideMs: res.offsetMs,
            });
            if (res.applied) {
              broadcastPlaybackRef.current(res.snapshot.state, res.snapshot.server_now);
              broadcastQueueRef.current(res.queue);
            }
          }
        })
        .catch(() => {
          // Transient error handled cleanly by next resync
        });
      return true;
    };
  }, [
    activeRoomId,
    currentTrack,
    isShuffled,
    profile,
    repeatMode,
    selectTrackAndReset,
    tracks.length,
  ]);

  // Periodic drift correction while playing in Listen Together mode
  useEffect(() => {
    if (!isSyncActive || !sharedPlayback?.is_playing || needsJoinListening) return;

    const correctDrift = () => {
      if (Date.now() < pendingSeekUntilRef.current) return;
      const state = sharedPlaybackRef.current;
      if (!state || !state.is_playing || !state.current_song_id) return;
      if (currentTrack?.id !== state.current_song_id) return;
      const expected = computeExpectedPosition(
        state,
        serverOffsetMsRef.current,
        playbackDuration || currentTrack.duration,
      );
      const actual = getActualTime();
      if (Math.abs(actual - expected) > 0.35) {
        localSeek(expected);
      }
    };

    const id = window.setInterval(correctDrift, 1500);
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        correctDrift();
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      window.clearInterval(id);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [
    currentTrack,
    getActualTime,
    isSyncActive,
    localSeek,
    needsJoinListening,
    playbackDuration,
    sharedPlayback?.is_playing,
  ]);

  // Reconcile pending remote track once room songs finish loading after reconnect / late join
  useEffect(() => {
    if (!isSyncActive) return;
    const state = sharedPlaybackRef.current;
    if (!state?.current_song_id || currentTrack?.id === state.current_song_id) return;
    if (!tracks.some((t) => t.id === state.current_song_id)) return;
    applyRemoteSnapshotRef.current(
      { state, server_now: state.updated_at },
      { forceReconcile: true },
    );
  }, [currentTrack?.id, isSyncActive, tracks]);

  // Reset shared playback cache whenever the active room changes
  useEffect(() => {
    lastAppliedVersionRef.current = 0;
    sharedPlaybackRef.current = null;
    if (!activeRoomId || !isSupabaseConfigured || !profile) return;
    let cancelled = false;
    void Promise.all([
      fetchRoomPlaybackState(activeRoomId),
      fetchRoomQueue(activeRoomId).catch(() => null),
    ])
      .then(([result, queueItems]) => {
        if (cancelled) return;
        if (queueItems !== null) {
          setSharedQueue(queueItems);
        }
        if (!result) return;
        serverOffsetMsRef.current = result.offsetMs;
        if (result.snapshot.state) {
          applyRemoteSnapshotRef.current(result.snapshot, {
            forceReconcile: true,
            offsetOverrideMs: result.offsetMs,
          });
        }
      })
      .catch(() => {
        // Offline / transient error handled on next reconnect
      });
    return () => {
      cancelled = true;
    };
  }, [activeRoomId, profile]);

  useEffect(() => {
    const viewLabel =
      activeView === 'library'
        ? 'Library'
        : activeView === 'playlists'
          ? 'Playlists'
          : 'Shared Room';
    document.title = `${viewLabel} | SyncPlay`;
  }, [activeView]);

  useEffect(() => {
    const urls = createdUrlsRef.current;
    return () => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
      if (seekSyncTimerRef.current !== null) {
        window.clearTimeout(seekSyncTimerRef.current);
      }
      urls.forEach((url) => URL.revokeObjectURL(url));
    };
  }, []);

  // Sync modals
  useEffect(() => {
    const dialog = roomDialogRef.current;
    if (!dialog) return;
    if (roomSheetOpen && !dialog.open) dialog.showModal();
    else if (!roomSheetOpen && dialog.open) dialog.close();
  }, [roomSheetOpen]);

  useEffect(() => {
    const dialog = deleteDialogRef.current;
    if (!dialog) return;
    if (pendingDeleteTrack && !dialog.open) dialog.showModal();
    else if (!pendingDeleteTrack && dialog.open) dialog.close();
  }, [pendingDeleteTrack]);

  useEffect(() => {
    const dialog = leaveDialogRef.current;
    if (!dialog) return;
    if (leaveConfirmOpen && !dialog.open) dialog.showModal();
    else if (!leaveConfirmOpen && dialog.open) dialog.close();
  }, [leaveConfirmOpen]);

  // Safari fallback for closedby="any" on room sheet dialog
  useEffect(() => {
    const dialog = roomDialogRef.current;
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

  // Keyboard shortcuts
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (
        event.defaultPrevented ||
        uploadModalOpen ||
        authModalOpen ||
        roomSheetOpen ||
        mobileMenuOpen ||
        Boolean(pendingDeleteTrack) ||
        leaveConfirmOpen ||
        queueOpen
      ) {
        return;
      }
      const target = event.target as HTMLElement | null;
      const tag = target?.tagName?.toLowerCase();
      if (
        tag === 'input' ||
        tag === 'textarea' ||
        tag === 'select' ||
        tag === 'button' ||
        tag === 'a' ||
        target?.isContentEditable
      ) {
        return;
      }
      if (event.code === 'Space' && currentTrack) {
        event.preventDefault();
        togglePlayPauseRef.current();
      } else if (event.key.toLowerCase() === 'm') {
        setIsMuted((prev) => !prev);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    uploadModalOpen,
    authModalOpen,
    roomSheetOpen,
    mobileMenuOpen,
    pendingDeleteTrack,
    leaveConfirmOpen,
    queueOpen,
    currentTrack,
  ]);

  const handleOpenAuth = useCallback((mode: 'signin' | 'signup') => {
    setAuthModalMode(mode);
    setAuthModalOpen(true);
  }, []);

  const handleAuthenticated = useCallback(
    (newProfile: AuthProfile) => {
      setProfile(newProfile);
      showToast(`Signed in as ${newProfile.displayName}`);
      if (pendingInviteCode) {
        setActiveView('room');
      }
    },
    [pendingInviteCode, showToast],
  );

  const handleSignOut = useCallback(async () => {
    try {
      await signOutUser();
      setProfile(null);
      setRoomSnapshot(null);
      setSharedPlayback(null);
      setSharedQueue([]);
      if (isSupabaseConfigured) {
        setPlaylists([]);
        setLikedIds(new Set());
        setRecentlyPlayed([]);
      }
      setNeedsJoinListening(false);
      setSyncAttribution(null);
      cancelPendingSeekSync();
      lastAppliedVersionRef.current = 0;
      sharedPlaybackRef.current = null;
      setUploadedTracks((prev) => prev.filter((t) => t.source === 'local'));
      setIsPlaying(false);
      clearAudio();
      showToast('Signed out');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Sign-out failed.');
    }
  }, [cancelPendingSeekSync, clearAudio, showToast]);

  const handleCreateRoom = useCallback(
    async (name: string) => {
      setIsRoomBusy(true);
      setRoomError(null);
      try {
        const snapshot = await createPrivateRoom(name);
        setRoomSnapshot(snapshot);
        setPendingInviteCode(null);
        clearInviteFromUrl();
        setActiveView('room');
        showToast(`Created room "${snapshot.room.name}" (${snapshot.room.invite_code})`);
      } catch (err) {
        setRoomError(err instanceof Error ? err.message : 'Could not create room.');
      } finally {
        setIsRoomBusy(false);
      }
    },
    [showToast],
  );

  const handleJoinRoom = useCallback(
    async (codeOrLink: string) => {
      setIsRoomBusy(true);
      setRoomError(null);
      try {
        const snapshot = await joinRoomByInviteCode(codeOrLink);
        setRoomSnapshot(snapshot);
        setPendingInviteCode(null);
        clearInviteFromUrl();
        setActiveView('room');
        showToast(`Joined "${snapshot.room.name}"`);
      } catch (err) {
        setRoomError(err instanceof Error ? err.message : 'Could not join room.');
      } finally {
        setIsRoomBusy(false);
      }
    },
    [showToast],
  );

  const handleConfirmLeaveRoom = useCallback(async () => {
    if (!roomSnapshot) return;
    setIsLeavingRoom(true);
    try {
      await leavePrivateRoom(roomSnapshot.room.id);
      setRoomSnapshot(null);
      setSharedPlayback(null);
      setSharedQueue([]);
      if (isSupabaseConfigured) {
        setPlaylists([]);
        setLikedIds(new Set());
        setRecentlyPlayed([]);
      }
      setNeedsJoinListening(false);
      setSyncAttribution(null);
      cancelPendingSeekSync();
      lastAppliedVersionRef.current = 0;
      sharedPlaybackRef.current = null;
      setUploadedTracks((prev) => prev.filter((t) => t.source === 'local'));
      setIsPlaying(false);
      clearAudio();
      setCurrentTrackId(sampleTracks[0]?.id ?? null);
      setLeaveConfirmOpen(false);
      showToast('Left private room');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not leave room.');
    } finally {
      setIsLeavingRoom(false);
    }
  }, [cancelPendingSeekSync, clearAudio, roomSnapshot, sampleTracks, showToast]);

  const recordSongPlayed = useCallback(
    (trackId: string) => {
      const target = tracks.find((t) => t.id === trackId);
      if (!target) return;
      const entry: RecentlyPlayedEntry = {
        songId: trackId,
        playedAt: new Date().toISOString(),
      };
      setRecentlyPlayed((prev) => {
        const next = [entry, ...prev.filter((e) => e.songId !== trackId)].slice(0, 25);
        if (!isSupabaseConfigured) {
          writeLocalRecents(next);
        }
        return next;
      });
      if (isSupabaseConfigured && profile && target.source === 'supabase') {
        void recordRemoteRecentlyPlayed(trackId)
          .then((serverRecents) => {
            if (serverRecents.length > 0) setRecentlyPlayed(serverRecents);
          })
          .catch(() => {
            // Keep optimistic local recents on transient failure
          });
      }
    },
    [profile, tracks],
  );

  const handlePlayTrack = useCallback(
    (trackId: string) => {
      cancelPendingSeekSync();
      const found = tracks.find((t) => t.id === trackId);
      if (currentTrack && trackId === currentTrack.id) {
        if (playbackError) {
          retryCurrentTrack();
          return;
        }
        const nextPlaying = !isPlaying;
        setNeedsJoinListening(false);
        setIsPlaying(nextPlaying);
        if (isSyncActiveRef.current) {
          void pushSyncAction({
            songId: trackId,
            isPlaying: nextPlaying,
            positionSeconds: getActualTime(),
          });
        }
        return;
      }
      setNeedsJoinListening(false);
      selectTrackAndReset(trackId, true);
      recordSongPlayed(trackId);
      if (found) {
        setAnnouncement(`Now playing ${found.title} by ${found.artist}`);
      }
      if (isSyncActiveRef.current) {
        void pushSyncAction({
          songId: trackId,
          isPlaying: true,
          positionSeconds: 0,
        });
      }
    },
    [
      cancelPendingSeekSync,
      currentTrack,
      getActualTime,
      isPlaying,
      playbackError,
      pushSyncAction,
      retryCurrentTrack,
      selectTrackAndReset,
      recordSongPlayed,
      tracks,
    ],
  );

  const handleTogglePlayPause = useCallback(() => {
    if (!currentTrack) return;
    cancelPendingSeekSync();
    if (!isPlaying && playbackError) {
      retryCurrentTrack();
      setAnnouncement(`Retrying ${currentTrack.title}`);
      return;
    }
    const nextPlaying = !isPlaying;
    setNeedsJoinListening(false);
    setIsPlaying(nextPlaying);
    setAnnouncement(nextPlaying ? `Playing ${currentTrack.title}` : `Paused ${currentTrack.title}`);
    if (isSyncActiveRef.current) {
      void pushSyncAction({
        songId: currentTrack.id,
        isPlaying: nextPlaying,
        positionSeconds: getActualTime(),
      });
    }
  }, [cancelPendingSeekSync, currentTrack, getActualTime, isPlaying, playbackError, pushSyncAction, retryCurrentTrack]);

  useEffect(() => {
    togglePlayPauseRef.current = handleTogglePlayPause;
  }, [handleTogglePlayPause]);

  const handlePlayTogether = useCallback(() => {
    if (!currentTrack) return;
    cancelPendingSeekSync();
    if (listeningMode !== 'together') {
      isSyncActiveRef.current = Boolean(isSupabaseConfigured && activeRoomId && profile);
      setListeningMode('together');
    }
    const startPos = getActualTime();
    setNeedsJoinListening(false);
    setIsPlaying(true);
    setAnnouncement(`Playing ${currentTrack.title} together`);
    if (isSupabaseConfigured && activeRoomId && profile) {
      void pushSyncAction({
        songId: currentTrack.id,
        isPlaying: true,
        positionSeconds: startPos,
      });
    }
  }, [activeRoomId, cancelPendingSeekSync, currentTrack, getActualTime, listeningMode, profile, pushSyncAction]);

  const handleJoinListening = useCallback(() => {
    const state = sharedPlaybackRef.current;
    if (!state || !state.current_song_id) {
      setNeedsJoinListening(false);
      return;
    }
    const targetTrack = tracks.find((t) => t.id === state.current_song_id);
    const expectedPos = computeExpectedPosition(
      state,
      serverOffsetMsRef.current,
      targetTrack?.duration,
    );
    setNeedsJoinListening(false);
    if (currentTrack?.id !== state.current_song_id) {
      selectTrackAndSeek(state.current_song_id, expectedPos, true);
    } else {
      joinListeningNow(expectedPos);
    }
    setAnnouncement('Joined shared playback');
  }, [currentTrack?.id, joinListeningNow, selectTrackAndSeek, tracks]);

  const handleSeek = useCallback(
    (seconds: number) => {
      localSeek(seconds);
      if (!isSyncActiveRef.current || !currentTrack) return;
      if (seekSyncTimerRef.current !== null) {
        window.clearTimeout(seekSyncTimerRef.current);
      }
      pendingSeekUntilRef.current = Date.now() + 2500;
      const songId = currentTrack.id;
      const playState = isPlaying;
      seekSyncTimerRef.current = window.setTimeout(() => {
        seekSyncTimerRef.current = null;
        if (!isSyncActiveRef.current) {
          pendingSeekUntilRef.current = 0;
          return;
        }
        void pushSyncAction({
          songId,
          isPlaying: playState,
          positionSeconds: seconds,
        }).finally(() => {
          if (seekSyncTimerRef.current === null) {
            pendingSeekUntilRef.current = 0;
          }
        });
      }, 80);
    },
    [currentTrack, isPlaying, localSeek, pushSyncAction],
  );

  const handleNext = useCallback(() => {
    cancelPendingSeekSync();
    if (!isSyncActiveRef.current) {
      const queue = soloQueueRef.current;
      if (queue.length > 0) {
        const pickIdx =
          isShuffled && queue.length > 1
            ? (() => {
                const nonSame = queue
                  .map((item, i) => ({ item, i }))
                  .filter(({ item }) => item.songId !== currentTrack?.id);
                const pool = nonSame.length > 0 ? nonSame : queue.map((item, i) => ({ item, i }));
                return pool[Math.floor(Math.random() * pool.length)].i;
              })()
            : 0;
        const chosen = queue[pickIdx];
        const remaining = queue.filter((_, i) => i !== pickIdx);
        setSoloQueue(
          repeatMode === 'all' && currentTrack
            ? [
                ...remaining,
                {
                  id: `solo-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
                  songId: currentTrack.id,
                  addedByName: profile?.displayName || 'You',
                },
              ]
            : remaining,
        );
        selectTrackAndReset(chosen.songId, isPlaying);
        return;
      }
      localPlayNext();
      return;
    }

    if (sharedQueueRef.current.length > 0 && activeRoomId && profile) {
      setNeedsJoinListening(false);
      void advanceRoomQueue(activeRoomId, null, profile.displayName)
        .then((res) => {
          serverOffsetMsRef.current = res.offsetMs;
          if (!res.snapshot.state || res.snapshot.state.version >= lastAppliedVersionRef.current) {
            setSharedQueue(res.queue);
          }
          if (res.snapshot.state) {
            applyRemoteSnapshotRef.current(res.snapshot, {
              forceReconcile: true,
              offsetOverrideMs: res.offsetMs,
            });
            if (res.applied) {
              broadcastPlaybackRef.current(res.snapshot.state, res.snapshot.server_now);
              broadcastQueueRef.current(res.queue);
            }
          }
        })
        .catch(() => {
          showToast('Could not advance shared queue right now.');
        });
      return;
    }

    if (tracks.length === 0) return;
    const syncedShuffle = Boolean(sharedPlaybackRef.current?.is_shuffled);
    const nextIdx =
      syncedShuffle && tracks.length > 1
        ? (() => {
            let pick = currentTrackIndex;
            while (pick === currentTrackIndex) {
              pick = Math.floor(Math.random() * tracks.length);
            }
            return pick;
          })()
        : (Math.max(0, currentTrackIndex) + 1) % tracks.length;
    const nextTrack = tracks[nextIdx];
    setNeedsJoinListening(false);
    selectTrackAndReset(nextTrack.id, isPlaying);
    void pushSyncAction({
      songId: nextTrack.id,
      isPlaying,
      positionSeconds: 0,
    });
  }, [
    activeRoomId,
    cancelPendingSeekSync,
    currentTrack,
    currentTrackIndex,
    isPlaying,
    isShuffled,
    localPlayNext,
    profile,
    pushSyncAction,
    repeatMode,
    selectTrackAndReset,
    showToast,
    tracks,
  ]);

  const handlePrev = useCallback(() => {
    cancelPendingSeekSync();
    if (!isSyncActiveRef.current) {
      localPlayPrev();
      return;
    }
    if (tracks.length === 0 || !currentTrack) return;
    if (getActualTime() > 3) {
      localSeek(0);
      void pushSyncAction({
        songId: currentTrack.id,
        isPlaying,
        positionSeconds: 0,
      });
      return;
    }
    const prevIdx = (Math.max(0, currentTrackIndex) - 1 + tracks.length) % tracks.length;
    const prevTrack = tracks[prevIdx];
    setNeedsJoinListening(false);
    selectTrackAndReset(prevTrack.id, isPlaying);
    void pushSyncAction({
      songId: prevTrack.id,
      isPlaying,
      positionSeconds: 0,
    });
  }, [
    cancelPendingSeekSync,
    currentTrack,
    currentTrackIndex,
    getActualTime,
    isPlaying,
    localPlayPrev,
    localSeek,
    pushSyncAction,
    selectTrackAndReset,
    tracks,
  ]);

  const handleVolumeChange = useCallback(
    (nextVolume: number) => {
      setVolume(nextVolume);
      if (nextVolume > 0 && isMuted) setIsMuted(false);
    },
    [isMuted],
  );

  const handleToggleMute = useCallback(() => {
    setIsMuted((prev) => !prev);
  }, []);

  const handleToggleLike = useCallback(
    (trackId: string) => {
      const track = tracks.find((t) => t.id === trackId);
      const willFavorite = !likedIds.has(trackId);
      setLikedIds((prev) => {
        const next = new Set(prev);
        if (willFavorite) {
          next.add(trackId);
          if (track) setAnnouncement(`Added ${track.title} to personal favorites`);
        } else {
          next.delete(trackId);
          if (track) setAnnouncement(`Removed ${track.title} from personal favorites`);
        }
        if (!isSupabaseConfigured) {
          writeLocalFavorites(next);
        }
        return next;
      });
      if (isSupabaseConfigured && profile && track?.source === 'supabase') {
        void setMyFavorite(profile.id, trackId, willFavorite).catch((err) => {
          showToast(err instanceof Error ? err.message : 'Could not update favorite.');
          setLikedIds((prev) => {
            const reverted = new Set(prev);
            if (willFavorite) reverted.delete(trackId);
            else reverted.add(trackId);
            return reverted;
          });
        });
      }
    },
    [likedIds, profile, showToast, tracks],
  );

  const handleSetRepeatMode = useCallback(
    (next: RepeatMode) => {
      const label =
        next === 'off'
          ? 'Repeat off'
          : next === 'all'
            ? 'Repeat queue enabled'
            : 'Repeat song enabled';
      if (isSyncActiveRef.current && activeRoomId && profile) {
        void pushRoomPlaybackModes({
          roomId: activeRoomId,
          repeatMode: next,
          actorName: profile.displayName,
        })
          .then((res) => {
            serverOffsetMsRef.current = res.offsetMs;
            if (res.snapshot.state) {
              applyRemoteSnapshotRef.current(res.snapshot, {
                forceReconcile: true,
                offsetOverrideMs: res.offsetMs,
              });
              broadcastPlaybackRef.current(res.snapshot.state, res.snapshot.server_now);
            }
            showToast(label);
          })
          .catch(() => showToast('Could not update shared repeat mode.'));
        return;
      }
      setRepeatMode(next);
      showToast(label);
    },
    [activeRoomId, profile, showToast],
  );

  const handleCycleRepeat = useCallback(() => {
    const current: RepeatMode = isSyncActiveRef.current
      ? (sharedPlaybackRef.current?.repeat_mode ?? 'off')
      : repeatMode;
    const next: RepeatMode = current === 'off' ? 'all' : current === 'all' ? 'one' : 'off';
    handleSetRepeatMode(next);
  }, [handleSetRepeatMode, repeatMode]);

  const handleToggleShuffle = useCallback(() => {
    if (isSyncActiveRef.current && activeRoomId && profile) {
      const next = !sharedPlaybackRef.current?.is_shuffled;
      void pushRoomPlaybackModes({
        roomId: activeRoomId,
        isShuffled: next,
        actorName: profile.displayName,
      })
        .then((res) => {
          serverOffsetMsRef.current = res.offsetMs;
          if (res.snapshot.state) {
            applyRemoteSnapshotRef.current(res.snapshot, {
              forceReconcile: true,
              offsetOverrideMs: res.offsetMs,
            });
            broadcastPlaybackRef.current(res.snapshot.state, res.snapshot.server_now);
          }
          showToast(next ? 'Shared shuffle enabled' : 'Shared shuffle off');
        })
        .catch(() => showToast('Could not update shared shuffle mode.'));
      return;
    }
    setIsShuffled((prev) => {
      const next = !prev;
      showToast(next ? 'Solo shuffle enabled' : 'Solo shuffle off');
      return next;
    });
  }, [activeRoomId, profile, showToast]);

  const handleAddToQueue = useCallback(
    (trackId: string) => {
      const found = tracks.find((t) => t.id === trackId);
      if (!found) return;
      if (isSyncActiveRef.current && activeRoomId && profile) {
        setIsQueueBusy(true);
        void addSongToRoomQueue(activeRoomId, trackId, profile.displayName)
          .then((nextQueue) => {
            setSharedQueue(nextQueue);
            broadcastQueueRef.current(nextQueue);
            showToast(`Added "${found.title}" to shared queue`);
          })
          .catch((err) => {
            showToast(err instanceof Error ? err.message : 'Could not add song to shared queue.');
          })
          .finally(() => setIsQueueBusy(false));
        return;
      }
      setSoloQueue((prev) => [
        ...prev,
        {
          id: `solo-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          songId: trackId,
          addedByName: profile?.displayName || 'You',
        },
      ]);
      showToast(`Added "${found.title}" to solo queue`);
    },
    [activeRoomId, profile, showToast, tracks],
  );

  const handleRemoveQueueItem = useCallback(
    (itemId: string) => {
      if (isSyncActiveRef.current && activeRoomId) {
        setIsQueueBusy(true);
        void removeItemFromRoomQueue(activeRoomId, itemId)
          .then((nextQueue) => {
            setSharedQueue(nextQueue);
            broadcastQueueRef.current(nextQueue);
          })
          .catch((err) => {
            showToast(err instanceof Error ? err.message : 'Could not remove queued song.');
          })
          .finally(() => setIsQueueBusy(false));
        return;
      }
      setSoloQueue((prev) => prev.filter((item) => item.id !== itemId));
    },
    [activeRoomId, showToast],
  );

  const handleMoveQueueItem = useCallback(
    (itemId: string, direction: 'up' | 'down') => {
      const delta = direction === 'up' ? -1 : 1;
      if (isSyncActiveRef.current && activeRoomId) {
        const current = sharedQueueRef.current;
        const idx = current.findIndex((i) => i.id === itemId);
        const swapIdx = idx + delta;
        if (idx < 0 || swapIdx < 0 || swapIdx >= current.length) return;
        const nextOrder = [...current];
        const [moved] = nextOrder.splice(idx, 1);
        nextOrder.splice(swapIdx, 0, moved);
        setSharedQueue(nextOrder.map((item, position) => ({ ...item, position })));
        setIsQueueBusy(true);
        void reorderRoomQueueItems(
          activeRoomId,
          nextOrder.map((i) => i.id),
        )
          .then((serverQueue) => {
            setSharedQueue(serverQueue);
            broadcastQueueRef.current(serverQueue);
          })
          .catch((err) => {
            showToast(err instanceof Error ? err.message : 'Could not reorder shared queue.');
            void loadRoomQueue(activeRoomId);
          })
          .finally(() => setIsQueueBusy(false));
        return;
      }
      setSoloQueue((prev) => {
        const idx = prev.findIndex((i) => i.id === itemId);
        const swapIdx = idx + delta;
        if (idx < 0 || swapIdx < 0 || swapIdx >= prev.length) return prev;
        const copy = [...prev];
        const [moved] = copy.splice(idx, 1);
        copy.splice(swapIdx, 0, moved);
        return copy;
      });
    },
    [activeRoomId, loadRoomQueue, showToast],
  );

  const handleClearQueue = useCallback(() => {
    if (isSyncActiveRef.current && activeRoomId) {
      setIsQueueBusy(true);
      void clearRoomQueueItems(activeRoomId)
        .then((nextQueue) => {
          setSharedQueue(nextQueue);
          broadcastQueueRef.current(nextQueue);
          showToast('Cleared shared queue');
        })
        .catch((err) => showToast(err instanceof Error ? err.message : 'Could not clear queue.'))
        .finally(() => setIsQueueBusy(false));
      return;
    }
    setSoloQueue([]);
    showToast('Cleared solo queue');
  }, [activeRoomId, showToast]);

  const handlePlayQueueItem = useCallback(
    (item: DisplayQueueItem) => {
      cancelPendingSeekSync();
      if (isSyncActiveRef.current && activeRoomId) {
        setNeedsJoinListening(false);
        selectTrackAndReset(item.songId, true);
        void removeItemFromRoomQueue(activeRoomId, item.id)
          .then((nextQueue) => {
            setSharedQueue(nextQueue);
            broadcastQueueRef.current(nextQueue);
          })
          .catch(() => {
            // Queue refresh handled by next sync
          });
        void pushSyncAction({
          songId: item.songId,
          isPlaying: true,
          positionSeconds: 0,
        });
        return;
      }
      setSoloQueue((prev) => prev.filter((q) => q.id !== item.id));
      selectTrackAndReset(item.songId, true);
    },
    [activeRoomId, cancelPendingSeekSync, pushSyncAction, selectTrackAndReset],
  );

  const handleModeChange = useCallback(
    (mode: ListeningMode) => {
      cancelPendingSeekSync();
      const willSync = mode === 'together' && isSupabaseConfigured && Boolean(activeRoomId && profile);
      isSyncActiveRef.current = willSync;
      setListeningMode(mode);
      if (mode === 'solo') {
        setNeedsJoinListening(false);
        showToast('Switched to Listen Solo (independent playback)');
      } else {
        showToast(willSync ? 'Listen Together active — syncing playback' : 'Listen Together mode selected');
        if (willSync) {
          void resyncSharedPlayback(true);
        }
      }
    },
    [activeRoomId, cancelPendingSeekSync, profile, resyncSharedPlayback, showToast],
  );

  const handleTogglePartnerPreview = useCallback(() => {
    setPartnerConnectedPreview((prev) => {
      const next = !prev;
      showToast(next ? 'Previewing Alex in seat 2' : 'Previewing open seat 2');
      return next;
    });
  }, [showToast]);

  const displayRoomCode = isSupabaseConfigured
    ? roomSnapshot?.room.invite_code ?? null
    : ROOM_CODE;

  const occupiedSeats = isSupabaseConfigured
    ? roomSnapshot?.members.length ?? 0
    : partnerConnectedPreview
      ? 2
      : 1;

  const handleCopyInvite = useCallback(() => {
    const code = displayRoomCode || ROOM_CODE;
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(code).catch(() => {
        // Fallback silent
      });
    }
    setCopiedInvite(true);
    showToast(`Copied invite code ${code}`);
    window.setTimeout(() => setCopiedInvite(false), 2000);
  }, [displayRoomCode, showToast]);

  const handleCopyInviteLink = useCallback(() => {
    const code = displayRoomCode || ROOM_CODE;
    const link = buildInviteLink(code);
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(link).catch(() => {
        // Fallback silent
      });
    }
    setCopiedLink(true);
    showToast('Copied invitation link');
    window.setTimeout(() => setCopiedLink(false), 2000);
  }, [displayRoomCode, showToast]);

  const handleNavigate = useCallback((view: NavView) => {
    setActiveView(view);
    if (view !== 'playlists') setSelectedPlaylistId(null);
    setMobileMenuOpen(false);
  }, []);

  const handleSelectPlaylistFromSidebar = useCallback((playlistId: string) => {
    setActiveView('playlists');
    setSelectedPlaylistId(playlistId);
    setMobileMenuOpen(false);
  }, []);

  const handleCreatePlaylist = useCallback(
    (name: string, description: string) => {
      if (isSupabaseConfigured && activeRoomId && profile) {
        setIsLoadingPlaylists(true);
        void createSharedRoomPlaylist(activeRoomId, name, description, profile.displayName)
          .then((next) => {
            setPlaylists(next);
            notifyPlaylistsRef.current();
            showToast(`Created shared playlist "${name}"`);
          })
          .catch((err) => {
            showToast(err instanceof Error ? err.message : 'Could not create shared playlist.');
          })
          .finally(() => setIsLoadingPlaylists(false));
        return;
      }
      const seedIds = currentTrack ? [currentTrack.id] : [];
      const newPlaylist: Playlist = {
        id: `playlist-${Date.now()}`,
        name,
        description,
        trackIds: seedIds,
        accentTint: '#a78bfa',
        curator: profile?.displayName || 'You',
        isShared: false,
      };
      setPlaylists((prev) => [newPlaylist, ...prev]);
      showToast(`Created playlist "${name}"`);
    },
    [activeRoomId, currentTrack, profile, showToast],
  );

  const handleUpdatePlaylist = useCallback(
    (playlistId: string, name: string, description: string) => {
      if (isSupabaseConfigured && activeRoomId) {
        void updateSharedRoomPlaylist(playlistId, name, description)
          .then((next) => {
            setPlaylists(next);
            notifyPlaylistsRef.current();
            showToast(`Updated "${name}"`);
          })
          .catch((err) => showToast(err instanceof Error ? err.message : 'Could not update playlist.'));
        return;
      }
      setPlaylists((prev) =>
        prev.map((p) => (p.id === playlistId ? { ...p, name, description } : p)),
      );
      showToast(`Updated "${name}"`);
    },
    [activeRoomId, showToast],
  );

  const handleDeletePlaylist = useCallback(
    (playlistId: string) => {
      setSelectedPlaylistId((prev) => (prev === playlistId ? null : prev));
      if (isSupabaseConfigured && activeRoomId) {
        void deleteSharedRoomPlaylist(playlistId)
          .then((next) => {
            setPlaylists(next);
            notifyPlaylistsRef.current();
            showToast('Deleted shared playlist');
          })
          .catch((err) => showToast(err instanceof Error ? err.message : 'Could not delete playlist.'));
        return;
      }
      setPlaylists((prev) => prev.filter((p) => p.id !== playlistId));
      showToast('Deleted playlist');
    },
    [activeRoomId, showToast],
  );

  const handleAddTrackToPlaylist = useCallback(
    (playlistId: string, songId: string) => {
      if (isSupabaseConfigured && activeRoomId && profile) {
        void addTrackToSharedRoomPlaylist(playlistId, songId, profile.displayName)
          .then((next) => {
            setPlaylists(next);
            notifyPlaylistsRef.current();
            showToast('Added song to shared playlist');
          })
          .catch((err) => showToast(err instanceof Error ? err.message : 'Could not add song.'));
        return;
      }
      setPlaylists((prev) =>
        prev.map((p) =>
          p.id === playlistId && !p.trackIds.includes(songId)
            ? { ...p, trackIds: [...p.trackIds, songId] }
            : p,
        ),
      );
      showToast('Added song to playlist');
    },
    [activeRoomId, profile, showToast],
  );

  const handleRemoveTrackFromPlaylist = useCallback(
    (playlistId: string, songId: string) => {
      if (isSupabaseConfigured && activeRoomId) {
        void removeTrackFromSharedRoomPlaylist(playlistId, songId)
          .then((next) => {
            setPlaylists(next);
            notifyPlaylistsRef.current();
          })
          .catch((err) => showToast(err instanceof Error ? err.message : 'Could not remove song.'));
        return;
      }
      setPlaylists((prev) =>
        prev.map((p) =>
          p.id === playlistId ? { ...p, trackIds: p.trackIds.filter((id) => id !== songId) } : p,
        ),
      );
    },
    [activeRoomId, showToast],
  );

  const handleMovePlaylistTrack = useCallback(
    (playlistId: string, songId: string, direction: 'up' | 'down') => {
      const playlist = playlists.find((p) => p.id === playlistId);
      if (!playlist) return;
      const idx = playlist.trackIds.indexOf(songId);
      const swapIdx = idx + (direction === 'up' ? -1 : 1);
      if (idx < 0 || swapIdx < 0 || swapIdx >= playlist.trackIds.length) return;
      const nextIds = [...playlist.trackIds];
      const [moved] = nextIds.splice(idx, 1);
      nextIds.splice(swapIdx, 0, moved);

      setPlaylists((prev) =>
        prev.map((p) => (p.id === playlistId ? { ...p, trackIds: nextIds } : p)),
      );
      if (isSupabaseConfigured && activeRoomId) {
        void reorderSharedRoomPlaylistTracks(playlistId, nextIds)
          .then((next) => {
            setPlaylists(next);
            notifyPlaylistsRef.current();
          })
          .catch(() => {
            void loadRoomPlaylists(activeRoomId);
          });
      }
    },
    [activeRoomId, loadRoomPlaylists, playlists],
  );

  const handleSongUploaded = useCallback(
    (newTrack: Track, autoPlay = false) => {
      if (newTrack.source === 'local' && newTrack.audioUrl) {
        createdUrlsRef.current.push(newTrack.audioUrl);
      }
      setUploadedTracks((prev) => {
        if (prev.some((t) => t.id === newTrack.id)) return prev;
        return [newTrack, ...prev];
      });
      setActiveView('library');
      setActiveFilter('all');

      if (autoPlay || !currentTrackId) {
        selectTrackAndReset(newTrack.id, autoPlay);
      }

      if (newTrack.source === 'supabase') {
        notifyLibraryUpdated();
        showToast(`Saved "${newTrack.title}" to room storage`);
      } else {
        showToast(`Added "${newTrack.title}" as local preview only`);
      }
    },
    [currentTrackId, notifyLibraryUpdated, selectTrackAndReset, showToast],
  );

  const handleConfirmDelete = useCallback(async () => {
    if (!pendingDeleteTrack) return;
    const target = pendingDeleteTrack;
    setIsDeleting(true);
    try {
      await deleteUploadedSong(target);
      setUploadedTracks((prev) => prev.filter((t) => t.id !== target.id));
      setSoloQueue((prev) => prev.filter((item) => item.songId !== target.id));
      setSharedQueue((prev) => prev.filter((item) => item.song_id !== target.id));
      setRecentlyPlayed((prev) => {
        const next = prev.filter((entry) => entry.songId !== target.id);
        if (!isSupabaseConfigured) writeLocalRecents(next);
        return next;
      });
      setLikedIds((prev) => {
        if (!prev.has(target.id)) return prev;
        const next = new Set(prev);
        next.delete(target.id);
        if (!isSupabaseConfigured) writeLocalFavorites(next);
        return next;
      });
      setPlaylists((prev) =>
        prev.map((pl) => ({
          ...pl,
          trackIds: pl.trackIds.filter((id) => id !== target.id),
        })),
      );
      if (isSupabaseConfigured && activeRoomId) {
        notifyPlaylistsRef.current();
      }
      if (currentTrackId === target.id) {
        setIsPlaying(false);
        clearAudio();
        setCurrentTrackId(null);
      }
      notifyLibraryUpdated();
      showToast(`Deleted "${target.title}" from room storage`);
      setPendingDeleteTrack(null);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to delete song.');
    } finally {
      setIsDeleting(false);
    }
  }, [activeRoomId, pendingDeleteTrack, currentTrackId, clearAudio, notifyLibraryUpdated, showToast]);

  const trackByIdForRecents = useMemo(() => new Map(tracks.map((t) => [t.id, t])), [tracks]);

  const recentlyPlayedTracks = useMemo(() => {
    return recentlyPlayed
      .map((entry) => trackByIdForRecents.get(entry.songId))
      .filter((t): t is Track => Boolean(t));
  }, [recentlyPlayed, trackByIdForRecents]);

  const filteredTracks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const recentOrder = new Map(recentlyPlayed.map((e, i) => [e.songId, i]));

    const filtered = tracks.filter((track) => {
      if (activeFilter === 'liked' && !likedIds.has(track.id)) return false;
      if (activeFilter === 'recent' && !recentOrder.has(track.id)) return false;
      if (activeFilter === 'uploaded' && !track.isLocalUpload) return false;
      if (
        (activeFilter === 'night-drive' || activeFilter === 'chill' || activeFilter === 'indie') &&
        track.mood !== activeFilter
      ) {
        return false;
      }
      if (!q) return true;
      return (
        track.title.toLowerCase().includes(q) ||
        track.artist.toLowerCase().includes(q) ||
        track.album.toLowerCase().includes(q) ||
        (track.uploader?.toLowerCase().includes(q) ?? false)
      );
    });

    if (activeFilter === 'recent' && sortBy === 'newest') {
      return [...filtered].sort(
        (a, b) => (recentOrder.get(a.id) ?? 999) - (recentOrder.get(b.id) ?? 999),
      );
    }

    return [...filtered].sort((a, b) => {
      switch (sortBy) {
        case 'title-asc':
          return a.title.localeCompare(b.title);
        case 'title-desc':
          return b.title.localeCompare(a.title);
        case 'artist-asc':
          return a.artist.localeCompare(b.artist) || a.title.localeCompare(b.title);
        case 'artist-desc':
          return b.artist.localeCompare(a.artist) || a.title.localeCompare(b.title);
        case 'oldest':
          return (a.uploadedAt ?? '').localeCompare(b.uploadedAt ?? '') || a.year - b.year;
        case 'newest':
        default:
          return (b.uploadedAt ?? '').localeCompare(a.uploadedAt ?? '') || b.year - a.year;
      }
    });
  }, [tracks, likedIds, recentlyPlayed, activeFilter, searchQuery, sortBy]);

  const effectiveRepeatMode: RepeatMode = isSyncActive
    ? (sharedPlayback?.repeat_mode ?? 'off')
    : repeatMode;
  const effectiveShuffled = isSyncActive
    ? Boolean(sharedPlayback?.is_shuffled)
    : isShuffled;

  const trackById = useMemo(() => new Map(tracks.map((t) => [t.id, t])), [tracks]);

  const displayQueueItems = useMemo<DisplayQueueItem[]>(() => {
    if (isSyncActive) {
      return sharedQueue
        .map((item) => {
          const track = trackById.get(item.song_id);
          if (!track) return null;
          return {
            id: item.id,
            songId: item.song_id,
            title: track.title,
            artist: track.artist,
            artwork: track.artwork,
            duration: track.duration,
            addedByName: item.added_by_name,
          };
        })
        .filter((x): x is DisplayQueueItem => Boolean(x));
    }
    return soloQueue
      .map((item) => {
        const track = trackById.get(item.songId);
        if (!track) return null;
        return {
          id: item.id,
          songId: item.songId,
          title: track.title,
          artist: track.artist,
          artwork: track.artwork,
          duration: track.duration,
          addedByName: item.addedByName,
        };
      })
      .filter((x): x is DisplayQueueItem => Boolean(x));
  }, [isSyncActive, sharedQueue, soloQueue, trackById]);

  const queueLabel = isSyncActive ? 'shared queue' : 'solo queue';

  const upNextTracks = useMemo(() => {
    if (displayQueueItems.length > 0) {
      return displayQueueItems
        .slice(0, 4)
        .map((item) => trackById.get(item.songId))
        .filter((t): t is Track => Boolean(t));
    }
    if (tracks.length === 0) return [];
    const base = Math.max(0, currentTrackIndex);
    const ordered: Track[] = [];
    for (let i = 0; i < Math.min(4, tracks.length); i += 1) {
      ordered.push(tracks[(base + i) % tracks.length]);
    }
    return ordered;
  }, [displayQueueItems, trackById, tracks, currentTrackIndex]);

  const partnerIsOnline = isSupabaseConfigured
    ? Boolean(
        roomSnapshot &&
          profile &&
          roomSnapshot.members.some(
            (m) => m.user_id !== profile.id && onlineUserIds.has(m.user_id),
          ),
      )
    : partnerConnectedPreview;

  const sidebarProps = {
    activeView,
    selectedPlaylistId,
    playlists,
    listeningMode,
    occupiedSeats,
    roomCode: displayRoomCode,
    profile,
    onNavigate: handleNavigate,
    onSelectPlaylist: handleSelectPlaylistFromSidebar,
    onOpenUpload: () => {
      setMobileMenuOpen(false);
      setUploadModalOpen(true);
    },
    onOpenAuth: (mode: 'signin' | 'signup') => {
      setMobileMenuOpen(false);
      handleOpenAuth(mode);
    },
    onSignOut: () => {
      setMobileMenuOpen(false);
      void handleSignOut();
    },
  };

  const roomPanelProps = {
    roomCode: displayRoomCode || ROOM_CODE,
    listeningMode,
    partnerConnected: partnerConnectedPreview,
    isPlaying,
    currentTrack,
    upNextTracks,
    copiedInvite,
    copiedLink,
    profile,
    roomSnapshot,
    onlineUserIds,
    channelState: connectionState,
    pendingInviteCode,
    roomError,
    isRoomBusy,
    onOpenAuth: handleOpenAuth,
    onCreateRoom: (name: string) => {
      void handleCreateRoom(name);
    },
    onJoinRoom: (codeOrLink: string) => {
      void handleJoinRoom(codeOrLink);
    },
    onClearRoomError: () => setRoomError(null),
    onRequestLeaveRoom: () => setLeaveConfirmOpen(true),
    onCopyInvite: handleCopyInvite,
    onCopyInviteLink: handleCopyInviteLink,
    onTogglePartnerPreview: handleTogglePartnerPreview,
    onPlayTrack: handlePlayTrack,
    onSwitchMode: handleModeChange,
  };

  return (
    <div className={`app-shell${listeningMode === 'together' ? ' is-together' : ''}`}>
      <a href="#main-heading" className="skip-link visually-hidden">
        Skip to main content
      </a>

      <audio ref={audioRef} preload="metadata" {...audioHandlers} />

      <div className="app-workspace">
        <aside className="desktop-sidebar" aria-label="Sidebar">
          <SidebarContent {...sidebarProps} />
        </aside>

        <div className="main-column">
          <header className="top-header">
            <div className="header-left">
              <button
                type="button"
                className="mobile-menu-btn"
                aria-label="Open menu"
                aria-controls="mobile-nav-drawer"
                aria-expanded={mobileMenuOpen}
                onClick={() => setMobileMenuOpen(true)}
              >
                <Menu size={20} aria-hidden="true" />
              </button>

              <div className="mobile-brand">
                <SyncPlayLogo size={22} />
                <span>SyncPlay</span>
              </div>

              <div className="search-wrap">
                <Search size={16} className="search-icon" aria-hidden="true" />
                <label htmlFor="desktop-library-search" className="visually-hidden">
                  Search songs or artists
                </label>
                <input
                  id="desktop-library-search"
                  type="search"
                  className="search-input"
                  placeholder="Search by title or artist..."
                  value={searchQuery}
                  onChange={(e) => {
                    setSearchQuery(e.target.value);
                    if (activeView !== 'library' && e.target.value.trim()) {
                      setActiveView('library');
                    }
                  }}
                />
                {searchQuery && (
                  <button
                    type="button"
                    className="search-clear-btn"
                    aria-label="Clear search"
                    onClick={() => setSearchQuery('')}
                  >
                    <X size={15} aria-hidden="true" />
                  </button>
                )}
              </div>
            </div>

            <div className="header-mode-desktop">
              <ModeToggle
                mode={listeningMode}
                onChange={handleModeChange}
                idPrefix="desktop"
              />
            </div>

            <div className="header-right">
              {isSupabaseConfigured && !profile && (
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => handleOpenAuth('signin')}
                >
                  <LogIn size={16} aria-hidden="true" />
                  <span className="header-upload-label">Sign In</span>
                </button>
              )}

              <button
                type="button"
                className="btn btn-secondary"
                aria-label="Upload MP3"
                onClick={() => setUploadModalOpen(true)}
              >
                <Upload size={16} aria-hidden="true" />
                <span className="header-upload-label">Upload MP3</span>
              </button>

              <button
                type="button"
                className="btn btn-secondary room-drawer-trigger"
                aria-label={`Open shared room panel (${occupiedSeats} of 2 seats occupied)`}
                onClick={() => setRoomSheetOpen(true)}
              >
                <Users size={16} aria-hidden="true" />
                <span className="tabular-nums">{occupiedSeats}/2</span>
              </button>
            </div>

            <div className="header-mode-mobile">
              <ModeToggle
                mode={listeningMode}
                onChange={handleModeChange}
                idPrefix="mobile"
                fullWidth
              />
            </div>
          </header>

          <main className="main-content">
            {activeView === 'library' && (
              <LibraryView
                allTracks={tracks}
                filteredTracks={filteredTracks}
                recentlyPlayedTracks={recentlyPlayedTracks}
                currentTrack={currentTrack}
                errorTrackId={errorTrackId}
                isPlaying={isPlaying}
                listeningMode={listeningMode}
                partnerConnected={partnerIsOnline}
                occupiedSeats={occupiedSeats}
                roomName={roomSnapshot?.room.name ?? null}
                searchQuery={searchQuery}
                activeFilter={activeFilter}
                sortBy={sortBy}
                likedIds={likedIds}
                isLoadingSongs={isLoadingSongs}
                loadError={loadError}
                onRefreshSongs={() => {
                  if (activeRoomId) {
                    void loadRoomSongs(activeRoomId);
                  }
                }}
                onSearchChange={setSearchQuery}
                onFilterChange={setActiveFilter}
                onSortChange={setSortBy}
                onPlayTrack={handlePlayTrack}
                onTogglePlayPause={handleTogglePlayPause}
                onToggleLike={handleToggleLike}
                onAddToQueue={handleAddToQueue}
                queueLabel={queueLabel}
                onRequestDelete={setPendingDeleteTrack}
                onOpenUpload={() => setUploadModalOpen(true)}
                onSwitchToRoom={() => handleNavigate('room')}
              />
            )}

            {activeView === 'playlists' && (
              <PlaylistsView
                playlists={playlists}
                allTracks={isSupabaseConfigured ? uploadedTracks : tracks}
                selectedPlaylistId={selectedPlaylistId}
                currentTrackId={currentTrack?.id ?? ''}
                isPlaying={isPlaying}
                likedIds={likedIds}
                isSharedMode={isSupabaseConfigured}
                isLoadingPlaylists={isLoadingPlaylists}
                canCreateSharedPlaylist={!isSupabaseConfigured || Boolean(profile && activeRoomId)}
                onRequireRoom={() => handleNavigate('room')}
                onSelectPlaylist={setSelectedPlaylistId}
                onPlayTrack={handlePlayTrack}
                onToggleLike={handleToggleLike}
                onAddToQueue={handleAddToQueue}
                queueLabel={queueLabel}
                onCreatePlaylist={handleCreatePlaylist}
                onUpdatePlaylist={handleUpdatePlaylist}
                onDeletePlaylist={handleDeletePlaylist}
                onAddTrackToPlaylist={handleAddTrackToPlaylist}
                onRemoveTrackFromPlaylist={handleRemoveTrackFromPlaylist}
                onMovePlaylistTrack={handleMovePlaylistTrack}
              />
            )}

            {activeView === 'room' && (
              <SharedRoomView
                {...roomPanelProps}
                errorTrackId={errorTrackId}
                queueTracks={isSupabaseConfigured && roomSnapshot ? uploadedTracks : tracks}
                likedIds={likedIds}
                needsJoinListening={needsJoinListening}
                syncAttribution={syncAttribution}
                onJoinListening={handleJoinListening}
                onPlayTogether={handlePlayTogether}
                onTogglePlayPause={handleTogglePlayPause}
                onToggleLike={handleToggleLike}
                onAddToQueue={handleAddToQueue}
                queueLabel={queueLabel}
                onRequestDelete={setPendingDeleteTrack}
                onOpenUpload={() => setUploadModalOpen(true)}
              />
            )}
          </main>
        </div>

        <aside className="desktop-room-panel" aria-label="Shared room status">
          <SharedRoomContent {...roomPanelProps} />
        </aside>
      </div>

      <BottomPlayer
        track={currentTrack}
        isPlaying={isPlaying && Boolean(currentTrack)}
        isBuffering={isBuffering}
        currentTime={currentTrack ? currentTime : 0}
        duration={playbackDuration}
        volume={volume}
        isMuted={isMuted}
        isLiked={currentTrack ? likedIds.has(currentTrack.id) : false}
        isShuffled={effectiveShuffled}
        repeatMode={effectiveRepeatMode}
        listeningMode={listeningMode}
        partnerConnected={partnerIsOnline}
        occupiedSeats={occupiedSeats}
        playbackError={playbackError}
        needsJoinListening={needsJoinListening}
        queueCount={displayQueueItems.length}
        queueOpen={queueOpen}
        onToggleQueue={() => setQueueOpen((prev) => !prev)}
        joinListeningLabel={
          sharedPlayback?.updated_by_name
            ? `${sharedPlayback.updated_by_name} is playing together. Tap Join Listening to sync audio.`
            : null
        }
        syncStatusLabel={
          isSyncActive
            ? connectionState === 'disconnected'
              ? 'Together · Reconnecting'
              : needsJoinListening
                ? 'Together · Tap to join'
                : sharedPlayback?.is_playing
                  ? 'Together · Synced'
                  : 'Together · Ready'
            : null
        }
        onJoinListening={handleJoinListening}
        onRetry={retryCurrentTrack}
        onTogglePlayPause={handleTogglePlayPause}
        onNext={handleNext}
        onPrev={handlePrev}
        onSeek={handleSeek}
        onVolumeChange={handleVolumeChange}
        onToggleMute={handleToggleMute}
        onToggleLike={() => {
          if (currentTrack) handleToggleLike(currentTrack.id);
        }}
        onToggleShuffle={handleToggleShuffle}
        onCycleRepeat={handleCycleRepeat}
        onOpenRoomSheet={() => setRoomSheetOpen(true)}
      />

      <QueuePanel
        open={queueOpen}
        listeningMode={listeningMode}
        isSyncedRoomQueue={isSyncActive}
        currentTrack={currentTrack}
        isPlaying={isPlaying && Boolean(currentTrack)}
        items={displayQueueItems}
        availableTracks={isSyncActive ? uploadedTracks : tracks}
        repeatMode={effectiveRepeatMode}
        isShuffled={effectiveShuffled}
        isBusy={isQueueBusy}
        onClose={() => setQueueOpen(false)}
        onPlayQueueItem={handlePlayQueueItem}
        onAddTrack={handleAddToQueue}
        onRemoveItem={handleRemoveQueueItem}
        onMoveItem={handleMoveQueueItem}
        onClearQueue={handleClearQueue}
        onToggleShuffle={handleToggleShuffle}
        onSetRepeatMode={handleSetRepeatMode}
      />

      <MobileNavDrawer open={mobileMenuOpen} onClose={() => setMobileMenuOpen(false)}>
        <SidebarContent {...sidebarProps} showBrand={false} />
      </MobileNavDrawer>

      <dialog
        ref={roomDialogRef}
        id="shared-room-dialog"
        className="modal-dialog"
        aria-label="Shared Room Panel"
        closedby="any"
        onClose={() => setRoomSheetOpen(false)}
      >
        <SharedRoomContent {...roomPanelProps} onCloseDrawer={() => setRoomSheetOpen(false)} />
      </dialog>

      <AuthModal
        open={authModalOpen}
        initialMode={authModalMode}
        pendingInviteCode={pendingInviteCode}
        onClose={() => setAuthModalOpen(false)}
        onAuthenticated={handleAuthenticated}
      />

      <UploadModal
        open={uploadModalOpen}
        defaultUploader={profile?.displayName || 'Maya'}
        roomId={activeRoomId}
        isAuthenticated={Boolean(profile)}
        onRequireAuth={() => handleOpenAuth('signin')}
        onRequireRoom={() => setActiveView('room')}
        onClose={() => setUploadModalOpen(false)}
        onSongUploaded={handleSongUploaded}
      />

      <dialog
        ref={deleteDialogRef}
        id="delete-song-dialog"
        className="modal-dialog"
        aria-labelledby="delete-song-title"
        closedby={isDeleting ? 'none' : 'any'}
        onCancel={(event) => {
          if (isDeleting && event.cancelable) event.preventDefault();
        }}
        onClose={() => {
          if (!isDeleting) setPendingDeleteTrack(null);
        }}
      >
        <div className="modal-header">
          <h1 id="delete-song-title" className="modal-title">
            Delete song?
          </h1>
        </div>
        <div className="modal-body">
          <p className="hero-subtitle">
            Remove <strong>{pendingDeleteTrack?.title}</strong> from your room library and delete
            its audio file from private storage? This cannot be undone.
          </p>
        </div>
        <div className="modal-footer">
          <button
            type="button"
            className="btn btn-secondary"
            disabled={isDeleting}
            autoFocus
            onClick={() => setPendingDeleteTrack(null)}
          >
            Cancel
          </button>
          <button
            type="button"
            className="btn btn-danger"
            disabled={isDeleting}
            onClick={() => {
              void handleConfirmDelete();
            }}
          >
            <Trash2 size={15} aria-hidden="true" />
            <span>{isDeleting ? 'Deleting...' : 'Delete Song'}</span>
          </button>
        </div>
      </dialog>

      <dialog
        ref={leaveDialogRef}
        id="leave-room-dialog"
        className="modal-dialog"
        aria-labelledby="leave-room-title"
        closedby={isLeavingRoom ? 'none' : 'any'}
        onCancel={(event) => {
          if (isLeavingRoom && event.cancelable) event.preventDefault();
        }}
        onClose={() => {
          if (!isLeavingRoom) setLeaveConfirmOpen(false);
        }}
      >
        <div className="modal-header">
          <h1 id="leave-room-title" className="modal-title">
            Leave room?
          </h1>
        </div>
        <div className="modal-body">
          <p className="hero-subtitle">
            Leave <strong>{roomSnapshot?.room.name}</strong>? You&apos;ll lose access to its shared
            MP3 library unless you rejoin with its invite code. If no one remains, the room will be
            deleted.
          </p>
        </div>
        <div className="modal-footer">
          <button
            type="button"
            className="btn btn-secondary"
            disabled={isLeavingRoom}
            autoFocus
            onClick={() => setLeaveConfirmOpen(false)}
          >
            Cancel
          </button>
          <button
            type="button"
            className="btn btn-danger"
            disabled={isLeavingRoom}
            onClick={() => {
              void handleConfirmLeaveRoom();
            }}
          >
            <LogOut size={15} aria-hidden="true" />
            <span>{isLeavingRoom ? 'Leaving...' : 'Leave Room'}</span>
          </button>
        </div>
      </dialog>

      {toastMessage && (
        <div className="toast" aria-hidden="true">
          {toastMessage}
        </div>
      )}

      <div className="visually-hidden" aria-live="polite" aria-atomic="true">
        {announcement}
      </div>
    </div>
  );
}
