export type ListeningMode = 'solo' | 'together';

export type NavView = 'library' | 'playlists' | 'room';

export type RepeatMode = 'off' | 'all' | 'one';

export type LibraryFilter = 'all' | 'liked' | 'recent' | 'night-drive' | 'chill' | 'indie' | 'uploaded';

export type LibrarySortOption =
  | 'newest'
  | 'oldest'
  | 'title-asc'
  | 'title-desc'
  | 'artist-asc'
  | 'artist-desc';

export interface RecentlyPlayedEntry {
  songId: string;
  playedAt: string;
}

export type TrackSource = 'sample' | 'supabase' | 'local';

export type PresenceStatus = 'connected' | 'disconnected' | 'waiting';

export interface AuthProfile {
  id: string;
  email: string;
  displayName: string;
}

export interface RoomRecord {
  id: string;
  name: string;
  invite_code: string;
  created_by: string;
  max_members: number;
  created_at: string;
}

export interface RoomMemberRecord {
  user_id: string;
  role: 'host' | 'member';
  joined_at: string;
  display_name: string;
}

export interface RoomSnapshot {
  room: RoomRecord;
  members: RoomMemberRecord[];
}

export interface RoomPlaybackState {
  room_id: string;
  current_song_id: string | null;
  is_playing: boolean;
  position_seconds: number;
  updated_at: string; // authoritative server ISO timestamp
  version: number; // monotonically increasing state version
  updated_by: string | null;
  updated_by_name: string | null;
  repeat_mode?: RepeatMode;
  is_shuffled?: boolean;
}

export interface RoomPlaybackSnapshot {
  state: RoomPlaybackState | null;
  server_now: string;
  applied?: boolean;
}

export interface RoomQueueItem {
  id: string;
  room_id: string;
  song_id: string;
  position: number;
  added_by: string | null;
  added_by_name: string;
  created_at: string;
}

export interface Track {
  id: string;
  title: string;
  artist: string;
  album: string;
  duration: number; // in seconds
  artwork: string;
  mood: 'night-drive' | 'chill' | 'indie' | 'uploaded';
  year: number;
  bpm: number;
  chords: number[][]; // Frequencies for gentle local Web Audio preview on sample tracks
  audioUrl?: string; // Signed Supabase URL or temporary local Object URL
  isLocalUpload?: boolean;
  source?: TrackSource;
  roomId?: string | null;
  storagePath?: string;
  coverPath?: string | null;
  uploader?: string;
  fileSizeBytes?: number;
  mimeType?: string;
  uploadedAt?: string; // ISO string or display label
}

export interface SongRow {
  id: string;
  room_id: string | null;
  title: string;
  artist: string;
  album: string;
  duration_seconds: number;
  storage_path: string;
  cover_path: string | null;
  uploader: string;
  uploaded_by: string | null;
  file_size_bytes: number;
  mime_type: string;
  release_year: number | null;
  uploaded_at: string;
}

export interface ExtractedCoverArt {
  blob: Blob;
  mimeType: string;
  extension: 'jpg' | 'png' | 'webp';
  previewUrl: string;
}

export interface ExtractedMp3Metadata {
  title: string;
  artist: string;
  album: string;
  year: number | null;
  durationSeconds: number | null;
  coverArt: ExtractedCoverArt | null;
  hasEmbeddedTags: boolean;
}

export interface Mp3ValidationResult {
  valid: boolean;
  error?: string;
  mimeType?: 'audio/mpeg' | 'audio/mp3';
}

export interface UploadProgressState {
  phase:
    | 'idle'
    | 'extracting'
    | 'uploading-cover'
    | 'uploading-audio'
    | 'saving-metadata'
    | 'success'
    | 'error';
  percent: number;
  loadedBytes: number;
  totalBytes: number;
  message: string;
}

export interface Playlist {
  id: string;
  name: string;
  description: string;
  trackIds: string[];
  accentTint: string;
  curator: string;
  roomId?: string | null;
  isShared?: boolean;
  updatedAt?: string;
}

export interface Participant {
  id: string;
  slot: 1 | 2;
  name: string;
  initials: string;
  role: 'Host' | 'Partner';
  status: 'listening' | 'ready' | 'paused' | 'empty';
  connectionState: PresenceStatus;
  isCurrentUser?: boolean;
  accentGradient: string;
  volumeLabel: string;
}
