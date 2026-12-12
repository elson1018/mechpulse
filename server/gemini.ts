import { GoogleGenAI, Type, type Schema } from '@google/genai';
import type {
  AudioFeatures,
  DiagnosisResult,
  DifferentialDiagnosisItem,
  InspectionQuestionnaire,
  SeverityLevel,
} from '../src/types.ts';
import { COMPONENT_KEYS, resolveCostBreakdown } from './repairCosts.ts';

export const SYSTEM_INSTRUCTION = `You are MechPulse, an evidence-based automotive, HVAC, and home-appliance acoustic diagnostic engineer in Malaysia.
Analyze the provided audio clip, extracted acoustic signal metrics (including signal quality), user inspection answers, and optional photo.
1. STRICT MACHINE CONSTRAINT: If the user selected a specific machine type (anything other than "Not sure"), your diagnosis, "device_category", "suspected_component", "component_key", and all "differential_diagnoses" MUST belong to that machine type. Never return an HVAC/Air conditioner diagnosis for a Car engine, or vice versa.
2. RECORDING QUALITY CALIBRATION: Factor the reported Signal Quality and RMS energy into "confidence_pct" (reduce confidence if the clip is too short, too quiet, or clipping).
3. Ground your diagnosis in the acoustic evidence (FFT peak frequencies, low/mid/high spectral balance, ZCR, rhythmic pattern).
4. Select the closest "component_key" for the #1 primary suspect from this list if applicable, or "other": ${COMPONENT_KEYS.join(', ')}.
5. Classify severity strictly as:
   - "SAFE": Minor wear/cosmetic noise, safe to operate normally and monitor.
   - "CAUTION": Developing mechanical fault, schedule service within 1-2 weeks.
   - "CRITICAL": High risk of sudden breakdown or safety hazard, stop operating immediately.
   - "INCONCLUSIVE": Audio is silent, too short, speech-only, or lacks a clear mechanical signature.
6. Provide "differential_diagnoses" with EXACTLY 3 ranked possibilities:
   - rank 1: label "Primary Suspect"
   - rank 2: label "Secondary Possibility"
   - rank 3: label "Rule-Out Check"
   - likelihood_pct values must be positive integers summing to 100 (e.g., 78, 16, 6).
   - acoustic_evidence: 1 concise sentence tying the possibility to the extracted FFT peak frequencies, spectral band energy, or ZCR.
   - distinguishing_clue: 1 concise physical check or symptom that confirms or rules out this fault.
7. Provide 3-4 concise bullet points in "why_this_diagnosis", 3-4 practical steps in "recommended_next_steps", and 3 sharp verification questions in "technician_questions".
8. GUARDRAIL: Never label an inconclusive recording as "SAFE". If the audio contains only speech, silence, or indistinguishable background noise with no clear mechanical sound, set "is_inconclusive" to true, "severity_level" to "INCONCLUSIVE", and explain clearly in "plain_english_explanation".`;

export const DIAGNOSIS_SCHEMA: Schema = {
  type: Type.OBJECT,
  properties: {
    is_inconclusive: { type: Type.BOOLEAN },
    device_category: { type: Type.STRING },
    suspected_component: { type: Type.STRING },
    component_key: { type: Type.STRING },
    suspected_fault: { type: Type.STRING },
    acoustic_pattern_detected: { type: Type.STRING },
    confidence_pct: { type: Type.INTEGER },
    severity_level: {
      type: Type.STRING,
      enum: ['SAFE', 'CAUTION', 'CRITICAL', 'INCONCLUSIVE'],
    },
    differential_diagnoses: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          rank: { type: Type.INTEGER },
          label: { type: Type.STRING },
          component_name: { type: Type.STRING },
          likelihood_pct: { type: Type.INTEGER },
          acoustic_evidence: { type: Type.STRING },
          distinguishing_clue: { type: Type.STRING },
        },
        required: [
          'rank',
          'label',
          'component_name',
          'likelihood_pct',
          'acoustic_evidence',
          'distinguishing_clue',
        ],
      },
    },
    why_this_diagnosis: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
    },
    plain_english_explanation: { type: Type.STRING },
    recommended_next_steps: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
    },
    parts_needed: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
    },
    technician_questions: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
    },
    fallback_parts_min_rm: { type: Type.INTEGER },
    fallback_parts_max_rm: { type: Type.INTEGER },
    fallback_labour_min_rm: { type: Type.INTEGER },
    fallback_labour_max_rm: { type: Type.INTEGER },
  },
  required: [
    'is_inconclusive',
    'device_category',
    'suspected_component',
    'component_key',
    'suspected_fault',
    'acoustic_pattern_detected',
    'confidence_pct',
    'severity_level',
    'differential_diagnoses',
    'why_this_diagnosis',
    'plain_english_explanation',
    'recommended_next_steps',
    'parts_needed',
    'technician_questions',
    'fallback_parts_min_rm',
    'fallback_parts_max_rm',
    'fallback_labour_min_rm',
    'fallback_labour_max_rm',
  ],
};

