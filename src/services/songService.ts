import {
  getSupabaseBearerToken,
  SONGS_BUCKET,
  supabase,
  SUPABASE_KEY,
  SUPABASE_URL,
} from '../lib/supabase';
import type { ExtractedCoverArt, SongRow, Track } from '../types';
import { buildStoragePath } from '../utils/mp3Validation';

export const DEFAULT_UPLOAD_ARTWORK = '/artwork/paper-satellites.jpg';
const SIGNED_URL_TTL_SECONDS = 60 * 60; // 1 hour short-lived signed URLs for private bucket

const DEFAULT_UPLOAD_CHORDS = [
  [146.83, 220.0, 261.63, 329.63],
  [116.54, 174.61, 220.0, 293.66],
];

export interface UploadSongInput {
  file: File;
  mimeType: 'audio/mpeg' | 'audio/mp3';
  roomId: string;
  title: string;
  artist: string;
  album: string;
  durationSeconds: number;
  uploader: string;
  releaseYear: number | null;
  coverArt: ExtractedCoverArt | null;
  onProgress?: (progress: {
    phase: 'uploading-cover' | 'uploading-audio' | 'saving-metadata';
    percent: number;
    loadedBytes: number;
    totalBytes: number;
  }) => void;
}

function encodeStoragePath(path: string): string {
  return path
    .split('/')
    .map((segment) => encodeURIComponent(segment))
    .join('/');
}

function mapSongRowToTrack(
  row: SongRow,
  signedAudioUrl: string,
  signedCoverUrl: string | null,
): Track {
  const uploadedYear = row.release_year ?? new Date(row.uploaded_at).getFullYear();
  return {
    id: row.id,
    title: row.title,
    artist: row.artist,
    album: row.album,
    duration: row.duration_seconds,
    artwork: signedCoverUrl || DEFAULT_UPLOAD_ARTWORK,
    mood: 'uploaded',
    year: Number.isFinite(uploadedYear) ? uploadedYear : new Date().getFullYear(),
    bpm: 86,
    chords: DEFAULT_UPLOAD_CHORDS,
    audioUrl: signedAudioUrl || undefined,
    isLocalUpload: true,
    source: 'supabase',
    roomId: row.room_id,
    storagePath: row.storage_path,
    coverPath: row.cover_path,
    uploader: row.uploader,
    fileSizeBytes: row.file_size_bytes,
    mimeType: row.mime_type,
    uploadedAt: row.uploaded_at,
  };
}

function parseStorageError(status: number, responseText: string): string {
  try {
    const json = JSON.parse(responseText) as { message?: string; error?: string };
    if (json.message) return json.message;
    if (json.error) return json.error;
  } catch {
    // Non-JSON response body
  }
  if (status === 413) return 'File exceeds the storage bucket size limit (50 MB).';
  if (status === 401 || status === 403) {
    return 'Permission denied by Supabase Storage policies. Make sure you are signed in and belong to this room.';
  }
  if (status === 404) {
    return `Storage bucket "${SONGS_BUCKET}" was not found. Apply the database migrations first.`;
  }
  return `Storage upload failed (HTTP ${status}).`;
}

/**
 * Uploads binary content directly to Supabase Storage using XMLHttpRequest so the UI
 * receives true byte-level upload progress (0–100%) instead of an indeterminate spinner.
 */
