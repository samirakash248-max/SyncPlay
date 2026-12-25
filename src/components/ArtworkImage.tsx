import { useState } from 'react';

export const FALLBACK_ARTWORK_SRC =
  `data:image/svg+xml;charset=utf-8,${encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200">` +
      `<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1">` +
      `<stop offset="0%" stop-color="#2c1d4f"/><stop offset="100%" stop-color="#14141b"/>` +
      `</linearGradient></defs>` +
      `<rect width="200" height="200" fill="url(#g)"/>` +
      `<circle cx="100" cy="100" r="64" fill="none" stroke="#8b5cf6" stroke-opacity="0.32" stroke-width="2"/>` +
      `<circle cx="100" cy="100" r="24" fill="#1e1830" stroke="#a78bfa" stroke-width="2"/>` +
      `<path d="M95 110V86l24-6v24" fill="none" stroke="#c4b5fd" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/>` +
      `<circle cx="89" cy="112" r="6" fill="#c4b5fd"/><circle cx="113" cy="106" r="6" fill="#c4b5fd"/>` +
      `</svg>`,
  )}`;

interface ArtworkImageProps {
  src?: string | null;
  alt: string;
  className?: string;
  loading?: 'eager' | 'lazy';
}

/**
 * Displays album artwork and gracefully falls back to a built-in SyncPlay vinyl graphic
 * if the URL is empty or fails to load.
 */
export function ArtworkImage({ src, alt, className = '', loading = 'lazy' }: ArtworkImageProps) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const resolvedSrc = !src || failedSrc === src ? FALLBACK_ARTWORK_SRC : src;

  return (
    <img
      src={resolvedSrc}
      alt={alt}
      className={className}
      loading={loading}
      onError={() => {
        if (src && failedSrc !== src) {
          setFailedSrc(src);
        }
      }}
    />
  );
}
