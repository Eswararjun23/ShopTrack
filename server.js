'use strict';

require('dotenv').config();

const express = require('express');
const helmet = require('helmet');
const multer = require('multer');
const { rateLimit } = require('express-rate-limit');
const path = require('path');

const ALLOWED_LANGS = new Set(['te-IN', 'hi-IN', 'en-IN']);
const ALLOWED_AUDIO_MIMES = new Set([
  'audio/webm',
  'audio/webm;codecs=opus',
  'audio/ogg',
  'audio/ogg;codecs=opus',
  'audio/mp4',
  'audio/mpeg',
  'audio/mp3',
  'audio/wav',
  'audio/x-wav',
  'audio/aac',
  'audio/flac',
  'audio/x-m4a',
  'audio/m4a',
  'audio/amr',
]);

function baseMime(mime) {
  return String(mime || '').toLowerCase().split(';')[0].trim();
}

function getExtensionForMime(mime) {
  const b = baseMime(mime);
  if (b === 'audio/webm') return 'webm';
  if (b === 'audio/ogg') return 'ogg';
  if (b === 'audio/mp4' || b === 'audio/m4a' || b === 'audio/x-m4a') return 'm4a';
  if (b === 'audio/mpeg' || b === 'audio/mp3') return 'mp3';
  if (b === 'audio/wav' || b === 'audio/x-wav') return 'wav';
  if (b === 'audio/aac') return 'aac';
  if (b === 'audio/flac') return 'flac';
  if (b === 'audio/amr') return 'amr';
  return 'webm';
}

