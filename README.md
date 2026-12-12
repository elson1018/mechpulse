# MechPulse — Acoustic Mechanical & Appliance Fault Stethoscope

MechPulse is a multimodal diagnostic web app powered by Gemini audio + vision understanding. It listens to unusual mechanical noises (car engines, aircon compressors, washing machines, PC fans) and optionally inspects a component photo to identify the suspected fault, classify urgency (`SAFE`, `CAUTION`, `CRITICAL`), estimate fair Malaysian repair costs in MYR (RM), and generate a copyable 3-point technician verification checklist.

## Key Features
1. **Multimodal Acoustic Fault Signature & Severity Analyzer:** Captures 6-second live microphone clips, uploaded audio (`.wav`, `.mp3`, `.webm`, `.m4a`), or built-in synthesized demo samples (`Belt Squeal`, `Bearing Grind`) with an optional component photo.
2. **Fair-Quote RM Repair Estimator & Technician Verification Script:** Estimates parts and labor costs in MYR (`RM`) and outputs 3 targeted verification questions to help prevent unnecessary workshop upsells.

## Local Development

1. Copy `.env.example` to `.env` and set your `GEMINI_API_KEY`:
   ```bash
   cp .env.example .env
   ```
2. Install dependencies and start both the Express API (`:8080`) and Vite dev server (`:5173`):
   ```bash
   npm install
   npm run dev
   ```
3. Open `http://localhost:5173`.

## Production Build & Local Container Test

```bash
npm run build
npm start
```

## Deploy to Google Cloud Run

From Google Cloud Shell or an authenticated terminal:

```bash
gcloud run deploy mechpulse \
  --source . \
  --region asia-southeast1 \
  --min-instances=0 \
  --allow-unauthenticated \
  --set-env-vars GEMINI_API_KEY=YOUR_KEY_HERE
```
