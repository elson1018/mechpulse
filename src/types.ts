export type SeverityLevel = 'SAFE' | 'CAUTION' | 'CRITICAL' | 'INCONCLUSIVE';

export type SignalQualityStatus = 'OPTIMAL' | 'TOO_SHORT' | 'CLIPPING' | 'TOO_QUIET';

export interface SignalQuality {
  status: SignalQualityStatus;
  label: string;
  tone: 'optimal' | 'warning' | 'danger';
  tip?: string;
}

export interface WaveformPoint {
  bucket: number;
  timeSec: number;
  amplitude: number; // 0..100 normalized RMS/peak envelope
}

export interface FrequencyBin {
  band: string;
  hz: number;
  magnitude: number; // 0..100 normalized spectral magnitude
}

export interface SpectralBalance {
  lowPct: number;  // < 300 Hz
  midPct: number;  // 300 - 2000 Hz
  highPct: number; // > 2000 Hz
}

export interface AudioFeatures {
  durationSec: number;
  sampleRate: number;
  rmsEnergy: number;
  peakAmplitude: number;
  clippedRatio: number;
  noiseFloorEstimate: number;
  zeroCrossingRate: number;
  dominantFrequenciesHz: number[];
  spectralBalance: SpectralBalance;
  signalQuality: SignalQuality;
  isLikelySilent: boolean;
  isTooShort: boolean;
  waveform: WaveformPoint[];
  frequencySpectrum: FrequencyBin[];
}

export interface InspectionQuestionnaire {
  machineType: string;
  noiseTiming: string;
  noiseDescription: string;
}

export interface DifferentialDiagnosisItem {
  rank: 1 | 2 | 3;
  label: 'Primary Suspect' | 'Secondary Possibility' | 'Rule-Out Check';
  component_name: string;
  likelihood_pct: number;
  acoustic_evidence: string;
  distinguishing_clue: string;
}

export interface PriceRange {
  min: number;
  max: number;
}

export interface CostBreakdown {
  matchedDatabaseEntry: boolean;
  componentLabel: string;
  partsRm: PriceRange;
  labourRm: PriceRange;
  totalRm: PriceRange;
  region: string;
  lastUpdated: string;
  assumptions: string;
  disclaimer: string;
}

export interface DiagnosisResult {
  is_inconclusive: boolean;
  device_category: string;
  suspected_component: string;
  component_key: string;
  suspected_fault: string;
  acoustic_pattern_detected: string;
  confidence_pct: number;
  severity_level: SeverityLevel;
  differential_diagnoses: DifferentialDiagnosisItem[];
  why_this_diagnosis: string[];
  plain_english_explanation: string;
  recommended_next_steps: string[];
  parts_needed: string[];
  technician_questions: string[];
  cost_breakdown: CostBreakdown;
}
