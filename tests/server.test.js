'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { createApp } = require('../server.js');

function startServer(options) {
  return new Promise((resolve) => {
    const app = createApp(options);
    const server = app.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      resolve({ server, url: `http://127.0.0.1:${addr.port}` });
    });
  });
}

function makeAudioForm(lang = 'en-IN', mime = 'audio/webm', bytes = 128, keyterms = null) {
  const fd = new FormData();
  const buf = new Uint8Array(bytes);
  buf.fill(7);
  fd.append('audio', new Blob([buf], { type: mime }), 'sample.webm');
  fd.append('language_code', lang);
  if (keyterms) fd.append('keyterms', JSON.stringify(keyterms));
  return fd;
}

describe('ShopTrack backend API', () => {
  it('reports health without leaking API key', async () => {
    const secret = 'sk_test_secret_12345';
    const { server, url } = await startServer({ apiKey: secret });
    try {
      const res = await fetch(`${url}/api/health`);
      assert.equal(res.status, 200);
      const text = await res.text();
      assert.equal(text.includes(secret), false);
      const data = JSON.parse(text);
      assert.equal(data.ok, true);
      assert.equal(data.voiceConfigured, true);
      assert.equal(data.model, 'saaras:v4');
    } finally {
      server.close();
    }
  });

  it('returns 503 when SARVAM_API_KEY is missing', async () => {
    const { server, url } = await startServer({ apiKey: '' });
    try {
      const res = await fetch(`${url}/api/stt`, { method: 'POST', body: makeAudioForm() });
      assert.equal(res.status, 503);
      const data = await res.json();
      assert.equal(data.error, 'api_key_missing');
      assert.match(data.message, /SARVAM_API_KEY/);
    } finally {
      server.close();
    }
  });

  it('forwards Telugu, Hindi and English audio to Sarvam with saaras:v4 and keyterms', async () => {
    const calls = [];
    const mockFetch = async (endpoint, init) => {
      calls.push({ endpoint, init });
      const lang = init.body.get('language_code');
      const map = {
        'te-IN': 'అర్జున్ ఐదు వందలు అప్పు',
        'hi-IN': 'राजू एक सौ जमा',
        'en-IN': 'arjun credit 500',
      };
      return new Response(JSON.stringify({ transcript: map[lang], language_code: lang }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    };

    const { server, url } = await startServer({ apiKey: 'dummy_key', fetchImpl: mockFetch });
    try {
      for (const lang of ['te-IN', 'hi-IN', 'en-IN']) {
        const res = await fetch(`${url}/api/stt`, {
          method: 'POST',
          body: makeAudioForm(lang, 'audio/webm', 128, ['Arjun', 'Raju']),
        });
        assert.equal(res.status, 200);
        const data = await res.json();
        assert.equal(data.language_code, lang);
        assert.ok(data.transcript.length > 0);
      }

      assert.equal(calls.length, 3);
      assert.equal(calls[0].endpoint, 'https://api.sarvam.ai/speech-to-text');
      assert.equal(calls[0].init.headers['api-subscription-key'], 'dummy_key');
      assert.equal(calls[0].init.body.get('model'), 'saaras:v4');
      assert.equal(calls[0].init.body.get('mode'), 'transcribe');
      assert.equal(calls[0].init.body.get('language_code'), 'te-IN');
      assert.equal(calls[0].init.body.get('keyterms'), JSON.stringify(['Arjun', 'Raju']));
    } finally {
      server.close();
    }
  });

  it('rejects oversized audio and unsupported MIME types', async () => {
    const { server, url } = await startServer({ apiKey: 'dummy_key', maxAudioBytes: 100 });
    try {
      const tooBig = await fetch(`${url}/api/stt`, { method: 'POST', body: makeAudioForm('en-IN', 'audio/webm', 500) });
      assert.equal(tooBig.status, 413);

      const badMime = await fetch(`${url}/api/stt`, { method: 'POST', body: makeAudioForm('en-IN', 'text/plain', 50) });
      assert.equal(badMime.status, 400);
    } finally {
      server.close();
    }
  });

  it('maps Sarvam 402 out-of-credits and 429 rate-limit responses clearly', async () => {
    let mode = 402;
    const mockFetch = async () => new Response(JSON.stringify({ error: { code: 'insufficient_quota_error' } }), { status: mode });

    const { server, url } = await startServer({ apiKey: 'dummy_key', fetchImpl: mockFetch });
    try {
      const r1 = await fetch(`${url}/api/stt`, { method: 'POST', body: makeAudioForm() });
      assert.equal(r1.status, 402);
      const d1 = await r1.json();
      assert.match(d1.message, /credits/i);

      mode = 429;
      const r2 = await fetch(`${url}/api/stt`, { method: 'POST', body: makeAudioForm() });
      assert.equal(r2.status, 429);
      const d2 = await r2.json();
      assert.match(d2.message, /busy|type/i);
    } finally {
      server.close();
    }
  });

  it('enforces per-minute and daily request limits', async () => {
    const mockFetch = async () => new Response(JSON.stringify({ transcript: 'income 100' }), { status: 200 });

    const { server: s1, url: u1 } = await startServer({ apiKey: 'dummy', fetchImpl: mockFetch, rateLimitPerMinute: 2, rateLimitPerDay: 10 });
    try {
      assert.equal((await fetch(`${u1}/api/stt`, { method: 'POST', body: makeAudioForm() })).status, 200);
      assert.equal((await fetch(`${u1}/api/stt`, { method: 'POST', body: makeAudioForm() })).status, 200);
      const limited = await fetch(`${u1}/api/stt`, { method: 'POST', body: makeAudioForm() });
      assert.equal(limited.status, 429);
    } finally {
      s1.close();
    }

    const { server: s2, url: u2 } = await startServer({ apiKey: 'dummy', fetchImpl: mockFetch, rateLimitPerMinute: 20, rateLimitPerDay: 1 });
    try {
      assert.equal((await fetch(`${u2}/api/stt`, { method: 'POST', body: makeAudioForm() })).status, 200);
      const daily = await fetch(`${u2}/api/stt`, { method: 'POST', body: makeAudioForm() });
      assert.equal(daily.status, 429);
      const data = await daily.json();
      assert.equal(data.error, 'daily_limit_reached');
    } finally {
      s2.close();
    }
  });
});
