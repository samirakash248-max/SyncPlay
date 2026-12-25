import type { Playlist, Track } from '../types';

export const SAMPLE_TRACKS: Track[] = [
  {
    id: 'midnight-frequency',
    title: 'Midnight Frequency',
    artist: 'Clara Vance',
    album: 'Glass Transit',
    duration: 228, // 3:48
    artwork: '/artwork/midnight-frequency.jpg',
    mood: 'night-drive',
    year: 2026,
    bpm: 92,
    chords: [
      [146.83, 220.0, 261.63, 329.63], // Dm9-ish
      [116.54, 174.61, 220.0, 293.66], // Bbmaj7
      [130.81, 196.0, 246.94, 293.66], // C6/9
      [110.0, 164.81, 196.0, 261.63],  // Am7
    ],
  },
  {
    id: 'velvet-orbit',
    title: 'Velvet Orbit',
    artist: 'Kaelen & Sol',
    album: 'Low Altitude',
    duration: 252, // 4:12
    artwork: '/artwork/velvet-orbit.jpg',
    mood: 'chill',
    year: 2025,
    bpm: 80,
    chords: [
      [130.81, 196.0, 246.94, 329.63], // Cmaj7
      [110.0, 164.81, 220.0, 261.63],  // Am
      [146.83, 220.0, 261.63, 349.23], // Dm7
      [123.47, 196.0, 246.94, 293.66], // G/B
    ],
  },
  {
    id: 'rain-on-mercer',
    title: 'Rain on Mercer',
    artist: 'Nocturne Club',
    album: 'After the Last Cab',
    duration: 206, // 3:26
    artwork: '/artwork/rain-on-mercer.jpg',
    mood: 'night-drive',
    year: 2026,
    bpm: 88,
    chords: [
      [164.81, 246.94, 293.66, 369.99], // Em9
      [130.81, 196.0, 246.94, 329.63],  // Cmaj7
      [110.0, 164.81, 220.0, 293.66],   // Asus2
      [123.47, 185.0, 220.0, 293.66],   // Bm7
    ],
  },
  {
    id: 'ultraviolet-drift',
    title: 'Ultraviolet Drift',
    artist: 'Sora Lin',
    album: 'Silk Signal',
    duration: 304, // 5:04
    artwork: '/artwork/ultraviolet-drift.jpg',
    mood: 'chill',
    year: 2025,
    bpm: 72,
    chords: [
      [138.59, 207.65, 246.94, 329.63], // C#m7
      [110.0, 164.81, 207.65, 277.18],  // Amaj7
      [123.47, 185.0, 246.94, 311.13],  // Bmaj
      [164.81, 207.65, 246.94, 311.13], // Emaj7
    ],
  },
  {
    id: 'slow-burn',
    title: 'Slow Burn (After Hours)',
    artist: 'Devon Reyes',
    album: 'Warm Tubes',
    duration: 235, // 3:55
    artwork: '/artwork/slow-burn.jpg',
    mood: 'indie',
    year: 2024,
    bpm: 78,
    chords: [
      [174.61, 220.0, 261.63, 329.63], // Fmaj7
      [164.81, 196.0, 246.94, 293.66], // Em7
      [146.83, 174.61, 220.0, 261.63], // Dm7
      [130.81, 164.81, 196.0, 246.94], // Cmaj7
    ],
  },
  {
    id: 'echo-park',
    title: 'Ghost of Echo Park',
    artist: 'Mina Park',
    album: 'Twilight Reel',
    duration: 271, // 4:31
    artwork: '/artwork/echo-park.jpg',
    mood: 'indie',
    year: 2025,
    bpm: 84,
    chords: [
      [196.0, 246.94, 293.66, 369.99], // Gmaj7
      [164.81, 246.94, 293.66, 329.63], // Em7
      [130.81, 196.0, 246.94, 329.63], // Cmaj7
      [146.83, 220.0, 261.63, 329.63], // D7sus
    ],
  },
  {
    id: 'paper-satellites',
    title: 'Paper Satellites',
    artist: 'Julian Cross',
    album: 'Refraction Studies',
    duration: 199, // 3:19
    artwork: '/artwork/paper-satellites.jpg',
    mood: 'night-drive',
    year: 2026,
    bpm: 98,
    chords: [
      [155.56, 233.08, 293.66, 349.23], // Ebmaj9
      [130.81, 196.0, 233.08, 293.66],  // Cm9
      [174.61, 207.65, 261.63, 311.13], // Fm7
      [116.54, 174.61, 207.65, 261.63], // Bb9sus
    ],
  },
  {
    id: 'still-water',
    title: 'Still Water, Late Train',
    artist: 'Harbor Tape',
    album: 'Quiet Platform',
    duration: 287, // 4:47
    artwork: '/artwork/still-water.jpg',
    mood: 'chill',
    year: 2024,
    bpm: 68,
    chords: [
      [123.47, 185.0, 246.94, 293.66], // Bm7
      [146.83, 220.0, 261.63, 329.63], // Dmaj7
      [110.0, 164.81, 220.0, 277.18],  // A
      [196.0, 246.94, 293.66, 369.99], // Gmaj7
    ],
  },
];

export const SAMPLE_PLAYLISTS: Playlist[] = [
  {
    id: 'late-night-duo',
    name: 'Late Night Duo',
    description: 'Headphone-friendly synths and quiet grooves built for two after midnight.',
    trackIds: ['midnight-frequency', 'rain-on-mercer', 'ultraviolet-drift', 'still-water'],
    accentTint: '#8b5cf6',
    curator: 'Maya & Alex',
  },
  {
    id: 'violet-window',
    name: 'Violet Window Seat',
    description: 'Warm rain, distant city lights, and slow neon reflections.',
    trackIds: ['midnight-frequency', 'paper-satellites', 'rain-on-mercer', 'echo-park'],
    accentTint: '#7c3aed',
    curator: 'Maya',
  },
  {
    id: 'analog-warmth',
    name: 'Analog Warmth',
    description: 'Soft tape hiss, glowing vacuum tubes, and understated late-evening R&B.',
    trackIds: ['slow-burn', 'velvet-orbit', 'echo-park', 'still-water'],
    accentTint: '#a78bfa',
    curator: 'Alex',
  },
  {
    id: 'focus-drift',
    name: 'Quiet Drift',
    description: 'Long ambient chords and low-BPM atmospheres for winding down together.',
    trackIds: ['ultraviolet-drift', 'velvet-orbit', 'still-water', 'paper-satellites'],
    accentTint: '#6366f1',
    curator: 'SyncPlay Curated',
  },
];

export const INITIAL_LIKED_IDS = ['midnight-frequency', 'velvet-orbit', 'slow-burn'];

export const ROOM_CODE = 'SYNC-482';