function uploadObjectWithProgress(
  path: string,
  body: File | Blob,
  contentType: string,
  bearerToken: string,
  onProgress?: (loaded: number, total: number) => void,
): Promise<void> {
  return new Promise((resolve, reject) => {
    const endpoint = `${SUPABASE_URL}/storage/v1/object/${encodeURIComponent(SONGS_BUCKET)}/${encodeStoragePath(path)}`;
    const xhr = new XMLHttpRequest();
    xhr.open('POST', endpoint, true);
    xhr.setRequestHeader('apikey', SUPABASE_KEY);
    xhr.setRequestHeader('Authorization', `Bearer ${bearerToken}`);
    xhr.setRequestHeader('Content-Type', contentType);
    xhr.setRequestHeader('x-upsert', 'false');
    xhr.setRequestHeader('Cache-Control', '3600');

    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable && onProgress) {
        onProgress(event.loaded, event.total);
      }
    };

    xhr.onerror = () => {
      reject(
        new Error(
          'Network error while uploading to Supabase Storage. Check your connection and CORS/URL settings.',
        ),
      );
    };

    xhr.ontimeout = () => {
      reject(new Error('Upload timed out. Please try again on a steadier connection.'));
    };

    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        if (onProgress) onProgress(body.size, body.size);
        resolve();
      } else {
        reject(new Error(parseStorageError(xhr.status, xhr.responseText)));
      }
    };

    xhr.timeout = 180_000;
    xhr.send(body);
  });
}

async function signStoragePaths(paths: string[]): Promise<Map<string, string>> {
  const result = new Map<string, string>();
  if (!supabase || paths.length === 0) return result;

  const uniquePaths = [...new Set(paths)];
  const { data, error } = await supabase.storage
    .from(SONGS_BUCKET)
    .createSignedUrls(uniquePaths, SIGNED_URL_TTL_SECONDS);

  if (error || !data) {
    await Promise.all(
      uniquePaths.map(async (path) => {
        const single = await supabase!.storage
          .from(SONGS_BUCKET)
          .createSignedUrl(path, SIGNED_URL_TTL_SECONDS);
        if (single.data?.signedUrl) {
          result.set(path, single.data.signedUrl);
        }
      }),
    );
    return result;
  }

  for (const item of data) {
    if (item.path && item.signedUrl) {
      result.set(item.path, item.signedUrl);
    }
  }
  return result;
}

export async function fetchUploadedSongs(roomId: string): Promise<Track[]> {
  if (!supabase || !roomId) return [];

  const { data, error } = await supabase
    .from('songs')
    .select(
      'id, room_id, title, artist, album, duration_seconds, storage_path, cover_path, uploader, uploaded_by, file_size_bytes, mime_type, release_year, uploaded_at',
    )
    .eq('room_id', roomId)
    .order('uploaded_at', { ascending: false });

  if (error) {
    throw new Error(`Could not load room songs: ${error.message}`);
  }

  const rows = (data ?? []) as SongRow[];
  if (rows.length === 0) return [];

  const pathsToSign: string[] = [];
  for (const row of rows) {
    pathsToSign.push(row.storage_path);
    if (row.cover_path) pathsToSign.push(row.cover_path);
  }

  const signedMap = await signStoragePaths(pathsToSign);

  return rows.map((row) =>
    mapSongRowToTrack(
      row,
      signedMap.get(row.storage_path) ?? '',
      row.cover_path ? signedMap.get(row.cover_path) ?? null : null,
    ),
  );
}

export async function refreshSignedAudioUrl(storagePath: string): Promise<string> {
  if (!supabase) {
    throw new Error('Supabase is not configured.');
  }
  const { data, error } = await supabase.storage
    .from(SONGS_BUCKET)
    .createSignedUrl(storagePath, SIGNED_URL_TTL_SECONDS);

  if (error || !data?.signedUrl) {
    throw new Error(error?.message || 'Could not generate a playback URL for this song.');
  }
  return data.signedUrl;
}

