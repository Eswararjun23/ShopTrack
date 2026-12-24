/* Sarvam AI voice recorder client (short 15s cap, offline & error safe) */
(function (root) {
  'use strict';

  const MAX_RECORD_MS = 15000; // Well within Sarvam REST API 30s limit

  function pickMimeType() {
    if (typeof MediaRecorder === 'undefined') return '';
    const candidates = [
      'audio/webm;codecs=opus',
      'audio/webm',
      'audio/ogg;codecs=opus',
      'audio/mp4',
      'audio/aac',
    ];
    for (const type of candidates) {
      if (MediaRecorder.isTypeSupported && MediaRecorder.isTypeSupported(type)) {
        return type;
      }
    }
    return '';
  }

  function createVoiceController() {
    let recorder = null;
    let stream = null;
    let chunks = [];
    let timer = null;
    let ticker = null;
    let recording = false;

    function cleanup() {
      clearTimeout(timer);
      clearInterval(ticker);
      timer = null;
      ticker = null;
      if (stream) {
        stream.getTracks().forEach((t) => t.stop());
        stream = null;
      }
      recorder = null;
      recording = false;
    }

    function isRecording() {
      return recording;
    }

    function stop() {
      if (recorder && recorder.state === 'recording') {
        recorder.stop();
      }
    }

    async function start({ languageCode, keyterms = [], onStatus, onTick, onTranscript, onError }) {
      if (!navigator.onLine) {
        onError('You are offline. Voice needs internet, so please type your entry instead.');
        return;
      }
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia || typeof MediaRecorder === 'undefined') {
        onError('Voice recording is not supported in this browser. Please type your entry instead.');
        return;
      }

      try {
        stream = await navigator.mediaDevices.getUserMedia({
          audio: {
            echoCancellation: true,
            noiseSuppression: true,
            channelCount: 1,
          },
        });
      } catch (err) {
        cleanup();
        if (err && (err.name === 'NotAllowedError' || err.name === 'PermissionDeniedError')) {
          onError('Microphone permission denied. Allow mic access in browser settings or type instead.');
        } else {
          onError('Could not access the microphone. Please type your entry instead.');
        }
        return;
      }

      chunks = [];
      const mimeType = pickMimeType();
      try {
        recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
      } catch {
        recorder = new MediaRecorder(stream);
      }

      const finalMime = (recorder.mimeType || mimeType || 'audio/webm').split(';')[0];

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) chunks.push(ev.data);
      };

      recorder.onerror = () => {
        cleanup();
        onError('Recording failed. Please try again or type your entry instead.');
      };

      recorder.onstop = async () => {
        const blob = new Blob(chunks, { type: finalMime });
        cleanup();
        if (!blob.size) {
          onError('No audio captured. Tap Speak and talk clearly, or type instead.');
          return;
        }
        onStatus('Understanding speech…');

        try {
          const ext = finalMime.includes('ogg') ? 'ogg' : finalMime.includes('mp4') ? 'm4a' : 'webm';
          const fd = new FormData();
          fd.append('audio', blob, `entry.${ext}`);
          fd.append('language_code', languageCode || 'en-IN');
          if (keyterms.length > 0) {
            fd.append('keyterms', JSON.stringify(keyterms.slice(0, 50)));
          }

          const res = await fetch('/api/stt', { method: 'POST', body: fd });
          let data = null;
          try {
            data = await res.json();
          } catch {
            data = null;
          }

          if (!res.ok) {
            const msg = data?.message || 'Voice service failed. Please type your entry instead.';
            onError(msg);
            return;
          }

          const transcript = String(data?.transcript || '').trim();
          if (!transcript) {
            onError(data?.message || 'Could not hear clearly. Please try again or type instead.');
            return;
          }
          onTranscript(transcript);
        } catch {
          onError('Could not reach the voice server. Check your internet or type your entry instead.');
        }
      };

      recording = true;
      recorder.start();
      let left = Math.round(MAX_RECORD_MS / 1000);
      if (onTick) onTick(left);
      onStatus(`Listening… tap to stop (${left}s)`);

      ticker = setInterval(() => {
        left -= 1;
        if (left >= 0 && onTick) onTick(left);
        if (left > 0) onStatus(`Listening… tap to stop (${left}s)`);
      }, 1000);

      timer = setTimeout(() => {
        if (recorder && recorder.state === 'recording') {
          recorder.stop();
        }
      }, MAX_RECORD_MS);
    }

    return { start, stop, isRecording };
  }

  root.ShopTrackVoice = { createVoiceController, MAX_RECORD_MS };
})(typeof window !== 'undefined' ? window : globalThis);
