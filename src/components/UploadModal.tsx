import { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  CloudUpload,
  HardDrive,
  Info,
  Lock,
  Music,
  Play,
  Sparkles,
  Upload,
  X,
} from 'lucide-react';
import { isSupabaseConfigured, SONGS_BUCKET } from '../lib/supabase';
import { DEFAULT_UPLOAD_ARTWORK, uploadSongToSupabase } from '../services/songService';
import type { ExtractedCoverArt, Track, UploadProgressState } from '../types';
import { formatTime } from '../utils/format';
import { extractMp3Metadata } from '../utils/mp3Metadata';
import {
  formatBytes,
  MAX_MP3_SIZE_MB,
  validateMp3File,
} from '../utils/mp3Validation';

interface UploadModalProps {
  open: boolean;
  defaultUploader: string;
  roomId: string | null;
  isAuthenticated: boolean;
  onRequireAuth: () => void;
  onRequireRoom: () => void;
  onClose: () => void;
  onSongUploaded: (track: Track, autoPlay?: boolean) => void;
}

const IDLE_PROGRESS: UploadProgressState = {
  phase: 'idle',
  percent: 0,
  loadedBytes: 0,
  totalBytes: 0,
  message: '',
};

const DEFAULT_LOCAL_CHORDS = [
  [146.83, 220.0, 261.63, 329.63],
  [116.54, 174.61, 220.0, 293.66],
];