export async function uploadSongToSupabase(input: UploadSongInput): Promise<Track> {
  if (!supabase || !SUPABASE_URL || !SUPABASE_KEY) {
    throw new Error(
      'Supabase is not configured. Set VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY in .env.local.',
    );
  }

  const { data: sessionData } = await supabase.auth.getSession();
  const userId = sessionData.session?.user?.id;
  if (!userId) {
    throw new Error('Please sign in before uploading songs to your private room.');
  }
  if (!input.roomId) {
    throw new Error('Create or join a private room before uploading songs.');
  }

  const bearerToken = await getSupabaseBearerToken();
  const storagePath = buildStoragePath('uploads', input.file.name, 'mp3', undefined, input.roomId);
  let coverPath: string | null = null;
  const uploadedObjects: string[] = [];

  try {
    if (input.coverArt) {
      input.onProgress?.({
        phase: 'uploading-cover',
        percent: 0,
        loadedBytes: 0,
        totalBytes: input.coverArt.blob.size,
      });
      coverPath = buildStoragePath(
        'covers',
        input.file.name,
        input.coverArt.extension,
        undefined,
        input.roomId,
      );
      try {
        await uploadObjectWithProgress(
          coverPath,
          input.coverArt.blob,
          input.coverArt.mimeType,
          bearerToken,
        );
        uploadedObjects.push(coverPath);
      } catch {
        coverPath = null;
      }
    }

    input.onProgress?.({
      phase: 'uploading-audio',
      percent: 0,
      loadedBytes: 0,
      totalBytes: input.file.size,
    });

    await uploadObjectWithProgress(
      storagePath,
      input.file,
      input.mimeType,
      bearerToken,
      (loadedBytes, totalBytes) => {
        const pct = totalBytes > 0 ? Math.min(96, Math.round((loadedBytes / totalBytes) * 96)) : 0;
        input.onProgress?.({
          phase: 'uploading-audio',
          percent: pct,
          loadedBytes,
          totalBytes,
        });
      },
    );
    uploadedObjects.push(storagePath);

    input.onProgress?.({
      phase: 'saving-metadata',
      percent: 98,
      loadedBytes: input.file.size,
      totalBytes: input.file.size,
    });

    const insertPayload = {
      room_id: input.roomId,
      title: input.title.trim(),
      artist: input.artist.trim() || 'Unknown Artist',
      album: input.album.trim() || 'Uploaded Singles',
      duration_seconds: Math.max(1, Math.round(input.durationSeconds)),
      storage_path: storagePath,
      cover_path: coverPath,
      uploader: input.uploader.trim() || 'Listener',
      uploaded_by: userId,
      file_size_bytes: input.file.size,
      mime_type: input.mimeType,
      release_year: input.releaseYear,
    };

    const { data, error } = await supabase
      .from('songs')
      .insert(insertPayload)
      .select(
        'id, room_id, title, artist, album, duration_seconds, storage_path, cover_path, uploader, uploaded_by, file_size_bytes, mime_type, release_year, uploaded_at',
      )
      .single();

    if (error || !data) {
      throw new Error(error?.message || 'Failed to save song metadata in database.');
    }

    const row = data as SongRow;
    const pathsToSign = [row.storage_path];
    if (row.cover_path) pathsToSign.push(row.cover_path);
    const signedMap = await signStoragePaths(pathsToSign);

    return mapSongRowToTrack(
      row,
      signedMap.get(row.storage_path) ?? '',
      row.cover_path ? signedMap.get(row.cover_path) ?? null : null,
    );
  } catch (err) {
    if (uploadedObjects.length > 0 && supabase) {
      await supabase.storage.from(SONGS_BUCKET).remove(uploadedObjects).catch(() => {
        // Best-effort cleanup
      });
    }
    throw err;
  }
}

export async function deleteUploadedSong(track: Track): Promise<void> {
  if (!supabase || !track.storagePath) {
    throw new Error('Cannot delete a song that is not stored in Supabase.');
  }

  const { error: dbError } = await supabase.from('songs').delete().eq('id', track.id);
  if (dbError) {
    throw new Error(`Could not remove song metadata: ${dbError.message}`);
  }

  const paths = [track.storagePath];
  if (track.coverPath) paths.push(track.coverPath);

  const { error: storageError } = await supabase.storage.from(SONGS_BUCKET).remove(paths);
  if (storageError) {
    throw new Error(
      `Song removed from library, but audio file cleanup failed: ${storageError.message}`,
    );
  }
}
