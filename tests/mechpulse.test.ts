import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { Socket } from 'node:net';
import type { Express } from 'express';
import { analyzePcmSamples, evaluateSignalQuality, extractAudioFeatures } from '../src/audioAnalysis.ts';
import { createBearingGrindSample, createBeltSquealSample } from '../src/audioSamples.ts';
import { clampDiagnosisResult, normalizeMimeType } from '../server/gemini.ts';
import { resolveCostBreakdown } from '../server/repairCosts.ts';
import { createApp } from '../server/index.ts';

async function invokeExpress(
  app: Express,
  method: string,
  url: string,
  bodyObj?: unknown
): Promise<{ status: number; json: Record<string, unknown> }> {
  return new Promise((resolve, reject) => {
    const socket = new Socket();
    const req = new http.IncomingMessage(socket);
    req.method = method;
    req.url = url;

    const payload = bodyObj !== undefined ? Buffer.from(JSON.stringify(bodyObj), 'utf8') : null;
    req.headers = {
      host: 'localhost',
      ...(payload
        ? {
            'content-type': 'application/json',
            'content-length': String(payload.byteLength),
          }
        : {}),
    };

    const res = new http.ServerResponse(req);
    const chunks: Buffer[] = [];
    res.write = ((chunk: Buffer | string, encoding?: BufferEncoding, cb?: (err?: Error | null) => void) => {
      if (chunk) {
        chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk, encoding || 'utf8'));
      }
      if (typeof encoding === 'function') {
        encoding();
      } else if (cb) {
        cb();
      }
      return true;
    }) as typeof res.write;

    res.end = ((chunk?: Buffer | string, encoding?: BufferEncoding) => {
      if (chunk && typeof chunk !== 'function') {
        chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk, encoding || 'utf8'));
      }
      const raw = Buffer.concat(chunks).toString('utf8');
      const headerEnd = raw.indexOf('\r\n\r\n');
      const bodyStr = headerEnd >= 0 ? raw.slice(headerEnd + 4) : raw;
      let parsed: Record<string, unknown> = {};
      try {
        parsed = bodyStr ? (JSON.parse(bodyStr) as Record<string, unknown>) : {};
      } catch {
        parsed = { raw: bodyStr };
      }
      resolve({ status: res.statusCode, json: parsed });
      return res;
    }) as typeof res.end;

    app(req, res, (err?: unknown) => {
      if (err) reject(err);
    });

    if (payload) {
      req.push(payload);
    }
    req.push(null);
  });
}

test('Web Audio FFT extractor differentiates Belt Squeal vs Bearing Grind and detects silence', async () => {
  const belt = createBeltSquealSample();
  const bearing = createBearingGrindSample();

  const beltFeatures = await extractAudioFeatures(belt);
  const bearingFeatures = await extractAudioFeatures(bearing);

  assert.equal(beltFeatures.isLikelySilent, false);
  assert.equal(bearingFeatures.isLikelySilent, false);
  assert.equal(beltFeatures.waveform.length, 48);
  assert.equal(beltFeatures.frequencySpectrum.length, 13);

  assert.ok(
    beltFeatures.spectralBalance.highPct > bearingFeatures.spectralBalance.highPct,
    `Expected Belt Squeal high-freq energy (${beltFeatures.spectralBalance.highPct}%) > Bearing Grind (${bearingFeatures.spectralBalance.highPct}%)`
  );
  assert.ok(
    bearingFeatures.spectralBalance.lowPct > beltFeatures.spectralBalance.lowPct,
    `Expected Bearing Grind low-freq energy (${bearingFeatures.spectralBalance.lowPct}%) > Belt Squeal (${beltFeatures.spectralBalance.lowPct}%)`
  );

  const silent = analyzePcmSamples(new Float32Array(22050), 22050);
  assert.equal(silent.isLikelySilent, true);

  assert.equal(evaluateSignalQuality(1.8, 0.2, 0.5, 0).status, 'TOO_SHORT');
  assert.equal(evaluateSignalQuality(4.0, 0.3, 0.99, 0.02).status, 'CLIPPING');
  assert.equal(evaluateSignalQuality(4.0, 0.01, 0.05, 0).status, 'TOO_QUIET');
  assert.equal(evaluateSignalQuality(4.0, 0.12, 0.5, 0).status, 'OPTIMAL');
});

