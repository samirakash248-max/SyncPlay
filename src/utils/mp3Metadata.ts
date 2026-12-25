import { parseBlob } from 'music-metadata';
import type { ExtractedCoverArt, ExtractedMp3Metadata } from '../types';

export function parseFilenameFallback(fileName: string): { title: string; artist: string } {
  const cleaned = fileName.replace(/\.[^.]+$/, '').replace(/[_]+/g, ' ').trim();
  if (!cleaned) {
    return { title: 'Untitled Track', artist: 'Unknown Artist' };
  }
  const parts = cleaned.split(' - ');
  if (parts.length >= 2) {
    const artist = parts[0].trim();
    const title = parts.slice(1).join(' - ').trim();
    return {
      title: title || cleaned,
      artist: artist || 'Unknown Artist',
    };
  }
  return { title: cleaned, artist: '' };
}

function readAudioDurationFallback(file: File): Promise<number | null> {
  if (typeof window === 'undefined' || typeof Audio === 'undefined') {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    const tempUrl = URL.createObjectURL(file);
    const audio = new Audio();
    audio.preload = 'metadata';

    const finish = (seconds: number | null) => {
      audio.onloadedmetadata = null;
      audio.onerror = null;
      audio.src = '';
      URL.revokeObjectURL(tempUrl);
      resolve(seconds);
    };

    const timeout = window.setTimeout(() => finish(null), 5000);

    audio.onloadedmetadata = () => {
      window.clearTimeout(timeout);
      if (Number.isFinite(audio.duration) && audio.duration > 0) {
        finish(Math.max(1, Math.round(audio.duration)));
      } else {
        finish(null);
      }
    };

    audio.onerror = () => {
      window.clearTimeout(timeout);
      finish(null);
    };

    audio.src = tempUrl;
  });
}

function resolveCoverExtension(mimeType: string): 'jpg' | 'png' | 'webp' | null {
  const mime = mimeType.toLowerCase();
  if (mime === 'image/jpeg' || mime === 'image/jpg') return 'jpg';
  if (mime === 'image/png') return 'png';
  if (mime === 'image/webp') return 'webp';
  return null;
}

/**
 * Extracts ID3v1/ID3v2 title, artist, album, release year, duration, and embedded cover art
 * directly in the browser using `music-metadata`, with HTML5 audio duration and filename fallbacks.
 */
export async function extractMp3Metadata(file: File): Promise<ExtractedMp3Metadata> {
  const fallback = parseFilenameFallback(file.name);
  let title = '';
  let artist = '';
  let album = '';
  let year: number | null = null;
  let durationSeconds: number | null = null;
  let coverArt: ExtractedCoverArt | null = null;
  let hasEmbeddedTags = false;

  try {
    const parsed = await parseBlob(file, { duration: true, skipCovers: false });
    const common = parsed.common;
    const format = parsed.format;

    if (common.title?.trim()) {
      title = common.title.trim();
      hasEmbeddedTags = true;
    }
    if (common.artist?.trim()) {
      artist = common.artist.trim();
      hasEmbeddedTags = true;
    }
    if (common.album?.trim()) {
      album = common.album.trim();
      hasEmbeddedTags = true;
    }
    if (typeof common.year === 'number' && common.year >= 1900 && common.year <= 2100) {
      year = common.year;
      hasEmbeddedTags = true;
    }
    if (typeof format.duration === 'number' && Number.isFinite(format.duration) && format.duration > 0) {
      durationSeconds = Math.max(1, Math.round(format.duration));
    }

    const picture = common.picture?.[0];
    if (picture && picture.data && picture.data.byteLength > 0 && picture.data.byteLength <= 5 * 1024 * 1024) {
      const ext = resolveCoverExtension(picture.format);
      if (ext) {
        const mimeType = ext === 'jpg' ? 'image/jpeg' : `image/${ext}`;
        const copy = new Uint8Array(picture.data.byteLength);
        copy.set(picture.data);
        const blob = new Blob([copy], { type: mimeType });
        const previewUrl =
          typeof URL !== 'undefined' && 'createObjectURL' in URL
            ? URL.createObjectURL(blob)
            : '';
        coverArt = { blob, mimeType, extension: ext, previewUrl };
        hasEmbeddedTags = true;
      }
    }
  } catch {
    // Gracefully fall back to filename and <audio> duration probe
  }

  if (durationSeconds === null) {
    durationSeconds = await readAudioDurationFallback(file);
  }

  return {
    title: title || fallback.title,
    artist: artist || fallback.artist || 'Unknown Artist',
    album: album || 'Uploaded Singles',
    year,
    durationSeconds,
    coverArt,
    hasEmbeddedTags,
  };
}
