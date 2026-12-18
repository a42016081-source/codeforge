/* ============================================================
   CodeForge 2050 — Web Audio UI sounds + Web Speech voice
   Exposes window.CFSound, window.CFVoice
   ============================================================ */
(function () {
  'use strict';

  let ctx = null;
  let muted = localStorage.getItem('cf_mute') === '1';

  function ensureCtx() {
    if (muted) return null;
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      ctx = new AC();
    }
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
    return ctx;
  }

  function beep(freq, dur, type, vol, slide) {
    const c = ensureCtx();
    if (!c) return;
    const t = c.currentTime;
    const osc = c.createOscillator();
    const gain = c.createGain();

    osc.type = type || 'sine';
    osc.frequency.setValueAtTime(freq, t);
    if (slide) {
      osc.frequency.exponentialRampToValueAtTime(
        Math.max(40, freq + slide),
        t + dur
      );
    }

    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(vol || 0.035, t + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);

    osc.connect(gain).connect(c.destination);
    osc.start(t);
    osc.stop(t + dur + 0.03);
  }

  function play(name) {
    if (muted) return;
    switch (name) {
      case 'tap':
        beep(420, 0.055, 'triangle', 0.025);
        break;
      case 'open':
        beep(660, 0.07, 'sine', 0.03, 140);
        break;
      case 'close':
        beep(520, 0.07, 'sine', 0.025, -140);
        break;
      case 'send':
        beep(520, 0.09, 'triangle', 0.035, 260);
        break;
      case 'ok':
        beep(660, 0.08, 'sine', 0.03);
        setTimeout(() => beep(990, 0.12, 'sine', 0.028), 70);
        break;
      case 'err':
        beep(180, 0.14, 'sawtooth', 0.045, -60);
        break;
      case 'run':
        beep(240, 0.12, 'triangle', 0.035, 280);
        break;
      case 'msg':
        beep(880, 0.05, 'sine', 0.022);
        break;
      default:
        beep(420, 0.05, 'triangle', 0.022);
    }
  }

  window.CFSound = {
    play,
    get muted() {
      return muted;
    },
    setMuted(v) {
      muted = !!v;
      localStorage.setItem('cf_mute', muted ? '1' : '0');
    },
    toggle() {
      muted = !muted;
      localStorage.setItem('cf_mute', muted ? '1' : '0');
      return muted;
    }
  };

  /* ============================================================
     Voice input (Web Speech API)
     ============================================================ */
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  let rec = null;
  let listening = false;

  function voiceStart(cb) {
    if (!SR || listening) return false;

    try {
      rec = new SR();
    } catch (e) {
      return false;
    }

    const lang = (navigator.language || '').toLowerCase().startsWith('hi')
      ? 'hi-IN'
      : 'en-IN';

    rec.lang = lang;
    rec.interimResults = true;
    rec.continuous = false;
    rec.maxAlternatives = 1;

    let finalText = '';

    rec.onresult = function (e) {
      let interim = '';
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const r = e.results[i];
        if (r.isFinal) finalText += r[0].transcript;
        else interim += r[0].transcript;
      }
      if (cb) cb(finalText + interim, false);
    };

    rec.onerror = function () {
      if (cb) cb(finalText, true);
    };

    rec.onend = function () {
      listening = false;
      rec = null;
      if (cb) cb(finalText, true);
    };

    listening = true;
    try {
      rec.start();
      return true;
    } catch (e) {
      listening = false;
      rec = null;
      return false;
    }
  }

  function voiceStop() {
    if (rec) {
      try {
        rec.stop();
      } catch (e) {}
    }
  }

  window.CFVoice = {
    supported: !!SR,
    start: voiceStart,
    stop: voiceStop,
    get listening() {
      return listening;
    }
  };
})();