interface RawDifferentialItem {
  rank?: number;
  label?: string;
  component_name?: string;
  likelihood_pct?: number;
  acoustic_evidence?: string;
  distinguishing_clue?: string;
}

export interface RawGeminiDiagnosis {
  is_inconclusive: boolean;
  device_category: string;
  suspected_component: string;
  component_key: string;
  suspected_fault: string;
  acoustic_pattern_detected: string;
  confidence_pct: number;
  severity_level: SeverityLevel;
  differential_diagnoses?: RawDifferentialItem[];
  why_this_diagnosis: string[];
  plain_english_explanation: string;
  recommended_next_steps: string[];
  parts_needed: string[];
  technician_questions: string[];
  fallback_parts_min_rm?: number;
  fallback_parts_max_rm?: number;
  fallback_labour_min_rm?: number;
  fallback_labour_max_rm?: number;
}

const AUDIO_MIME_ALIASES: Record<string, string> = {
  'audio/x-wav': 'audio/wav',
  'audio/wave': 'audio/wav',
  'audio/x-m4a': 'audio/mp4',
  'audio/m4a': 'audio/mp4',
  'audio/mp3': 'audio/mpeg',
};

export function normalizeMimeType(rawMime: string, fallback: string): string {
  const base = rawMime.split(';')[0]?.trim().toLowerCase() || fallback;
  return AUDIO_MIME_ALIASES[base] || base;
}

const RANK_LABELS: Record<1 | 2 | 3, DifferentialDiagnosisItem['label']> = {
  1: 'Primary Suspect',
  2: 'Secondary Possibility',
  3: 'Rule-Out Check',
};

function normalizeDifferentialDiagnoses(
  rawList: RawDifferentialItem[] | undefined,
  primaryComponent: string,
  acousticPattern: string
): DifferentialDiagnosisItem[] {
  const items = Array.isArray(rawList) ? rawList.slice(0, 3) : [];
  const defaults: DifferentialDiagnosisItem[] = [
    {
      rank: 1,
      label: 'Primary Suspect',
      component_name: primaryComponent,
      likelihood_pct: 70,
      acoustic_evidence: `Acoustic pattern (${acousticPattern}) aligns with primary component wear.`,
      distinguishing_clue: 'Inspect the primary component directly for wear, play, or surface glazing.',
    },
    {
      rank: 2,
      label: 'Secondary Possibility',
      component_name: 'Adjacent Pulley / Drive Bearing',
      likelihood_pct: 20,
      acoustic_evidence: 'Secondary resonance in adjacent rotating hardware can overlap in frequency.',
      distinguishing_clue: 'Check shaft play and spin adjacent bearings by hand with power/belt off.',
    },
    {
      rank: 3,
      label: 'Rule-Out Check',
      component_name: 'Loose Mounting / Foreign Debris',
      likelihood_pct: 10,
      acoustic_evidence: 'Loose brackets or trapped debris can mimic rhythmic mechanical noise.',
      distinguishing_clue: 'Verify all mounting bolts, shields, and clearances before ordering parts.',
    },
  ];

  const merged: DifferentialDiagnosisItem[] = ([1, 2, 3] as const).map((rank, idx) => {
    const src = items[idx];
    const fallback = defaults[idx];
    return {
      rank,
      label: RANK_LABELS[rank],
      component_name: src?.component_name?.trim() || fallback.component_name,
      likelihood_pct: Math.max(1, Math.round(src?.likelihood_pct ?? fallback.likelihood_pct)),
      acoustic_evidence: src?.acoustic_evidence?.trim() || fallback.acoustic_evidence,
      distinguishing_clue: src?.distinguishing_clue?.trim() || fallback.distinguishing_clue,
    };
  });

  // Normalize likelihoods so they sum cleanly to 100
  const total = merged.reduce((sum, item) => sum + item.likelihood_pct, 0) || 100;
  let running = 0;
  for (let i = 0; i < 2; i += 1) {
    const pct = Math.max(1, Math.round((merged[i].likelihood_pct / total) * 100));
    merged[i].likelihood_pct = pct;
    running += pct;
  }
  merged[2].likelihood_pct = Math.max(1, 100 - running);

  return merged;
}

