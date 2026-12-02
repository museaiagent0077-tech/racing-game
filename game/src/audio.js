// Synthesised sound, no audio files: a WebAudio engine hum whose pitch
// follows speed, a filtered-noise skid, countdown beeps and a small finish
// fanfare. Everything is guarded — if audio is unavailable the game is
// simply silent, and M toggles it at any time.

export function createAudio() {
  const audio = {
    ctx: null,
    muted: false,
    engineOsc: null,
    engineGain: null,
    skidSource: null,
    skidGain: null,
    started: false,
  };
  return audio;
}

function ensureContext(audio) {
  if (audio.ctx) return true;
  try {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return false;
    audio.ctx = new Ctx();
    audio.engineOsc = audio.ctx.createOscillator();
    audio.engineOsc.type = 'sawtooth';
    audio.engineOsc.frequency.value = 55;
    const engineFilter = audio.ctx.createBiquadFilter();
    engineFilter.type = 'lowpass';
    engineFilter.frequency.value = 700;
    audio.engineGain = audio.ctx.createGain();
    audio.engineGain.gain.value = 0;
    audio.engineOsc.connect(engineFilter);
    engineFilter.connect(audio.engineGain);
    audio.engineGain.connect(audio.ctx.destination);
    audio.engineOsc.start();

    const noiseBuffer = audio.ctx.createBuffer(1, audio.ctx.sampleRate, audio.ctx.sampleRate);
    const data = noiseBuffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    audio.skidSource = audio.ctx.createBufferSource();
    audio.skidSource.buffer = noiseBuffer;
    audio.skidSource.loop = true;
    const skidFilter = audio.ctx.createBiquadFilter();
    skidFilter.type = 'bandpass';
    skidFilter.frequency.value = 900;
    audio.skidGain = audio.ctx.createGain();
    audio.skidGain.gain.value = 0;
    audio.skidSource.connect(skidFilter);
    skidFilter.connect(audio.skidGain);
    audio.skidGain.connect(audio.ctx.destination);
    audio.skidSource.start();
    audio.started = true;
    return true;
  } catch {
    return false;
  }
}

// Call from the first user gesture; browsers block audio before one.
export function unlockAudio(audio) {
  if (!ensureContext(audio)) return;
  if (audio.ctx.state === 'suspended') audio.ctx.resume().catch(() => {});
}

export function setMuted(audio, muted) {
  audio.muted = muted;
  if (audio.engineGain) audio.engineGain.gain.value = 0;
  if (audio.skidGain) audio.skidGain.gain.value = 0;
}

// Silence everything at once — used when the race is paused.
export function stopAllSound(audio) {
  if (!audio.ctx) return;
  const t = audio.ctx.currentTime;
  if (audio.engineGain) audio.engineGain.gain.setTargetAtTime(0, t, 0.03);
  if (audio.skidGain) audio.skidGain.gain.setTargetAtTime(0, t, 0.03);
}

// Per-frame: engine pitch rises with speed, skid noise while sliding.
export function updateEngineSound(audio, speed, drifting, racing) {
  if (!audio.ctx || audio.muted) return;
  const t = audio.ctx.currentTime;
  const target = racing ? 0.045 + (speed / 960) * 0.05 : 0;
  audio.engineGain.gain.setTargetAtTime(target, t, 0.08);
  audio.engineOsc.frequency.setTargetAtTime(55 + (speed / 960) * 165, t, 0.1);
  audio.skidGain.gain.setTargetAtTime(drifting && racing ? 0.06 : 0, t, 0.06);
}

function beep(audio, frequency, durationMs, whenMs = 0) {
  if (!audio.ctx || audio.muted) return;
  try {
    const t = audio.ctx.currentTime + whenMs / 1000;
    const osc = audio.ctx.createOscillator();
    osc.type = 'square';
    osc.frequency.value = frequency;
    const gain = audio.ctx.createGain();
    gain.gain.setValueAtTime(0.12, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + durationMs / 1000);
    osc.connect(gain);
    gain.connect(audio.ctx.destination);
    osc.start(t);
    osc.stop(t + durationMs / 1000 + 0.02);
  } catch {
    // A failed beep never stops the race.
  }
}

export function playCountdownBeep(audio, step) {
  // Steps 0-2 are the red lights (low), step 3 is GO (high).
  beep(audio, step === 3 ? 880 : 440, step === 3 ? 320 : 140);
}

export function playFinishFanfare(audio) {
  [523, 659, 784, 1047].forEach((freq, i) => beep(audio, freq, 220, i * 160));
}
