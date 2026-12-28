/* ==========================================================================
   英語星空 · 國中版 — FSRS-5 Scheduler + Textbook & Timestamp Audio Engine
   Streams textbook audio & sentence-aligned lesson audio from gjenglish.com / GitHub
   with seamless Web Speech API fallback!
   ========================================================================== */
(function () {
  "use strict";

  // FSRS-5 Engine
  const W = [
    0.40255, 1.18385, 3.173, 15.69105, 7.1949, 0.5345, 1.4604, 0.0046,
    1.54575, 0.1192, 1.01925, 1.9395, 0.11, 0.29605, 2.2698, 0.2315,
    2.9898, 0.51655, 0.6621
  ];
  const DECAY = -0.5;
  const FACTOR = 19 / 81;

  function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }

  function initCard(key) {
    return { key: key, state: 0, s: 0, d: 5.0, reps: 0, lapses: 0, lastReview: 0, due: 0 };
  }

  function scheduleCard(prev, grade, nowMs) {
    const now = nowMs || Date.now();
    const c = Object.assign({}, prev || initCard(""));
    const g = clamp(grade, 1, 4);
    const MIN = 60000, DAY = 86400000;

    if (c.state === 0 || c.reps === 0) {
      c.s = W[g - 1];
      c.d = clamp(W[4] - Math.exp(W[5] * (g - 1)) + 1, 1, 10);
      c.reps = 1;
      c.lastReview = now;
      if (g === 1) { c.state = 1; c.lapses++; c.due = now + 10 * MIN; }
      else if (g === 2) { c.state = 1; c.due = now + 12 * 60 * MIN; }
      else {
        c.state = 2;
        const days = Math.max(g === 4 ? 4 : 1, Math.round((c.s / FACTOR) * (Math.pow(0.9, 1 / DECAY) - 1)));
        c.due = now + days * DAY;
      }
      return c;
    }

    const elapsed = Math.max(0.05, (now - (c.lastReview || now)) / DAY);
    const r = Math.pow(1 + FACTOR * (elapsed / Math.max(0.1, c.s)), DECAY);
    c.d = clamp(W[7] * W[3] + (1 - W[7]) * (c.d - W[6] * (g - 3)), 1, 10);
    c.reps++;
    c.lastReview = now;

    if (g === 1) {
      c.lapses++;
      c.state = 3;
      c.s = Math.max(0.2, W[11] * Math.pow(c.d, -W[12]) * (Math.pow(c.s + 1, W[13]) - 1) * Math.exp(W[14] * (1 - r)));
      c.due = now + 10 * MIN;
    } else {
      const growth = 1 + Math.exp(W[8]) * (11 - c.d) * Math.pow(c.s, -W[9]) *
        (Math.exp(W[10] * (1 - r)) - 1) * (g === 2 ? W[15] : 1) * (g === 4 ? W[16] : 1);
      c.s = clamp(c.s * growth, 0.5, 3650);
      c.state = 2;
      const days = Math.max(1, Math.round((c.s / FACTOR) * (Math.pow(0.9, 1 / DECAY) - 1)));
      c.due = now + days * DAY;
    }
    return c;
  }

  function isMastered(c) { return !!(c && c.state === 2 && c.s >= 6); }

  window.JuniorFSRS = { initCard: initCard, scheduleCard: scheduleCard, isMastered: isMastered };

  // =========================================================================
  // Audio Engine: Textbook Word Audio + Sentence-Timestamp Lesson Player + SFX
  // =========================================================================
  const REMOTE_PUBLIC_BASES = [
    "https://gjenglish.com/",
    "https://raw.githubusercontent.com/wenchester8-droid/english-starry-sky/main/public/"
  ];

  let activeAudio = null;
  let segmentEndTimer = null;
  let audioCtx = null;

  function stopAll() {
    clearTimeout(segmentEndTimer);
    if (activeAudio) {
      try { activeAudio.pause(); } catch (_) {}
      activeAudio = null;
    }
    if ("speechSynthesis" in window) {
      try { window.speechSynthesis.cancel(); } catch (_) {}
    }
  }

  function playChime(kind) {
    try {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return;
      if (!audioCtx) audioCtx = new Ctx();
      if (audioCtx.state === "suspended") audioCtx.resume();
      const now = audioCtx.currentTime;
      const notes = kind === "correct" ? [523.25, 659.25, 783.99]
                  : kind === "wrong"   ? [311.13, 261.63]
                  : [587.33, 739.99, 880, 1174.66];
      notes.forEach(function (f, i) {
        const osc = audioCtx.createOscillator();
        const g = audioCtx.createGain();
        osc.type = kind === "wrong" ? "triangle" : "sine";
        osc.frequency.setValueAtTime(f, now + i * 0.065);
        g.gain.setValueAtTime(0.001, now + i * 0.065);
        g.gain.exponentialRampToValueAtTime(0.055, now + i * 0.065 + 0.015);
        g.gain.exponentialRampToValueAtTime(0.0001, now + i * 0.065 + 0.24);
        osc.connect(g);
        g.connect(audioCtx.destination);
        osc.start(now + i * 0.065);
        osc.stop(now + i * 0.065 + 0.25);
      });
    } catch (_) {}
  }

  function speakTTS(text, accent, onEnd) {
    if (!("speechSynthesis" in window)) {
      if (onEnd) setTimeout(onEnd, 600);
      return;
    }
    try {
      window.speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(text);
      u.lang = accent === "uk" ? "en-GB" : "en-US";
      u.rate = 0.92;
      if (onEnd) u.onend = onEnd;
      window.speechSynthesis.speak(u);
    } catch (_) {
      if (onEnd) onEnd();
    }
  }

  function playWordAudio(book, id, fallbackText, kind, mediaBits) {
    stopAll();
    const bit = kind === "uk" ? 2 : kind === "us" ? 4 : kind === "ex" ? 8 : 16;
    let actualKind = kind;
    if (typeof mediaBits === "number" && !(mediaBits & bit)) {
      if (kind === "us" && (mediaBits & 2)) actualKind = "uk";
      else {
        speakTTS(fallbackText, kind === "uk" ? "uk" : "us");
        return;
      }
    }
    const relPath = "atlas/" + (book === "7a" ? "" : book + "/") + "audio/" + actualKind + "/" + encodeURIComponent(id) + ".mp3";
    if (!navigator.onLine) {
      speakTTS(fallbackText, kind === "uk" ? "uk" : "us");
      return;
    }

    function tryBase(idx) {
      if (idx >= REMOTE_PUBLIC_BASES.length) {
        speakTTS(fallbackText, kind === "uk" ? "uk" : "us");
        return;
      }
      const a = new Audio();
      activeAudio = a;
      let done = false;
      const t = setTimeout(function () {
        if (!done) { done = true; try { a.pause(); } catch (_) {} tryBase(idx + 1); }
      }, 2200);
      a.oncanplaythrough = function () {
        if (done) return;
        done = true;
        clearTimeout(t);
        a.play().catch(function () { speakTTS(fallbackText, "us"); });
      };
      a.onerror = function () {
        if (done) return;
        done = true;
        clearTimeout(t);
        tryBase(idx + 1);
      };
      a.src = REMOTE_PUBLIC_BASES[idx] + relPath;
      a.load();
    }
    tryBase(0);
  }

  /**
   * Tap-to-Read Lesson Segment Player (plays exact [startSec, endSec] of textbook MP3,
   * or falls back cleanly to TTS!)
   */
  const cachedLessonAudio = {};
  function playLessonSegment(relAudioPath, startSec, endSec, fallbackText, onDone) {
    stopAll();
    if (!navigator.onLine || !relAudioPath) {
      speakTTS(fallbackText, "us", onDone);
      return;
    }

    function launchWithAudio(audioEl) {
      activeAudio = audioEl;
      try {
        audioEl.currentTime = Math.max(0, startSec - 0.05);
      } catch (_) {}
      const durMs = Math.max(600, (endSec - startSec + 0.18) * 1000);
      audioEl.play().then(function () {
        segmentEndTimer = setTimeout(function () {
          try { audioEl.pause(); } catch (_) {}
          if (onDone) onDone();
        }, durMs);
      }).catch(function () {
        speakTTS(fallbackText, "us", onDone);
      });
    }

    if (cachedLessonAudio[relAudioPath]) {
      launchWithAudio(cachedLessonAudio[relAudioPath]);
      return;
    }

    function tryBase(idx) {
      if (idx >= REMOTE_PUBLIC_BASES.length) {
        speakTTS(fallbackText, "us", onDone);
        return;
      }
      const a = new Audio();
      let settled = false;
      const t = setTimeout(function () {
        if (!settled) { settled = true; tryBase(idx + 1); }
      }, 2800);
      a.onloadedmetadata = function () {
        if (settled) return;
        settled = true;
        clearTimeout(t);
        cachedLessonAudio[relAudioPath] = a;
        launchWithAudio(a);
      };
      a.onerror = function () {
        if (settled) return;
        settled = true;
        clearTimeout(t);
        tryBase(idx + 1);
      };
      a.src = REMOTE_PUBLIC_BASES[idx] + relAudioPath;
      a.load();
    }
    tryBase(0);
  }

  window.JuniorAudio = {
    playWordAudio: playWordAudio,
    playLessonSegment: playLessonSegment,
    speakTTS: speakTTS,
    playChime: playChime,
    stopAll: stopAll
  };
})();
