import type { AudioFeatures, FrequencyBin, SignalQuality, WaveformPoint } from './types.ts';

const FFT_SIZE = 2048;
const WAVEFORM_BUCKETS = 48;

const FREQUENCY_BANDS: Array<{ label: string; minHz: number; maxHz: number }> = [
  { label: '60Hz', minHz: 40, maxHz: 90 },
  { label: '110Hz', minHz: 90, maxHz: 140 },
  { label: '180Hz', minHz: 140, maxHz: 230 },
  { label: '280Hz', minHz: 230, maxHz: 350 },
  { label: '420Hz', minHz: 350, maxHz: 520 },
  { label: '620Hz', minHz: 520, maxHz: 750 },
  { label: '900Hz', minHz: 750, maxHz: 1100 },
  { label: '1.3k', minHz: 1100, maxHz: 1550 },
  { label: '1.8k', minHz: 1550, maxHz: 2150 },
  { label: '2.5k', minHz: 2150, maxHz: 2900 },
  { label: '3.3k', minHz: 2900, maxHz: 3800 },
  { label: '4.4k', minHz: 3800, maxHz: 5100 },
  { label: '6.0k', minHz: 5100, maxHz: 7500 },
];

/**
 * In-place iterative Radix-2 Cooley-Tukey FFT.
 * `re` and `im` lengths must be a power of 2.
 */
function fftInPlace(re: Float64Array, im: Float64Array): void {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i += 1) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) {
      j ^= bit;
    }
    j ^= bit;
    if (i < j) {
      const tmpRe = re[i];
      re[i] = re[j];
      re[j] = tmpRe;
      const tmpIm = im[i];
      im[i] = im[j];
      im[j] = tmpIm;
    }
  }

  for (let len = 2; len <= n; len <<= 1) {
    const ang = (-2 * Math.PI) / len;
    const wLenRe = Math.cos(ang);
    const wLenIm = Math.sin(ang);
    for (let i = 0; i < n; i += len) {
      let wRe = 1;
      let wIm = 0;
      for (let j = 0; j < len / 2; j += 1) {
        const uRe = re[i + j];
        const uIm = im[i + j];
        const vRe = re[i + j + len / 2] * wRe - im[i + j + len / 2] * wIm;
        const vIm = re[i + j + len / 2] * wIm + im[i + j + len / 2] * wRe;

        re[i + j] = uRe + vRe;
        im[i + j] = uIm + vIm;
        re[i + j + len / 2] = uRe - vRe;
        im[i + j + len / 2] = uIm - vIm;

        const nextWRe = wRe * wLenRe - wIm * wLenIm;
        wIm = wRe * wLenIm + wIm * wLenRe;
        wRe = nextWRe;
      }
    }
  }
}

export function evaluateSignalQuality(
  durationSec: number,
  rmsEnergy: number,
  peakAmplitude: number,
  clippedRatio: number
): SignalQuality {
  if (durationSec < 2.5) {
    return {
      status: 'TOO_SHORT',
      label: 'Clip Too Short (<2.5s) — Record 4–6s',
      tone: 'warning',
      tip: 'Short clips may miss cyclic mechanical patterns; record 4–6 seconds for best accuracy.',
    };
  }
  if (peakAmplitude >= 0.98 || clippedRatio > 0.01) {
    return {
      status: 'CLIPPING',
      label: 'Clipping / Distorted — Step Back Slightly',
      tone: 'danger',
      tip: 'Audio is clipping near max volume; hold the mic 15–30 cm further back to avoid distortion.',
    };
  }
  if (rmsEnergy < 0.015) {
    return {
      status: 'TOO_QUIET',
      label: 'Too Quiet — Move Mic Closer',
      tone: 'warning',
      tip: 'Signal level is low; move the microphone closer to the noise source while it is running.',
    };
  }
  return {
    status: 'OPTIMAL',
    label: 'Optimal Signal Quality',
    tone: 'optimal',
  };
}

/**
 * Removes DC offset and computes waveform envelope, RMS, ZCR, signal quality, and averaged FFT spectrum.
 */
