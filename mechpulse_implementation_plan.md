# MechPulse — 60-Minute Hackathon Implementation Plan

## 1. Project Overview
* **App Name:** MechPulse (Acoustic Mechanical & Appliance Fault Stethoscope)
* **Core Concept:** An out-of-the-box multimodal diagnostic web app that listens to unusual mechanical noises (car engines, aircon compressors, washing machines, PC fans) and optionally inspects a photo to identify the exact failing component, assess urgency, estimate fair Malaysian repair costs (in RM), and generate an anti-overcharge technician verification checklist.
* **Why It Stands Out:** Leverages **Gemini's native multimodal audio + vision understanding** rather than standard text or OCR wrappers, delivering a high-impact, practical consumer tool with an instant live demo experience.

---

## 2. Declared Key Features (Submission-Ready)
1. **Multimodal Acoustic Fault Signature & Severity Analyzer:** Captures live microphone audio, uploaded audio clips (`.wav`, `.mp3`, `.webm`, `.m4a`), or one-click built-in sample noises (plus an optional component photo) and uses Gemini multimodal reasoning to pinpoint the failing component, acoustic pattern, confidence level, and urgency status (`SAFE`, `CAUTION`, or `CRITICAL`).
2. **Fair-Quote RM Repair Estimator & Technician Verification Script:** Translates the acoustic diagnosis into an estimated Malaysian repair cost range (parts & labor in RM), required replacement parts, and a copyable 3-point checklist of technical questions to prevent unnecessary part upsells at workshops.

---

## 3. Architecture & Zero-Error Tech Stack

### Antigravity + Google Cloud Run — Full Custom Control
* **Frontend:** Single-file React/Vite (`App.tsx`) with Tailwind CSS.
* **Backend:** Lightweight Node/Express or Python FastAPI proxy endpoint (`/api/diagnose`) reading `GEMINI_API_KEY` from Cloud Run environment variables.
* **Deployment:** Containerized via `Dockerfile` and deployed via Google Cloud Shell (`gcloud run deploy --min-instances=0 --allow-unauthenticated`).

---

## 4. Gemini Structured Output Schema & System Prompt

### System Instruction
```text
You are MechPulse, an expert automotive, HVAC, and home-appliance acoustic diagnostic engineer in Malaysia.
Analyze the provided audio clip (and optional image) of a mechanical device.
1. Identify the device category and the specific acoustic anomaly (e.g., serpentine belt chirp, worn bearing grind, rod knock, loose fan blade, compressor rattle).
2. Classify severity strictly as:
   - "SAFE": Minor wear/cosmetic noise, safe to operate normally and monitor.
   - "CAUTION": Developing mechanical fault, schedule service within 1-2 weeks.
   - "CRITICAL": High risk of sudden breakdown or safety hazard, stop operating immediately.
3. Provide realistic Malaysian repair cost estimates in MYR (RM) covering typical parts and workshop labor.
4. Generate 3 sharp, polite verification questions the user can ask a mechanic/technician to confirm the diagnosis and avoid unnecessary part replacements.
5. GUARDRAIL: If the audio contains only speech, silence, or indistinguishable background noise with no clear mechanical sound, set "is_inconclusive" to true and explain clearly in "plain_english_explanation" without guessing a fault.
```

### Deterministic JSON Schema
```json
{
  "type": "OBJECT",
  "properties": {
    "is_inconclusive": { "type": "BOOLEAN" },
    "device_category": { "type": "STRING" },
    "suspected_fault": { "type": "STRING" },
    "acoustic_pattern_detected": { "type": "STRING" },
    "confidence_pct": { "type": "INTEGER" },
    "severity_level": {
      "type": "STRING",
      "enum": ["SAFE", "CAUTION", "CRITICAL"]
    },
    "plain_english_explanation": { "type": "STRING" },
    "estimated_cost_rm": {
      "type": "OBJECT",
      "properties": {
        "min_rm": { "type": "INTEGER" },
        "max_rm": { "type": "INTEGER" },
        "cost_notes": { "type": "STRING" }
      },
      "required": ["min_rm", "max_rm", "cost_notes"]
    },
    "parts_needed": {
      "type": "ARRAY",
      "items": { "type": "STRING" }
    },
    "technician_questions": {
      "type": "ARRAY",
      "items": { "type": "STRING" }
    }
  },
  "required": [
    "is_inconclusive",
    "device_category",
    "suspected_fault",
    "acoustic_pattern_detected",
    "confidence_pct",
    "severity_level",
    "plain_english_explanation",
    "estimated_cost_rm",
    "parts_needed",
    "technician_questions"
  ]
}
```

