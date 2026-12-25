export function SyncPlayLogo({ size = 24 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      fill="none"
      aria-hidden="true"
    >
      <circle cx="11.5" cy="16" r="7" stroke="#c4b5fd" strokeWidth="2.4" />
      <circle cx="20.5" cy="16" r="7" stroke="#8b5cf6" strokeWidth="2.4" />
      <path d="M14.2 12.6L19.4 16L14.2 19.4V12.6Z" fill="#f4f4f8" />
    </svg>
  );
}
