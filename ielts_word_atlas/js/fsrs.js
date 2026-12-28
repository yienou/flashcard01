/* ==========================================================================
   FSRS-5 Spaced Repetition Scheduler + Hybrid Dual-Source Audio Engine
   ========================================================================== */
(function () {
  "use strict";

  // FSRS-5 default weights tuned for vocabulary retention (desired retention = 0.9)
  const W = [
    0.40255, 1.18385, 3.173, 15.69105,
    7.1949, 0.5345, 1.4604, 0.0046,
    1.54575, 0.1192, 1.01925, 1.9395,
    0.11, 0.29605, 2.2698, 0.2315,
    2.9898, 0.51655, 0.6621
  ];
  const DECAY = -0.5;
  const FACTOR = 19 / 81; // (0.9^(1/DECAY) - 1)

  function clamp(v, lo, hi) {
    return Math.max(lo, Math.min(hi, v));
  }

  function retrievability(elapsedDays, stability) {
    if (!stability || stability <= 0) return 0;
    return Math.pow(1 + FACTOR * (elapsedDays / stability), DECAY);
  }

  function nextIntervalDays(stability, requestRetention) {
    const r = requestRetention || 0.9;
    const ivl = (stability / FACTOR) * (Math.pow(r, 1 / DECAY) - 1);
    return Math.max(1, Math.round(ivl));
  }

  function initCard(id) {
    return {
      id: id,
      state: 0,       // 0: New, 1: Learning, 2: Review, 3: Relearning
      s: 0,           // Stability (days)
      d: 5.0,         // Difficulty (1..10)
      reps: 0,
      lapses: 0,
      lastReview: 0,  // timestamp ms
      due: 0          // timestamp ms
    };
  }

  /**
   * Grade: 1 = Again, 2 = Hard, 3 = Good, 4 = Easy
   */
  function scheduleCard(prevCard, grade, nowMs, requestRetention) {
    const now = nowMs || Date.now();
    const c = Object.assign({}, prevCard || initCard(""));
    const g = clamp(grade, 1, 4);
    const MINUTE = 60 * 1000;
    const DAY = 24 * 60 * 60 * 1000;

    if (c.state === 0 || c.reps === 0) {
      // Initial FSRS stability & difficulty
      c.s = W[g - 1];
      c.d = clamp(W[4] - Math.exp(W[5] * (g - 1)) + 1, 1, 10);
      c.reps = 1;
      c.lastReview = now;
      if (g === 1) {
        c.state = 1;
        c.lapses += 1;
        c.due = now + 10 * MINUTE;
        c.ivlText = "10 分鐘";
      } else if (g === 2) {
        c.state = 1;
        c.due = now + 12 * 60 * MINUTE;
        c.ivlText = "12 小時";
      } else if (g === 3) {
        c.state = 2;
        const days = nextIntervalDays(c.s, requestRetention);
        c.due = now + days * DAY;
        c.ivlText = days + " 天";
      } else {
        c.state = 2;
        const days = Math.max(4, nextIntervalDays(c.s, requestRetention));
        c.due = now + days * DAY;
        c.ivlText = days + " 天";
      }
      return c;
    }

    const elapsedDays = Math.max(0.05, (now - (c.lastReview || now)) / DAY);
    const r = retrievability(elapsedDays, c.s);

    // Update difficulty with mean reversion
    const nextD = c.d - W[6] * (g - 3);
    c.d = clamp(W[7] * W[3] + (1 - W[7]) * nextD, 1, 10);
    c.reps += 1;
    c.lastReview = now;

    if (g === 1) {
      c.lapses += 1;
      c.state = 3;
      c.s = Math.max(0.2, W[11] * Math.pow(c.d, -W[12]) * (Math.pow(c.s + 1, W[13]) - 1) * Math.exp(W[14] * (1 - r)));
      c.due = now + 10 * MINUTE;
      c.ivlText = "10 分鐘";
    } else {
      const hardPenalty = g === 2 ? W[15] : 1;
      const easyBonus = g === 4 ? W[16] : 1;
      const growth = 1 + Math.exp(W[8]) * (11 - c.d) * Math.pow(c.s, -W[9]) * (Math.exp(W[10] * (1 - r)) - 1) * hardPenalty * easyBonus;
      c.s = clamp(c.s * growth, 0.5, 3650);
      c.state = 2;
      let days = nextIntervalDays(c.s, requestRetention);
      if (g === 2) days = Math.max(1, Math.round(days * 0.8));
      if (g === 4) days = Math.max(days + 1, Math.round(days * 1.25));
      c.due = now + days * DAY;
      c.ivlText = formatDays(days);
    }
    return c;
  }

  function formatDays(days) {
    if (days >= 365) return (days / 365).toFixed(1) + " 年";
    if (days >= 30) return (days / 30).toFixed(1) + " 個月";
    return days + " 天";
  }

  function previewIntervals(card, requestRetention) {
    const now = Date.now();
    return {
      1: scheduleCard(card, 1, now, requestRetention).ivlText,
      2: scheduleCard(card, 2, now, requestRetention).ivlText,
      3: scheduleCard(card, 3, now, requestRetention).ivlText,
      4: scheduleCard(card, 4, now, requestRetention).ivlText
    };
  }

  function isMastered(card) {
    return !!(card && card.state === 2 && card.s >= 7);
  }

  window.AtlasFSRS = {
    initCard,
    scheduleCard,
    previewIntervals,
    retrievability,
    isMastered
  };

  // =========================================================================
  // Hybrid Dual-Source Audio & Gentle Chime SFX Engine
  // Streams official Word Atlas MP3s when online, seamless Web Speech fallback
  // =========================================================================
  const CDN_BASES = [
    "atlas/audio",
    "https://0xlei.tech/words/atlas/audio",
    "https://raw.githubusercontent.com/designfuchen/word-atlas/main/public/atlas/audio"
  ];

  let activeAudio = null;
  let audioCtx = null;
  let sfxEnabled = true;

  function ensureAudioCtx() {
    if (!audioCtx && (window.AudioContext || window.webkitAudioContext)) {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      audioCtx = new Ctx();
    }
    if (audioCtx && audioCtx.state === "suspended") {
      audioCtx.resume().catch(function () {});
    }
    return audioCtx;
  }

  function playChime(kind) {
    if (!sfxEnabled) return;
    const ctx = ensureAudioCtx();
    if (!ctx) return;
    const now = ctx.currentTime;
    const notes = kind === "correct" ? [523.25, 659.25, 783.99]
                : kind === "wrong"   ? [311.13, 261.63]
                : kind === "star"    ? [587.33, 739.99, 880, 1174.66]
                : [440];
    notes.forEach(function (freq, idx) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = kind === "wrong" ? "triangle" : "sine";
      osc.frequency.setValueAtTime(freq, now + idx * 0.065);
      gain.gain.setValueAtTime(0.001, now + idx * 0.065);
      gain.gain.exponentialRampToValueAtTime(0.06, now + idx * 0.065 + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.065 + 0.24);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * 0.065);
      osc.stop(now + idx * 0.065 + 0.26);
    });
  }

  function speakWebSpeech(text, accent) {
    if (!("speechSynthesis" in window)) return;
    try {
      window.speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(text);
      u.lang = accent === "uk" ? "en-GB" : "en-US";
      u.rate = text.indexOf(" ") > 0 ? 0.96 : 0.92;
      const voices = window.speechSynthesis.getVoices() || [];
      const targetLang = accent === "uk" ? "en-GB" : "en-US";
      const preferred = voices.find(function (v) { return v.lang === targetLang && /Natural|Google|Microsoft/i.test(v.name); })
        || voices.find(function (v) { return v.lang === targetLang; })
        || voices.find(function (v) { return /^en/i.test(v.lang); });
      if (preferred) u.voice = preferred;
      window.speechSynthesis.speak(u);
    } catch (_) {}
  }

  function stopAudio() {
    if (activeAudio) {
      try { activeAudio.pause(); } catch (_) {}
      activeAudio = null;
    }
    if ("speechSynthesis" in window) {
      try { window.speechSynthesis.cancel(); } catch (_) {}
    }
  }

  /**
   * kind: 'uk' | 'us' | 'ex' | 'ex2'
   */
  function playEntryAudio(id, fallbackText, kind, mediaBitmask) {
    stopAudio();
    const accent = kind === "uk" ? "uk" : "us";
    const bitNeeded = kind === "uk" ? 2 : kind === "us" ? 4 : kind === "ex" ? 8 : 16;
    if (typeof mediaBitmask === "number" && !(mediaBitmask & bitNeeded)) {
      speakWebSpeech(fallbackText, accent);
      return;
    }
    // Start from remote CDN if running offline/local without local audio dir
    const startIdx = window.location.protocol === "file:" ? 1 : 1;
    function trySource(i) {
      if (i >= CDN_BASES.length) {
        speakWebSpeech(fallbackText, accent);
        return;
      }
      const url = CDN_BASES[i] + "/" + kind + "/" + encodeURIComponent(id) + ".mp3";
      const audio = new Audio();
      activeAudio = audio;
      let settled = false;
      const timer = setTimeout(function () {
        if (!settled) {
          settled = true;
          try { audio.pause(); } catch (_) {}
          trySource(i + 1);
        }
      }, 2200);

      audio.oncanplaythrough = function () {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        audio.play().catch(function () {
          speakWebSpeech(fallbackText, accent);
        });
      };
      audio.onerror = function () {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        trySource(i + 1);
      };
      audio.src = url;
      audio.load();
    }
    if (!navigator.onLine) {
      speakWebSpeech(fallbackText, accent);
    } else {
      trySource(startIdx);
    }
  }

  window.AtlasAudio = {
    playEntryAudio,
    speakWebSpeech,
    stopAudio,
    playChime,
    setSfx: function (v) { sfxEnabled = !!v; },
    getSfx: function () { return sfxEnabled; }
  };
})();