---

## 5. 60-Minute Step-by-Step Execution Timeline

### Phase 1: Setup & Hall-Noise Proofing (Minutes 0–10)
- [ ] **Verify GCP Credits & Project:** Confirm your $5 GDP Cloud Credits are active and linked to a clean GCP Project ID.
- [ ] **Prepare 2 Built-In Demo Audio Samples:** Create or synthesize two short Web Audio API tone/noise profiles directly in client code (so zero external audio assets can 404!):
  - **Sample 1 ("Belt Squeal"):** High-pitched periodic chirping/squealing oscillator + noise burst simulating a slipping serpentine belt.
  - **Sample 2 ("Bearing Grind"):** Low-frequency rhythmic metallic rumble/rattle simulating a worn aircon compressor or washing machine bearing.
  - *Why this matters:* Judges in a noisy event hall can click one button and get an instant, realistic acoustic diagnosis in 3 seconds without needing a quiet room.

### Phase 2: Build Core Multimodal Diagnostic Engine (Minutes 10–30)
- [ ] **Audio Capture & Upload:** Implement:
  - Browser `MediaRecorder` button (`Record 6s Clip`) with a live countdown timer.
  - Standard `<input type="file" accept="audio/*">` uploader.
  - Optional `<input type="file" accept="image/*">` camera/photo attachment for visual context.
  - The 2 one-click synthesized `.wav` sample triggers.
- [ ] **Gemini Multimodal API Integration:** Send base64-encoded audio (and optional image) with the System Instruction and JSON Schema above.
- [ ] **Error & Edge-Case Handling:** Handle `is_inconclusive: true` gracefully with a friendly prompt asking the user to record closer to the noise source.

### Phase 3: Build High-Impact Diagnostic UI (Minutes 30–45)
- [ ] **Hero Input Card:** Clean dark/slate industrial UI with large accessible buttons, audio playback preview (`<audio controls>`), and a clear loading spinner (`"Analyzing acoustic frequency & mechanical signature..."`).
- [ ] **Results Dashboard (2-Column Responsive Layout):**
  - **Left Card (Feature 1):** Color-coded Severity Banner (`GREEN = SAFE`, `AMBER = CAUTION`, `RED = CRITICAL`), Suspected Component title, Acoustic Signature tag, Confidence bar, and Plain-English Explanation.
  - **Right Card (Feature 2):** Estimated RM Cost badge (`RM XX – RM XXX`), Bulleted Replacement Parts list, and the 3-Point Technician Verification Checklist with a **Copy Checklist** button.

### Phase 4: Security Audit, Deployment & Verification (Minutes 45–60)
- [ ] **Security Check:** Verify zero API keys exist in frontend source files or public repositories.
- [ ] **Deploy Live:**
  - If using **Google AI Studio**, click **Publish** and copy the public `.ai.studio` URL.
  - If using **Cloud Run**, deploy with `--min-instances=0` and verify environment variables.
- [ ] **Incognito End-to-End Test:** Open the public HTTPS URL in an **Incognito browser window** and test:
  1. Sample 1 ("Belt Squeal") -> Confirm structured output renders cleanly.
  2. Sample 2 ("Bearing Grind") -> Confirm severity & RM quote update properly.
  3. Live mic recording / file upload -> Confirm no CORS or permission errors.
- [ ] **Final Submission (Before 4:00 PM):** Submit the public HTTPS link and paste the two declared Key Features from Section 2.