function createApp(options = {}) {
  const app = express();
  const apiKey = options.apiKey !== undefined ? options.apiKey : (process.env.SARVAM_API_KEY || '').trim();
  const sarvamModel = options.model || process.env.SARVAM_MODEL || 'saaras:v4';
  const sarvamUrl = options.sarvamUrl || 'https://api.sarvam.ai/speech-to-text';
  const fetchImpl = options.fetchImpl || globalThis.fetch;
  const maxAudioBytes = Number(options.maxAudioBytes || process.env.MAX_AUDIO_BYTES || 2 * 1024 * 1024);
  const perMinuteLimit = Number(options.rateLimitPerMinute || process.env.RATE_LIMIT_PER_MINUTE || 12);
  const dailyLimit = Number(options.rateLimitPerDay || process.env.RATE_LIMIT_PER_DAY || 150);

  // Respect reverse proxy headers if deployed behind Render/Nginx/Cloudflare
  if (process.env.TRUST_PROXY === '1' || process.env.NODE_ENV === 'production') {
    app.set('trust proxy', 1);
  }

  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          scriptSrc: ["'self'"],
          styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
          fontSrc: ["'self'", 'https://fonts.gstatic.com', 'data:'],
          imgSrc: ["'self'", 'data:', 'blob:'],
          connectSrc: ["'self'"],
          mediaSrc: ["'self'", 'blob:'],
          workerSrc: ["'self'"],
          manifestSrc: ["'self'"],
          objectSrc: ["'none'"],
          baseUri: ["'self'"],
          formAction: ["'self'"],
        },
      },
      crossOriginEmbedderPolicy: false,
    })
  );

  // In-memory global daily quota counter to protect Sarvam credits
  const dailyCounter = {
    day: new Date().toISOString().slice(0, 10),
    count: 0,
  };

  function refreshDailyCounter() {
    const today = new Date().toISOString().slice(0, 10);
    if (dailyCounter.day !== today) {
      dailyCounter.day = today;
      dailyCounter.count = 0;
    }
  }

  // Per-IP rate limiter for STT endpoint
  const sttLimiter = rateLimit({
    windowMs: 60 * 1000,
    max: perMinuteLimit,
    standardHeaders: true,
    legacyHeaders: false,
    message: {
      error: 'rate_limit_exceeded',
      message: 'Too many voice requests. Please wait a minute or type the entry instead.',
    },
  });

  // Strict multer upload handler
  const upload = multer({
    storage: multer.memoryStorage(),
    limits: {
      fileSize: maxAudioBytes,
      files: 1,
      fields: 5,
    },
    fileFilter(_req, file, cb) {
      const mime = baseMime(file.mimetype);
      if (ALLOWED_AUDIO_MIMES.has(file.mimetype.toLowerCase()) || ALLOWED_AUDIO_MIMES.has(mime)) {
        return cb(null, true);
      }
      cb(new Error('UNSUPPORTED_AUDIO_TYPE'));
    },
  });

  app.get('/api/health', (_req, res) => {
    refreshDailyCounter();
    res.json({
      ok: true,
      voiceConfigured: Boolean(apiKey),
      model: sarvamModel,
      dailyLimit,
      dailyUsed: dailyCounter.count,
      dailyRemaining: Math.max(0, dailyLimit - dailyCounter.count),
    });
  });

  app.post('/api/stt', sttLimiter, (req, res, next) => {
    upload.single('audio')(req, res, (err) => {
      if (!err) return next();
      if (err instanceof multer.MulterError && err.code === 'LIMIT_FILE_SIZE') {
        return res.status(413).json({
          error: 'audio_too_large',
          message: 'Recording is too long. Please keep it short (under 15 seconds) or type the entry.',
        });
      }
      if (err.message === 'UNSUPPORTED_AUDIO_TYPE') {
        return res.status(400).json({
          error: 'unsupported_audio',
          message: 'Audio format not supported by this device. Please type the entry instead.',
        });
      }
      return res.status(400).json({
        error: 'upload_error',
        message: 'Could not read the recording. Please try again or type the entry.',
      });
    });
  }, async (req, res) => {
    if (!apiKey) {
      return res.status(503).json({
        error: 'api_key_missing',
        message: 'Voice is not set up yet. Paste SARVAM_API_KEY in the .env file and restart the server, or type the entry instead.',
      });
    }

    refreshDailyCounter();
    if (dailyCounter.count >= dailyLimit) {
      return res.status(429).json({
        error: 'daily_limit_reached',
        message: 'Daily voice limit reached to protect your credits. Please type the entry instead.',
      });
    }

    if (!req.file || !req.file.buffer || req.file.buffer.length === 0) {
      return res.status(400).json({
        error: 'missing_audio',
        message: 'No audio was recorded. Hold/tap Speak and try again, or type the entry.',
      });
    }

    const rawLang = String(req.body?.language_code || 'en-IN').trim();
    const languageCode = ALLOWED_LANGS.has(rawLang) ? rawLang : 'en-IN';

    // Optional keyterms to improve recognition of shop customer names
    let keyterms = [];
    if (typeof req.body?.keyterms === 'string' && req.body.keyterms.trim()) {
      try {
        const parsed = JSON.parse(req.body.keyterms);
        if (Array.isArray(parsed)) {
          keyterms = parsed
            .map((k) => String(k || '').trim())
            .filter(Boolean)
            .slice(0, 50);
        }
      } catch {
        keyterms = req.body.keyterms
          .split(',')
          .map((k) => k.trim())
          .filter(Boolean)
          .slice(0, 50);
      }
    }

    const mime = baseMime(req.file.mimetype) || 'audio/webm';
    const ext = getExtensionForMime(mime);
    const filename = `speech.${ext}`;

    const form = new FormData();
    form.append('file', new Blob([req.file.buffer], { type: mime }), filename);
    form.append('model', sarvamModel);
    form.append('mode', 'transcribe');
    form.append('language_code', languageCode);
    if (keyterms.length > 0 && sarvamModel === 'saaras:v4') {
      form.append('keyterms', JSON.stringify(keyterms));
    }

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 20000);

    try {
      dailyCounter.count += 1;
      const response = await fetchImpl(sarvamUrl, {
        method: 'POST',
        headers: {
          'api-subscription-key': apiKey,
        },
        body: form,
        signal: controller.signal,
      });

      const bodyText = await response.text();
      let payload = null;
      try {
        payload = bodyText ? JSON.parse(bodyText) : null;
      } catch {
        payload = null;
      }

      if (!response.ok) {
        if (response.status === 402) {
          return res.status(402).json({
            error: 'insufficient_quota',
            message: 'Sarvam AI credits are finished. Top up on dashboard.sarvam.ai or type the entry instead.',
          });
        }
        if (response.status === 429) {
          const code = payload?.error?.code || '';
          const msg = code === 'seat_budget_exhausted_error'
            ? 'Your Sarvam AI budget limit is reached. Please type the entry instead.'
            : 'Sarvam AI is busy right now. Wait a moment and try again, or type the entry.';
          return res.status(429).json({
            error: 'provider_rate_limit',
            message: msg,
          });
        }
        if (response.status === 401 || response.status === 403) {
          return res.status(502).json({
            error: 'invalid_api_key',
            message: 'Sarvam AI rejected the API key. Check SARVAM_API_KEY in .env or type the entry instead.',
          });
        }
        return res.status(502).json({
          error: 'provider_error',
          message: 'Voice recognition failed. Please try again or type the entry instead.',
        });
      }

      const transcript = (payload && typeof payload.transcript === 'string') ? payload.transcript.trim() : '';
      if (!transcript) {
        return res.status(200).json({
          transcript: '',
          language_code: payload?.language_code || languageCode,
          message: 'Could not hear clearly. Please speak again or type the entry.',
        });
      }

      return res.json({
        transcript,
        language_code: payload?.language_code || languageCode,
      });
    } catch (err) {
      if (err && err.name === 'AbortError') {
        return res.status(504).json({
          error: 'timeout',
          message: 'Voice service took too long. Please try again or type the entry instead.',
        });
      }
      return res.status(502).json({
        error: 'network_error',
        message: 'Could not reach Sarvam AI. Check your internet connection or type the entry instead.',
      });
    } finally {
      clearTimeout(timeout);
    }
  });

  // Static files (frontend PWA)
  const publicDir = path.join(__dirname, 'public');
  app.use(
    express.static(publicDir, {
      setHeaders(res, filePath) {
        if (filePath.endsWith('sw.js')) {
          res.setHeader('Cache-Control', 'no-cache');
        } else if (filePath.endsWith('manifest.webmanifest')) {
          res.setHeader('Content-Type', 'application/manifest+json');
        }
      },
    })
  );

  // Return JSON 404 for unknown API routes
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'not_found', message: 'API route not found.' });
  });

  // SPA fallback to index.html for GET navigation
  app.get('{*splat}', (_req, res) => {
    res.sendFile(path.join(publicDir, 'index.html'));
  });

  return app;
}

if (require.main === module) {
  const port = Number(process.env.PORT || 3000);
  const host = process.env.HOST || '0.0.0.0';
  const app = createApp();
  app.listen(port, host, () => {
    const keySet = Boolean((process.env.SARVAM_API_KEY || '').trim());
    console.log(`ShopTrack server running at http://localhost:${port}`);
    console.log(`Sarvam voice API: ${keySet ? 'configured' : 'NOT configured (paste SARVAM_API_KEY in .env)'}`);
  });
}

module.exports = { createApp };
