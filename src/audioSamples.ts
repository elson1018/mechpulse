/**
 * Synthesizes self-contained 16-bit PCM WAV demo audio samples directly in the browser
 * so built-in demo triggers never depend on external audio files or network assets.
 */

const SAMPLE_RATE = 22050;
const DURATION_SECONDS = 3.6;

function encodeWav(samples: Float32Array, sampleRate: number): Blob {
  const numSamples = samples.length;
  const buffer = new ArrayBuffer(44 + numSamples * 2);
  const view = new DataView(buffer);

  const writeString = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i += 1) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeString(0, 'RIFF');
  view.setUint32(4, 36 + numSamples * 2, true);
  writeString(8, 'WAVE');
  writeString(12, 'fmt ');
  view.setUint32(16, 16, true); // PCM chunk size
  view.setUint16(20, 1, true); // PCM format
  view.setUint16(22, 1, true); // Mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true); // Byte rate
  view.setUint16(32, 2, true); // Block align
  view.setUint16(34, 16, true); // Bits per sample
  writeString(36, 'data');
  view.setUint32(40, numSamples * 2, true);

  let offset = 44;
  for (let i = 0; i < numSamples; i += 1) {
    const clamped = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(offset, clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff, true);
    offset += 2;
  }

  return new Blob([buffer], { type: 'audio/wav' });
}

// Deterministic pseudo-random generator so demo waveforms are reproducible
function createRng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return (s / 0xffffffff) * 2 - 1;
  };
}

/**
 * Sample 1 ("Belt Squeal"):
 * High-pitched periodic chirping/squealing (2.7–3.5 kHz FM chirp bursts)
 * layered over a subtle ~115 Hz engine idle hum and belt friction hiss.
 */
export function createBeltSquealSample(): File {
  const totalSamples = Math.floor(SAMPLE_RATE * DURATION_SECONDS);
  const samples = new Float32Array(totalSamples);
  const rand = createRng(4201);

  let squealPhase = 0;
  let squealHarmonicPhase = 0;
  let idlePhase = 0;

  for (let i = 0; i < totalSamples; i += 1) {
    const t = i / SAMPLE_RATE;

    // Periodic chirp envelope at ~5.2 Hz (pulley rotation cycle)
    const cycle = (t * 5.2) % 1;
    const chirpEnv =
      cycle < 0.56
        ? Math.sin((cycle / 0.56) * Math.PI) ** 1.2
        : 0.05;

    // Slight pitch sweep during each slip burst
    const squealFreq = 2950 + 550 * Math.sin(2 * Math.PI * 5.2 * t) + 120 * Math.sin(2 * Math.PI * 37 * t);
    squealPhase += (2 * Math.PI * squealFreq) / SAMPLE_RATE;
    squealHarmonicPhase += (2 * Math.PI * (squealFreq * 1.98)) / SAMPLE_RATE;
    idlePhase += (2 * Math.PI * 115) / SAMPLE_RATE;

    const squealTone =
      0.56 * Math.sin(squealPhase) +
      0.18 * Math.sin(squealHarmonicPhase);

    const frictionHiss = rand() * 0.12 * chirpEnv;
    const engineIdle = 0.08 * Math.sin(idlePhase) + 0.03 * Math.sin(idlePhase * 2);

    // Smooth fade-in/out at clip edges
    const edgeEnv = Math.min(1, t / 0.08, (DURATION_SECONDS - t) / 0.08);
    samples[i] = (squealTone * chirpEnv + frictionHiss + engineIdle) * edgeEnv * 0.85;
  }

  const blob = encodeWav(samples, SAMPLE_RATE);
  return new File([blob], 'sample-belt-squeal.wav', { type: 'audio/wav' });
}

/**
 * Sample 2 ("Bearing Grind"):
 * Low-frequency rhythmic metallic rumble and cyclic ball-race chatter (~13 Hz)
 * simulating a worn aircon compressor or washing machine drum bearing.
 */
export function createBearingGrindSample(): File {
  const totalSamples = Math.floor(SAMPLE_RATE * DURATION_SECONDS);
  const samples = new Float32Array(totalSamples);
  const rand = createRng(9012);

  let rumblePhase = 0;
  let resonancePhase = 0;
  let lastNoise = 0;

  for (let i = 0; i < totalSamples; i += 1) {
    const t = i / SAMPLE_RATE;

    // Cyclic load variation at ~3.2 Hz + faster ball defect impacts at ~13.5 Hz
    const loadMod = 0.6 + 0.4 * Math.sin(2 * Math.PI * 3.2 * t);
    const impactCycle = (t * 13.5) % 1;
    const impactPulse = impactCycle < 0.18 ? Math.exp(-impactCycle * 22) : 0;

    const rumbleFreq = 88 + 24 * Math.sin(2 * Math.PI * 4.5 * t);
    rumblePhase += (2 * Math.PI * rumbleFreq) / SAMPLE_RATE;
    resonancePhase += (2 * Math.PI * 260) / SAMPLE_RATE;

    // Rough asymmetric saw-like mechanical rumble
    const saw = ((rumblePhase / Math.PI) % 2) - 1;
    const rawNoise = rand();
    // Low-pass filter for deep gravelly metallic bearing texture
    lastNoise = lastNoise * 0.88 + rawNoise * 0.12;

    const grindBody = (0.38 * saw + 0.5 * lastNoise) * loadMod;
    const metallicChatter = impactPulse * (0.4 * Math.sin(resonancePhase) + 0.25 * lastNoise);

    const edgeEnv = Math.min(1, t / 0.08, (DURATION_SECONDS - t) / 0.08);
    samples[i] = (grindBody + metallicChatter) * edgeEnv * 0.9;
  }

  const blob = encodeWav(samples, SAMPLE_RATE);
  return new File([blob], 'sample-bearing-grind.wav', { type: 'audio/wav' });
}
