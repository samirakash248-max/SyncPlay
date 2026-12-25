/**
 * Live Supabase smoke test for SyncPlay.
 * Run after setting VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY (or VITE_SUPABASE_ANON_KEY)
 * in .env.local (or environment) and applying supabase/migrations/20261220000000_create_songs_storage.sql.
 *
 * Usage:
 *   node --env-file=.env.local scripts/verify-supabase.mjs
 */
import { createClient } from '@supabase/supabase-js';

const url = process.env.VITE_SUPABASE_URL?.trim();
const key =
  process.env.VITE_SUPABASE_PUBLISHABLE_KEY?.trim() ||
  process.env.VITE_SUPABASE_ANON_KEY?.trim();
const bucket = process.env.VITE_SUPABASE_SONGS_BUCKET?.trim() || 'songs';

if (!url || !key) {
  console.error(
    'Missing VITE_SUPABASE_URL or VITE_SUPABASE_PUBLISHABLE_KEY / VITE_SUPABASE_ANON_KEY.',
  );
  process.exit(1);
}

const supabase = createClient(url, key);

// Minimal valid MP3 frame (MPEG-1 Layer III, 128 kbps, 44.1 kHz, 417 bytes)
function makeSampleMp3() {
  const frame = new Uint8Array(417);
  frame[0] = 0xff;
  frame[1] = 0xfb;
  frame[2] = 0x90;
  frame[3] = 0x00;
  const mp3 = new Uint8Array(frame.length * 4);
  for (let i = 0; i < 4; i += 1) {
    mp3.set(frame, i * frame.length);
  }
  return mp3;
}

const id = crypto.randomUUID();
const storagePath = `uploads/${new Date().toISOString().slice(0, 10)}/${id}-smoke-test.mp3`;
const mp3Bytes = makeSampleMp3();

let insertedId = null;
try {
  console.log(`1. Uploading test MP3 (${mp3Bytes.byteLength} B) to private bucket "${bucket}"...`);
  const uploadRes = await supabase.storage.from(bucket).upload(storagePath, mp3Bytes, {
    contentType: 'audio/mpeg',
    upsert: false,
  });
  if (uploadRes.error) throw new Error(`Storage upload failed: ${uploadRes.error.message}`);

  console.log('2. Inserting song metadata into public.songs...');
  const insertRes = await supabase
    .from('songs')
    .insert({
      title: 'SyncPlay Smoke Test',
      artist: 'Diagnostic',
      album: 'Verification',
      duration_seconds: 12,
      storage_path: storagePath,
      uploader: 'Maya',
      file_size_bytes: mp3Bytes.byteLength,
      mime_type: 'audio/mpeg',
    })
    .select('id, title, artist, storage_path, uploaded_at')
    .single();
  if (insertRes.error) throw new Error(`DB insert failed: ${insertRes.error.message}`);
  insertedId = insertRes.data.id;

  console.log('3. Fetching song metadata back and creating signed playback URL...');
  const selectRes = await supabase
    .from('songs')
    .select('id, title, artist, storage_path')
    .eq('id', insertedId)
    .single();
  if (selectRes.error) throw new Error(`DB select failed: ${selectRes.error.message}`);

  const signedRes = await supabase.storage.from(bucket).createSignedUrl(storagePath, 60);
  if (signedRes.error || !signedRes.data?.signedUrl) {
    throw new Error(`Signed URL creation failed: ${signedRes.error?.message || 'missing URL'}`);
  }

  const audioResp = await fetch(signedRes.data.signedUrl);
  if (!audioResp.ok) throw new Error(`Signed URL fetch failed: HTTP ${audioResp.status}`);
  const downloaded = await audioResp.arrayBuffer();
  if (downloaded.byteLength !== mp3Bytes.byteLength) {
    throw new Error(
      `Downloaded size mismatch: expected ${mp3Bytes.byteLength}, got ${downloaded.byteLength}`,
    );
  }

  console.log('PASS: Upload, metadata persistence, retrieval, and signed playback URL verified.');
} finally {
  if (insertedId) {
    await supabase.from('songs').delete().eq('id', insertedId);
  }
  await supabase.storage.from(bucket).remove([storagePath]);
  console.log('4. Cleaned up smoke-test database row and storage object.');
}