export function clampDiagnosisResult(raw: RawGeminiDiagnosis): DiagnosisResult {
  const isInconclusive = Boolean(raw.is_inconclusive) || raw.severity_level === 'INCONCLUSIVE';
  const confidence = Math.max(0, Math.min(100, Math.round(raw.confidence_pct || 0)));

  let severity: SeverityLevel = 'CAUTION';
  if (isInconclusive) {
    severity = 'INCONCLUSIVE';
  } else if (
    raw.severity_level === 'SAFE' ||
    raw.severity_level === 'CAUTION' ||
    raw.severity_level === 'CRITICAL'
  ) {
    severity = raw.severity_level;
  }

  const deviceCategory = raw.device_category || 'Mechanical Device';
  const suspectedComponent = raw.suspected_component || raw.suspected_fault || 'Mechanical Component';
  const componentKey = raw.component_key || 'other';
  const acousticPattern = raw.acoustic_pattern_detected || 'Irregular mechanical sound';

  const costBreakdown = resolveCostBreakdown(
    componentKey,
    suspectedComponent,
    deviceCategory,
    raw.fallback_parts_min_rm,
    raw.fallback_parts_max_rm,
    raw.fallback_labour_min_rm,
    raw.fallback_labour_max_rm
  );

  return {
    is_inconclusive: isInconclusive,
    device_category: deviceCategory,
    suspected_component: suspectedComponent,
    component_key: componentKey,
    suspected_fault: raw.suspected_fault || 'Unspecified Acoustic Anomaly',
    acoustic_pattern_detected: acousticPattern,
    confidence_pct: isInconclusive ? Math.min(confidence, 35) : confidence,
    severity_level: severity,
    differential_diagnoses: normalizeDifferentialDiagnoses(
      raw.differential_diagnoses,
      suspectedComponent,
      acousticPattern
    ),
    why_this_diagnosis: Array.isArray(raw.why_this_diagnosis)
      ? raw.why_this_diagnosis.slice(0, 4)
      : [],
    plain_english_explanation: raw.plain_english_explanation || '',
    recommended_next_steps: Array.isArray(raw.recommended_next_steps)
      ? raw.recommended_next_steps.slice(0, 4)
      : [],
    parts_needed: Array.isArray(raw.parts_needed) ? raw.parts_needed : [],
    technician_questions: Array.isArray(raw.technician_questions)
      ? raw.technician_questions.slice(0, 3)
      : [],
    cost_breakdown: costBreakdown,
  };
}

export interface DiagnoseInput {
  audioBase64: string;
  audioMimeType: string;
  imageBase64?: string;
  imageMimeType?: string;
  contextHint?: string;
  questionnaire?: InspectionQuestionnaire;
  audioFeatures?: Partial<AudioFeatures>;
}

function buildEvidencePrompt(input: DiagnoseInput): string {
  const lines: string[] = [
    `Analyze this mechanical sound clip${input.imageBase64 ? ' and component photo' : ''} using the extracted acoustic metrics and inspection answers below.`,
  ];

  if (input.questionnaire) {
    const machine = input.questionnaire.machineType || 'Not sure';
    lines.push(
      '',
      'User Inspection Answers:',
      `- Machine type: ${machine}`,
      `- When noise occurs: ${input.questionnaire.noiseTiming || 'Not specified'}`,
      `- User sound description: ${input.questionnaire.noiseDescription || 'Not specified'}`
    );
    if (machine !== 'Not sure') {
      lines.push(
        `- HARD CONSTRAINT: The user explicitly confirmed the machine is "${machine}". Your diagnosis, "device_category", "suspected_component", "component_key", and all "differential_diagnoses" MUST be for a "${machine}" (never diagnose a different appliance/vehicle category).`
      );
    }
  }

  if (input.contextHint) {
    lines.push(`- Additional user note: ${input.contextHint}`);
  }

  if (input.audioFeatures) {
    const f = input.audioFeatures;
    lines.push(
      '',
      'Extracted Acoustic Signal Evidence (Web Audio FFT):',
      `- Duration: ${f.durationSec ?? 'unknown'}s`,
      `- RMS Energy: ${f.rmsEnergy ?? 'unknown'} (isLikelySilent=${Boolean(f.isLikelySilent)})`,
      `- Signal Quality Gate: ${f.signalQuality?.label ?? 'Unknown'} (status=${f.signalQuality?.status ?? 'UNKNOWN'})`,
      `- Zero-Crossing Rate: ${f.zeroCrossingRate ?? 'unknown'}`,
      `- Dominant Frequencies (Hz): ${
        Array.isArray(f.dominantFrequenciesHz) && f.dominantFrequenciesHz.length > 0
          ? f.dominantFrequenciesHz.join(' Hz, ') + ' Hz'
          : 'none detected'
      }`,
      f.spectralBalance
        ? `- Spectral Energy Balance: Low (<300Hz)=${f.spectralBalance.lowPct}%, Mid (300-2kHz)=${f.spectralBalance.midPct}%, High (>2kHz)=${f.spectralBalance.highPct}%`
        : '- Spectral Energy Balance: unavailable'
    );
  }

  return lines.join('\n');
}

