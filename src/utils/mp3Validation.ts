import type { Mp3ValidationResult } from '../types';

export const MAX_MP3_SIZE_BYTES = 50 * 1024 * 1024; // 50 MiB (matches Supabase bucket limit)
export const MAX_MP3_SIZE_MB = 50;

const ALLOWED_AUDIO_MIME_TYPES = new Set([
  'audio/mpeg',
  'audio/mp3',
  'audio/x-mpeg',
  'audio/x-mp3',
]);

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(1)} KB`;
  const mb = kb / 1024;
  return `${mb.toFixed(1)} MB`;
}

/**
 * Checks the leading bytes of a file for either an ID3v2 header ("ID3")
 * or a valid MPEG audio frame sync word (11 consecutive 1-bits with non-reserved version/layer).
 */
export function hasValidMp3Signature(headerBytes: Uint8Array): boolean {
  if (headerBytes.length < 3) return false;

  // ID3v2 tag header: "ID3" (0x49 0x44 0x33) followed by major version < 0xFF and revision < 0xFF
  if (
    headerBytes[0] === 0x49 &&
    headerBytes[1] === 0x44 &&
    headerBytes[2] === 0x33
  ) {
    if (headerBytes.length >= 5) {
      return headerBytes[3] < 0xff && headerBytes[4] < 0xff;
    }
    return true;
  }

  // Raw MPEG frame sync (allow scanning leading zero padding up to header length)
  const limit = Math.min(headerBytes.length - 1, 2048);
  for (let i = 0; i < limit; i += 1) {
    const b0 = headerBytes[i];
    const b1 = headerBytes[i + 1];
    if (b0 === 0xff && (b1 & 0xe0) === 0xe0) {
      const mpegVersionBits = (b1 >> 3) & 0x03; // 01 is reserved
      const layerBits = (b1 >> 1) & 0x03; // 00 is reserved; Layer III = 01
      if (mpegVersionBits !== 0x01 && layerBits === 0x01) {
        return true;
      }
    }
  }

  return false;
}

export async function validateMp3File(file: File): Promise<Mp3ValidationResult> {
  const lowerName = file.name.trim().toLowerCase();
  if (!lowerName.endsWith('.mp3')) {
    return {
      valid: false,
      error: `Only MP3 files (.mp3) are supported. "${file.name}" is not an MP3 file.`,
    };
  }

  const normalizedMime = file.type.trim().toLowerCase();
  if (normalizedMime && !ALLOWED_AUDIO_MIME_TYPES.has(normalizedMime)) {
    return {
      valid: false,
      error: `Unsupported file type (${file.type}). Please select a valid MP3 audio file.`,
    };
  }

  if (file.size <= 0) {
    return {
      valid: false,
      error: 'The selected file is empty (0 bytes). Please choose a valid MP3 file.',
    };
  }

  if (file.size > MAX_MP3_SIZE_BYTES) {
    return {
      valid: false,
      error: `File is ${formatBytes(file.size)} — maximum allowed size is ${MAX_MP3_SIZE_MB} MB.`,
    };
  }

  try {
    const slice = file.slice(0, Math.min(file.size, 2048));
    const buffer = await slice.arrayBuffer();
    const bytes = new Uint8Array(buffer);
    if (!hasValidMp3Signature(bytes)) {
      return {
        valid: false,
        error: `"${file.name}" does not appear to contain valid MP3 audio data (missing ID3 or MPEG header).`,
      };
    }
  } catch {
    return {
      valid: false,
      error: 'Could not read the selected file to verify its format. Please try again.',
    };
  }

  return {
    valid: true,
    mimeType: normalizedMime === 'audio/mp3' ? 'audio/mp3' : 'audio/mpeg',
  };
}

export function sanitizeStorageSlug(raw: string): string {
  const stripped = raw
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
  return stripped || 'track';
}

export function buildStoragePath(
  kind: 'uploads' | 'covers',
  fileName: string,
  extension: string,
  uniqueId?: string,
  folderSegment?: string,
): string {
  const id =
    uniqueId ||
    (typeof crypto !== 'undefined' && 'randomUUID' in crypto
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`);
  const folder = folderSegment || new Date().toISOString().slice(0, 10);
  const baseName = fileName.replace(/\.[^.]+$/, '');
  const slug = sanitizeStorageSlug(baseName);
  const ext = extension.toLowerCase().replace(/^\./, '');
  return `${kind}/${folder}/${id}-${slug}.${ext}`;
}
