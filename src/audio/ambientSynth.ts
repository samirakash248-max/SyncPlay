/**
 * Gentle client-side ambient pad synthesizer used strictly for local UI previews
 * of sample tracks (no remote streams, no external audio assets required).
 * Sound only plays after an explicit user Play action and obeys volume/mute immediately.
 */
class AmbientPreviewSynth {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private filter: BiquadFilterNode | null = null;
  private intervalId: number | null = null;
  private activeOscs: OscillatorNode[] = [];
  private chordIndex = 0;

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
      this.filter = this.ctx.createBiquadFilter();
      this.filter.type = 'lowpass';
      this.filter.frequency.value = 680;
      this.filter.Q.value = 0.7;

      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = 0;

      this.filter.connect(this.masterGain);
      this.masterGain.connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {
        // Autoplay restriction — ignore gracefully
      });
    }
    return this.ctx;
  }

  public setVolume(volume: number, muted: boolean): void {
    const safeVolume = Math.max(0, Math.min(1, volume));
    if (!this.ctx || !this.masterGain) return;
    const target = muted ? 0 : safeVolume * 0.14;
    this.masterGain.gain.setTargetAtTime(target, this.ctx.currentTime, 0.06);
  }

  public start(chords: number[][], bpm: number, volume: number, muted: boolean): void {
    this.stopImmediate();
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain || !this.filter || chords.length === 0) return;

    const safeVolume = Math.max(0, Math.min(1, volume));
    this.chordIndex = 0;

    const targetGain = muted ? 0 : safeVolume * 0.14;
    this.masterGain.gain.cancelScheduledValues(ctx.currentTime);
    this.masterGain.gain.setValueAtTime(this.masterGain.gain.value, ctx.currentTime);
    this.masterGain.gain.setTargetAtTime(targetGain, ctx.currentTime, 0.18);

    const beatMs = Math.max(1800, Math.min(4200, (60 / Math.max(60, bpm)) * 4 * 1000));

    const playChord = () => {
      if (!this.ctx || !this.filter) return;
      const chord = chords[this.chordIndex % chords.length];
      this.chordIndex += 1;
      const now = this.ctx.currentTime;
      const dur = beatMs / 1000;

      // Soft shimmer release for previous oscillators
      this.activeOscs.forEach((osc) => {
        try {
          osc.stop(now + 0.35);
        } catch {
          // already stopped
        }
      });
      this.activeOscs = [];

      chord.forEach((freq, i) => {
        if (!this.ctx || !this.filter) return;
        const osc = this.ctx.createOscillator();
        const noteGain = this.ctx.createGain();

        osc.type = i === 0 ? 'sine' : 'triangle';
        osc.frequency.setValueAtTime(freq, now);
        osc.detune.setValueAtTime(i % 2 === 0 ? -3.5 : 3.5, now);

        const peak = i === 0 ? 0.42 : 0.22 / Math.max(1, chord.length - 1);
        noteGain.gain.setValueAtTime(0.0001, now);
        noteGain.gain.exponentialRampToValueAtTime(peak, now + Math.min(0.65, dur * 0.28));
        noteGain.gain.setValueAtTime(peak * 0.78, now + dur * 0.65);
        noteGain.gain.exponentialRampToValueAtTime(0.0001, now + dur + 0.32);

        osc.connect(noteGain);
        noteGain.connect(this.filter);
        osc.start(now);
        osc.stop(now + dur + 0.38);
        this.activeOscs.push(osc);
      });
    };

    playChord();
    this.intervalId = window.setInterval(playChord, beatMs);
  }

  public stop(): void {
    if (this.intervalId !== null) {
      window.clearInterval(this.intervalId);
      this.intervalId = null;
    }
    if (this.ctx && this.masterGain) {
      const now = this.ctx.currentTime;
      this.masterGain.gain.cancelScheduledValues(now);
      this.masterGain.gain.setTargetAtTime(0, now, 0.09);
      const oscs = this.activeOscs;
      this.activeOscs = [];
      window.setTimeout(() => {
        oscs.forEach((osc) => {
          try {
            osc.stop();
          } catch {
            // already stopped
          }
        });
      }, 260);
    } else {
      this.activeOscs = [];
    }
  }

  private stopImmediate(): void {
    if (this.intervalId !== null) {
      window.clearInterval(this.intervalId);
      this.intervalId = null;
    }
    this.activeOscs.forEach((osc) => {
      try {
        osc.stop();
      } catch {
        // already stopped
      }
    });
    this.activeOscs = [];
  }
}

export const ambientSynth = new AmbientPreviewSynth();