export function analyzePcmSamples(
  rawSamples: Float32Array,
  sampleRate: number
): AudioFeatures {
  const n = rawSamples.length;
  const durationSec = n > 0 && sampleRate > 0 ? Number((n / sampleRate).toFixed(2)) : 0;

  if (n === 0 || sampleRate <= 0) {
    return {
      durationSec: 0,
      sampleRate: sampleRate || 22050,
      rmsEnergy: 0,
      peakAmplitude: 0,
      clippedRatio: 0,
      noiseFloorEstimate: 0,
      zeroCrossingRate: 0,
      dominantFrequenciesHz: [],
      spectralBalance: { lowPct: 0, midPct: 0, highPct: 0 },
      signalQuality: evaluateSignalQuality(0, 0, 0, 0),
      isLikelySilent: true,
      isTooShort: true,
      waveform: [],
      frequencySpectrum: FREQUENCY_BANDS.map((b) => ({
        band: b.label,
        hz: Math.round((b.minHz + b.maxHz) / 2),
        magnitude: 0,
      })),
    };
  }

  // 1. DC offset removal & basic time-domain metrics
  let mean = 0;
  for (let i = 0; i < n; i += 1) mean += rawSamples[i];
  mean /= n;

  const samples = new Float32Array(n);
  let sumSq = 0;
  let peak = 0;
  let clippedCount = 0;
  let crossings = 0;
  for (let i = 0; i < n; i += 1) {
    const val = rawSamples[i] - mean;
    samples[i] = val;
    sumSq += val * val;
    const abs = Math.abs(val);
    if (abs > peak) peak = abs;
    if (Math.abs(rawSamples[i]) >= 0.98) clippedCount += 1;
    if (i > 0 && ((samples[i - 1] >= 0 && val < 0) || (samples[i - 1] < 0 && val >= 0))) {
      crossings += 1;
    }
  }

  const rmsEnergy = Number(Math.sqrt(sumSq / n).toFixed(4));
  const peakAmplitude = Number(peak.toFixed(4));
  const clippedRatio = Number((clippedCount / n).toFixed(4));
  const zeroCrossingRate = Number((crossings / n).toFixed(4));

  // 2. Downsampled waveform envelope (48 buckets) & noise floor estimate
  const waveform: WaveformPoint[] = [];
  const bucketSize = Math.max(1, Math.floor(n / WAVEFORM_BUCKETS));
  const rawBucketPeaks: number[] = [];
  let maxBucketPeak = 0.0001;

  for (let b = 0; b < WAVEFORM_BUCKETS; b += 1) {
    const start = b * bucketSize;
    const end = Math.min(n, start + bucketSize);
    let bucketSq = 0;
    let count = 0;
    for (let i = start; i < end; i += 1) {
      bucketSq += samples[i] * samples[i];
      count += 1;
    }
    const bucketRms = count > 0 ? Math.sqrt(bucketSq / count) : 0;
    rawBucketPeaks.push(bucketRms);
    if (bucketRms > maxBucketPeak) maxBucketPeak = bucketRms;
  }

  const sortedBucketRms = [...rawBucketPeaks].sort((a, b) => a - b);
  const noiseFloorEstimate = Number(
    (sortedBucketRms[Math.floor(sortedBucketRms.length * 0.1)] ?? 0).toFixed(4)
  );

  for (let b = 0; b < WAVEFORM_BUCKETS; b += 1) {
    waveform.push({
      bucket: b + 1,
      timeSec: Number((((b + 0.5) / WAVEFORM_BUCKETS) * durationSec).toFixed(2)),
      amplitude: Math.round((rawBucketPeaks[b] / maxBucketPeak) * 100),
    });
  }

  // 3. Averaged Hann-windowed FFT spectrum
  const halfFft = FFT_SIZE / 2;
  const avgMagnitudes = new Float64Array(halfFft);
  const hop = Math.max(FFT_SIZE / 2, Math.floor(n / 16));
  let frameCount = 0;

  const re = new Float64Array(FFT_SIZE);
  const im = new Float64Array(FFT_SIZE);

  for (let start = 0; start + FFT_SIZE <= n; start += hop) {
    for (let i = 0; i < FFT_SIZE; i += 1) {
      const hann = 0.5 * (1 - Math.cos((2 * Math.PI * i) / (FFT_SIZE - 1)));
      re[i] = samples[start + i] * hann;
      im[i] = 0;
    }
    fftInPlace(re, im);
    for (let k = 1; k < halfFft; k += 1) {
      avgMagnitudes[k] += Math.hypot(re[k], im[k]);
    }
    frameCount += 1;
  }

  // Fallback if clip is shorter than FFT_SIZE
  if (frameCount === 0) {
    re.fill(0);
    im.fill(0);
    for (let i = 0; i < Math.min(n, FFT_SIZE); i += 1) {
      const hann = 0.5 * (1 - Math.cos((2 * Math.PI * i) / (Math.min(n, FFT_SIZE) - 1 || 1)));
      re[i] = samples[i] * hann;
    }
    fftInPlace(re, im);
    for (let k = 1; k < halfFft; k += 1) {
      avgMagnitudes[k] = Math.hypot(re[k], im[k]);
    }
    frameCount = 1;
  }

  for (let k = 1; k < halfFft; k += 1) {
    avgMagnitudes[k] /= frameCount;
  }

  const binHz = sampleRate / FFT_SIZE;

  // Spectral balance across Low (<300 Hz), Mid (300-2000 Hz), High (>2000 Hz)
  let lowEnergy = 0;
  let midEnergy = 0;
  let highEnergy = 0;

  const candidates: Array<{ hz: number; mag: number }> = [];
  for (let k = 2; k < halfFft - 1; k += 1) {
    const hz = k * binHz;
    const mag = avgMagnitudes[k];
    const power = mag * mag;
    if (hz < 300) lowEnergy += power;
    else if (hz <= 2000) midEnergy += power;
    else if (hz <= 8000) highEnergy += power;

    if (hz >= 45 && hz <= 8000 && mag >= avgMagnitudes[k - 1] && mag >= avgMagnitudes[k + 1]) {
      candidates.push({ hz: Math.round(hz), mag });
    }
  }

  const totalPower = lowEnergy + midEnergy + highEnergy || 1;
  const lowPct = Math.round((lowEnergy / totalPower) * 100);
  const midPct = Math.round((midEnergy / totalPower) * 100);
  const highPct = Math.max(0, 100 - lowPct - midPct);

  // Pick top 3 well-separated dominant peaks (>= 120 Hz apart)
  candidates.sort((a, b) => b.mag - a.mag);
  const dominantFrequenciesHz: number[] = [];
  for (const c of candidates) {
    if (dominantFrequenciesHz.every((existing) => Math.abs(existing - c.hz) >= 120)) {
      dominantFrequenciesHz.push(c.hz);
      if (dominantFrequenciesHz.length === 3) break;
    }
  }

  // Aggregate into 13 frequency bands
  const rawBands = FREQUENCY_BANDS.map((band) => {
    const kStart = Math.max(1, Math.floor(band.minHz / binHz));
    const kEnd = Math.min(halfFft - 1, Math.ceil(band.maxHz / binHz));
    let sum = 0;
    let count = 0;
    for (let k = kStart; k <= kEnd; k += 1) {
      sum += avgMagnitudes[k];
      count += 1;
    }
    return {
      band: band.label,
      hz: Math.round((band.minHz + band.maxHz) / 2),
      raw: count > 0 ? sum / count : 0,
    };
  });

  const maxBand = Math.max(0.0001, ...rawBands.map((b) => b.raw));
  const frequencySpectrum: FrequencyBin[] = rawBands.map((b) => ({
    band: b.band,
    hz: b.hz,
    magnitude: Math.round((b.raw / maxBand) * 100),
  }));

  const signalQuality = evaluateSignalQuality(durationSec, rmsEnergy, peakAmplitude, clippedRatio);

  return {
    durationSec,
    sampleRate,
    rmsEnergy,
    peakAmplitude,
    clippedRatio,
    noiseFloorEstimate,
    zeroCrossingRate,
    dominantFrequenciesHz,
    spectralBalance: { lowPct, midPct, highPct },
    signalQuality,
    isLikelySilent: rmsEnergy < 0.005,
    isTooShort: durationSec < 1.0,
    waveform,
    frequencySpectrum,
  };
}

