/**
 * Web Audio API synthesizer for instant scanner feedback (no external audio files needed).
 */

let audioCtx = null;

function getCtx() {
  if (typeof window === 'undefined') return null;
  if (!audioCtx) {
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (AudioContextClass) {
      audioCtx = new AudioContextClass();
    }
  }
  if (audioCtx && audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

function playTone(freq, durationMs, type = 'sine', gainVal = 0.16, delayMs = 0) {
  const ctx = getCtx();
  if (!ctx) return;

  const start = ctx.currentTime + delayMs / 1000;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();

  osc.type = type;
  osc.frequency.setValueAtTime(freq, start);

  gain.gain.setValueAtTime(0.001, start);
  gain.gain.exponentialRampToValueAtTime(gainVal, start + 0.015);
  gain.gain.exponentialRampToValueAtTime(0.001, start + durationMs / 1000);

  osc.connect(gain);
  gain.connect(ctx.destination);

  osc.start(start);
  osc.stop(start + durationMs / 1000 + 0.02);
}

export function playScanValidSound(enabled = true) {
  if (!enabled) return;
  playTone(784, 90, 'sine', 0.14, 0);
  playTone(1046.5, 140, 'sine', 0.16, 95);
}

export function playCheckinSuccessSound(enabled = true) {
  if (!enabled) return;
  playTone(587.33, 90, 'triangle', 0.15, 0);
  playTone(880, 110, 'triangle', 0.16, 90);
  playTone(1174.66, 200, 'triangle', 0.18, 190);
}

export function playWarningSound(enabled = true) {
  if (!enabled) return;
  playTone(440, 140, 'sawtooth', 0.09, 0);
  playTone(349.23, 220, 'sawtooth', 0.09, 150);
}

export function playErrorSound(enabled = true) {
  if (!enabled) return;
  playTone(240, 170, 'square', 0.09, 0);
  playTone(180, 260, 'square', 0.09, 180);
}
