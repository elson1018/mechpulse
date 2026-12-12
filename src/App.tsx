import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import {
  Activity,
  AlertTriangle,
  AudioWaveform,
  BarChart3,
  Camera,
  Check,
  CheckCircle2,
  ClipboardCopy,
  Download,
  FileAudio,
  HelpCircle,
  Loader2,
  Mic,
  ShieldAlert,
  Sparkles,
  Square,
  Volume2,
  Wrench,
  X,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { extractAudioFeatures } from './audioAnalysis.ts';
import { createBearingGrindSample, createBeltSquealSample } from './audioSamples.ts';
import type {
  AudioFeatures,
  DiagnosisResult,
  InspectionQuestionnaire,
  SeverityLevel,
} from './types.ts';

const RECORD_DURATION_SEC = 6;
const SAMPLE_NOTE_BELT = 'Serpentine belt cold-start squeal sample';
const SAMPLE_NOTE_BEARING = 'Outdoor compressor bearing grind sample';

const MACHINE_OPTIONS = ['Car engine', 'Air conditioner', 'Washing machine', 'PC fan', 'Not sure'];
const TIMING_OPTIONS = [
  'During operation',
  'When starting',
  'When stopping',
  'Changes with speed',
  'All the time',
];
const NOISE_OPTIONS = ['Grinding', 'Squealing', 'Rattling', 'Clicking', 'Not sure'];

const SEVERITY_STYLES: Record<
  SeverityLevel,
  {
    banner: string;
    badge: string;
    label: string;
    guidance: string;
    barColor: string;
  }
> = {
  SAFE: {
    banner: 'bg-emerald-500/10 border-emerald-500/35 text-emerald-200',
    badge: 'bg-emerald-500 text-[#050506]',
    label: 'SAFE — MONITOR',
    guidance: 'Minor wear or cosmetic noise. Safe to operate normally and monitor.',
    barColor: 'bg-emerald-400',
  },
  CAUTION: {
    banner: 'bg-[#B08D57]/15 border-[#B08D57]/50 text-[#E9E1D3]',
    badge: 'bg-[#B08D57] text-[#050506]',
    label: 'CAUTION — SERVICE SOON',
    guidance: 'Developing mechanical fault. Schedule workshop inspection within 1–2 weeks.',
    barColor: 'bg-[#B08D57]',
  },
  CRITICAL: {
    banner: 'bg-rose-500/15 border-rose-500/45 text-rose-200',
    badge: 'bg-rose-500 text-white',
    label: 'CRITICAL — STOP OPERATING',
    guidance: 'High risk of sudden breakdown or safety hazard. Stop operating immediately.',
    barColor: 'bg-rose-500',
  },
  INCONCLUSIVE: {
    banner: 'bg-[#2F323A]/45 border-[#B08D57]/45 text-[#E9E1D3]',
    badge: 'bg-[#2F323A] text-[#E9E1D3] border border-[#B08D57]/50',
    label: 'INCONCLUSIVE — CANNOT DETERMINE',
    guidance: 'Insufficient mechanical signal. Do not assume the machine is safe; re-record closer to the source.',
    barColor: 'bg-[#B08D57]/60',
  },
};

function SeverityIcon({ level }: { level: SeverityLevel }) {
  if (level === 'SAFE') return <CheckCircle2 className="h-6 w-6 text-emerald-400 shrink-0" />;
  if (level === 'CAUTION') return <AlertTriangle className="h-6 w-6 text-[#B08D57] shrink-0" />;
  if (level === 'INCONCLUSIVE') return <HelpCircle className="h-6 w-6 text-[#B08D57] shrink-0" />;
  return <ShieldAlert className="h-6 w-6 text-rose-400 shrink-0" />;
}

export default function App() {
  const [audioFile, setAudioFile] = useState<File | null>(null);
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [audioFeatures, setAudioFeatures] = useState<AudioFeatures | null>(null);
  const [isExtractingFeatures, setIsExtractingFeatures] = useState(false);

  const [imageFile, setImageFile] = useState<File | null>(null);
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [contextHint, setContextHint] = useState('');

  const [questionnaire, setQuestionnaire] = useState<InspectionQuestionnaire>({
    machineType: 'Not sure',
    noiseTiming: 'During operation',
    noiseDescription: 'Not sure',
  });

  const [isRecording, setIsRecording] = useState(false);
  const [countdown, setCountdown] = useState(RECORD_DURATION_SEC);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<DiagnosisResult | null>(null);
  const [checkedQuestions, setCheckedQuestions] = useState<Record<number, boolean>>({});
  const [copiedChecklist, setCopiedChecklist] = useState(false);
  const [downloadedBrief, setDownloadedBrief] = useState(false);
  const [geminiConfigured, setGeminiConfigured] = useState<boolean | null>(null);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const timerRef = useRef<number | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const audioInputRef = useRef<HTMLInputElement | null>(null);
  const imageInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    fetch('/api/health')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data && typeof data.geminiConfigured === 'boolean') {
          setGeminiConfigured(data.geminiConfigured);
        }
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    return () => {
      if (audioUrl) URL.revokeObjectURL(audioUrl);
    };
  }, [audioUrl]);

  useEffect(() => {
    return () => {
      if (imageUrl) URL.revokeObjectURL(imageUrl);
    };
  }, [imageUrl]);

  useEffect(() => {
    return () => {
      if (timerRef.current) window.clearInterval(timerRef.current);
      mediaStreamRef.current?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  const loadAudioFile = async (file: File): Promise<AudioFeatures | null> => {
    setAudioFile(file);
    setAudioUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return URL.createObjectURL(file);
    });
    setError(null);
    setIsExtractingFeatures(true);
    try {
      const features = await extractAudioFeatures(file);
      setAudioFeatures(features);
      return features;
    } catch {
      setAudioFeatures(null);
      return null;
    } finally {
      setIsExtractingFeatures(false);
    }
  };

  const runDiagnosis = async (
    targetAudio?: File,
    featuresOverride?: AudioFeatures | null,
    questionnaireOverride?: InspectionQuestionnaire,
    hintOverride?: string,
    imageOverride?: File | null
  ) => {
    const fileToSend = targetAudio ?? audioFile;
    if (!fileToSend) {
      setError('Please record, upload, or select a sample mechanical sound first.');
      return;
    }

    setIsAnalyzing(true);
    setError(null);
    setCopiedChecklist(false);
    setCheckedQuestions({});

    try {
      const formData = new FormData();
      formData.append('audio', fileToSend);
      const effectiveImage = imageOverride !== undefined ? imageOverride : imageFile;
      if (effectiveImage) {
        formData.append('image', effectiveImage);
      }

      const effectiveHint = hintOverride ?? contextHint.trim();
      if (effectiveHint) {
        formData.append('contextHint', effectiveHint);
      }

      const activeQuestionnaire = questionnaireOverride ?? questionnaire;
      formData.append('questionnaire', JSON.stringify(activeQuestionnaire));

      const activeFeatures = featuresOverride !== undefined ? featuresOverride : audioFeatures;
      if (activeFeatures) {
        // Send compact summary metrics (exclude full chart arrays to keep payload tiny)
        const { waveform: _w, frequencySpectrum: _f, ...summaryMetrics } = activeFeatures;
        formData.append('audioFeatures', JSON.stringify(summaryMetrics));
      }

      const controller = new AbortController();
      const timeoutId = window.setTimeout(() => controller.abort(), 30_000);

      let response: Response;
      try {
        response = await fetch('/api/diagnose', {
          method: 'POST',
          body: formData,
          signal: controller.signal,
        });
      } finally {
        window.clearTimeout(timeoutId);
      }

      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(payload.error || `Diagnostic request failed (${response.status}).`);
      }

      setResult(payload as DiagnosisResult);
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        setError('Request timed out after 30 seconds. Please check your connection and retry.');
      } else {
        setError(err instanceof Error ? err.message : 'Failed to analyze audio clip.');
      }
    } finally {
      setIsAnalyzing(false);
    }
  };

  const stopRecording = () => {
    if (timerRef.current) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    }
    setIsRecording(false);
  };

  const startRecording = async () => {
    if (!navigator.mediaDevices?.getUserMedia) {
      setError('Microphone recording is not supported in this browser. Please upload an audio file or try a demo sample.');
      return;
    }

    setError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      mediaStreamRef.current = stream;

      const preferredTypes = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg'];
      const mimeType = preferredTypes.find((type) => MediaRecorder.isTypeSupported(type));
      const recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);

      chunksRef.current = [];
      recorder.ondataavailable = (event) => {
        if (event.data.size > 0) {
          chunksRef.current.push(event.data);
        }
      };

      recorder.onstop = () => {
        stream.getTracks().forEach((track) => track.stop());
        mediaStreamRef.current = null;
        const finalMime = recorder.mimeType || 'audio/webm';
        const ext = finalMime.includes('mp4') ? 'm4a' : finalMime.includes('ogg') ? 'ogg' : 'webm';
        const blob = new Blob(chunksRef.current, { type: finalMime });
        const recordedFile = new File([blob], `mic-recording-${Date.now()}.${ext}`, {
          type: finalMime,
        });
        void loadAudioFile(recordedFile);
      };

      mediaRecorderRef.current = recorder;
      recorder.start();
      setIsRecording(true);
      setCountdown(RECORD_DURATION_SEC);

      let remaining = RECORD_DURATION_SEC;
      timerRef.current = window.setInterval(() => {
        remaining -= 1;
        setCountdown(Math.max(0, remaining));
        if (remaining <= 0) {
          stopRecording();
        }
      }, 1000);
    } catch (err) {
      setIsRecording(false);
      setError(
        err instanceof Error
          ? `Microphone access failed: ${err.message}`
          : 'Unable to access microphone. Check browser permissions or use a demo sample.'
      );
    }
  };

  const handleAudioUpload = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    void loadAudioFile(file);
    e.target.value = '';
  };

  const handleImageUpload = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setImageFile(file);
    setImageUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return URL.createObjectURL(file);
    });
    e.target.value = '';
  };

  const clearImage = () => {
    setImageFile(null);
    setImageUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return null;
    });
  };

  const loadSamplePhoto = async (path: string, filename: string): Promise<File | null> => {
    try {
      const res = await fetch(path);
      if (!res.ok) return null;
      const blob = await res.blob();
      const file = new File([blob], filename, { type: blob.type || 'image/jpeg' });
      setImageFile(file);
      setImageUrl((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return URL.createObjectURL(file);
      });
      return file;
    } catch {
      return null;
    }
  };

  const handleRunDemoSample = async (kind: 'belt' | 'bearing') => {
    if (isRecording) stopRecording();
    const sampleFile =
      kind === 'belt' ? createBeltSquealSample() : createBearingGrindSample();

    const presetQuestionnaire: InspectionQuestionnaire =
      kind === 'belt'
        ? {
            machineType: 'Car engine',
            noiseTiming: 'When starting',
            noiseDescription: 'Squealing',
          }
        : {
            machineType: 'Air conditioner',
            noiseTiming: 'During operation',
            noiseDescription: 'Grinding',
          };

    setQuestionnaire(presetQuestionnaire);

    const sampleNote = kind === 'belt' ? SAMPLE_NOTE_BELT : SAMPLE_NOTE_BEARING;
    const trimmed = contextHint.trim();
    const nextHint =
      !trimmed || trimmed === SAMPLE_NOTE_BELT || trimmed === SAMPLE_NOTE_BEARING
        ? sampleNote
        : trimmed;
    if (nextHint !== contextHint) {
      setContextHint(nextHint);
    }

    const photoPath =
      kind === 'belt'
        ? '/samples/sample-belt-pulley.jpg'
        : '/samples/sample-ac-bearing.jpg';
    const photoName =
      kind === 'belt' ? 'sample-belt-pulley.jpg' : 'sample-ac-bearing.jpg';

    const [extracted, sampleImage] = await Promise.all([
      loadAudioFile(sampleFile),
      loadSamplePhoto(photoPath, photoName),
    ]);
    await runDiagnosis(sampleFile, extracted, presetQuestionnaire, nextHint, sampleImage);
  };

  const handleDownloadBrief = () => {
    if (!result) return;
    const now = new Date();
    const dateStamp = now.toISOString().slice(0, 10);
    const { cost_breakdown: cb } = result;

    const signalLine = audioFeatures
      ? `${audioFeatures.signalQuality.label} (Duration: ${audioFeatures.durationSec}s, RMS: ${audioFeatures.rmsEnergy}, Peak Frequencies: ${
          audioFeatures.dominantFrequenciesHz.length > 0
            ? `${audioFeatures.dominantFrequenciesHz.join(' Hz, ')} Hz`
            : 'None detected'
        }, Low/Mid/High: ${audioFeatures.spectralBalance.lowPct}% / ${audioFeatures.spectralBalance.midPct}% / ${audioFeatures.spectralBalance.highPct}%)`
      : 'Not available';

    const lines = [
      'MECHPULSE — ACOUSTIC MECHANICAL DIAGNOSTIC BRIEF',
      `Generated: ${now.toLocaleString()}`,
      '========================================================================',
      '',
      '1. MACHINE & OPERATING CONTEXT',
      `   Machine Type:         ${questionnaire.machineType}`,
      `   Noise Timing:         ${questionnaire.noiseTiming}`,
      `   Reported Sound:       ${questionnaire.noiseDescription}`,
      `   Optional Note:        ${contextHint.trim() || 'None'}`,
      `   Signal Quality:       ${signalLine}`,
      '',
      '2. SEVERITY & PRIMARY DIAGNOSIS',
      `   Urgency Level:        ${result.severity_level}`,
      `   Primary Component:    ${result.suspected_component}`,
      `   Fault Summary:        ${result.suspected_fault}`,
      `   Acoustic Pattern:     ${result.acoustic_pattern_detected}`,
      `   AI Confidence:        ${result.confidence_pct}% (Model-estimated, not a validated probability)`,
      `   Engineering Assessment:`,
      `   ${result.plain_english_explanation}`,
      '',
      '3. DIFFERENTIAL DIAGNOSIS (TOP 3 POSSIBILITIES)',
      ...result.differential_diagnoses.flatMap((d) => [
        `   #${d.rank} [${d.label}] ${d.component_name} — ${d.likelihood_pct}%`,
        `      Evidence:       ${d.acoustic_evidence}`,
        `      Rule-out check: ${d.distinguishing_clue}`,
      ]),
      '',
      '4. MALAYSIAN FAIR-QUOTE ESTIMATE (RM)',
      `   Total Estimated Range: RM ${cb.totalRm.min} – RM ${cb.totalRm.max}`,
      `   Parts Range:           RM ${cb.partsRm.min} – RM ${cb.partsRm.max}`,
      `   Labour Range:          RM ${cb.labourRm.min} – RM ${cb.labourRm.max}`,
      `   Region / Updated:      ${cb.region} (${cb.lastUpdated})`,
      `   Assumptions:           ${cb.assumptions}`,
      `   Likely Parts Needed:   ${
        result.parts_needed.length > 0 ? result.parts_needed.join(', ') : 'Inspect before replacing parts'
      }`,
      '',
      '5. TECHNICIAN VERIFICATION CHECKLIST',
      ...result.technician_questions.map((q, idx) => `   ${idx + 1}. [ ] ${q}`),
      '',
      '------------------------------------------------------------------------',
      'Generated by MechPulse (Web Audio FFT + Gemini Multimodal Analysis). Reference estimate only — confirm via physical workshop inspection.',
    ];

    const blob = new Blob([lines.join('\n')], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `mechpulse-diagnostic-brief-${dateStamp}.txt`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);

    setDownloadedBrief(true);
    window.setTimeout(() => setDownloadedBrief(false), 2000);
  };

  const handleCopyChecklist = async () => {
    if (!result) return;
    const { cost_breakdown: cb } = result;
    const text = [
      `MechPulse Diagnostic Summary`,
      `Device: ${result.device_category}`,
      `Suspected Component: ${result.suspected_component} (${result.severity_level})`,
      `Estimated Fair Cost (${cb.region}):`,
      `- Parts: RM ${cb.partsRm.min} – RM ${cb.partsRm.max}`,
      `- Labour: RM ${cb.labourRm.min} – RM ${cb.labourRm.max}`,
      `- Total: RM ${cb.totalRm.min} – RM ${cb.totalRm.max}`,
      ``,
      `Technician Verification Checklist:`,
      ...result.technician_questions.map((q, idx) => `${idx + 1}. [ ] ${q}`),
    ].join('\n');

    try {
      await navigator.clipboard.writeText(text);
      setCopiedChecklist(true);
      window.setTimeout(() => setCopiedChecklist(false), 2500);
    } catch {
      setError('Could not copy to clipboard in this browser.');
    }
  };

  const severityStyle = result ? SEVERITY_STYLES[result.severity_level] : null;

  return (
    <div className="min-h-screen overflow-x-hidden bg-[#050506] text-[#E9E1D3]">
      <div className="pointer-events-none fixed inset-x-0 top-0 h-80 bg-gradient-to-b from-[#B08D57]/10 via-[#2F323A]/10 to-transparent" />

      <div className="relative mx-auto w-full max-w-[1440px] px-4 py-6 sm:px-6 lg:px-10">
        {/* Header */}
        <header className="mb-8 flex flex-col gap-4 border-b border-[#2F323A] pb-6 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3.5">
            <div className="flex h-12 w-12 items-center justify-center rounded-xl border border-[#B08D57]/40 bg-[#B08D57]/12 text-[#B08D57] shadow-lg shadow-[#B08D57]/10">
              <Activity className="h-6 w-6" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2.5">
                <h1 className="text-2xl font-bold tracking-tight text-[#E9E1D3]">MechPulse</h1>
                <span className="rounded-full border border-[#B08D57]/35 bg-[#B08D57]/10 px-2.5 py-0.5 text-xs font-medium text-[#B08D57]">
                  Evidence-Based Acoustic Stethoscope
                </span>
              </div>
              <p className="mt-0.5 text-sm text-[#E9E1D3]/65">
                Web Audio FFT signal analysis + Gemini multimodal reasoning + Malaysian RM cost estimator
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 self-start rounded-full border border-[#2F323A] bg-[#14151A] px-3 py-1.5 text-xs text-[#E9E1D3]/85 sm:self-auto">
            <span
              className={`h-2 w-2 rounded-full ${
                geminiConfigured === false
                  ? 'bg-rose-400'
                  : geminiConfigured === true
                    ? 'bg-emerald-400'
                    : 'bg-[#2F323A]'
              }`}
            />
            <span>
              {geminiConfigured === false
                ? 'API Key Missing'
                : geminiConfigured === true
                  ? 'Gemini Audio + Vision Ready'
                  : 'Connecting...'}
            </span>
          </div>
        </header>

        {/* Hero Input & Interactive Inspection Card */}
        <section className="rounded-2xl border border-[#2F323A] bg-[#14151A] p-5 shadow-2xl shadow-black/50 sm:p-7">
          {/* Step 1: Interactive AI Inspection Questionnaire */}
          <div className="mb-6 rounded-xl border border-[#2F323A] bg-[#050506]/65 p-4 sm:p-5">
            <div className="mb-3.5 flex items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-semibold uppercase tracking-wider text-[#B08D57]">
                  Step 1 · Let&apos;s Understand the Machine
                </h2>
                <p className="mt-0.5 text-xs text-[#E9E1D3]/60">
                  These inspection answers provide operating context alongside the acoustic signal.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
              {/* Q1: Machine Type */}
              <div>
                <p className="mb-2 text-xs font-medium text-[#E9E1D3]/80">
                  1. What type of machine?
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {MACHINE_OPTIONS.map((opt) => {
                    const active = questionnaire.machineType === opt;
                    return (
                      <button
                        key={opt}
                        type="button"
                        onClick={() => setQuestionnaire((q) => ({ ...q, machineType: opt }))}
                        className={`rounded-lg border px-2.5 py-1.5 text-xs font-medium transition cursor-pointer ${
                          active
                            ? 'border-[#B08D57] bg-[#B08D57]/20 text-[#E9E1D3]'
                            : 'border-[#2F323A] bg-[#14151A] text-[#E9E1D3]/65 hover:border-[#B08D57]/40 hover:text-[#E9E1D3]'
                        }`}
                      >
                        {opt}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Q2: When does noise occur */}
              <div>
                <p className="mb-2 text-xs font-medium text-[#E9E1D3]/80">
                  2. When does the noise occur?
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {TIMING_OPTIONS.map((opt) => {
                    const active = questionnaire.noiseTiming === opt;
                    return (
                      <button
                        key={opt}
                        type="button"
                        onClick={() => setQuestionnaire((q) => ({ ...q, noiseTiming: opt }))}
                        className={`rounded-lg border px-2.5 py-1.5 text-xs font-medium transition cursor-pointer ${
                          active
                            ? 'border-[#B08D57] bg-[#B08D57]/20 text-[#E9E1D3]'
                            : 'border-[#2F323A] bg-[#14151A] text-[#E9E1D3]/65 hover:border-[#B08D57]/40 hover:text-[#E9E1D3]'
                        }`}
                      >
                        {opt}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Q3: Noise description */}
              <div>
                <p className="mb-2 text-xs font-medium text-[#E9E1D3]/80">
                  3. How would you describe it?
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {NOISE_OPTIONS.map((opt) => {
                    const active = questionnaire.noiseDescription === opt;
                    return (
                      <button
                        key={opt}
                        type="button"
                        onClick={() => setQuestionnaire((q) => ({ ...q, noiseDescription: opt }))}
                        className={`rounded-lg border px-2.5 py-1.5 text-xs font-medium transition cursor-pointer ${
                          active
                            ? 'border-[#B08D57] bg-[#B08D57]/20 text-[#E9E1D3]'
                            : 'border-[#2F323A] bg-[#14151A] text-[#E9E1D3]/65 hover:border-[#B08D57]/40 hover:text-[#E9E1D3]'
                        }`}
                      >
                        {opt}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>

          {/* Step 2: Audio Capture & Photo */}
          <div className="mb-4">
            <h2 className="text-sm font-semibold uppercase tracking-wider text-[#B08D57]">
              Step 2 · Capture or Load Mechanical Sound
            </h2>
            <p className="mt-0.5 text-xs text-[#E9E1D3]/60">
              Record 6s near the noise source, upload an audio file, or click a built-in fault sample for an instant demo.
            </p>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {!isRecording ? (
              <button
                type="button"
                onClick={startRecording}
                disabled={isAnalyzing}
                className="flex items-center justify-center gap-2.5 rounded-xl border border-[#B08D57]/55 bg-[#B08D57]/15 px-4 py-3.5 text-sm font-semibold text-[#E9E1D3] transition hover:bg-[#B08D57]/25 disabled:opacity-50 cursor-pointer"
              >
                <Mic className="h-4 w-4 text-[#B08D57]" />
                <span>Record {RECORD_DURATION_SEC}s Clip</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={stopRecording}
                className="flex items-center justify-center gap-2.5 rounded-xl border border-rose-400 bg-rose-600 px-4 py-3.5 text-sm font-semibold text-white shadow-lg shadow-rose-600/30 transition hover:bg-rose-500 cursor-pointer"
              >
                <Square className="h-4 w-4 fill-current animate-pulse" />
                <span>Stop ({countdown}s)</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => audioInputRef.current?.click()}
              disabled={isRecording || isAnalyzing}
              className="flex items-center justify-center gap-2.5 rounded-xl border border-[#2F323A] bg-[#2F323A]/55 px-4 py-3.5 text-sm font-semibold text-[#E9E1D3] transition hover:border-[#B08D57]/50 hover:bg-[#2F323A]/85 disabled:opacity-50 cursor-pointer"
            >
              <FileAudio className="h-4 w-4 text-[#B08D57]" />
              <span>Upload Audio</span>
            </button>
            <input
              ref={audioInputRef}
              type="file"
              accept="audio/*,.wav,.mp3,.webm,.m4a"
              onChange={handleAudioUpload}
              className="hidden"
            />

            <button
              type="button"
              onClick={() => handleRunDemoSample('belt')}
              disabled={isAnalyzing}
              className="group flex items-center gap-3 rounded-xl border border-[#2F323A] bg-[#050506]/80 px-3 py-2.5 text-left text-sm font-semibold text-[#E9E1D3] transition hover:border-[#B08D57]/60 hover:bg-[#2F323A]/50 disabled:opacity-50 cursor-pointer"
            >
              <img
                src="/samples/sample-belt-pulley.jpg"
                alt="Serpentine belt and pulleys on an engine"
                loading="lazy"
                className="h-11 w-11 shrink-0 rounded-lg object-cover ring-1 ring-[#2F323A]"
              />
              <span className="flex min-w-0 flex-col">
                <span className="text-[10px] font-semibold uppercase tracking-wider text-[#B08D57]">
                  Sample 1
                </span>
                <span className="truncate">Belt Squeal</span>
              </span>
              <Volume2 className="ml-auto h-4 w-4 shrink-0 text-[#B08D57] transition group-hover:scale-110" />
            </button>

            <button
              type="button"
              onClick={() => handleRunDemoSample('bearing')}
              disabled={isAnalyzing}
              className="group flex items-center gap-3 rounded-xl border border-[#2F323A] bg-[#050506]/80 px-3 py-2.5 text-left text-sm font-semibold text-[#E9E1D3] transition hover:border-[#B08D57]/60 hover:bg-[#2F323A]/50 disabled:opacity-50 cursor-pointer"
            >
              <img
                src="/samples/sample-ac-bearing.jpg"
                alt="Air conditioner outdoor unit with fan and compressor"
                loading="lazy"
                className="h-11 w-11 shrink-0 rounded-lg object-cover ring-1 ring-[#2F323A]"
              />
              <span className="flex min-w-0 flex-col">
                <span className="text-[10px] font-semibold uppercase tracking-wider text-[#B08D57]">
                  Sample 2
                </span>
                <span className="truncate">Bearing Grind</span>
              </span>
              <Volume2 className="ml-auto h-4 w-4 shrink-0 text-[#B08D57] transition group-hover:scale-110" />
            </button>
          </div>

          {/* Optional Image & Context Row */}
          <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-12">
            <div className="md:col-span-5">
              <div className="flex items-center gap-3 rounded-xl border border-[#2F323A] bg-[#050506]/75 px-3.5 py-2.5">
                <button
                  type="button"
                  onClick={() => imageInputRef.current?.click()}
                  disabled={isAnalyzing}
                  className="flex items-center gap-2 rounded-lg border border-[#2F323A] bg-[#2F323A]/60 px-3 py-1.5 text-xs font-medium whitespace-nowrap text-[#E9E1D3] transition hover:border-[#B08D57]/50 hover:bg-[#2F323A] disabled:opacity-50 cursor-pointer"
                >
                  <Camera className="h-3.5 w-3.5 text-[#B08D57]" />
                  <span>{imageFile ? 'Change Photo' : 'Add Component Photo (Optional)'}</span>
                </button>
                <input
                  ref={imageInputRef}
                  type="file"
                  accept="image/*"
                  onChange={handleImageUpload}
                  className="hidden"
                />

                {imageUrl ? (
                  <div className="ml-auto flex items-center gap-2">
                    <img
                      src={imageUrl}
                      alt="Component preview"
                      className="h-9 w-9 rounded-md border border-[#2F323A] object-cover"
                    />
                    <button
                      type="button"
                      onClick={clearImage}
                      aria-label="Remove photo"
                      className="rounded-md p-1 text-[#E9E1D3]/60 hover:bg-[#2F323A] hover:text-[#E9E1D3] cursor-pointer"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>
                ) : (
                  <span className="truncate text-xs text-[#E9E1D3]/45">Engine bay, AC unit, drum, fan</span>
                )}
              </div>
            </div>

            <div className="md:col-span-7">
              <input
                type="text"
                value={contextHint}
                onChange={(e) => setContextHint(e.target.value)}
                placeholder="Optional note (e.g., Perodua Myvi cold start, Daikin 1.5HP outdoor unit)..."
                maxLength={250}
                className="h-full w-full rounded-xl border border-[#2F323A] bg-[#050506]/75 px-4 py-2.5 text-sm text-[#E9E1D3] placeholder:text-[#E9E1D3]/40 focus:border-[#B08D57] focus:outline-none"
              />
            </div>
          </div>

          {/* Audio Playback Preview & Signal Quality Gate */}
          {audioUrl && audioFile && (
            <div className="mt-5 rounded-xl border border-[#2F323A] bg-[#050506]/85 p-4">
              <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex min-w-0 flex-1 flex-col gap-2">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-[#E9E1D3]/65">
                    <span className="rounded border border-[#2F323A] bg-[#14151A] px-2 py-0.5 font-mono text-[#E9E1D3]">
                      {audioFile.name}
                    </span>
                    <span>{(audioFile.size / 1024).toFixed(1)} KB</span>
                    {audioFeatures && (
                      <>
                        <span>· {audioFeatures.durationSec}s</span>
                        <span>· RMS {audioFeatures.rmsEnergy}</span>
                        <span
                          className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
                            audioFeatures.signalQuality.tone === 'optimal'
                              ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                              : audioFeatures.signalQuality.tone === 'danger'
                                ? 'border-rose-500/45 bg-rose-500/15 text-rose-300'
                                : 'border-amber-500/45 bg-amber-500/15 text-amber-300'
                          }`}
                        >
                          {audioFeatures.signalQuality.label}
                        </span>
                      </>
                    )}
                    {isExtractingFeatures && (
                      <span className="text-[#B08D57]">Extracting FFT features...</span>
                    )}
                  </div>
                  <audio key={audioUrl} controls src={audioUrl} className="h-10 w-full max-w-md" />
                </div>

                <button
                  type="button"
                  onClick={() => void runDiagnosis()}
                  disabled={isAnalyzing || isRecording}
                  className="inline-flex shrink-0 items-center justify-center gap-2 rounded-xl bg-[#B08D57] px-5 py-3 text-sm font-bold text-[#050506] shadow-lg shadow-[#B08D57]/20 transition hover:bg-[#C4A069] disabled:opacity-60 cursor-pointer"
                >
                  {isAnalyzing ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      <span>Analyzing...</span>
                    </>
                  ) : (
                    <>
                      <Sparkles className="h-4 w-4" />
                      <span>Diagnose Sound</span>
                    </>
                  )}
                </button>
              </div>

              {audioFeatures && audioFeatures.signalQuality.tip && (
                <p
                  className={`mt-3 flex items-center gap-2 text-xs ${
                    audioFeatures.signalQuality.tone === 'danger'
                      ? 'text-rose-300'
                      : 'text-amber-300'
                  }`}
                >
                  <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                  <span>{audioFeatures.signalQuality.tip}</span>
                </p>
              )}
            </div>
          )}

          {/* Extracted Audio Signal Evidence (Waveform & FFT Spectrum) */}
          {audioFeatures && (
            <div className="mt-5 rounded-xl border border-[#2F323A] bg-[#050506]/75 p-4">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <AudioWaveform className="h-4 w-4 text-[#B08D57]" />
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-[#E9E1D3]/85">
                    Extracted Acoustic Signal Evidence (Web Audio FFT)
                  </h3>
                </div>
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  {audioFeatures.dominantFrequenciesHz.length > 0 && (
                    <span className="rounded-md border border-[#2F323A] bg-[#14151A] px-2 py-0.5 font-mono text-[#B08D57]">
                      Peaks: {audioFeatures.dominantFrequenciesHz.join(' Hz, ')} Hz
                    </span>
                  )}
                  <span className="rounded-md border border-[#2F323A] bg-[#14151A] px-2 py-0.5 text-[#E9E1D3]/75">
                    Low {audioFeatures.spectralBalance.lowPct}% · Mid {audioFeatures.spectralBalance.midPct}% · High {audioFeatures.spectralBalance.highPct}%
                  </span>
                </div>
              </div>

              {(audioFeatures.isLikelySilent || audioFeatures.isTooShort) && (
                <div className="mb-3 flex items-center gap-2 rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
                  <AlertTriangle className="h-4 w-4 text-rose-400 shrink-0" />
                  <span>
                    Signal quality warning:{' '}
                    {audioFeatures.isLikelySilent
                      ? 'Audio RMS energy is very low (near silence).'
                      : 'Clip is shorter than 1.0s.'}{' '}
                    Diagnosis may be inconclusive.
                  </span>
                </div>
              )}

              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                {/* Waveform Envelope */}
                <div className="rounded-lg border border-[#2F323A]/80 bg-[#14151A]/80 p-3">
                  <div className="mb-2 flex items-center justify-between text-xs text-[#E9E1D3]/65">
                    <span className="flex items-center gap-1.5 font-medium">
                      <AudioWaveform className="h-3.5 w-3.5 text-[#B08D57]" />
                      Amplitude Envelope
                    </span>
                    <span className="font-mono">{audioFeatures.durationSec}s</span>
                  </div>
                  <div className="h-36 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <AreaChart data={audioFeatures.waveform}>
                        <CartesianGrid stroke="#2F323A" strokeDasharray="3 3" vertical={false} />
                        <XAxis
                          dataKey="timeSec"
                          tick={{ fill: '#E9E1D3', fontSize: 10, opacity: 0.6 }}
                          tickFormatter={(v) => `${v}s`}
                          interval="preserveStartEnd"
                        />
                        <YAxis hide domain={[0, 100]} />
                        <Tooltip
                          cursor={{ stroke: '#B08D57', strokeOpacity: 0.45 }}
                          contentStyle={{
                            backgroundColor: '#14151A',
                            borderColor: '#2F323A',
                            color: '#E9E1D3',
                            fontSize: '12px',
                          }}
                          formatter={(value) => [`${value ?? 0}%`, 'Envelope']}
                          labelFormatter={(label) => `${label}s`}
                        />
                        <Area
                          type="monotone"
                          dataKey="amplitude"
                          stroke="#B08D57"
                          strokeWidth={2}
                          fill="#B08D57"
                          fillOpacity={0.22}
                          isAnimationActive={false}
                        />
                      </AreaChart>
                    </ResponsiveContainer>
                  </div>
                </div>

                {/* Frequency Spectrum */}
                <div className="rounded-lg border border-[#2F323A]/80 bg-[#14151A]/80 p-3">
                  <div className="mb-2 flex items-center justify-between text-xs text-[#E9E1D3]/65">
                    <span className="flex items-center gap-1.5 font-medium">
                      <BarChart3 className="h-3.5 w-3.5 text-[#B08D57]" />
                      Frequency Spectrum (FFT)
                    </span>
                    <span className="font-mono">ZCR {audioFeatures.zeroCrossingRate}</span>
                  </div>
                  <div className="h-36 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={audioFeatures.frequencySpectrum}>
                        <CartesianGrid stroke="#2F323A" strokeDasharray="3 3" vertical={false} />
                        <XAxis
                          dataKey="band"
                          tick={{ fill: '#E9E1D3', fontSize: 10, opacity: 0.6 }}
                          interval={1}
                        />
                        <YAxis hide domain={[0, 100]} />
                        <Tooltip
                          cursor={{ fill: 'rgba(176, 141, 87, 0.12)' }}
                          contentStyle={{
                            backgroundColor: '#14151A',
                            borderColor: '#2F323A',
                            color: '#E9E1D3',
                            fontSize: '12px',
                          }}
                          formatter={(value) => [`${value ?? 0}%`, 'Magnitude']}
                        />
                        <Bar
                          dataKey="magnitude"
                          fill="#B08D57"
                          radius={[3, 3, 0, 0]}
                          isAnimationActive={false}
                        />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Loading State */}
          {isAnalyzing && (
            <div className="mt-5 flex items-center gap-3 rounded-xl border border-[#B08D57]/40 bg-[#B08D57]/12 px-4 py-3.5 text-sm text-[#E9E1D3]">
              <Loader2 className="h-5 w-5 animate-spin text-[#B08D57] shrink-0" />
              <span className="font-medium">
                Analyzing acoustic frequency &amp; mechanical signature...
              </span>
            </div>
          )}

          {/* Error State with One-Click Retry */}
          {error && (
            <div className="mt-5 flex flex-col gap-3 rounded-xl border border-rose-500/45 bg-rose-500/10 px-4 py-3.5 text-sm text-rose-200 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-start gap-3">
                <ShieldAlert className="mt-0.5 h-5 w-5 text-rose-400 shrink-0" />
                <div>
                  <p className="font-semibold text-rose-100">Unable to complete diagnosis</p>
                  <p className="mt-0.5 text-rose-200/90">{error}</p>
                </div>
              </div>
              {audioFile && (
                <button
                  type="button"
                  onClick={() => void runDiagnosis()}
                  disabled={isAnalyzing}
                  className="shrink-0 self-start rounded-lg border border-rose-400/50 bg-rose-500/20 px-3.5 py-1.5 text-xs font-semibold text-rose-100 transition hover:bg-rose-500/30 sm:self-auto cursor-pointer"
                >
                  Retry Diagnosis
                </button>
              )}
            </div>
          )}
        </section>

        {/* Results Dashboard */}
        {result && severityStyle && (
          <section className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-2">
            {/* Left Card: Evidence-Based Acoustic Fault Diagnosis */}
            <article className="flex flex-col justify-between rounded-2xl border border-[#2F323A] bg-[#14151A] p-6 shadow-2xl shadow-black/50">
              <div>
                <div className="mb-4 flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold uppercase tracking-wider text-[#E9E1D3]/55">
                    Diagnostic Evidence Report
                  </span>
                  <span className="rounded-full border border-[#2F323A] bg-[#2F323A]/70 px-3 py-1 text-xs font-medium text-[#E9E1D3]">
                    {result.device_category}
                  </span>
                </div>

                {/* Severity Banner (INCONCLUSIVE never labeled SAFE) */}
                <div className={`rounded-xl border p-4 ${severityStyle.banner}`}>
                  <div className="flex items-start gap-3">
                    <SeverityIcon level={result.severity_level} />
                    <div>
                      <span
                        className={`inline-block rounded-md px-2 py-0.5 text-xs font-bold tracking-wide ${severityStyle.badge}`}
                      >
                        {severityStyle.label}
                      </span>
                      <p className="mt-1.5 text-xs opacity-90">{severityStyle.guidance}</p>
                    </div>
                  </div>
                </div>

                {/* Suspected Component & Fault */}
                <div className="mt-5">
                  <p className="text-xs uppercase tracking-wider text-[#E9E1D3]/55">
                    Suspected Component
                  </p>
                  <h3 className="mt-0.5 text-xl font-bold text-[#E9E1D3]">
                    {result.suspected_component}
                  </h3>
                  <p className="mt-1 text-sm text-[#E9E1D3]/75">{result.suspected_fault}</p>
                  <div className="mt-2.5 flex flex-wrap items-center gap-2">
                    <span className="rounded-lg border border-[#B08D57]/40 bg-[#B08D57]/12 px-2.5 py-1 text-xs font-medium text-[#B08D57]">
                      Pattern: {result.acoustic_pattern_detected}
                    </span>
                  </div>
                </div>

                {/* AI Confidence with Calibration Disclaimer */}
                <div className="mt-5">
                  <div className="mb-1.5 flex items-center justify-between text-xs">
                    <span className="font-medium text-[#E9E1D3]/70">AI Confidence</span>
                    <span className="font-mono font-bold text-[#E9E1D3]">
                      {result.confidence_pct}%
                    </span>
                  </div>
                  <div className="h-2.5 w-full overflow-hidden rounded-full bg-[#2F323A]">
                    <div
                      className={`h-full rounded-full transition-all duration-500 ${severityStyle.barColor}`}
                      style={{ width: `${result.confidence_pct}%` }}
                    />
                  </div>
                  <p className="mt-1 text-[11px] text-[#E9E1D3]/45">
                    Model-estimated confidence, not a validated probability.
                  </p>
                </div>

                {/* Differential Diagnosis (Top 3 Ranked) */}
                {result.differential_diagnoses && result.differential_diagnoses.length > 0 && (
                  <div className="mt-5">
                    <h4 className="mb-2.5 text-xs font-semibold uppercase tracking-wider text-[#B08D57]">
                      Differential Diagnosis (Top 3 Ranked)
                    </h4>
                    <div className="space-y-2.5">
                      {result.differential_diagnoses.map((item) => {
                        const isPrimary = item.rank === 1;
                        return (
                          <div
                            key={item.rank}
                            className={`rounded-xl border p-3.5 transition ${
                              isPrimary
                                ? 'border-[#B08D57]/60 bg-[#B08D57]/10'
                                : 'border-zinc-800 bg-[#18181b]'
                            }`}
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="flex flex-wrap items-center gap-2">
                                <span
                                  className={`rounded-md px-2 py-0.5 text-[11px] font-bold ${
                                    isPrimary
                                      ? 'bg-[#B08D57] text-[#050506]'
                                      : 'border border-zinc-700 bg-zinc-800 text-[#E9E1D3]/80'
                                  }`}
                                >
                                  #{item.rank} · {item.label}
                                </span>
                                <span className="text-sm font-semibold text-[#E9E1D3]">
                                  {item.component_name}
                                </span>
                              </div>
                              <span
                                className={`font-mono text-xs font-bold ${
                                  isPrimary ? 'text-[#B08D57]' : 'text-[#E9E1D3]/75'
                                }`}
                              >
                                {item.likelihood_pct}%
                              </span>
                            </div>
                            <p className="mt-2 text-xs leading-relaxed text-[#E9E1D3]/85">
                              <span className="font-semibold text-[#E9E1D3]">Evidence:</span>{' '}
                              {item.acoustic_evidence}
                            </p>
                            <p className="mt-1 text-xs leading-relaxed text-[#E9E1D3]/65">
                              <span className="font-semibold text-[#E9E1D3]/80">Rule-out check:</span>{' '}
                              {item.distinguishing_clue}
                            </p>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Plain-English Assessment */}
                <div className="mt-4 rounded-xl border border-[#2F323A] bg-[#050506]/55 p-4">
                  <h4 className="text-xs font-semibold uppercase tracking-wider text-[#E9E1D3]/55">
                    Engineering Assessment
                  </h4>
                  <p className="mt-1.5 text-sm leading-relaxed text-[#E9E1D3]/85">
                    {result.plain_english_explanation}
                  </p>
                </div>

                {/* Recommended Next Steps */}
                {result.recommended_next_steps.length > 0 && (
                  <div className="mt-4">
                    <h4 className="text-xs font-semibold uppercase tracking-wider text-[#E9E1D3]/55">
                      Recommended Next Steps
                    </h4>
                    <ul className="mt-2 space-y-1.5 text-sm text-[#E9E1D3]/85">
                      {result.recommended_next_steps.map((step, idx) => (
                        <li key={idx} className="flex items-start gap-2">
                          <span className="font-mono text-xs text-[#B08D57] mt-0.5">
                            {idx + 1}.
                          </span>
                          <span>{step}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            </article>

            {/* Right Card: Structured Malaysian RM Cost Breakdown & Technician Verification */}
            <article className="flex flex-col justify-between rounded-2xl border border-[#2F323A] bg-[#14151A] p-6 shadow-2xl shadow-black/50">
              <div>
                <div className="mb-4 flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold uppercase tracking-wider text-[#E9E1D3]/55">
                    Malaysian Fair-Quote Estimator
                  </span>
                  <span
                    className={`rounded-full border px-2.5 py-0.5 text-xs font-medium ${
                      result.cost_breakdown.matchedDatabaseEntry
                        ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-300'
                        : 'border-[#B08D57]/40 bg-[#B08D57]/12 text-[#B08D57]'
                    }`}
                  >
                    {result.cost_breakdown.matchedDatabaseEntry
                      ? 'RM Price Table Match'
                      : 'General Reference'}
                  </span>
                </div>

                {/* Separated Parts, Labour & Total */}
                <div className="rounded-xl border border-[#2F323A] bg-[#050506]/80 p-4">
                  <div className="mb-3 flex items-baseline justify-between gap-2 border-b border-[#2F323A] pb-3">
                    <div>
                      <p className="text-xs font-medium uppercase tracking-wider text-[#E9E1D3]/55">
                        Total Estimated Range
                      </p>
                      <p className="text-xs text-[#E9E1D3]/70">
                        {result.cost_breakdown.componentLabel}
                      </p>
                    </div>
                    <span className="font-mono text-2xl font-extrabold text-[#B08D57]">
                      RM {result.cost_breakdown.totalRm.min} – RM {result.cost_breakdown.totalRm.max}
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div className="rounded-lg border border-[#2F323A] bg-[#14151A] p-3">
                      <p className="text-[11px] uppercase tracking-wider text-[#E9E1D3]/55">
                        Parts Range
                      </p>
                      <p className="mt-1 font-mono text-sm font-bold text-[#E9E1D3]">
                        RM {result.cost_breakdown.partsRm.min} – RM {result.cost_breakdown.partsRm.max}
                      </p>
                    </div>
                    <div className="rounded-lg border border-[#2F323A] bg-[#14151A] p-3">
                      <p className="text-[11px] uppercase tracking-wider text-[#E9E1D3]/55">
                        Labour Range
                      </p>
                      <p className="mt-1 font-mono text-sm font-bold text-[#E9E1D3]">
                        RM {result.cost_breakdown.labourRm.min} – RM {result.cost_breakdown.labourRm.max}
                      </p>
                    </div>
                  </div>

                  <div className="mt-3 space-y-1 text-xs text-[#E9E1D3]/65">
                    <p>
                      <span className="font-semibold text-[#E9E1D3]/80">Assumptions:</span>{' '}
                      {result.cost_breakdown.assumptions}
                    </p>
                    <p className="text-[11px] text-[#E9E1D3]/50">
                      {result.cost_breakdown.region} · Updated {result.cost_breakdown.lastUpdated} ·{' '}
                      {result.cost_breakdown.disclaimer}
                    </p>
                  </div>
                </div>

                {/* Replacement Parts Needed */}
                <div className="mt-5">
                  <h4 className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#E9E1D3]/55">
                    <Wrench className="h-3.5 w-3.5 text-[#B08D57]" />
                    <span>Likely Replacement Parts</span>
                  </h4>
                  {result.parts_needed.length > 0 ? (
                    <ul className="mt-2.5 space-y-1.5">
                      {result.parts_needed.map((part, idx) => (
                        <li
                          key={idx}
                          className="flex items-center gap-2.5 rounded-lg border border-[#2F323A] bg-[#050506]/65 px-3 py-2 text-sm text-[#E9E1D3]"
                        >
                          <span className="h-1.5 w-1.5 rounded-full bg-[#B08D57] shrink-0" />
                          <span>{part}</span>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="mt-2 text-sm text-[#E9E1D3]/60">
                      Physical inspection recommended before replacing components.
                    </p>
                  )}
                </div>

                {/* 3-Point Technician Verification Checklist */}
                <div className="mt-5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h4 className="text-xs font-semibold uppercase tracking-wider text-[#E9E1D3]/55">
                      Technician Verification Checklist
                    </h4>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={handleDownloadBrief}
                        disabled={!result}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-[#2F323A] bg-[#2F323A]/70 px-2.5 py-1 text-xs font-medium text-[#E9E1D3] transition hover:border-[#B08D57]/60 hover:bg-[#2F323A] disabled:opacity-50 cursor-pointer"
                      >
                        {downloadedBrief ? (
                          <>
                            <Check className="h-3.5 w-3.5 text-emerald-400" />
                            <span className="text-emerald-300">Downloaded!</span>
                          </>
                        ) : (
                          <>
                            <Download className="h-3.5 w-3.5 text-[#B08D57]" />
                            <span>Download Brief</span>
                          </>
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={handleCopyChecklist}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-[#2F323A] bg-[#2F323A]/70 px-2.5 py-1 text-xs font-medium text-[#E9E1D3] transition hover:border-[#B08D57]/60 hover:bg-[#2F323A] cursor-pointer"
                      >
                        {copiedChecklist ? (
                          <>
                            <Check className="h-3.5 w-3.5 text-emerald-400" />
                            <span className="text-emerald-300">Copied!</span>
                          </>
                        ) : (
                          <>
                            <ClipboardCopy className="h-3.5 w-3.5 text-[#B08D57]" />
                            <span>Copy Checklist</span>
                          </>
                        )}
                      </button>
                    </div>
                  </div>

                  <div className="mt-2.5 space-y-2">
                    {result.technician_questions.map((question, idx) => {
                      const checked = Boolean(checkedQuestions[idx]);
                      return (
                        <label
                          key={idx}
                          className={`flex cursor-pointer items-start gap-3 rounded-xl border p-3 text-sm transition ${
                            checked
                              ? 'border-[#B08D57]/60 bg-[#B08D57]/12 text-[#E9E1D3]'
                              : 'border-[#2F323A] bg-[#050506]/65 text-[#E9E1D3]/90 hover:border-[#B08D57]/35'
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() =>
                              setCheckedQuestions((prev) => ({
                                ...prev,
                                [idx]: !prev[idx],
                              }))
                            }
                            className="mt-0.5 h-4 w-4 rounded border-[#2F323A] bg-[#14151A] accent-[#B08D57]"
                          />
                          <span className="leading-relaxed">{question}</span>
                        </label>
                      );
                    })}
                  </div>
                </div>
              </div>
            </article>
          </section>
        )}
      </div>
    </div>
  );
}