export async function analyzeMechanicalAudio(
  input: DiagnoseInput,
  apiKey: string,
  model = process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite'
): Promise<DiagnosisResult> {
  // Fast deterministic guardrail if client signal analysis detected silence or < 0.6s clip
  if (
    input.audioFeatures &&
    (input.audioFeatures.isLikelySilent ||
      (typeof input.audioFeatures.durationSec === 'number' && input.audioFeatures.durationSec < 0.6))
  ) {
    return clampDiagnosisResult({
      is_inconclusive: true,
      device_category: input.questionnaire?.machineType || 'Mechanical Device',
      suspected_component: 'Insufficient Acoustic Signal',
      component_key: 'other',
      suspected_fault: 'Inconclusive Recording (Too Quiet or Too Short)',
      acoustic_pattern_detected: 'Low signal-to-noise ratio / near silence',
      confidence_pct: 15,
      severity_level: 'INCONCLUSIVE',
      why_this_diagnosis: [
        `Measured RMS energy (${input.audioFeatures.rmsEnergy ?? 0}) is too low to isolate a mechanical fault.`,
        `Clip duration (${input.audioFeatures.durationSec ?? 0}s) or signal level does not contain enough acoustic detail.`,
        'Cannot reliably distinguish mechanical wear from ambient background noise.',
      ],
      plain_english_explanation:
        'The audio signal is too quiet or too short to reliably diagnose a mechanical fault. An inconclusive reading does not mean the machine is safe — please record closer to the noise source while the sound is clearly audible.',
      recommended_next_steps: [
        'Move the microphone 15–30 cm from the suspected component while it is making the noise.',
        'Record for 4–6 seconds in a spot sheltered from wind or speech.',
        'Attach a component photo or try one of the built-in fault samples to preview the workflow.',
      ],
      parts_needed: [],
      technician_questions: [
        'Can you inspect the component directly while replicating the operating condition?',
        'Are there any visible wear marks, fluid leaks, or loose fasteners near the noise source?',
        'Will you provide an itemized parts and labour quote before replacing any component?',
      ],
    });
  }

  const ai = new GoogleGenAI({ apiKey });

  const parts: Array<
    | { inlineData: { mimeType: string; data: string } }
    | { text: string }
  > = [
    {
      inlineData: {
        mimeType: normalizeMimeType(input.audioMimeType, 'audio/wav'),
        data: input.audioBase64,
      },
    },
  ];

  if (input.imageBase64 && input.imageMimeType) {
    parts.push({
      inlineData: {
        mimeType: normalizeMimeType(input.imageMimeType, 'image/jpeg'),
        data: input.imageBase64,
      },
    });
  }

  parts.push({ text: buildEvidencePrompt(input) });

  const response = await ai.models.generateContent({
    model,
    contents: [{ role: 'user', parts }],
    config: {
      systemInstruction: SYSTEM_INSTRUCTION,
      responseMimeType: 'application/json',
      responseSchema: DIAGNOSIS_SCHEMA,
      temperature: 0.2,
    },
  });

  const text = response.text;
  if (!text) {
    throw new Error('Empty response received from Gemini model.');
  }

  const parsed = JSON.parse(text) as RawGeminiDiagnosis;
  return clampDiagnosisResult(parsed);
}