test('Malaysian repair cost database separates parts, labour, and totals accurately', () => {
  const matched = resolveCostBreakdown('ac_compressor_bearing', 'Compressor', 'Air Conditioner');
  assert.equal(matched.matchedDatabaseEntry, true);
  assert.equal(matched.partsRm.min, 380);
  assert.equal(matched.labourRm.min, 150);
  assert.equal(matched.totalRm.min, 530);
  assert.equal(matched.totalRm.max, 1270);

  const fallback = resolveCostBreakdown('unknown_key', 'Custom Valve', 'Industrial', 100, 200, 50, 90);
  assert.equal(fallback.matchedDatabaseEntry, false);
  assert.equal(fallback.totalRm.min, 150);
  assert.equal(fallback.totalRm.max, 290);
});

test('clampDiagnosisResult never labels inconclusive recordings as SAFE', () => {
  assert.equal(normalizeMimeType('audio/webm;codecs=opus', 'audio/wav'), 'audio/webm');

  const inconclusive = clampDiagnosisResult({
    is_inconclusive: true,
    device_category: 'Washing machine',
    suspected_component: 'Unknown',
    component_key: 'other',
    suspected_fault: 'Inconclusive',
    acoustic_pattern_detected: 'Speech only',
    confidence_pct: 80,
    severity_level: 'SAFE', // Model mistakenly returned SAFE
    why_this_diagnosis: ['Only background speech detected'],
    plain_english_explanation: 'Please re-record closer to the drum.',
    recommended_next_steps: ['Record closer'],
    parts_needed: [],
    technician_questions: ['Q1', 'Q2', 'Q3', 'Q4'],
  });

  assert.equal(inconclusive.severity_level, 'INCONCLUSIVE');
  assert.ok(inconclusive.confidence_pct <= 35);
  assert.equal(inconclusive.technician_questions.length, 3);
  assert.equal(inconclusive.differential_diagnoses.length, 3);
  assert.equal(inconclusive.differential_diagnoses[0].label, 'Primary Suspect');
  assert.equal(inconclusive.differential_diagnoses[1].label, 'Secondary Possibility');
  assert.equal(inconclusive.differential_diagnoses[2].label, 'Rule-Out Check');
  const sumPct = inconclusive.differential_diagnoses.reduce((s, d) => s + d.likelihood_pct, 0);
  assert.equal(sumPct, 100);
});

test('Express API enforces key check, audio check, and silent-signal guardrail', async () => {
  const prevKey = process.env.GEMINI_API_KEY;
  delete process.env.GEMINI_API_KEY;

  const app = createApp();

  try {
    const health = await invokeExpress(app, 'GET', '/api/health');
    assert.equal(health.status, 200);
    assert.equal(health.json.geminiConfigured, false);

    const missingKey = await invokeExpress(app, 'POST', '/api/diagnose', {
      audioBase64: 'AAAA',
      audioMimeType: 'audio/wav',
    });
    assert.equal(missingKey.status, 503);

    process.env.GEMINI_API_KEY = 'dummy-test-key';
    const missingAudio = await invokeExpress(app, 'POST', '/api/diagnose', {});
    assert.equal(missingAudio.status, 400);

    const silentGuardrail = await invokeExpress(app, 'POST', '/api/diagnose', {
      audioBase64: 'AAAA',
      audioMimeType: 'audio/wav',
      audioFeatures: { durationSec: 0.4, rmsEnergy: 0.0005, isLikelySilent: true },
    });
    assert.equal(silentGuardrail.status, 200);
    assert.equal(silentGuardrail.json.is_inconclusive, true);
    assert.equal(silentGuardrail.json.severity_level, 'INCONCLUSIVE');
  } finally {
    if (prevKey === undefined) {
      delete process.env.GEMINI_API_KEY;
    } else {
      process.env.GEMINI_API_KEY = prevKey;
    }
  }
});