export function UploadModal({
  open,
  defaultUploader,
  roomId,
  isAuthenticated,
  onRequireAuth,
  onRequireRoom,
  onClose,
  onSongUploaded,
}: UploadModalProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [validatedMime, setValidatedMime] = useState<'audio/mpeg' | 'audio/mp3'>('audio/mpeg');
  const [validationError, setValidationError] = useState<string | null>(null);

  const [title, setTitle] = useState('');
  const [artist, setArtist] = useState('');
  const [album, setAlbum] = useState('Uploaded Singles');
  const [uploader, setUploader] = useState(defaultUploader);
  const [releaseYear, setReleaseYear] = useState<number | null>(null);
  const [duration, setDuration] = useState<number>(0);
  const [coverArt, setCoverArt] = useState<ExtractedCoverArt | null>(null);
  const [metadataSourceLabel, setMetadataSourceLabel] = useState<string | null>(null);

  const [progress, setProgress] = useState<UploadProgressState>(IDLE_PROGRESS);
  const [uploadedTrack, setUploadedTrack] = useState<Track | null>(null);
  const [isDragOver, setIsDragOver] = useState(false);

  const isBusy =
    progress.phase === 'extracting' ||
    progress.phase === 'uploading-cover' ||
    progress.phase === 'uploading-audio' ||
    progress.phase === 'saving-metadata';

  const canUploadToRoom = isSupabaseConfigured && isAuthenticated && Boolean(roomId);

  const revokeCoverPreview = (art: ExtractedCoverArt | null) => {
    if (art?.previewUrl) {
      URL.revokeObjectURL(art.previewUrl);
    }
  };

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open && !dialog.open) {
      setUploader(defaultUploader);
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open, defaultUploader]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog || 'closedBy' in HTMLDialogElement.prototype) return;

    const handleClick = (event: MouseEvent) => {
      if (event.target !== dialog || isBusy) return;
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
  }, [isBusy]);

  const resetForm = () => {
    revokeCoverPreview(coverArt);
    setSelectedFile(null);
    setValidatedMime('audio/mpeg');
    setValidationError(null);
    setTitle('');
    setArtist('');
    setAlbum('Uploaded Singles');
    setUploader(defaultUploader);
    setReleaseYear(null);
    setDuration(0);
    setCoverArt(null);
    setMetadataSourceLabel(null);
    setProgress(IDLE_PROGRESS);
    setUploadedTrack(null);
    setIsDragOver(false);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleClose = () => {
    if (isBusy) return;
    resetForm();
    onClose();
  };

  const handleFileChosen = async (file: File | undefined) => {
    if (!file || isBusy) return;

    revokeCoverPreview(coverArt);
    setCoverArt(null);
    setUploadedTrack(null);
    setValidationError(null);
    setMetadataSourceLabel(null);

    const validation = await validateMp3File(file);
    if (!validation.valid) {
      setSelectedFile(null);
      setTitle('');
      setArtist('');
      setAlbum('Uploaded Singles');
      setDuration(0);
      setReleaseYear(null);
      setValidationError(validation.error || 'Invalid MP3 file.');
      setProgress(IDLE_PROGRESS);
      if (fileInputRef.current) fileInputRef.current.value = '';
      return;
    }

    setSelectedFile(file);
    setValidatedMime(validation.mimeType || 'audio/mpeg');
    setProgress({
      phase: 'extracting',
      percent: 0,
      loadedBytes: 0,
      totalBytes: file.size,
      message: 'Reading MP3 metadata tags...',
    });

    const meta = await extractMp3Metadata(file);
    setTitle(meta.title);
    setArtist(meta.artist);
    setAlbum(meta.album);
    setReleaseYear(meta.year);
    setDuration(meta.durationSeconds ?? 180);
    setCoverArt(meta.coverArt);
    setMetadataSourceLabel(
      meta.hasEmbeddedTags
        ? 'Extracted embedded ID3 tags from MP3'
        : 'No ID3 tags found — filled from filename',
    );
    setProgress(IDLE_PROGRESS);
  };

  const handleSupabaseUpload = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!selectedFile || isBusy) return;

    const cleanTitle = title.trim();
    const cleanArtist = artist.trim() || 'Unknown Artist';
    const cleanUploader = uploader.trim() || defaultUploader;

    if (!cleanTitle) {
      setValidationError('Please enter a song title before uploading.');
      return;
    }

    if (!canUploadToRoom || !roomId) {
      setValidationError('Sign in and join a private room before uploading to permanent storage.');
      return;
    }

    setValidationError(null);

    try {
      const savedTrack = await uploadSongToSupabase({
        file: selectedFile,
        mimeType: validatedMime,
        roomId,
        title: cleanTitle,
        artist: cleanArtist,
        album: album.trim() || 'Uploaded Singles',
        durationSeconds: Math.max(1, duration || 180),
        uploader: cleanUploader,
        releaseYear,
        coverArt,
        onProgress: ({ phase, percent, loadedBytes, totalBytes }) => {
          const message =
            phase === 'uploading-cover'
              ? 'Uploading embedded cover artwork...'
              : phase === 'uploading-audio'
                ? `Uploading MP3... ${percent}% (${formatBytes(loadedBytes)} / ${formatBytes(totalBytes)})`
                : 'Saving song metadata to database...';
          setProgress({ phase, percent, loadedBytes, totalBytes, message });
        },
      });

      setProgress({
        phase: 'success',
        percent: 100,
        loadedBytes: selectedFile.size,
        totalBytes: selectedFile.size,
        message: `"${savedTrack.title}" uploaded to your private room storage.`,
      });
      setUploadedTrack(savedTrack);
      onSongUploaded(savedTrack, false);
    } catch (err) {
      const errorMessage =
        err instanceof Error
          ? err.message
          : 'Upload failed due to an unexpected error. Please try again.';
      setProgress({
        phase: 'error',
        percent: 0,
        loadedBytes: 0,
        totalBytes: selectedFile.size,
        message: errorMessage,
      });
    }
  };

  const handleLocalDevPreview = () => {
    if (!selectedFile || isBusy) return;
    const cleanTitle = title.trim();
    if (!cleanTitle) {
      setValidationError('Please enter a song title first.');
      return;
    }

    const previewUrl = URL.createObjectURL(selectedFile);
    const localTrack: Track = {
      id: `local-${Date.now()}`,
      title: cleanTitle,
      artist: artist.trim() || 'Unknown Artist',
      album: album.trim() || 'Local Preview',
      duration: Math.max(1, duration || 180),
      artwork: coverArt?.previewUrl || DEFAULT_UPLOAD_ARTWORK,
      mood: 'uploaded',
      year: releaseYear ?? new Date().getFullYear(),
      bpm: 86,
      chords: DEFAULT_LOCAL_CHORDS,
      audioUrl: previewUrl,
      isLocalUpload: true,
      source: 'local',
      uploader: uploader.trim() || defaultUploader,
      fileSizeBytes: selectedFile.size,
      mimeType: validatedMime,
      uploadedAt: new Date().toISOString(),
    };

    setCoverArt(null);
    onSongUploaded(localTrack, true);
    resetForm();
    onClose();
  };

  const isDeterminate =
    progress.phase === 'uploading-audio' ||
    progress.phase === 'saving-metadata' ||
    progress.phase === 'success';

  return (
    <dialog
      ref={dialogRef}
      id="upload-mp3-dialog"
      className="modal-dialog"
      aria-labelledby="upload-dialog-title"
      closedby={isBusy ? 'none' : 'any'}
      onCancel={(event) => {
        if (isBusy && event.cancelable) event.preventDefault();
      }}
      onClose={() => {
        resetForm();
        onClose();
      }}
    >
      <div className="modal-header">
        <div>
          <h1 id="upload-dialog-title" className="modal-title">
            Upload MP3
          </h1>
          <p className="section-meta" style={{ fontSize: '0.8125rem' }}>
            {canUploadToRoom
              ? `Private room bucket: ${SONGS_BUCKET} · Max ${MAX_MP3_SIZE_MB} MB`
              : `MP3 only · Max ${MAX_MP3_SIZE_MB} MB`}
          </p>
        </div>
        <button
          type="button"
          className="btn-icon"
          aria-label="Close upload dialog"
          onClick={handleClose}
          disabled={isBusy}
          autoFocus
        >
          <X size={20} aria-hidden="true" />
        </button>
      </div>

      <form onSubmit={handleSupabaseUpload}>
        <div className="modal-body">
          {!isSupabaseConfigured ? (
            <div className="status-banner is-warning" role="status">
              <Info size={16} style={{ flexShrink: 0, marginBlockStart: '2px' }} aria-hidden="true" />
              <span>
                <strong>Supabase not configured yet.</strong> Add{' '}
                <code>VITE_SUPABASE_URL</code> and <code>VITE_SUPABASE_PUBLISHABLE_KEY</code> to{' '}
                <code>.env.local</code> for private rooms and permanent uploads.
              </span>
            </div>
          ) : !isAuthenticated ? (
            <div className="status-banner is-warning" role="status">
              <Lock size={16} style={{ flexShrink: 0, marginBlockStart: '2px' }} aria-hidden="true" />
              <div style={{ flex: 1 }}>
                <strong>Sign in required.</strong> Uploaded MP3s are restricted to private room
                members.
              </div>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => {
                  handleClose();
                  onRequireAuth();
                }}
                style={{ minBlockSize: '2rem', padding: '0.25rem 0.75rem', fontSize: '0.8rem' }}
              >
                Sign In
              </button>
            </div>
          ) : !roomId ? (
            <div className="status-banner is-warning" role="status">
              <Lock size={16} style={{ flexShrink: 0, marginBlockStart: '2px' }} aria-hidden="true" />
              <div style={{ flex: 1 }}>
                <strong>Join or create a room first.</strong> Songs are scoped strictly to your
                two-person room library.
              </div>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => {
                  handleClose();
                  onRequireRoom();
                }}
                style={{ minBlockSize: '2rem', padding: '0.25rem 0.75rem', fontSize: '0.8rem' }}
              >
                Open Room
              </button>
            </div>
          ) : (
            <div className="preview-notice">
              <CloudUpload
                size={16}
                style={{ flexShrink: 0, marginBlockStart: '2px' }}
                aria-hidden="true"
              />
              <span>
                Stored privately for your room members only and streamed via short-lived signed
                URLs.
              </span>
            </div>
          )}

          {uploadedTrack && progress.phase === 'success' && (
            <div className="status-banner is-success" role="status">
              <CheckCircle2
                size={18}
                style={{ flexShrink: 0, marginBlockStart: '2px' }}
                aria-hidden="true"
              />
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                <strong>Upload complete</strong>
                <span>{progress.message}</span>
                <span style={{ fontSize: '0.78rem', opacity: 0.9 }}>
                  {uploadedTrack.artist} · {formatTime(uploadedTrack.duration)} · Uploaded by{' '}
                  {uploadedTrack.uploader}
                </span>
              </div>
            </div>
          )}

          {progress.phase === 'error' && (
            <div className="status-banner is-error" role="alert">
              <AlertCircle
                size={18}
                style={{ flexShrink: 0, marginBlockStart: '2px' }}
                aria-hidden="true"
              />
              <div>
                <strong>Upload failed</strong>
                <p>{progress.message}</p>
              </div>
            </div>
          )}

          {validationError && (
            <div className="status-banner is-error" role="alert">
              <AlertCircle
                size={18}
                style={{ flexShrink: 0, marginBlockStart: '2px' }}
                aria-hidden="true"
              />
              <span>{validationError}</span>
            </div>
          )}

          {!uploadedTrack && (
            <>
              <div
                className={`upload-dropzone${isDragOver ? ' is-dragover' : ''}`}
                onDragOver={(e) => {
                  e.preventDefault();
                  if (!isBusy) setIsDragOver(true);
                }}
                onDragLeave={() => setIsDragOver(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setIsDragOver(false);
                  void handleFileChosen(e.dataTransfer.files?.[0]);
                }}
              >
                <div className="upload-icon-circle" aria-hidden="true">
                  {selectedFile ? <Music size={22} /> : <Upload size={22} />}
                </div>
                <div>
                  <p style={{ fontWeight: 600 }}>
                    {selectedFile ? selectedFile.name : 'Choose or drop an MP3 file'}
                  </p>
                  <p className="section-meta" style={{ fontSize: '0.8125rem' }}>
                    {selectedFile
                      ? `${formatBytes(selectedFile.size)} · ${formatTime(duration)} · Valid MP3 verified`
                      : `Accepts .mp3 (audio/mpeg) up to ${MAX_MP3_SIZE_MB} MB · ID3 tags extracted automatically`}
                  </p>
                </div>
                <label htmlFor="mp3-file-input" className="visually-hidden">
                  Select MP3 audio file
                </label>
                <input
                  ref={fileInputRef}
                  id="mp3-file-input"
                  type="file"
                  accept=".mp3,audio/mpeg"
                  className="file-input"
                  disabled={isBusy}
                  onChange={(e) => {
                    void handleFileChosen(e.target.files?.[0]);
                  }}
                />
              </div>

              {metadataSourceLabel && selectedFile && (
                <div className="metadata-preview-card">
                  <img
                    src={coverArt?.previewUrl || DEFAULT_UPLOAD_ARTWORK}
                    alt=""
                    className="metadata-preview-art"
                  />
                  <div className="metadata-preview-info">
                    <span className="metadata-badge">
                      <Sparkles size={12} aria-hidden="true" />
                      <span>{metadataSourceLabel}</span>
                    </span>
                    <span className="section-meta" style={{ fontSize: '0.8125rem' }}>
                      Duration: <strong className="tabular-nums">{formatTime(duration)}</strong>
                      {releaseYear ? ` · ${releaseYear}` : ''}
                      {coverArt ? ' · Embedded cover art found' : ' · Default cover art'}
                    </span>
                  </div>
                </div>
              )}

              {isBusy && (
                <div className="upload-progress-box">
                  <div className="upload-progress-label-row">
                    <label htmlFor="mp3-upload-progress" className="field-label">
                      {progress.message}
                    </label>
                    {isDeterminate && (
                      <span
                        className="tabular-nums"
                        style={{
                          fontSize: '0.8125rem',
                          color: 'var(--accent-bright)',
                          fontWeight: 600,
                        }}
                      >
                        {progress.percent}%
                      </span>
                    )}
                  </div>
                  <progress
                    id="mp3-upload-progress"
                    className="sync-progress"
                    max={100}
                    value={isDeterminate ? progress.percent : undefined}
                  />
                  <span className="visually-hidden" role="status">
                    {progress.message}
                  </span>
                </div>
              )}

              <div className="modal-form-grid">
                <div className="field-group">
                  <label htmlFor="upload-track-title" className="field-label">
                    Song title
                  </label>
                  <input
                    id="upload-track-title"
                    type="text"
                    className="text-input"
                    placeholder="e.g. Late Drive Demo"
                    value={title}
                    disabled={isBusy}
                    onChange={(e) => setTitle(e.target.value)}
                    required
                  />
                </div>

                <div className="field-group">
                  <label htmlFor="upload-track-artist" className="field-label">
                    Artist name
                  </label>
                  <input
                    id="upload-track-artist"
                    type="text"
                    className="text-input"
                    placeholder="e.g. Clara Vance"
                    value={artist}
                    disabled={isBusy}
                    onChange={(e) => setArtist(e.target.value)}
                    required
                  />
                </div>

                <div className="field-group">
                  <label htmlFor="upload-track-album" className="field-label">
                    Album (optional)
                  </label>
                  <input
                    id="upload-track-album"
                    type="text"
                    className="text-input"
                    placeholder="Uploaded Singles"
                    value={album}
                    disabled={isBusy}
                    onChange={(e) => setAlbum(e.target.value)}
                  />
                </div>

                <div className="field-group">
                  <label htmlFor="upload-track-uploader" className="field-label">
                    Uploaded by
                  </label>
                  <input
                    id="upload-track-uploader"
                    type="text"
                    className="text-input"
                    placeholder={defaultUploader}
                    value={uploader}
                    disabled={isBusy}
                    onChange={(e) => setUploader(e.target.value)}
                    required
                  />
                </div>
              </div>
            </>
          )}
        </div>

        <div className="modal-footer">
          {uploadedTrack ? (
            <>
              <button type="button" className="btn btn-secondary" onClick={resetForm}>
                <Upload size={16} aria-hidden="true" />
                <span>Upload Another</span>
              </button>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => {
                  onSongUploaded(uploadedTrack, true);
                  handleClose();
                }}
              >
                <Play size={16} fill="currentColor" aria-hidden="true" />
                <span>Play Now</span>
              </button>
              <button type="button" className="btn btn-primary" onClick={handleClose}>
                Done
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                className="btn btn-ghost"
                onClick={handleClose}
                disabled={isBusy}
              >
                Cancel
              </button>

              {!isSupabaseConfigured && (
                <button
                  type="button"
                  className="btn btn-secondary"
                  disabled={!selectedFile || isBusy}
                  onClick={handleLocalDevPreview}
                >
                  <HardDrive size={16} aria-hidden="true" />
                  <span>Preview Locally (Dev)</span>
                </button>
              )}

              <button
                type="submit"
                className="btn btn-primary"
                disabled={!selectedFile || isBusy || !canUploadToRoom}
              >
                <CloudUpload size={16} aria-hidden="true" />
                <span>
                  {isBusy
                    ? 'Uploading...'
                    : progress.phase === 'error'
                      ? 'Retry Upload'
                      : 'Upload to Room'}
                </span>
              </button>
            </>
          )}
        </div>
      </form>
    </dialog>
  );
}
