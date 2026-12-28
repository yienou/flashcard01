/* ==========================================================================
   詞光 · Word Atlas Studio — Main Application Controller
   7,298 IELTS Words · 14,596 Dual-Context Examples · 7,298 WebP Illustrations
   ========================================================================== */
(function () {
  "use strict";

  const STORAGE_KEY = "word_atlas_studio_v1";

  const state = {
    lang: "tw",          // 'tw' | 'sc' | 'en'
    accent: "uk",        // 'uk' | 'us'
    theme: "light",      // 'light' | 'dark'
    activeView: "today", // 'today' | 'atlas' | 'practice' | 'reading' | 'galaxy' | 'profile'

    // Study & FSRS persistent data
    dailyGoal: 20,
    studyTrack: "all",   // 'all' | 'ielts_core' | 'topic:<idx>'
    recallFirst: false,
    cards: {},           // { [id]: FSRSCard }
    starred: {},         // { [id]: true }
    notes: {},           // { [id]: string }
    todayLog: { date: "", count: 0 },
    streak: 1,
    lastStudyDate: "",
    blitzBest: 0,
    placementResult: null,

    // Today deck runtime
    deckQueue: [],
    deckPos: 0,
    cardRevealed: true,

    // Atlas view filters
    searchQuery: "",
    cefrFilter: "ALL",
    topicFilter: -1,
    statusFilter: "all", // 'all' | 'starred' | 'learning' | 'mastered' | 'new'
    viewLayout: "grid",  // 'grid' | 'table'
    atlasPageLimit: 48,
    randomSubset: null,

    // Practice Arena
    practiceMode: "visual", // 'visual' | 'cloze' | 'dictation' | 'blitz'
    practiceCefr: "ALL",
    practiceQuestion: null,
    practiceScore: 0,
    practiceStreak: 0,
    practiceTotal: 0,
    blitzTimer: null,
    blitzSeconds: 60,
    blitzActive: false,

    // Reading view
    activePassageId: "renewable-grid",
    customPassageText: "",
    selectedReadingWordIdx: -1
  };

  // Runtime indexes
  let INDEX = window.WORD_ATLAS_INDEX_TW;
  let wordToIdx = new Map();
  let idToIdx = new Map();
  const pendingChunkPromises = {};
  let galaxyEngine = null;

  function todayStr() {
    const d = new Date();
    return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
  }

  const RAW_GH_BASE = "https://raw.githubusercontent.com/yienou/flashcard01/main/ielts_word_atlas/atlas/";
  const UPSTREAM_CDN_BASE = "https://0xlei.tech/words/atlas/";

  // Global image fallback handler if GitHub Pages CDN cached a transient 404 during multi-batch deploy
  window.__atlasImgFallback = function (imgEl, kind, encodedId) {
    const step = parseInt(imgEl.getAttribute("data-fb") || "0", 10);
    if (step === 0) {
      imgEl.setAttribute("data-fb", "1");
      imgEl.src = RAW_GH_BASE + kind + "/" + encodedId + ".webp";
    } else if (step === 1) {
      imgEl.setAttribute("data-fb", "2");
      imgEl.src = UPSTREAM_CDN_BASE + kind + "/" + encodedId + ".webp";
    }
  };

  function atlasImgTag(id, kind, altText, extraAttrs) {
    const enc = encodeURIComponent(id);
    return '<img src="atlas/' + kind + '/' + enc + '.webp" alt="' + esc(altText) + '" ' +
      (extraAttrs || "") +
      ' onerror="window.__atlasImgFallback&&window.__atlasImgFallback(this,\'' + kind + '\',\'' + enc.replace(/'/g, "\\'") + '\')">';
  }

  function esc(str) {
    return String(str == null ? "" : str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function showToast(msg) {
    const el = document.getElementById("toastMsg");
    if (!el) return;
    el.textContent = msg;
    el.classList.add("show");
    clearTimeout(showToast._t);
    showToast._t = setTimeout(function () {
      el.classList.remove("show");
    }, 2400);
  }

  // ---------- Persistence ----------
  function loadStorage() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const saved = JSON.parse(raw);
        ["lang", "accent", "theme", "dailyGoal", "studyTrack", "recallFirst",
         "cards", "starred", "notes", "todayLog", "streak", "lastStudyDate",
         "blitzBest", "placementResult"].forEach(function (k) {
          if (saved[k] !== undefined) state[k] = saved[k];
        });
      }
    } catch (_) {}

    const td = todayStr();
    if (!state.todayLog || state.todayLog.date !== td) {
      state.todayLog = { date: td, count: 0 };
    }
  }

  function saveStorage() {
    try {
      const payload = {
        lang: state.lang,
        accent: state.accent,
        theme: state.theme,
        dailyGoal: state.dailyGoal,
        studyTrack: state.studyTrack,
        recallFirst: state.recallFirst,
        cards: state.cards,
        starred: state.starred,
        notes: state.notes,
        todayLog: state.todayLog,
        streak: state.streak,
        lastStudyDate: state.lastStudyDate,
        blitzBest: state.blitzBest,
        placementResult: state.placementResult
      };
      localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
    } catch (_) {}
  }

  // ---------- Index & Dynamic Chunk Loader (Works on file:/// AND http://) ----------
  function rebuildLookupMaps() {
    INDEX = (state.lang === "sc" && window.WORD_ATLAS_INDEX_SC)
      ? window.WORD_ATLAS_INDEX_SC
      : window.WORD_ATLAS_INDEX_TW;

    wordToIdx = new Map();
    idToIdx = new Map();
    const words = INDEX.words;
    for (let i = 0; i < words.length; i++) {
      const id = words[i][0];
      const w = words[i][1].toLowerCase();
      idToIdx.set(id, i);
      if (!wordToIdx.has(w)) wordToIdx.set(w, i);
    }
  }

  function ensureScIndexLoaded() {
    if (window.WORD_ATLAS_INDEX_SC) return Promise.resolve();
    return new Promise(function (resolve, reject) {
      const s = document.createElement("script");
      s.src = "atlas/index-sc.js";
      s.onload = resolve;
      s.onerror = reject;
      document.head.appendChild(s);
    });
  }

  function loadChunk(chunkNum) {
    const isSc = state.lang === "sc";
    const bucket = isSc ? (window.WORD_ATLAS_CHUNKS_SC || {}) : (window.WORD_ATLAS_CHUNKS_TW || {});
    if (bucket[chunkNum]) return Promise.resolve(bucket[chunkNum]);

    const key = (isSc ? "sc_" : "tw_") + chunkNum;
    if (pendingChunkPromises[key]) return pendingChunkPromises[key];

    const folder = isSc ? "atlas/entries-sc/" : "atlas/entries-tw/";
    pendingChunkPromises[key] = new Promise(function (resolve, reject) {
      const s = document.createElement("script");
      s.src = folder + chunkNum + ".js";
      s.onload = function () {
        const b = isSc ? window.WORD_ATLAS_CHUNKS_SC : window.WORD_ATLAS_CHUNKS_TW;
        resolve(b && b[chunkNum] ? b[chunkNum] : []);
      };
      s.onerror = function (err) {
        delete pendingChunkPromises[key];
        reject(err);
      };
      document.head.appendChild(s);
    });
    return pendingChunkPromises[key];
  }

  async function getFullEntryByIdx(idx) {
    if (idx < 0 || idx >= INDEX.words.length) return null;
    const chunkSize = INDEX.chunk || 100;
    const chunkNum = Math.floor(idx / chunkSize);
    const offset = idx % chunkSize;
    const arr = await loadChunk(chunkNum);
    return arr[offset] || null;
  }

  function getCardStatusCode(id) {
    const c = state.cards[id];
    if (c && window.AtlasFSRS.isMastered(c)) return 2;
    if (c && c.reps > 0) return 1;
    if (state.starred[id]) return 3;
    return 0;
  }

  function highlightTargetWord(sentence, headword) {
    const safe = esc(sentence);
    if (!headword) return safe;
    const stem = headword.replace(/[^a-zA-Z-]/g, "");
    if (stem.length < 2) return safe;
    const base = stem.length >= 5 ? stem.slice(0, -1) : stem;
    try {
      const re = new RegExp("\\b(" + base + "[a-zA-Z]{0,5})\\b", "gi");
      return safe.replace(re, '<mark class="hl-word">$1</mark>');
    } catch (_) {
      return safe;
    }
  }

  function blankTargetWord(sentence, headword) {
    const stem = headword.replace(/[^a-zA-Z-]/g, "");
    const base = stem.length >= 5 ? stem.slice(0, -1) : stem;
    try {
      const re = new RegExp("\\b(" + base + "[a-zA-Z]{0,5})\\b", "gi");
      if (re.test(sentence)) {
        return sentence.replace(re, "________");
      }
    } catch (_) {}
    return sentence;
  }

  // ---------- Global Metrics ----------
  function computeMetrics() {
    let learned = 0;
    let mastered = 0;
    let dueNow = 0;
    const now = Date.now();
    const ids = Object.keys(state.cards);
    for (let i = 0; i < ids.length; i++) {
      const c = state.cards[ids[i]];
      if (c && c.reps > 0) {
        learned++;
        if (window.AtlasFSRS.isMastered(c)) mastered++;
        if (c.due <= now) dueNow++;
      }
    }
    const starredCount = Object.keys(state.starred).filter(function (k) { return state.starred[k]; }).length;
    return { learned: learned, mastered: mastered, dueNow: dueNow, starred: starredCount };
  }

  function updateHeaderBadges() {
    const m = computeMetrics();
    const badgeToday = document.getElementById("navDueBadge");
    if (badgeToday) {
      const rem = Math.max(0, state.dailyGoal - state.todayLog.count) + m.dueNow;
      badgeToday.textContent = rem > 99 ? "99+" : String(rem);
    }
    const galaxyStatEl = document.getElementById("galaxyLitStat");
    if (galaxyStatEl) {
      galaxyStatEl.textContent = "已點亮 " + m.learned + " / 7,298 顆星（精通 " + m.mastered + "）";
    }
  }

  // =========================================================================
  // VIEW 1: 今日詞光 & FSRS 記憶卡 (Today & FSRS Deck)
  // =========================================================================
  function buildTodayQueue() {
    const now = Date.now();
    const words = INDEX.words;
    const dueList = [];
    const newList = [];

    for (let i = 0; i < words.length; i++) {
      const row = words[i];
      const id = row[0];
      const cefrIdx = row[4];
      const topicIdx = row[5];

      // Filter by track
      if (state.studyTrack === "ielts_core" && cefrIdx < 3) continue; // B2, C1, C2
      if (state.studyTrack.indexOf("topic:") === 0) {
        const wantTopic = parseInt(state.studyTrack.split(":")[1], 10);
        if (topicIdx !== wantTopic) continue;
      }

      const c = state.cards[id];
      if (c && c.reps > 0) {
        if (c.due <= now) dueList.push(i);
      } else if (newList.length < state.dailyGoal * 2) {
        newList.push(i);
      }
    }

    // Prioritize starred unlearned words first, then due reviews, then new words
    const starredNew = newList.filter(function (idx) { return state.starred[words[idx][0]]; });
    const regularNew = newList.filter(function (idx) { return !state.starred[words[idx][0]]; });
    const quotaRemaining = Math.max(5, state.dailyGoal - state.todayLog.count);
    const combined = dueList.concat(starredNew, regularNew.slice(0, quotaRemaining));
    state.deckQueue = combined.length > 0 ? combined : [0, 1, 2, 3, 4, 5, 6, 7, 8, 9];
    state.deckPos = 0;
    state.cardRevealed = !state.recallFirst;
  }

  async function renderTodayView() {
    const m = computeMetrics();
    document.getElementById("statTodayDone").textContent = state.todayLog.count + " / " + state.dailyGoal;
    document.getElementById("statDueCount").textContent = String(m.dueNow);
    document.getElementById("statLearnedTotal").textContent = String(m.learned);
    document.getElementById("statMasteredTotal").textContent = String(m.mastered);
    document.getElementById("statStarredTotal").textContent = String(m.starred);
    document.getElementById("statStreakDays").textContent = state.streak + " 天";

    const pct = Math.min(100, Math.round((state.todayLog.count / Math.max(1, state.dailyGoal)) * 100));
    document.getElementById("todayGoalBar").style.width = pct + "%";

    // Populate track selector options if empty
    const trackSel = document.getElementById("studyTrackSelect");
    if (trackSel && trackSel.options.length <= 2) {
      INDEX.topics.forEach(function (t, tIdx) {
        const opt = document.createElement("option");
        opt.value = "topic:" + tIdx;
        opt.textContent = "主題專攻：" + t[1] + " (" + t[0] + ")";
        trackSel.appendChild(opt);
      });
    }
    if (trackSel) trackSel.value = state.studyTrack;
    document.getElementById("dailyGoalSelect").value = String(state.dailyGoal);
    document.getElementById("recallFirstToggle").checked = !!state.recallFirst;

    if (!state.deckQueue.length) buildTodayQueue();
    await renderActiveFlashcard();
    updateHeaderBadges();
  }

  async function renderActiveFlashcard() {
    const stage = document.getElementById("flashcardContainer");
    const fsrsBar = document.getElementById("fsrsActionRow");
    if (!stage) return;

    if (state.deckPos >= state.deckQueue.length) {
      stage.innerHTML =
        '<div style="padding:56px 28px;text-align:center;grid-column:1/-1;">' +
          '<div style="font-size:46px;margin-bottom:10px;">🌟</div>' +
          '<h2 style="font-family:var(--serif);font-size:26px;">今日詞光佇列已完成！</h2>' +
          '<p style="color:var(--ink-2);margin:10px auto 22px;max-width:460px;">您已完成本輪複習與新詞探索。您可以再加練一組新詞，或前往「實戰演練」與「詞光星圖」驗收成果。</p>' +
          '<div style="display:flex;justify-content:center;gap:12px;flex-wrap:wrap;">' +
            '<button class="btn btn-primary" id="btnMoreCards">➕ 再載入 15 個新詞</button>' +
            '<button class="btn btn-secondary" onclick="WordAtlasApp.switchView(\'practice\')">✍️ 前往實戰演練</button>' +
            '<button class="btn btn-secondary" onclick="WordAtlasApp.switchView(\'galaxy\')">🌌 查看詞光星圖</button>' +
          '</div>' +
        '</div>';
      fsrsBar.style.display = "none";
      const btnMore = document.getElementById("btnMoreCards");
      if (btnMore) {
        btnMore.onclick = function () {
          state.dailyGoal += 15;
          buildTodayQueue();
          renderTodayView();
        };
      }
      return;
    }

    const wordIdx = state.deckQueue[state.deckPos];
    const row = INDEX.words[wordIdx];
    const entry = await getFullEntryByIdx(wordIdx);
    if (!entry) return;

    const id = entry.id;
    const cefr = entry.cefr;
    const topicIdx = row[5];
    const topicName = (INDEX.topics[topicIdx] && INDEX.topics[topicIdx][1]) || entry.topic;
    const topicColor = window.AtlasGalaxy.TOPIC_COLORS[topicIdx % 19];
    const isStar = !!state.starred[id];
    const mediaBits = row[6];

    document.getElementById("deckProgressLabel").textContent =
      "本輪進度 " + (state.deckPos + 1) + " / " + state.deckQueue.length +
      (state.cards[id] && state.cards[id].reps > 0 ? " · 複習詞" : " · 新詞點亮");

    const starBtn = document.getElementById("btnStarCurrent");
    if (starBtn) {
      starBtn.innerHTML = isStar ? "⭐ 已收藏" : "☆ 收藏詞卡";
      starBtn.onclick = function () {
        toggleStar(id);
        renderActiveFlashcard();
      };
    }

    if (!state.cardRevealed) {
      const maskedEx = entry.ex && entry.ex[0] ? blankTargetWord(entry.ex[0].en, entry.w) : "";
      stage.innerHTML =
        '<div class="illust-frame">' +
          atlasImgTag(id, "img", entry.w, "") +
        '</div>' +
        '<div>' +
          '<div style="display:flex;gap:8px;align-items:center;margin-bottom:10px;">' +
            '<span class="cefr-badge cefr-' + esc(cefr) + '">' + esc(cefr) + '</span>' +
            '<span class="topic-tag"><span class="topic-dot" style="background:' + topicColor + '"></span>' + esc(topicName) + '</span>' +
          '</div>' +
          '<div class="senses-box">' +
            entry.senses.map(function (s) {
              return '<div class="sense-item"><span class="sense-pos">' + esc(s.pos) + '</span>' +
                (state.lang === "en" ? '<span class="sense-zh">' + esc(s.en) + '</span>' : '<span class="sense-zh">' + esc(s.zh) + '</span><div class="sense-en">' + esc(s.en) + '</div>') +
                '</div>';
            }).join("") +
          '</div>' +
          (maskedEx ? '<div class="ex-card" style="margin-top:14px;"><div class="ex-head">語境線索 Context Clue</div><div class="ex-en">' + esc(maskedEx) + '</div></div>' : '') +
          '<div class="recall-mask">' +
            '<p style="color:var(--ink-2);margin-bottom:12px;">看插畫與釋義，在腦中回想這個單字與發音（快捷鍵 <code>Space</code> 翻開）</p>' +
            '<button class="btn btn-primary" id="btnRevealCard">👁 顯示單字與例句答案</button>' +
          '</div>' +
        '</div>';
      fsrsBar.style.display = "none";
      document.getElementById("btnRevealCard").onclick = function () {
        state.cardRevealed = true;
        renderActiveFlashcard();
        window.AtlasAudio.playEntryAudio(id, entry.w, state.accent, mediaBits);
      };
      return;
    }

    stage.innerHTML = buildEntryDetailInnerHTML(entry, row, false);
    bindEntryDetailEvents(stage, entry, row);

    // Update FSRS intervals
    fsrsBar.style.display = "grid";
    const cardObj = state.cards[id] || window.AtlasFSRS.initCard(id);
    const ivls = window.AtlasFSRS.previewIntervals(cardObj, 0.9);
    [1, 2, 3, 4].forEach(function (g) {
      const el = document.getElementById("fsrsIvl" + g);
      if (el) el.textContent = ivls[g];
    });
  }

  function buildEntryDetailInnerHTML(entry, row, includeModalActions) {
    const id = entry.id;
    const cefr = entry.cefr;
    const topicIdx = row[5];
    const topicName = (INDEX.topics[topicIdx] && INDEX.topics[topicIdx][1]) || entry.topic;
    const topicColor = window.AtlasGalaxy.TOPIC_COLORS[topicIdx % 19];
    const noteVal = state.notes[id] || "";

    const sensesHtml = (entry.senses || []).map(function (s) {
      return '<div class="sense-item">' +
        '<div><span class="sense-pos">' + esc(s.pos) + '</span>' +
        (state.lang === "en"
          ? '<span class="sense-zh">' + esc(s.en) + '</span></div>'
          : '<span class="sense-zh">' + esc(s.zh) + '</span></div><div class="sense-en">' + esc(s.en) + '</div>') +
      '</div>';
    }).join("");

    const exHtml = (entry.ex || []).map(function (exItem, idx) {
      const isIelts = idx === 1;
      const audioKind = idx === 0 ? "ex" : "ex2";
      return '<div class="ex-card ' + (isIelts ? "ielts" : "") + '">' +
        '<div class="ex-head">' +
          '<span>' + (isIelts ? "🎓 雅思學術語境 IELTS Context" : "💬 日常實用短句 Daily Context") + '</span>' +
          '<button class="audio-pill btn-play-ex" data-kind="' + audioKind + '" data-idx="' + idx + '" style="padding:2px 9px;font-size:11.5px;">🔊 朗讀例句</button>' +
        '</div>' +
        '<div class="ex-en">' + highlightTargetWord(exItem.en, entry.w) + '</div>' +
        (state.lang === "en" ? "" : '<div class="ex-zh">' + esc(exItem.zh) + '</div>') +
      '</div>';
    }).join("");

    const colHtml = (entry.col && entry.col.length)
      ? '<div><span class="filter-label">高頻搭配 Collocations：</span><div class="chip-list" style="margin-top:4px;">' +
        entry.col.map(function (c) {
          const text = state.lang === "en" ? c.split("｜")[0] : c.replace("｜", " · ");
          return '<span class="meta-chip">' + esc(text) + '</span>';
        }).join("") + '</div></div>'
      : "";

    const relatedTokens = [];
    (entry.fam || []).forEach(function (f) { relatedTokens.push({ label: "詞族 " + f, raw: f.split(" ")[0] }); });
    (entry.syn || []).forEach(function (s) { relatedTokens.push({ label: "同義 " + s, raw: s }); });
    (entry.ant || []).forEach(function (a) { relatedTokens.push({ label: "反義 " + a, raw: a }); });

    const relHtml = relatedTokens.length
      ? '<div><span class="filter-label">詞族與同反義 Word Network：</span><div class="chip-list" style="margin-top:4px;">' +
        relatedTokens.map(function (t) {
          const targetIdx = wordToIdx.get(t.raw.toLowerCase());
          const clickable = targetIdx !== undefined ? ' clickable" data-jump-idx="' + targetIdx : '';
          return '<span class="meta-chip' + clickable + '">' + esc(t.label) + (targetIdx !== undefined ? " ↗" : "") + '</span>';
        }).join("") + '</div></div>'
      : "";

    const tipHtml = (entry.tip && state.lang !== "en")
      ? '<div class="tip-callout"><span>💡</span><div><strong>易混淆與用法辨析：</strong>' + esc(entry.tip) + '</div></div>'
      : "";

    const modalControls = includeModalActions
      ? '<div style="margin-top:16px;padding-top:14px;border-top:1px solid var(--line);display:flex;flex-direction:column;gap:10px;">' +
          '<div style="display:flex;gap:8px;flex-wrap:wrap;">' +
            '<button class="btn btn-secondary btn-modal-star">' + (state.starred[id] ? "⭐ 已在收藏本" : "☆ 加入收藏本") + '</button>' +
            '<button class="btn btn-secondary btn-modal-learn">🌱 加入今日學習</button>' +
            '<button class="btn btn-primary btn-modal-master">✨ 標記為已掌握</button>' +
          '</div>' +
          '<div style="display:flex;gap:8px;align-items:center;">' +
            '<input type="text" class="search-input input-personal-note" style="padding:8px 12px;font-size:13px;" placeholder="撰寫個人記憶筆記或聯想（自動儲存於本機）…" value="' + esc(noteVal) + '">' +
          '</div>' +
        '</div>'
      : "";

    return (
      '<div class="illust-frame">' +
        atlasImgTag(id, "img", entry.w, 'loading="eager"') +
      '</div>' +
      '<div>' +
        '<div style="display:flex;align-items:center;gap:8px;margin-bottom:6px;flex-wrap:wrap;">' +
          '<span class="cefr-badge cefr-' + esc(cefr) + '">' + esc(cefr) + '</span>' +
          '<span class="topic-tag"><span class="topic-dot" style="background:' + topicColor + '"></span>' + esc(topicName) + '</span>' +
          '<span style="font-size:12px;color:var(--ink-3);font-family:var(--mono);">#' + (idToIdx.get(id) + 1) + '</span>' +
        '</div>' +
        '<div class="word-head-row">' +
          '<h2 class="word-display">' + esc(entry.w) + '</h2>' +
        '</div>' +
        '<div class="phonetic-row">' +
          '<button class="audio-pill btn-play-uk" title="播放英式發音">🇬🇧 英 ' + esc(entry.uk || "") + ' 🔊</button>' +
          '<button class="audio-pill btn-play-us" title="播放美式發音">🇺🇸 美 ' + esc(entry.us || "") + ' 🔊</button>' +
        '</div>' +
        '<div class="senses-box">' + sensesHtml + '</div>' +
        '<div class="examples-box">' + exHtml + '</div>' +
        '<div class="meta-chips-section">' + colHtml + relHtml + '</div>' +
        tipHtml +
        modalControls +
      '</div>'
    );
  }

  function bindEntryDetailEvents(container, entry, row) {
    const id = entry.id;
    const mediaBits = row[6];
    const ukBtn = container.querySelector(".btn-play-uk");
    const usBtn = container.querySelector(".btn-play-us");
    if (ukBtn) ukBtn.onclick = function () { window.AtlasAudio.playEntryAudio(id, entry.w, "uk", mediaBits); };
    if (usBtn) usBtn.onclick = function () { window.AtlasAudio.playEntryAudio(id, entry.w, "us", mediaBits); };

    container.querySelectorAll(".btn-play-ex").forEach(function (btn) {
      btn.onclick = function () {
        const idx = parseInt(btn.getAttribute("data-idx"), 10) || 0;
        const kind = btn.getAttribute("data-kind") || "ex";
        const text = entry.ex && entry.ex[idx] ? entry.ex[idx].en : entry.w;
        window.AtlasAudio.playEntryAudio(id, text, kind, mediaBits);
      };
    });

    container.querySelectorAll("[data-jump-idx]").forEach(function (chip) {
      chip.onclick = function () {
        const targetIdx = parseInt(chip.getAttribute("data-jump-idx"), 10);
        openWordModal(targetIdx);
      };
    });

    const starBtn = container.querySelector(".btn-modal-star");
    if (starBtn) {
      starBtn.onclick = function () {
        toggleStar(id);
        starBtn.textContent = state.starred[id] ? "⭐ 已在收藏本" : "☆ 加入收藏本";
        if (state.activeView === "atlas") renderAtlasGrid();
      };
    }

    const learnBtn = container.querySelector(".btn-modal-learn");
    if (learnBtn) {
      learnBtn.onclick = function () {
        state.cards[id] = window.AtlasFSRS.scheduleCard(state.cards[id] || window.AtlasFSRS.initCard(id), 2, Date.now(), 0.9);
        saveStorage();
        updateHeaderBadges();
        showToast("🌱 已加入 FSRS 學習排程：" + entry.w);
        if (state.activeView === "atlas") renderAtlasGrid();
      };
    }

    const masterBtn = container.querySelector(".btn-modal-master");
    if (masterBtn) {
      masterBtn.onclick = function () {
        const c = window.AtlasFSRS.scheduleCard(state.cards[id] || window.AtlasFSRS.initCard(id), 4, Date.now(), 0.9);
        c.state = 2;
        c.s = Math.max(21, c.s);
        state.cards[id] = c;
        saveStorage();
        window.AtlasAudio.playChime("star");
        updateHeaderBadges();
        showToast("✨ 已點亮掌握：" + entry.w);
        if (state.activeView === "atlas") renderAtlasGrid();
      };
    }

    const noteInput = container.querySelector(".input-personal-note");
    if (noteInput) {
      noteInput.onchange = function () {
        state.notes[id] = noteInput.value.trim();
        saveStorage();
        showToast("📝 已儲存個人筆記");
      };
    }
  }

  function rateCurrentFlashcard(grade) {
    if (state.deckPos >= state.deckQueue.length) return;
    const wordIdx = state.deckQueue[state.deckPos];
    const row = INDEX.words[wordIdx];
    const id = row[0];
    const prev = state.cards[id] || window.AtlasFSRS.initCard(id);
    const updated = window.AtlasFSRS.scheduleCard(prev, grade, Date.now(), 0.9);
    state.cards[id] = updated;

    const td = todayStr();
    if (state.lastStudyDate && state.lastStudyDate !== td) {
      const diff = (new Date(td) - new Date(state.lastStudyDate)) / (86400 * 1000);
      state.streak = diff === 1 ? state.streak + 1 : 1;
    }
    state.lastStudyDate = td;
    state.todayLog.date = td;
    state.todayLog.count += 1;

    if (grade === 1) {
      // Re-queue forgotten card at end of current session
      state.deckQueue.push(wordIdx);
      window.AtlasAudio.playChime("wrong");
    } else {
      window.AtlasAudio.playChime(grade === 4 ? "star" : "correct");
    }

    state.deckPos += 1;
    state.cardRevealed = !state.recallFirst;
    saveStorage();
    renderTodayView();
  }

  function toggleStar(id) {
    if (state.starred[id]) delete state.starred[id];
    else state.starred[id] = true;
    saveStorage();
    updateHeaderBadges();
  }

  // =========================================================================
  // VIEW 2: 7,298 插畫單字圖鑑 (Illustrated Atlas Browser)
  // =========================================================================
  function initAtlasFiltersUI() {
    const cefrBar = document.getElementById("atlasCefrPills");
    const cefrCounts = [0, 0, 0, 0, 0, 0];
    const topicCounts = new Array(INDEX.topics.length).fill(0);
    INDEX.words.forEach(function (r) {
      cefrCounts[r[4]]++;
      topicCounts[r[5]]++;
    });

    let cefrHtml = '<span class="filter-label">CEFR 難度：</span>' +
      '<button class="f-pill ' + (state.cefrFilter === "ALL" ? "active" : "") + '" data-cefr="ALL">全部 7,298</button>';
    INDEX.cefr.forEach(function (lvl, idx) {
      cefrHtml += '<button class="f-pill ' + (state.cefrFilter === lvl ? "active" : "") + '" data-cefr="' + lvl + '">' +
        lvl + ' <span style="opacity:0.7;font-size:11px;">' + cefrCounts[idx] + '</span></button>';
    });
    cefrBar.innerHTML = cefrHtml;
    cefrBar.querySelectorAll("[data-cefr]").forEach(function (btn) {
      btn.onclick = function () {
        state.cefrFilter = btn.getAttribute("data-cefr");
        state.randomSubset = null;
        state.atlasPageLimit = 48;
        initAtlasFiltersUI();
        renderAtlasGrid();
      };
    });

    const topicBar = document.getElementById("atlasTopicPills");
    let topicHtml = '<span class="filter-label">19 大話題：</span>' +
      '<button class="f-pill ' + (state.topicFilter === -1 ? "active" : "") + '" data-topic="-1">全部話題</button>';
    INDEX.topics.forEach(function (t, idx) {
      const col = window.AtlasGalaxy.TOPIC_COLORS[idx % 19];
      topicHtml += '<button class="f-pill ' + (state.topicFilter === idx ? "active" : "") + '" data-topic="' + idx + '">' +
        '<span class="topic-dot" style="background:' + col + '"></span>' + esc(t[1]) +
        ' <span style="opacity:0.68;font-size:11px;">' + topicCounts[idx] + '</span></button>';
    });
    topicBar.innerHTML = topicHtml;
    topicBar.querySelectorAll("[data-topic]").forEach(function (btn) {
      btn.onclick = function () {
        state.topicFilter = parseInt(btn.getAttribute("data-topic"), 10);
        state.randomSubset = null;
        state.atlasPageLimit = 48;
        initAtlasFiltersUI();
        renderAtlasGrid();
      };
    });

    document.querySelectorAll("[data-status-filter]").forEach(function (btn) {
      btn.classList.toggle("active", btn.getAttribute("data-status-filter") === state.statusFilter);
      btn.onclick = function () {
        state.statusFilter = btn.getAttribute("data-status-filter");
        state.randomSubset = null;
        state.atlasPageLimit = 48;
        initAtlasFiltersUI();
        renderAtlasGrid();
      };
    });
  }

  function getFilteredAtlasIndices() {
    if (state.randomSubset) return state.randomSubset;
    const q = state.searchQuery.trim().toLowerCase();
    const wantCefrIdx = state.cefrFilter === "ALL" ? -1 : INDEX.cefr.indexOf(state.cefrFilter);
    const wantTopic = state.topicFilter;
    const sf = state.statusFilter;
    const words = INDEX.words;
    const matches = [];

    for (let i = 0; i < words.length; i++) {
      const r = words[i];
      if (wantCefrIdx >= 0 && r[4] !== wantCefrIdx) continue;
      if (wantTopic >= 0 && r[5] !== wantTopic) continue;

      if (sf !== "all") {
        const id = r[0];
        const code = getCardStatusCode(id);
        if (sf === "starred" && !state.starred[id]) continue;
        if (sf === "mastered" && code !== 2) continue;
        if (sf === "learning" && code !== 1) continue;
        if (sf === "new" && code !== 0) continue;
      }

      if (q) {
        const hitWord = r[1].toLowerCase().indexOf(q) !== -1;
        const hitZh = r[2].toLowerCase().indexOf(q) !== -1;
        const hitMore = r[7] && r[7].toLowerCase().indexOf(q) !== -1;
        if (!hitWord && !hitZh && !hitMore) continue;
      }
      matches.push(i);
    }

    // Put exact/prefix matches first when searching
    if (q) {
      matches.sort(function (a, b) {
        const wa = words[a][1].toLowerCase();
        const wb = words[b][1].toLowerCase();
        const exactA = wa === q ? 0 : (wa.indexOf(q) === 0 ? 1 : 2);
        const exactB = wb === q ? 0 : (wb.indexOf(q) === 0 ? 1 : 2);
        return exactA - exactB || a - b;
      });
    }
    return matches;
  }

  function renderAtlasGrid() {
    const indices = getFilteredAtlasIndices();
    const countEl = document.getElementById("atlasMatchCount");
    if (countEl) {
      countEl.textContent = state.randomSubset
        ? "隨機漫遊精選 24 詞"
        : "符合條件共 " + indices.length.toLocaleString() + " 詞";
    }

    const slice = indices.slice(0, state.atlasPageLimit);
    const container = document.getElementById("atlasResultsWrap");
    const moreBtn = document.getElementById("btnAtlasLoadMore");
    if (!container) return;

    if (!slice.length) {
      container.innerHTML = '<div class="surface-card" style="text-align:center;padding:48px;">找不到符合條件的單字，請放寬篩選條件或清除搜尋關鍵字。</div>';
      if (moreBtn) moreBtn.style.display = "none";
      return;
    }

    if (state.viewLayout === "table") {
      let rowsHtml = slice.map(function (idx) {
        const r = INDEX.words[idx];
        const cefr = INDEX.cefr[r[4]];
        const topic = INDEX.topics[r[5]][1];
        const st = getCardStatusCode(r[0]);
        const stLabel = st === 2 ? "✨ 已掌握" : st === 1 ? "🌱 學習中" : state.starred[r[0]] ? "⭐ 收藏" : "—";
        return '<tr data-open-idx="' + idx + '">' +
          '<td style="font-family:var(--serif);font-weight:700;font-size:16px;">' + esc(r[1]) + '</td>' +
          '<td style="font-family:var(--mono);font-size:12px;color:var(--ink-3);">' + esc(r[3]) + '</td>' +
          '<td><span class="cefr-badge cefr-' + cefr + '">' + cefr + '</span></td>' +
          '<td>' + esc(topic) + '</td>' +
          '<td>' + esc(r[2]) + (r[7] ? ' <span style="color:var(--ink-3);font-size:12px;">/ ' + esc(r[7]) + '</span>' : '') + '</td>' +
          '<td>' + stLabel + '</td>' +
        '</tr>';
      }).join("");
      container.innerHTML =
        '<div class="atlas-table-wrap"><table class="atlas-table">' +
        '<thead><tr><th>單字 Word</th><th>音標 IPA</th><th>CEFR</th><th>話題</th><th>核心釋義</th><th>狀態</th></tr></thead>' +
        '<tbody>' + rowsHtml + '</tbody></table></div>';
    } else {
      let cardsHtml = slice.map(function (idx) {
        const r = INDEX.words[idx];
        const id = r[0];
        const cefr = INDEX.cefr[r[4]];
        const tIdx = r[5];
        const topic = INDEX.topics[tIdx][1];
        const col = window.AtlasGalaxy.TOPIC_COLORS[tIdx % 19];
        const st = getCardStatusCode(id);
        const badgeRight = st === 2 ? '<span class="wc-status-dot">✨ 已掌握</span>'
                         : st === 1 ? '<span class="wc-status-dot">🌱 學習中</span>'
                         : state.starred[id] ? '<span class="wc-status-dot">⭐ 收藏</span>' : '';
        return (
          '<article class="word-card" data-open-idx="' + idx + '">' +
            '<div class="wc-thumb">' +
              atlasImgTag(id, "thumb", r[1], 'loading="lazy"') +
              '<div class="wc-badges"><span class="cefr-badge cefr-' + cefr + '">' + cefr + '</span>' + badgeRight + '</div>' +
            '</div>' +
            '<div class="wc-body">' +
              '<div class="wc-head"><span class="wc-word">' + esc(r[1]) + '</span><span class="wc-ipa">' + esc(r[3]) + '</span></div>' +
              '<div class="wc-zh">' + esc(r[2]) + '</div>' +
              '<div class="wc-foot">' +
                '<span><span class="topic-dot" style="background:' + col + ';margin-right:5px;"></span>' + esc(topic) + '</span>' +
                '<button class="btn-quick-audio" data-quick-idx="' + idx + '" title="發音" style="font-size:14px;">🔊</button>' +
              '</div>' +
            '</div>' +
          '</article>'
        );
      }).join("");
      container.innerHTML = '<div class="atlas-grid">' + cardsHtml + '</div>';
    }

    container.querySelectorAll("[data-open-idx]").forEach(function (el) {
      el.onclick = function (e) {
        if (e.target && e.target.closest(".btn-quick-audio")) return;
        openWordModal(parseInt(el.getAttribute("data-open-idx"), 10));
      };
    });

    container.querySelectorAll("[data-quick-idx]").forEach(function (btn) {
      btn.onclick = function (e) {
        e.stopPropagation();
        const idx = parseInt(btn.getAttribute("data-quick-idx"), 10);
        const r = INDEX.words[idx];
        window.AtlasAudio.playEntryAudio(r[0], r[1], state.accent, r[6]);
      };
    });

    if (moreBtn) {
      if (indices.length > state.atlasPageLimit) {
        moreBtn.style.display = "inline-flex";
        moreBtn.textContent = "載入更多詞卡（尚有 " + (indices.length - state.atlasPageLimit).toLocaleString() + " 詞）";
      } else {
        moreBtn.style.display = "none";
      }
    }
  }

  // ---------- Word Inspector Modal ----------
  async function openWordModal(idx) {
    const entry = await getFullEntryByIdx(idx);
    if (!entry) return;
    const row = INDEX.words[idx];
    const modal = document.getElementById("wordModalBackdrop");
    const body = document.getElementById("wordModalContent");
    body.innerHTML = '<div class="flashcard-body">' + buildEntryDetailInnerHTML(entry, row, true) + '</div>';
    bindEntryDetailEvents(body, entry, row);
    modal.classList.add("open");
    window.AtlasAudio.playEntryAudio(entry.id, entry.w, state.accent, row[6]);
  }

  function closeWordModal() {
    document.getElementById("wordModalBackdrop").classList.remove("open");
  }

  // =========================================================================
  // VIEW 3: 4-in-1 實戰演練場 (Practice Arena — 14,596 Examples Driven)
  // =========================================================================
  function getPracticePool() {
    const wantCefr = state.practiceCefr === "ALL" ? -1 : INDEX.cefr.indexOf(state.practiceCefr);
    const pool = [];
    for (let i = 0; i < INDEX.words.length; i++) {
      if (wantCefr >= 0 && INDEX.words[i][4] !== wantCefr) continue;
      pool.push(i);
    }
    return pool.length >= 8 ? pool : [0, 1, 2, 3, 4, 5, 6, 7];
  }

  function pickDistractors(targetIdx, pool, count) {
    const targetRow = INDEX.words[targetIdx];
    const sameLevel = pool.filter(function (i) {
      return i !== targetIdx && Math.abs(INDEX.words[i][4] - targetRow[4]) <= 1;
    });
    const src = sameLevel.length >= count ? sameLevel : pool.filter(function (i) { return i !== targetIdx; });
    const picked = [];
    while (picked.length < count && src.length > 0) {
      const r = src[Math.floor(Math.random() * src.length)];
      if (picked.indexOf(r) === -1) picked.push(r);
    }
    return picked;
  }

  async function nextPracticeQuestion() {
    const arena = document.getElementById("practiceStageBox");
    if (!arena) return;

    if (state.practiceMode === "blitz" && !state.blitzActive) {
      arena.innerHTML =
        '<div style="text-align:center;padding:42px 20px;">' +
          '<div style="font-size:48px;margin-bottom:8px;">⚡</div>' +
          '<h2 style="font-family:var(--serif);font-size:26px;">60 秒詞光連擊挑戰賽</h2>' +
          '<p style="color:var(--ink-2);max-width:460px;margin:8px auto 18px;">限時 60 秒看插畫與釋義快選英文單字！連續答對獲得連擊加成，答錯單字會自動收入您的收藏錯題本與 FSRS 複習排程。</p>' +
          '<div style="margin-bottom:18px;font-weight:700;color:var(--terra);">🏆 本機最高紀錄：' + state.blitzBest + ' 分</div>' +
          '<button class="btn btn-primary" id="btnStartBlitz" style="font-size:16px;padding:12px 28px;">🚀 開始 60 秒挑戰</button>' +
        '</div>';
      document.getElementById("btnStartBlitz").onclick = startBlitzGame;
      return;
    }

    const pool = getPracticePool();
    const targetIdx = pool[Math.floor(Math.random() * pool.length)];
    const entry = await getFullEntryByIdx(targetIdx);
    const row = INDEX.words[targetIdx];
    const distractors = pickDistractors(targetIdx, pool, 3);
    const options = distractors.concat([targetIdx]).sort(function () { return Math.random() - 0.5; });

    state.practiceQuestion = { targetIdx: targetIdx, entry: entry, row: row, options: options, answered: false };

    if (state.practiceMode === "dictation") {
      const w = entry.w;
      const mask = w[0] + " " + w.slice(1).replace(/[a-zA-Z]/g, "_ ");
      arena.innerHTML =
        '<div style="display:grid;grid-template-columns:220px 1fr;gap:24px;align-items:center;">' +
          '<div class="illust-frame">' + atlasImgTag(entry.id, "img", "hint", "") + '</div>' +
          '<div>' +
            '<div style="display:flex;gap:8px;align-items:center;margin-bottom:10px;">' +
              '<span class="cefr-badge cefr-' + entry.cefr + '">' + entry.cefr + '</span>' +
              '<button class="audio-pill" id="btnDictReplay">🔊 重播發音 ' + esc(entry.uk || "") + '</button>' +
              '<button class="audio-pill" id="btnDictHint">💡 首尾字母提示</button>' +
            '</div>' +
            '<div class="sense-item" style="margin-bottom:14px;"><span class="sense-pos">' + esc(entry.senses[0].pos) + '</span><span class="sense-zh">' + esc(entry.senses[0].zh) + '</span><div class="sense-en">' + esc(entry.senses[0].en) + '</div></div>' +
            '<div id="dictMaskHint" style="font-family:var(--mono);color:var(--ink-3);margin-bottom:10px;font-size:15px;">字母結構：' + esc(mask) + '（共 ' + w.length + ' 字元）</div>' +
            '<form id="dictForm" style="display:flex;gap:10px;flex-wrap:wrap;align-items:center;">' +
              '<input type="text" id="dictInput" class="spell-input" autocomplete="off" spellcheck="false" placeholder="輸入聽到的單字…">' +
              '<button type="submit" class="btn btn-primary" style="padding:13px 22px;">確認送出</button>' +
            '</form>' +
            '<div id="practiceFeedback" style="margin-top:14px;"></div>' +
          '</div>' +
        '</div>';
      window.AtlasAudio.playEntryAudio(entry.id, entry.w, state.accent, row[6]);
      document.getElementById("btnDictReplay").onclick = function () {
        window.AtlasAudio.playEntryAudio(entry.id, entry.w, state.accent, row[6]);
      };
      document.getElementById("btnDictHint").onclick = function () {
        const hint = w.length > 2 ? (w.slice(0, 2) + "…" + w.slice(-1)) : w;
        document.getElementById("dictMaskHint").textContent = "提示：" + hint + "（共 " + w.length + " 字元）";
      };
      const inp = document.getElementById("dictInput");
      inp.focus();
      document.getElementById("dictForm").onsubmit = function (e) {
        e.preventDefault();
        handleDictationSubmit(inp.value);
      };
      return;
    }

    // Multiple-choice modes: 'visual', 'cloze', or 'blitz'
    const isCloze = state.practiceMode === "cloze";
    const chosenEx = (entry.ex && entry.ex[1]) ? entry.ex[1] : (entry.ex && entry.ex[0]);
    const clozeEn = chosenEx ? blankTargetWord(chosenEx.en, entry.w) : "";

    const promptBody = isCloze
      ? '<div class="ex-card ielts" style="margin-bottom:12px;">' +
          '<div class="ex-head">🎓 雅思學術長句克漏字 IELTS Sentence Cloze</div>' +
          '<div class="ex-en" style="font-size:17px;font-weight:500;">' + esc(clozeEn) + '</div>' +
          '<div class="ex-zh">' + esc(chosenEx ? chosenEx.zh : "") + '</div>' +
        '</div>' +
        '<div style="font-size:13.5px;color:var(--ink-2);">詞性與核心義提示：<strong>' + esc(entry.senses[0].pos + " " + entry.senses[0].zh) + '</strong></div>'
      : '<div class="sense-item">' +
          '<span class="sense-pos">' + esc(entry.senses[0].pos) + '</span>' +
          '<span class="sense-zh">' + esc(entry.senses[0].zh) + '</span>' +
          '<div class="sense-en">' + esc(entry.senses[0].en) + '</div>' +
        '</div>';

    const optsHtml = options.map(function (optIdx, k) {
      const r = INDEX.words[optIdx];
      return '<button class="quiz-opt" data-opt-idx="' + optIdx + '">' +
        '<span class="opt-key">' + (k + 1) + '</span>' +
        '<span>' + esc(r[1]) + '</span>' +
      '</button>';
    }).join("");

    arena.innerHTML =
      (state.practiceMode === "blitz"
        ? '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:14px;padding:10px 16px;background:var(--terra-soft);border-radius:12px;font-weight:700;">' +
            '<span>⏱ 剩餘時間：<span id="blitzTimeLeft">' + state.blitzSeconds + '</span> 秒</span>' +
            '<span>🔥 連擊 ×' + (state.practiceStreak + 1) + '</span>' +
            '<span>🏆 得分：' + state.practiceScore + '</span>' +
          '</div>'
        : '') +
      '<div style="display:grid;grid-template-columns:210px 1fr;gap:22px;align-items:center;">' +
        '<div class="illust-frame">' + atlasImgTag(entry.id, "img", "quiz", "") + '</div>' +
        '<div>' +
          '<div style="margin-bottom:8px;"><span class="cefr-badge cefr-' + entry.cefr + '">' + entry.cefr + '</span></div>' +
          promptBody +
          '<div class="quiz-options">' + optsHtml + '</div>' +
          '<div id="practiceFeedback" style="margin-top:14px;"></div>' +
        '</div>' +
      '</div>';

    arena.querySelectorAll("[data-opt-idx]").forEach(function (btn) {
      btn.onclick = function () {
        handleChoiceAnswer(parseInt(btn.getAttribute("data-opt-idx"), 10), btn);
      };
    });
  }

  function recordPracticeOutcome(entry, isCorrect) {
    state.practiceTotal += 1;
    if (isCorrect) {
      state.practiceStreak += 1;
      state.practiceScore += 10 * Math.min(5, state.practiceStreak);
      window.AtlasAudio.playChime("correct");
      state.cards[entry.id] = window.AtlasFSRS.scheduleCard(
        state.cards[entry.id] || window.AtlasFSRS.initCard(entry.id), 3, Date.now(), 0.9
      );
    } else {
      state.practiceStreak = 0;
      window.AtlasAudio.playChime("wrong");
      state.starred[entry.id] = true;
      state.cards[entry.id] = window.AtlasFSRS.scheduleCard(
        state.cards[entry.id] || window.AtlasFSRS.initCard(entry.id), 1, Date.now(), 0.9
      );
    }
    saveStorage();
    updatePracticeHud();
    updateHeaderBadges();
  }

  function handleChoiceAnswer(chosenIdx, btnEl) {
    const q = state.practiceQuestion;
    if (!q || q.answered) return;
    q.answered = true;
    const isCorrect = chosenIdx === q.targetIdx;

    document.querySelectorAll("#practiceStageBox [data-opt-idx]").forEach(function (b) {
      b.disabled = true;
      const idx = parseInt(b.getAttribute("data-opt-idx"), 10);
      if (idx === q.targetIdx) b.classList.add("correct");
    });
    if (!isCorrect && btnEl) btnEl.classList.add("wrong");

    recordPracticeOutcome(q.entry, isCorrect);
    window.AtlasAudio.playEntryAudio(q.entry.id, q.entry.w, state.accent, q.row[6]);

    if (state.practiceMode === "blitz") {
      setTimeout(function () {
        if (state.blitzActive) nextPracticeQuestion();
      }, isCorrect ? 380 : 900);
      return;
    }

    const fb = document.getElementById("practiceFeedback");
    if (fb) {
      fb.innerHTML =
        '<div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:10px;padding:12px 15px;border-radius:12px;background:var(--card-2);border:1px solid var(--line);">' +
          '<div>' +
            '<strong>' + (isCorrect ? "✅ 答對了！" : "❌ 正確答案：" + esc(q.entry.w) + " " + esc(q.entry.uk || "")) + '</strong>' +
            (isCorrect ? "" : ' <span style="font-size:12.5px;color:var(--terra);">（已自動加入收藏錯題本與 FSRS 複習）</span>') +
          '</div>' +
          '<div style="display:flex;gap:8px;">' +
            '<button class="btn btn-ghost" id="btnInspectQuizWord">📖 完整詞卡</button>' +
            '<button class="btn btn-primary" id="btnNextQuiz">下一題 →</button>' +
          '</div>' +
        '</div>';
      document.getElementById("btnInspectQuizWord").onclick = function () { openWordModal(q.targetIdx); };
      document.getElementById("btnNextQuiz").onclick = nextPracticeQuestion;
    }
  }

  function handleDictationSubmit(typedVal) {
    const q = state.practiceQuestion;
    if (!q || q.answered) return;
    q.answered = true;
    const clean = (typedVal || "").trim().toLowerCase();
    const ans = q.entry.w.toLowerCase();
    const isCorrect = clean === ans;

    recordPracticeOutcome(q.entry, isCorrect);
    window.AtlasAudio.playEntryAudio(q.entry.id, q.entry.w, state.accent, q.row[6]);

    const fb = document.getElementById("practiceFeedback");
    if (fb) {
      fb.innerHTML =
        '<div style="padding:12px 15px;border-radius:12px;background:' + (isCorrect ? "var(--sage-soft)" : "var(--terra-soft)") + ';display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px;">' +
          '<div><strong>' + (isCorrect ? "✅ 拼寫完全正確：" + esc(q.entry.w) : "❌ 正確拼寫為：" + esc(q.entry.w) + "（您輸入：" + esc(typedVal || "空白") + "）") + '</strong></div>' +
          '<div style="display:flex;gap:8px;">' +
            '<button class="btn btn-secondary" id="btnInspectDict">📖 查看詞卡</button>' +
            '<button class="btn btn-primary" id="btnNextDict">下一題 →</button>' +
          '</div>' +
        '</div>';
      document.getElementById("btnInspectDict").onclick = function () { openWordModal(q.targetIdx); };
      document.getElementById("btnNextDict").onclick = nextPracticeQuestion;
      document.getElementById("btnNextDict").focus();
    }
  }

  function startBlitzGame() {
    clearInterval(state.blitzTimer);
    state.blitzActive = true;
    state.blitzSeconds = 60;
    state.practiceScore = 0;
    state.practiceStreak = 0;
    updatePracticeHud();
    nextPracticeQuestion();

    state.blitzTimer = setInterval(function () {
      state.blitzSeconds -= 1;
      const el = document.getElementById("blitzTimeLeft");
      if (el) el.textContent = String(state.blitzSeconds);
      if (state.blitzSeconds <= 0) {
        clearInterval(state.blitzTimer);
        state.blitzActive = false;
        if (state.practiceScore > state.blitzBest) {
          state.blitzBest = state.practiceScore;
          saveStorage();
        }
        window.AtlasAudio.playChime("star");
        const arena = document.getElementById("practiceStageBox");
        if (arena) {
          arena.innerHTML =
            '<div style="text-align:center;padding:42px 20px;">' +
              '<div style="font-size:48px;">🏁</div>' +
              '<h2 style="font-family:var(--serif);font-size:28px;margin-top:6px;">時間到！本局得分：' + state.practiceScore + ' 分</h2>' +
              '<p style="color:var(--ink-2);margin:8px 0 20px;">歷史最高紀錄：' + state.blitzBest + ' 分 · 答錯詞彙皆已自動納入 FSRS 複習排程</p>' +
              '<button class="btn btn-primary" id="btnReplayBlitz">🔄 再戰一局</button>' +
            '</div>';
          document.getElementById("btnReplayBlitz").onclick = startBlitzGame;
        }
      }
    }, 1000);
  }

  function updatePracticeHud() {
    document.getElementById("pracScoreVal").textContent = String(state.practiceScore);
    document.getElementById("pracStreakVal").textContent = String(state.practiceStreak);
    document.getElementById("pracTotalVal").textContent = String(state.practiceTotal);
  }

  // =========================================================================
  // VIEW 4: 語境閱讀與詞彙分析坊 (IELTS Reading & Lexical Analyzer)
  // =========================================================================
  function initReadingView() {
    const sel = document.getElementById("passageSelect");
    if (sel && sel.options.length === 0) {
      window.IELTS_PASSAGES.forEach(function (p) {
        const opt = document.createElement("option");
        opt.value = p.id;
        opt.textContent = p.badge + " — " + p.title;
        sel.appendChild(opt);
      });
      const customOpt = document.createElement("option");
      customOpt.value = "__custom__";
      customOpt.textContent = "✍️ 自訂貼上英文文章／論文摘要分析";
      sel.appendChild(customOpt);
    }
    renderReadingPassage();
  }

  function renderReadingPassage() {
    const isCustom = state.activePassageId === "__custom__";
    document.getElementById("customPassageBox").style.display = isCustom ? "block" : "none";

    let title = "Custom English Text Analysis";
    let zhTitle = "自訂英文文本雅思詞彙分佈剖析";
    let paragraphs = [];

    if (isCustom) {
      const raw = (state.customPassageText || "").trim();
      paragraphs = raw ? raw.split(/\n+/) : ["Paste any IELTS reading article, essay draft, or research paper abstract above and click Analyze to highlight all A1–C2 Word Atlas vocabulary with instant illustrated lookup."];
    } else {
      const p = window.IELTS_PASSAGES.find(function (x) { return x.id === state.activePassageId; }) || window.IELTS_PASSAGES[0];
      title = p.title;
      zhTitle = p.zhTitle;
      paragraphs = p.paragraphs;
    }

    document.getElementById("readingTitleEn").textContent = title;
    document.getElementById("readingTitleZh").textContent = zhTitle;

    const levelCounts = { A1: 0, A2: 0, B1: 0, B2: 0, C1: 0, C2: 0 };
    const uniqueHits = new Set();
    let firstHighValueIdx = -1;

    const htmlParagraphs = paragraphs.map(function (para) {
      // Tokenize preserving punctuation & whitespace
      const parts = para.split(/([A-Za-z][A-Za-z'-]*[A-Za-z]|[A-Za-z]+)/g);
      const rendered = parts.map(function (tok) {
        if (!/^[A-Za-z]/.test(tok) || tok.length < 3) return esc(tok);
        const idx = window.AtlasLemmatizer.resolveWordIndex(tok, wordToIdx);
        if (idx < 0) return esc(tok);
        const cefr = INDEX.cefr[INDEX.words[idx][4]];
        levelCounts[cefr] = (levelCounts[cefr] || 0) + 1;
        uniqueHits.add(idx);
        if (firstHighValueIdx < 0 && INDEX.words[idx][4] >= 3) firstHighValueIdx = idx;

        if (INDEX.words[idx][4] >= 2) { // Highlight B1, B2, C1, C2
          return '<span class="lex-token lvl-' + cefr + '" data-lex-idx="' + idx + '" title="CEFR ' + cefr + ' · 點擊查看插畫詞卡">' + esc(tok) + '</span>';
        }
        return '<span class="lex-token" data-lex-idx="' + idx + '">' + esc(tok) + '</span>';
      }).join("");
      return "<p>" + rendered + "</p>";
    }).join("");

    const bodyEl = document.getElementById("readingAnnotatedBody");
    bodyEl.innerHTML = htmlParagraphs;

    // Lexical Resource Profile Summary
    const advCount = levelCounts.B2 + levelCounts.C1 + levelCounts.C2;
    const totalMatched = Object.values(levelCounts).reduce(function (a, b) { return a + b; }, 0) || 1;
    const advRatio = Math.round((advCount / totalMatched) * 100);
    const estBand = advRatio >= 34 ? "Band 8.0–8.5" : advRatio >= 24 ? "Band 7.0–7.5" : advRatio >= 15 ? "Band 6.5" : "Band 5.5–6.0";

    document.getElementById("readingStatsBar").innerHTML =
      '<span>命中詞光詞庫：<strong>' + uniqueHits.size + '</strong> 個不重複詞彙</span> · ' +
      '<span>中高階學術詞（B2–C2）佔比：<strong>' + advRatio + '%</strong></span> · ' +
      '<span>詞彙豐富度估計：<strong style="color:var(--terra);">' + estBand + '</strong></span>';

    bodyEl.querySelectorAll("[data-lex-idx]").forEach(function (span) {
      span.onclick = function () {
        bodyEl.querySelectorAll(".lex-token.selected").forEach(function (s) { s.classList.remove("selected"); });
        span.classList.add("selected");
        renderReadingSidecar(parseInt(span.getAttribute("data-lex-idx"), 10));
      };
    });

    if (firstHighValueIdx >= 0) {
      renderReadingSidecar(firstHighValueIdx);
    }
  }

  async function renderReadingSidecar(idx) {
    state.selectedReadingWordIdx = idx;
    const box = document.getElementById("readingSidecarCard");
    if (!box) return;
    const entry = await getFullEntryByIdx(idx);
    const row = INDEX.words[idx];
    if (!entry) return;

    box.innerHTML =
      '<div class="illust-frame" style="max-height:220px;margin-bottom:12px;">' +
        atlasImgTag(entry.id, "img", entry.w, "") +
      '</div>' +
      '<div style="display:flex;justify-content:space-between;align-items:center;">' +
        '<h3 style="font-family:var(--serif);font-size:26px;">' + esc(entry.w) + '</h3>' +
        '<span class="cefr-badge cefr-' + entry.cefr + '">' + entry.cefr + '</span>' +
      '</div>' +
      '<div class="phonetic-row" style="margin-bottom:10px;">' +
        '<button class="audio-pill" id="sideUkBtn">🇬🇧 ' + esc(entry.uk || "") + ' 🔊</button>' +
        '<button class="audio-pill" id="sideUsBtn">🇺🇸 ' + esc(entry.us || "") + ' 🔊</button>' +
      '</div>' +
      '<div class="senses-box" style="margin-top:8px;">' +
        entry.senses.map(function (s) {
          return '<div class="sense-item"><span class="sense-pos">' + esc(s.pos) + '</span><span class="sense-zh">' + esc(s.zh) + '</span><div class="sense-en">' + esc(s.en) + '</div></div>';
        }).join("") +
      '</div>' +
      (entry.ex && entry.ex[1]
        ? '<div class="ex-card ielts" style="margin-top:10px;"><div class="ex-head">雅思例句</div><div class="ex-en">' + highlightTargetWord(entry.ex[1].en, entry.w) + '</div><div class="ex-zh">' + esc(entry.ex[1].zh) + '</div></div>'
        : '') +
      '<div style="display:flex;gap:8px;margin-top:14px;">' +
        '<button class="btn btn-primary" id="sideAddDeckBtn" style="flex:1;">🌱 加入 FSRS 複習</button>' +
        '<button class="btn btn-secondary" id="sideFullModalBtn">完整詞卡 ↗</button>' +
      '</div>';

    document.getElementById("sideUkBtn").onclick = function () { window.AtlasAudio.playEntryAudio(entry.id, entry.w, "uk", row[6]); };
    document.getElementById("sideUsBtn").onclick = function () { window.AtlasAudio.playEntryAudio(entry.id, entry.w, "us", row[6]); };
    document.getElementById("sideAddDeckBtn").onclick = function () {
      state.starred[entry.id] = true;
      state.cards[entry.id] = window.AtlasFSRS.scheduleCard(state.cards[entry.id] || window.AtlasFSRS.initCard(entry.id), 2, Date.now(), 0.9);
      saveStorage();
      updateHeaderBadges();
      showToast("⭐ 已收藏並排入複習：" + entry.w);
    };
    document.getElementById("sideFullModalBtn").onclick = function () { openWordModal(idx); };
  }

  // =========================================================================
  // VIEW 5: 3D 詞光星圖 (7,298 Stars × 19 Topic Arms)
  // =========================================================================
  function ensureGalaxyInit() {
    if (!galaxyEngine) {
      const canvas = document.getElementById("galaxyCanvas");
      const tooltip = document.getElementById("galaxyTooltip");
      galaxyEngine = new window.AtlasGalaxy.GalaxyEngine(canvas, tooltip, function (wordIdx) {
        openWordModal(wordIdx);
      });
    }
    galaxyEngine.setData(INDEX, getCardStatusCode);

    const bar = document.getElementById("galaxyTopicsBar");
    if (bar) {
      let html = '<button class="g-topic-btn ' + (galaxyEngine.filterTopic === -1 ? "active" : "") + '" data-gtopic="-1">🌌 全部 19 星系</button>';
      INDEX.topics.forEach(function (t, idx) {
        const col = window.AtlasGalaxy.TOPIC_COLORS[idx % 19];
        html += '<button class="g-topic-btn ' + (galaxyEngine.filterTopic === idx ? "active" : "") + '" data-gtopic="' + idx + '">' +
          '<span class="topic-dot" style="background:' + col + '"></span>' + esc(t[1]) + '</button>';
      });
      bar.innerHTML = html;
      bar.querySelectorAll("[data-gtopic]").forEach(function (btn) {
        btn.onclick = function () {
          galaxyEngine.filterTopic = parseInt(btn.getAttribute("data-gtopic"), 10);
          ensureGalaxyInit();
        };
      });
    }
    updateHeaderBadges();
  }

  // =========================================================================
  // VIEW 6: 我的進度、詞彙量快測與 Anki / JSON 匯出
  // =========================================================================
  function renderProfileView() {
    // 1. CEFR Pyramid Breakdown
    const cefrTotals = [0, 0, 0, 0, 0, 0];
    const cefrLearned = [0, 0, 0, 0, 0, 0];
    const topicTotals = new Array(INDEX.topics.length).fill(0);
    const topicLearned = new Array(INDEX.topics.length).fill(0);

    INDEX.words.forEach(function (r) {
      cefrTotals[r[4]]++;
      topicTotals[r[5]]++;
      if (getCardStatusCode(r[0]) >= 1) {
        cefrLearned[r[4]]++;
        topicLearned[r[5]]++;
      }
    });

    document.getElementById("cefrProgressBars").innerHTML = INDEX.cefr.map(function (lvl, i) {
      const pct = Math.round((cefrLearned[i] / Math.max(1, cefrTotals[i])) * 100);
      return '<div class="bar-row">' +
        '<span><span class="cefr-badge cefr-' + lvl + '">' + lvl + '</span></span>' +
        '<div class="progress-track" style="margin:0;"><div class="progress-fill" style="width:' + pct + '%"></div></div>' +
        '<span style="font-family:var(--mono);font-size:12px;text-align:right;">' + cefrLearned[i] + '/' + cefrTotals[i] + '</span>' +
      '</div>';
    }).join("");

    document.getElementById("topicProgressBars").innerHTML = INDEX.topics.map(function (t, i) {
      const pct = Math.round((topicLearned[i] / Math.max(1, topicTotals[i])) * 100);
      const col = window.AtlasGalaxy.TOPIC_COLORS[i % 19];
      return '<div class="bar-row">' +
        '<span><span class="topic-dot" style="background:' + col + ';margin-right:5px;"></span>' + esc(t[1]) + '</span>' +
        '<div class="progress-track" style="margin:0;"><div class="progress-fill" style="width:' + pct + '%;background:' + col + ';"></div></div>' +
        '<span style="font-family:var(--mono);font-size:12px;text-align:right;">' + topicLearned[i] + '/' + topicTotals[i] + '</span>' +
      '</div>';
    }).join("");

    const placeBox = document.getElementById("placementSummaryText");
    if (placeBox && state.placementResult) {
      placeBox.innerHTML = '上次測驗估算詞彙量：<strong>' + state.placementResult.vocabEst.toLocaleString() +
        ' / 7,298 詞</strong>（建議主攻等級：<span class="cefr-badge cefr-' + state.placementResult.recCefr + '">' +
        state.placementResult.recCefr + '</span>）';
    }
  }

  // 18-Word Stratified CEFR Placement Test
  function startPlacementTest() {
    const byCefr = [[], [], [], [], [], []];
    INDEX.words.forEach(function (r, idx) { byCefr[r[4]].push(idx); });
    const questions = [];
    for (let lvl = 0; lvl < 6; lvl++) {
      const arr = byCefr[lvl];
      for (let k = 0; k < 3; k++) {
        const pick = arr[Math.floor(Math.random() * arr.length)];
        const wrongPool = arr.filter(function (x) { return x !== pick; });
        const opts = [pick];
        while (opts.length < 4) {
          const w = wrongPool[Math.floor(Math.random() * wrongPool.length)];
          if (opts.indexOf(w) === -1) opts.push(w);
        }
        opts.sort(function () { return Math.random() - 0.5; });
        questions.push({ lvl: lvl, target: pick, opts: opts });
      }
    }

    let step = 0;
    const hitsPerLvl = [0, 0, 0, 0, 0, 0];
    const box = document.getElementById("placementQuizArea");

    function renderStep() {
      if (step >= questions.length) {
        const cefrWeights = [785, 1039, 1465, 2127, 1608, 274];
        let est = 0;
        let recCefr = "B1";
        for (let l = 0; l < 6; l++) {
          est += Math.round((hitsPerLvl[l] / 3) * cefrWeights[l]);
          if (hitsPerLvl[l] < 2 && recCefr === "B1") recCefr = INDEX.cefr[l];
        }
        if (hitsPerLvl[3] >= 2 && hitsPerLvl[4] < 2) recCefr = "C1";
        else if (hitsPerLvl[4] >= 2) recCefr = "C2";

        state.placementResult = { vocabEst: est, recCefr: recCefr };
        saveStorage();
        renderProfileView();

        box.innerHTML =
          '<div style="padding:18px;border-radius:14px;background:var(--sage-soft);margin-top:12px;">' +
            '<h4 style="font-size:18px;">🎯 測驗完成！估算掌握詞光詞彙量：' + est.toLocaleString() + ' / 7,298 詞</h4>' +
            '<p style="margin-top:6px;font-size:13.5px;">系統建議您從 <strong>CEFR ' + recCefr + '</strong> 或「雅思核心衝刺（B2–C2）」路線開始。</p>' +
          '</div>';
        return;
      }

      const q = questions[step];
      const r = INDEX.words[q.target];
      box.innerHTML =
        '<div style="margin-top:14px;padding:16px;border-radius:14px;background:var(--card-2);border:1px solid var(--line);">' +
          '<div style="display:flex;justify-content:space-between;font-size:12.5px;color:var(--ink-3);margin-bottom:8px;">' +
            '<span>程度快測 第 ' + (step + 1) + ' / 18 題</span>' +
            '<span class="cefr-badge cefr-' + INDEX.cefr[q.lvl] + '">' + INDEX.cefr[q.lvl] + '</span>' +
          '</div>' +
          '<div style="font-family:var(--serif);font-size:26px;font-weight:700;margin-bottom:12px;">' + esc(r[1]) + ' <span style="font-size:14px;font-family:var(--mono);color:var(--ink-3);">' + esc(r[3]) + '</span></div>' +
          '<div style="display:grid;grid-template-columns:1fr;gap:8px;">' +
            q.opts.map(function (oIdx) {
              return '<button class="quiz-opt" data-place-opt="' + oIdx + '" style="padding:10px 14px;font-size:14px;">' + esc(INDEX.words[oIdx][2]) + '</button>';
            }).join("") +
            '<button class="btn btn-ghost" data-place-opt="-1" style="margin-top:4px;">不確定／跳過（避免猜測誤差）</button>' +
          '</div>' +
        '</div>';

      box.querySelectorAll("[data-place-opt]").forEach(function (btn) {
        btn.onclick = function () {
          const picked = parseInt(btn.getAttribute("data-place-opt"), 10);
          if (picked === q.target) hitsPerLvl[q.lvl]++;
          step++;
          renderStep();
        };
      });
    }
    renderStep();
  }

  function downloadBlob(filename, content, mime) {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    setTimeout(function () {
      URL.revokeObjectURL(url);
      a.remove();
    }, 300);
  }

  async function exportAnkiCsv() {
    const targetIds = Object.keys(state.starred).filter(function (k) { return state.starred[k]; });
    const learnedIds = Object.keys(state.cards);
    const exportIds = targetIds.length > 0 ? targetIds : learnedIds.slice(0, 200);

    if (!exportIds.length) {
      showToast("目前收藏本與學習紀錄尚無詞條，已匯出前 30 筆範例詞卡");
      for (let i = 0; i < 30; i++) exportIds.push(INDEX.words[i][0]);
    }

    const lines = ["Word\tIPA_UK\tCEFR\tTopic\tMeaning_ZH\tIELTS_Example_EN\tIELTS_Example_ZH\tPersonal_Note"];
    for (let i = 0; i < exportIds.length; i++) {
      const idx = idToIdx.get(exportIds[i]);
      if (idx === undefined) continue;
      const e = await getFullEntryByIdx(idx);
      if (!e) continue;
      const ex = (e.ex && e.ex[1]) ? e.ex[1] : (e.ex && e.ex[0]) || { en: "", zh: "" };
      const clean = function (s) { return String(s || "").replace(/[\t\r\n]+/g, " "); };
      lines.push([
        clean(e.w), clean(e.uk), clean(e.cefr), clean(e.topic),
        clean(e.senses.map(function (s) { return s.pos + " " + s.zh; }).join("; ")),
        clean(ex.en), clean(ex.zh), clean(state.notes[e.id] || "")
      ].join("\t"));
    }
    downloadBlob("word-atlas-anki-deck.tsv", "\uFEFF" + lines.join("\n"), "text/tab-separated-values;charset=utf-8");
    showToast("📥 已匯出 " + (lines.length - 1) + " 筆 Anki 記憶卡 TSV！");
  }

  // ---------- Navigation & Theme / Language Switching ----------
  function switchView(viewName) {
    state.activeView = viewName;
    if (state.blitzTimer && viewName !== "practice") {
      clearInterval(state.blitzTimer);
      state.blitzActive = false;
    }

    document.querySelectorAll(".nav-tab").forEach(function (t) {
      t.classList.toggle("active", t.getAttribute("data-view") === viewName);
    });
    document.querySelectorAll(".view-panel").forEach(function (p) {
      p.classList.toggle("active", p.id === "view-" + viewName);
    });

    if (galaxyEngine) {
      if (viewName === "galaxy") {
        ensureGalaxyInit();
        galaxyEngine.start();
      } else {
        galaxyEngine.stop();
      }
    } else if (viewName === "galaxy") {
      ensureGalaxyInit();
      galaxyEngine.start();
    }

    if (viewName === "today") renderTodayView();
    if (viewName === "atlas") { initAtlasFiltersUI(); renderAtlasGrid(); }
    if (viewName === "practice") { updatePracticeHud(); nextPracticeQuestion(); }
    if (viewName === "reading") initReadingView();
    if (viewName === "profile") renderProfileView();
  }

  function applyTheme(theme) {
    state.theme = theme;
    document.documentElement.setAttribute("data-theme", theme);
    const btn = document.getElementById("btnThemeToggle");
    if (btn) btn.textContent = theme === "dark" ? "☀️ 日間圖鑑" : "🌙 星空夜間";
    saveStorage();
  }

  async function applyLang(lang) {
    if (lang === "sc") await ensureScIndexLoaded();
    state.lang = lang;
    rebuildLookupMaps();
    saveStorage();
    switchView(state.activeView);
  }

  // ---------- Boot & Event Wiring ----------
  function init() {
    loadStorage();
    rebuildLookupMaps();
    applyTheme(state.theme);

    const langSel = document.getElementById("langSelect");
    if (langSel) {
      langSel.value = state.lang;
      langSel.onchange = function () { applyLang(langSel.value); };
    }

    const accSel = document.getElementById("accentSelect");
    if (accSel) {
      accSel.value = state.accent;
      accSel.onchange = function () {
        state.accent = accSel.value;
        saveStorage();
        showToast(state.accent === "uk" ? "🇬🇧 已切換為英式發音優先" : "🇺🇸 已切換為美式發音優先");
      };
    }

    document.getElementById("btnThemeToggle").onclick = function () {
      applyTheme(state.theme === "dark" ? "light" : "dark");
    };

    document.querySelectorAll(".nav-tab").forEach(function (tab) {
      tab.onclick = function () { switchView(tab.getAttribute("data-view")); };
    });

    // Today controls
    document.getElementById("dailyGoalSelect").onchange = function (e) {
      state.dailyGoal = parseInt(e.target.value, 10) || 20;
      saveStorage();
      buildTodayQueue();
      renderTodayView();
    };
    document.getElementById("studyTrackSelect").onchange = function (e) {
      state.studyTrack = e.target.value;
      saveStorage();
      buildTodayQueue();
      renderTodayView();
    };
    document.getElementById("recallFirstToggle").onchange = function (e) {
      state.recallFirst = e.target.checked;
      state.cardRevealed = !state.recallFirst;
      saveStorage();
      renderActiveFlashcard();
    };
    document.getElementById("btnShuffleNewDeck").onclick = function () {
      buildTodayQueue();
      renderTodayView();
      showToast("🔄 已重新編排今日學習佇列");
    };

    [1, 2, 3, 4].forEach(function (g) {
      const btn = document.getElementById("btnFsrs" + g);
      if (btn) btn.onclick = function () { rateCurrentFlashcard(g); };
    });

    // Atlas search & layout controls
    const searchInp = document.getElementById("atlasSearchInput");
    let searchTimer = null;
    searchInp.oninput = function () {
      clearTimeout(searchTimer);
      searchTimer = setTimeout(function () {
        state.searchQuery = searchInp.value;
        state.randomSubset = null;
        state.atlasPageLimit = 48;
        renderAtlasGrid();
      }, 90);
    };

    document.getElementById("btnAtlasRandom").onclick = function () {
      const picks = [];
      const n = INDEX.words.length;
      while (picks.length < 24) {
        const r = Math.floor(Math.random() * n);
        if (picks.indexOf(r) === -1) picks.push(r);
      }
      state.randomSubset = picks;
      renderAtlasGrid();
    };

    document.getElementById("btnAtlasLayout").onclick = function (e) {
      state.viewLayout = state.viewLayout === "grid" ? "table" : "grid";
      e.currentTarget.textContent = state.viewLayout === "grid" ? "📋 切換精簡表格" : "🖼 切換插畫圖鑑";
      renderAtlasGrid();
    };

    document.getElementById("btnAtlasLoadMore").onclick = function () {
      state.atlasPageLimit += 48;
      renderAtlasGrid();
    };

    // Practice controls
    document.querySelectorAll("[data-pmode]").forEach(function (card) {
      card.onclick = function () {
        if (state.blitzTimer) { clearInterval(state.blitzTimer); state.blitzActive = false; }
        state.practiceMode = card.getAttribute("data-pmode");
        document.querySelectorAll("[data-pmode]").forEach(function (c) {
          c.classList.toggle("active", c === card);
        });
        nextPracticeQuestion();
      };
    });

    document.getElementById("practiceCefrSelect").onchange = function (e) {
      state.practiceCefr = e.target.value;
      nextPracticeQuestion();
    };

    // Reading controls
    document.getElementById("passageSelect").onchange = function (e) {
      state.activePassageId = e.target.value;
      renderReadingPassage();
    };
    document.getElementById("btnAnalyzeCustomText").onclick = function () {
      state.customPassageText = document.getElementById("customPassageTextarea").value;
      renderReadingPassage();
    };

    // Galaxy controls
    document.getElementById("btnGalaxyDemoLit").onclick = function (e) {
      if (!galaxyEngine) return;
      galaxyEngine.demoLitMode = !galaxyEngine.demoLitMode;
      e.currentTarget.textContent = galaxyEngine.demoLitMode ? "✨ 顯示真實進度" : "✨ 預覽點亮星系";
    };
    document.getElementById("btnGalaxyAutoRot").onclick = function (e) {
      if (!galaxyEngine) return;
      galaxyEngine.autoRotate = !galaxyEngine.autoRotate;
      e.currentTarget.textContent = galaxyEngine.autoRotate ? "⏸ 暫停旋轉" : "▶ 自動旋轉";
    };
    document.getElementById("btnGalaxyReset").onclick = function () {
      if (!galaxyEngine) return;
      galaxyEngine.yaw = 0.45;
      galaxyEngine.pitch = 0.62;
      galaxyEngine.zoom = 1.08;
      galaxyEngine.filterTopic = -1;
      ensureGalaxyInit();
    };

    // Profile & Export controls
    document.getElementById("btnStartPlacement").onclick = startPlacementTest;
    document.getElementById("btnExportProgress").onclick = function () {
      downloadBlob("word-atlas-progress-" + todayStr() + ".json", localStorage.getItem(STORAGE_KEY) || "{}", "application/json");
      showToast("💾 已匯出學習進度備份 JSON");
    };
    document.getElementById("inputImportProgress").onchange = function (e) {
      const file = e.target.files && e.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = function () {
        try {
          const parsed = JSON.parse(reader.result);
          localStorage.setItem(STORAGE_KEY, JSON.stringify(parsed));
          loadStorage();
          switchView(state.activeView);
          showToast("✅ 已成功還原學習進度！");
        } catch (_) {
          showToast("❌ JSON 格式錯誤，無法匯入");
        }
      };
      reader.readAsText(file);
    };
    document.getElementById("btnExportAnki").onclick = exportAnkiCsv;

    // Modal & Keyboard shortcuts
    document.getElementById("btnCloseWordModal").onclick = closeWordModal;
    document.getElementById("wordModalBackdrop").onclick = function (e) {
      if (e.target.id === "wordModalBackdrop") closeWordModal();
    };

    window.addEventListener("keydown", function (e) {
      if (e.key === "Escape") {
        closeWordModal();
        return;
      }
      const tag = (e.target && e.target.tagName) || "";
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      if (document.getElementById("wordModalBackdrop").classList.contains("open")) return;

      if (state.activeView === "today") {
        if (e.code === "Space") {
          e.preventDefault();
          if (!state.cardRevealed) {
            state.cardRevealed = true;
            renderActiveFlashcard();
          }
        } else if (state.cardRevealed && ["1", "2", "3", "4"].indexOf(e.key) !== -1) {
          rateCurrentFlashcard(parseInt(e.key, 10));
        } else if (e.key.toLowerCase() === "v" && state.deckPos < state.deckQueue.length) {
          const r = INDEX.words[state.deckQueue[state.deckPos]];
          window.AtlasAudio.playEntryAudio(r[0], r[1], state.accent, r[6]);
        }
      } else if (state.activeView === "practice" && state.practiceMode !== "dictation") {
        const k = parseInt(e.key, 10);
        if (k >= 1 && k <= 4) {
          const opts = document.querySelectorAll("#practiceStageBox [data-opt-idx]");
          if (opts[k - 1] && !opts[k - 1].disabled) opts[k - 1].click();
        }
      }
    });

    buildTodayQueue();
    switchView("today");
  }

  window.WordAtlasApp = {
    switchView: switchView,
    openWordModal: openWordModal
  };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
