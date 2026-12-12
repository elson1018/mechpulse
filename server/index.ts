import 'dotenv/config';
import express, { type NextFunction, type Request, type Response } from 'express';
import multer from 'multer';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { AudioFeatures, InspectionQuestionnaire } from '../src/types.ts';
import { analyzeMechanicalAudio } from './gemini.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const DIST_DIR = path.join(ROOT_DIR, 'dist');

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 20 * 1024 * 1024, // 20 MB per file
    files: 2,
  },
});

function parseOptionalJson<T>(raw: unknown): T | undefined {
  if (!raw) return undefined;
  if (typeof raw === 'object') return raw as T;
  if (typeof raw === 'string') {
    try {
      return JSON.parse(raw) as T;
    } catch {
      return undefined;
    }
  }
  return undefined;
}

export function createApp() {
  const app = express();

  app.use(express.json({ limit: '25mb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({
      ok: true,
      service: 'mechpulse',
      geminiConfigured: Boolean(process.env.GEMINI_API_KEY),
    });
  });

  app.post(
    '/api/diagnose',
    upload.fields([
      { name: 'audio', maxCount: 1 },
      { name: 'image', maxCount: 1 },
    ]),
    async (req: Request, res: Response) => {
      const apiKey = process.env.GEMINI_API_KEY;
      if (!apiKey) {
        res.status(503).json({
          error:
            'GEMINI_API_KEY is not configured on the server. Set GEMINI_API_KEY in your environment or .env file.',
        });
        return;
      }

      try {
        const files = req.files as
          | { audio?: Express.Multer.File[]; image?: Express.Multer.File[] }
          | undefined;

        const audioFile = files?.audio?.[0];
        const imageFile = files?.image?.[0];

        let audioBase64 = '';
        let audioMimeType = '';
        let imageBase64: string | undefined;
        let imageMimeType: string | undefined;
        const contextHint =
          typeof req.body?.contextHint === 'string'
            ? req.body.contextHint.slice(0, 300)
            : undefined;

        const questionnaire = parseOptionalJson<InspectionQuestionnaire>(req.body?.questionnaire);
        const audioFeatures = parseOptionalJson<Partial<AudioFeatures>>(req.body?.audioFeatures);

        if (audioFile) {
          audioBase64 = audioFile.buffer.toString('base64');
          audioMimeType = audioFile.mimetype || 'audio/wav';
        } else if (typeof req.body?.audioBase64 === 'string' && req.body.audioBase64.length > 0) {
          audioBase64 = req.body.audioBase64;
          audioMimeType =
            typeof req.body.audioMimeType === 'string'
              ? req.body.audioMimeType
              : 'audio/wav';
        } else {
          res.status(400).json({
            error: 'An audio clip is required (multipart field "audio" or JSON "audioBase64").',
          });
          return;
        }

        if (imageFile) {
          imageBase64 = imageFile.buffer.toString('base64');
          imageMimeType = imageFile.mimetype || 'image/jpeg';
        } else if (typeof req.body?.imageBase64 === 'string' && req.body.imageBase64.length > 0) {
          imageBase64 = req.body.imageBase64;
          imageMimeType =
            typeof req.body.imageMimeType === 'string'
              ? req.body.imageMimeType
              : 'image/jpeg';
        }

        const result = await analyzeMechanicalAudio(
          {
            audioBase64,
            audioMimeType,
            imageBase64,
            imageMimeType,
            contextHint,
            questionnaire,
            audioFeatures,
          },
          apiKey
        );

        res.json(result);
      } catch (err) {
        console.error('[MechPulse] /api/diagnose failed:', err);
        const rawMessage =
          err instanceof Error ? err.message : 'Unexpected error analyzing audio.';
        const isRateLimit =
          rawMessage.includes('429') ||
          rawMessage.toLowerCase().includes('quota') ||
          rawMessage.toLowerCase().includes('rate limit');
        res.status(isRateLimit ? 429 : 502).json({
          error: isRateLimit
            ? 'Gemini API rate limit reached. Please wait a few seconds and try again.'
            : rawMessage,
        });
      }
    }
  );

  // Multer / payload errors
  app.use((err: unknown, _req: Request, res: Response, next: NextFunction) => {
    if (err instanceof multer.MulterError) {
      res.status(400).json({ error: `Upload error: ${err.message}` });
      return;
    }
    next(err);
  });

  if (process.env.NODE_ENV === 'production') {
    app.use(express.static(DIST_DIR));
    app.use((req: Request, res: Response, next: NextFunction) => {
      if (req.path.startsWith('/api/')) {
        next();
        return;
      }
      res.sendFile(path.join(DIST_DIR, 'index.html'));
    });
  }

  return app;
}

const isMainModule =
  process.argv[1] && path.resolve(process.argv[1]) === path.resolve(__filename);

if (isMainModule || process.env.NODE_ENV === 'production') {
  const port = Number(process.env.PORT) || 8080;
  const app = createApp();
  app.listen(port, '0.0.0.0', () => {
    console.log(`MechPulse server listening on http://0.0.0.0:${port}`);
  });
}