/**
 * Parses a standard 16-bit PCM WAV buffer (used as a fallback in non-browser test environments).
 */
export function parseWavBuffer(buffer: ArrayBuffer): { samples: Float32Array; sampleRate: number } {
  const view = new DataView(buffer);
  const sampleRate = view.getUint32(24, true);
  const numChannels = view.getUint16(22, true) || 1;
  const bitsPerSample = view.getUint16(34, true) || 16;

  // Locate 'data' chunk
  let offset = 12;
  let dataSize = buffer.byteLength - 44;
  while (offset + 8 <= buffer.byteLength) {
    const chunkId = String.fromCharCode(
      view.getUint8(offset),
      view.getUint8(offset + 1),
      view.getUint8(offset + 2),
      view.getUint8(offset + 3)
    );
    const chunkSize = view.getUint32(offset + 4, true);
    if (chunkId === 'data') {
      offset += 8;
      dataSize = Math.min(chunkSize, buffer.byteLength - offset);
      break;
    }
    offset += 8 + chunkSize;
  }

  if (bitsPerSample !== 16) {
    return { samples: new Float32Array(0), sampleRate };
  }

  const totalFrames = Math.floor(dataSize / (2 * numChannels));
  const samples = new Float32Array(totalFrames);
  for (let i = 0; i < totalFrames; i += 1) {
    let mono = 0;
    for (let ch = 0; ch < numChannels; ch += 1) {
      const sampleOffset = offset + (i * numChannels + ch) * 2;
      mono += view.getInt16(sampleOffset, true) / 32768;
    }
    samples[i] = mono / numChannels;
  }

  return { samples, sampleRate };
}

/**
 * Extracts acoustic features from any browser-decodable audio File using Web Audio API.
 */
export async function extractAudioFeatures(file: File): Promise<AudioFeatures> {
  const arrayBuffer = await file.arrayBuffer();

  const AudioCtx =
    typeof window !== 'undefined'
      ? window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
      : undefined;

  if (AudioCtx) {
    const ctx = new AudioCtx();
    try {
      const audioBuffer = await ctx.decodeAudioData(arrayBuffer.slice(0));
      const channelData = audioBuffer.getChannelData(0);
      return analyzePcmSamples(channelData, audioBuffer.sampleRate);
    } finally {
      await ctx.close().catch(() => {});
    }
  }

  // Fallback for WAV files in Node/test environments
  const { samples, sampleRate } = parseWavBuffer(arrayBuffer);
  return analyzePcmSamples(samples, sampleRate);
}
