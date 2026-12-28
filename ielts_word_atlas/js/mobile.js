/* ==========================================================================
   詞光 · Mobile-First B1/B2 Daily Learning Controller (js/mobile.js)
   5-Word Micro-Batch Study Loop · Tappable Word Lookup · FSRS · Ambient Audio
   ========================================================================== */
(function () {
  "use strict";

  const STORAGE_KEY = "word_atlas_studio_v1";
  const MOBILE_KEY = "word_atlas_mobile_b12_v1";

  const RAW_GH_BASE = "https://raw.githubusercontent.com/yienou/flashcard01/main/ielts_word_atlas/atlas/";
  const UPSTREAM_CDN_BASE = "https://0xlei.tech/words/atlas/";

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

  function imgHtml(id, kind, alt, extra) {
    const enc = encodeURIComponent(id);
    return '<img src="atlas/' + kind + '/' + enc + '.webp" alt="' + esc(alt || id) + '" ' +
      (extra || "") +
      ' onerror="window.__atlasImgFallback&&window.__atlasImgFallback(this,\'' + kind + '\',\'' + enc.replace(/'/g, "\\'") + '\')">';
  }

  function esc(str) {
    return String(str == null ? "" : str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  // Shared + Mobile-tailored State (Defaults tuned for Grade 11 B1/B2, 25 words/day!)
  const state = {
    theme: "dark",          // 'dark' (starlight night) | 'light' (warm ivory)
    accent: "us",           // 'us' | 'uk' (High schoolers in Taiwan often prefer US + UK side-by-side)
    autoSpeak: true,
    showClozeZh: true,
    dailyQuota: 25,         // 20-30 words/day recommended default: 25
    levelScope: "B1_B2",    // 'B1_B2' | 'B1' | 'B2' | 'B2_C1' | 'ALL'
    topicScope: -1,         // -1 = all 19 topics interleaved
    ambientTrack: "none",   // 'none' | 'rain' | 'cafe' | 'fire' | 'stars' | 'forest'

    // Shared FSRS & Study History
    cards: {},              // { [id]: FSRSCard }
    starred: {},            // { [id]: true } (Favorites & Mistake Book)
    notes: {},
    historyDays: {},        // { 'YYYY-MM-DD': learnedCount }
    streak: 1,
    lastStudyDate: "",
    firstTryRight: 0,
    firstTryTotal: 0,

    // Resumable Daily Session
    session: null,          // { date, steps: [...], pos: 0, newTargetIds: [...], completedToday: false }

    // UI Runtime
    activeTab: "today",     // 'today' | 'atlas' | 'read' | 'practice' | 'me'
    atlasSearch: "",
    atlasCefr: "B1_B2",
    atlasTopic: -1,
    atlasStatus: "all",
    atlasMode: "grid",      // 'grid' | 'list' | 'galaxy'
    atlasLimit: 36,

    activeStoryIdx: 0,
    showStoryZh: false,

    drillMode: "cloze",     // 'cloze' | 'visual' | 'spell' | 'mistakes'
    drillPoolScope: "b12",
    drillQ: null,
    drillRight: 0,
    drillCount: 0
  };

  const INDEX = window.WORD_ATLAS_INDEX_TW;
  const wordToIdx = new Map();
  const idToIdx = new Map();
  const pendingChunks = {};
  let mobileGalaxy = null;
  let ambientAudio = null;
  let loopSpeakTimer = null;

  const AMBIENT_URLS = {
    rain: "https://0xlei.tech/words/sfx/amb-rain.mp3",
    cafe: "https://0xlei.tech/words/sfx/amb-cafe.mp3",
    fire: "https://0xlei.tech/words/sfx/amb-fire.mp3",
    stars: "https://0xlei.tech/words/sfx/amb-stars.mp3",
    forest: "https://0xlei.tech/words/sfx/amb-forest.mp3"
  };

  const STORY_TRANSLATIONS = {
    "renewable-grid": [
      "過去十年間，太陽能光電與離岸風機等再生能源技術以前所未有的速度擴張，使多個國家得以超越燃煤，成為主要電力來源。然而發電只是第一步，如何將間歇性電力整合進老舊輸電網，仍是艱鉅的工程挑戰。",
      "由於陽光與風力隨天氣波動而非配合家庭號用電需求，電網營運商必須維持充足備轉容量以防停電。大型電池儲能、抽蓄水力與智慧電價誘因正廣泛部署，以平衡尖峰時段的供需。",
      "歸根結底，永續脫碳不僅仰賴技術創新，更需要一致的法規架構與長期投資。當政府將碳定價與電網現代化的透明補貼結合，產業與一般社區都能受惠於更潔淨且具韌性的能源系統。"
    ],
    "ai-education": [
      "生成式人工智慧的迅速普及，促使全球大學重新思考該如何評量學術能力。過去被視為批判性思維指標的傳統回家論文，如今幾秒鐘就能生成初稿，模糊了真正理解與自動合成之間的界線。",
      "進步的教育工作者不主張全面禁用數位工具，而是倡導圍繞真實問題解決、口頭答辯與歷程檔案來重新設計課程。當學生被要求親自批判演算法輸出、查證實證引文並說明方法論時，科技便成為深化探究的催化劑，而非捷徑。",
      "儘管如此，公平近用仍是迫切議題。教育機構必須建立明確倫理準則，同時確保弱勢背景學習者獲得充足指導與數位素養培訓，在日益自動化的職場中茁壯。"
    ],
    "urban-heritage": [
      "隨著都會人口膨脹，城市規劃者常在保存建築文化遺產與滿足當代住宅商業需求之間面臨拉鋸。拆除老舊倉庫、車站與紡織廠改建玻璃摩天大樓，往往在產生龐大營建廢棄物的同時，抹去了街區的文化認同。",
      "另一種稱為「適應性再利用」的典範，保留獨特立面與木構架，將閒置建築轉化為充滿活力的圖書館、創意工作室與社區中心。除了留住蘊含碳排，修復後的歷史街區更能吸引步行人潮並帶動在地創業。",
      "然而成功的活化仰賴建築師、文資保存者與居民間的細膩折衷。若缺乏包容性分區政策與平價住宅配套，美學修復可能無意間引發仕紳化，迫使賦予街區原始靈魂的工匠與家庭搬離。"
    ],
    "public-health-sleep": [
      "在輪班工作、夜間螢幕藍光與高壓學業職場期待驅使下，慢性睡眠剝奪已成為現代社會無聲的流行病。神經科學家證實，生理晝夜節律調控的不只是疲勞，更主導荷爾蒙分泌、免疫監控與記憶鞏固。",
      "長期流行病學研究顯示，每晚睡眠長期少於六小時的人，心血管疾病、代謝失調與認知衰退風險顯著升高。在深層睡眠期間，大腦特定神經通道會主動清除清醒時累積的代謝廢物。",
      "解決這場危機需要制度面介入與個人自律並行。彈性工時、城市夜間照明改革，以及延後青少年上學時間，都是極具成本效益的預防措施，能為學習效率與公共健康帶來可觀回報。"
    ],
    "circular-economy": [
      "二十世紀大部分時間裡，消費製造業仰賴開採、量產與丟棄的線性模式。家電與電子產品常設計成零件脆弱或外殼封死以阻礙維修，雖加速換機週期，卻耗竭了有限自然資源。",
      "面對日益嚴峻的生態壓力，政策制定者與工業設計師正倡導以耐用性、模組化與材料回收為核心的循環經濟。多國的「維修權」立法現已強制製造商向獨立維修站提供替換零件與診斷手冊。",
      "告別拋棄式消費同樣需要文化觀念轉變。當消費者重視產品壽命並善用共享租賃，而非追逐季節性新鮮感時，經濟繁榮便能與環境退化脫鉤。"
    ]
  };

  function todayKey() {
    const d = new Date();
    return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
  }

  function showToast(msg) {
    const el = document.getElementById("mToast");
    if (!el) return;
    el.textContent = msg;
    el.classList.add("show");
    clearTimeout(showToast._t);
    showToast._t = setTimeout(function () { el.classList.remove("show"); }, 2200);
  }

  // ---------- Storage Sync (Shares FSRS cards & starred with Desktop Studio!) ----------
  function loadState() {
    try {
      const sharedRaw = localStorage.getItem(STORAGE_KEY);
      if (sharedRaw) {
        const sh = JSON.parse(sharedRaw);
        if (sh.cards) state.cards = sh.cards;
        if (sh.starred) state.starred = sh.starred;
        if (sh.notes) state.notes = sh.notes;
        if (sh.streak) state.streak = sh.streak;
        if (sh.lastStudyDate) state.lastStudyDate = sh.lastStudyDate;
      }
      const mobRaw = localStorage.getItem(MOBILE_KEY);
      if (mobRaw) {
        const mb = JSON.parse(mobRaw);
        ["theme", "accent", "autoSpeak", "showClozeZh", "dailyQuota", "levelScope",
         "topicScope", "historyDays", "firstTryRight", "firstTryTotal", "session"].forEach(function (k) {
          if (mb[k] !== undefined) state[k] = mb[k];
        });
      }
    } catch (_) {}

    const tk = todayKey();
    if (state.session && state.session.date !== tk) {
      state.session = null;
    }
  }

  function saveState() {
    try {
      // Update shared studio storage so desktop & mobile stay in sync
      let shared = {};
      try { shared = JSON.parse(localStorage.getItem(STORAGE_KEY) || "{}"); } catch (_) {}
      shared.cards = state.cards;
      shared.starred = state.starred;
      shared.notes = state.notes;
      shared.streak = state.streak;
      shared.lastStudyDate = state.lastStudyDate;
      shared.dailyGoal = state.dailyQuota;
      localStorage.setItem(STORAGE_KEY, JSON.stringify(shared));

      localStorage.setItem(MOBILE_KEY, JSON.stringify({
        theme: state.theme,
        accent: state.accent,
        autoSpeak: state.autoSpeak,
        showClozeZh: state.showClozeZh,
        dailyQuota: state.dailyQuota,
        levelScope: state.levelScope,
        topicScope: state.topicScope,
        historyDays: state.historyDays,
        firstTryRight: state.firstTryRight,
        firstTryTotal: state.firstTryTotal,
        session: state.session
      }));
    } catch (_) {}
  }

  // ---------- Index & Chunk Loader ----------
  function initMaps() {
    const words = INDEX.words;
    for (let i = 0; i < words.length; i++) {
      const id = words[i][0];
      const w = words[i][1].toLowerCase();
      idToIdx.set(id, i);
      if (!wordToIdx.has(w)) wordToIdx.set(w, i);
    }
  }

  function loadChunk(chunkNum) {
    const bucket = window.WORD_ATLAS_CHUNKS_TW || {};
    if (bucket[chunkNum]) return Promise.resolve(bucket[chunkNum]);
    if (pendingChunks[chunkNum]) return pendingChunks[chunkNum];

    pendingChunks[chunkNum] = new Promise(function (resolve, reject) {
      const s = document.createElement("script");
      s.src = "atlas/entries-tw/" + chunkNum + ".js";
      s.onload = function () {
        resolve((window.WORD_ATLAS_CHUNKS_TW && window.WORD_ATLAS_CHUNKS_TW[chunkNum]) || []);
      };
      s.onerror = function (e) {
        delete pendingChunks[chunkNum];
        reject(e);
      };
      document.head.appendChild(s);
    });
    return pendingChunks[chunkNum];
  }

  async function getEntry(idx) {
    if (idx < 0 || idx >= INDEX.words.length) return null;
    const cNum = Math.floor(idx / (INDEX.chunk || 100));
    const off = idx % (INDEX.chunk || 100);
    const arr = await loadChunk(cNum);
    return arr[off] || null;
  }

  function matchesScopeCefr(cefrIdx, scope) {
    // cefrIdx: 0=A1, 1=A2, 2=B1, 3=B2, 4=C1, 5=C2
    if (scope === "B1_B2") return cefrIdx === 2 || cefrIdx === 3;
    if (scope === "B1") return cefrIdx === 2;
    if (scope === "B2") return cefrIdx === 3;
    if (scope === "B2_C1") return cefrIdx === 3 || cefrIdx === 4;
    if (scope === "C1") return cefrIdx === 4;
    if (scope === "A1_A2") return cefrIdx <= 1;
    return true;
  }

  function scopeLabel(scope) {
    if (scope === "B1_B2") return "B1–B2 高中核心";
    if (scope === "B1") return "B1 進階詞彙";
    if (scope === "B2") return "B2 中高級高頻";
    if (scope === "B2_C1") return "B2–C1 頂標學術";
    return "全詞庫 A1–C2";
  }

  function cardStatus(id) {
    const c = state.cards[id];
    if (c && window.AtlasFSRS.isMastered(c)) return 2;
    if (c && c.reps > 0) return 1;
    if (state.starred[id]) return 3;
    return 0;
  }

  function getStats() {
    let learned = 0, mastered = 0, due = 0;
    const now = Date.now();
    Object.keys(state.cards).forEach(function (id) {
      const c = state.cards[id];
      if (c && c.reps > 0) {
        learned++;
        if (window.AtlasFSRS.isMastered(c)) mastered++;
        if (c.due <= now) due++;
      }
    });
    const starred = Object.keys(state.starred).filter(function (k) { return state.starred[k]; }).length;
    return { learned: learned, mastered: mastered, due: due, starred: starred };
  }

  // ---------- Ambient Soundscape ----------
  function setAmbient(track) {
    state.ambientTrack = track;
    if (ambientAudio) {
      try { ambientAudio.pause(); } catch (_) {}
      ambientAudio = null;
    }
    const btn = document.getElementById("btnAmbientTop");
    const btn2 = document.getElementById("btnAmbientLearn");
    if (btn) btn.classList.toggle("active", track !== "none");
    if (btn2) btn2.classList.toggle("active", track !== "none");

    if (track === "none" || !AMBIENT_URLS[track]) return;
    ambientAudio = new Audio(AMBIENT_URLS[track]);
    ambientAudio.loop = true;
    ambientAudio.volume = 0.22;
    ambientAudio.play().catch(function () {});
  }

  function cycleAmbient() {
    const order = ["none", "rain", "cafe", "stars", "fire", "forest"];
    const names = {
      none: "🔇 已關閉環境白噪音",
      rain: "🌧 環境音：雨天圖書館",
      cafe: "☕ 環境音：安靜咖啡館",
      stars: "🌌 環境音：星空輕音樂",
      fire: "🔥 環境音：夜晚壁爐",
      forest: "🌲 環境音：林間早晨"
    };
    const next = order[(order.indexOf(state.ambientTrack) + 1) % order.length];
    setAmbient(next);
    showToast(names[next]);
  }

  function speakWord(id, text, kind, mediaBits) {
    clearInterval(loopSpeakTimer);
    loopSpeakTimer = null;
    if (ambientAudio) ambientAudio.volume = 0.08;
    window.AtlasAudio.playEntryAudio(id, text, kind || state.accent, mediaBits);
    setTimeout(function () {
      if (ambientAudio) ambientAudio.volume = 0.22;
    }, 1500);
  }

  // =========================================================================
  // 5-Word Micro-Batch Daily Session Builder (Inspired by 0xlei.tech/words/)
  // =========================================================================
  function pickCandidateNewWords(count, excludeSet) {
    const words = INDEX.words;
    const b1Pool = [];
    const b2Pool = [];
    const otherPool = [];

    for (let i = 0; i < words.length; i++) {
      const r = words[i];
      const id = r[0];
      if (excludeSet && excludeSet.has(i)) continue;
      if (state.cards[id] && state.cards[id].reps > 0) continue;
      if (!matchesScopeCefr(r[4], state.levelScope)) continue;
      if (state.topicScope >= 0 && r[5] !== state.topicScope) continue;

      if (r[4] === 2) b1Pool.push(i);
      else if (r[4] === 3) b2Pool.push(i);
      else otherPool.push(i);
    }

    // For B1_B2 high school junior: smooth 55% B1 + 45% B2 mix!
    const picked = [];
    if (state.levelScope === "B1_B2") {
      let i1 = 0, i2 = 0;
      while (picked.length < count && (i1 < b1Pool.length || i2 < b2Pool.length)) {
        if (i1 < b1Pool.length) picked.push(b1Pool[i1++]);
        if (picked.length < count && i2 < b2Pool.length) picked.push(b2Pool[i2++]);
      }
    } else {
      const src = b1Pool.concat(b2Pool, otherPool);
      for (let i = 0; i < src.length && picked.length < count; i++) picked.push(src[i]);
    }
    return picked;
  }

  function buildSessionPlan(forceRebuild) {
    const tk = todayKey();
    if (!forceRebuild && state.session && state.session.date === tk && state.session.steps && state.session.steps.length > 0) {
      return state.session;
    }

    const now = Date.now();
    const dueIndices = [];
    Object.keys(state.cards).forEach(function (id) {
      const c = state.cards[id];
      if (c && c.reps > 0 && c.due <= now) {
        const idx = idToIdx.get(id);
        if (idx !== undefined) dueIndices.push(idx);
      }
    });
    const dueBatch = dueIndices.slice(0, 20);
    const exclude = new Set(dueBatch);
    const newIndices = pickCandidateNewWords(state.dailyQuota, exclude);

    const steps = [];
    // 1. Due reviews go straight to active-recall cloze first
    dueBatch.forEach(function (idx) {
      steps.push({ type: "cloze", idx: idx, isReview: true, firstTry: true });
    });

    // 2. New words grouped in 5-word micro-batches: 5 expose -> 5 cloze recall!
    const BATCH = 5;
    for (let start = 0; start < newIndices.length; start += BATCH) {
      const chunk = newIndices.slice(start, start + BATCH);
      chunk.forEach(function (idx) {
        steps.push({ type: "expose", idx: idx, batchStart: start });
      });
      chunk.forEach(function (idx) {
        steps.push({ type: "cloze", idx: idx, isReview: false, firstTry: true });
      });
    }

    state.session = {
      date: tk,
      pos: 0,
      dueCount: dueBatch.length,
      newIndices: newIndices,
      steps: steps,
      completed: false
    };
    saveState();
    return state.session;
  }

  // =========================================================================
  // TAB 1: 今日 (Today Home Screen + Twinkling Night-Sky Canvas)
  // =========================================================================
  let skyAnimId = 0;
  function drawHeroNightSky() {
    const canvas = document.getElementById("heroStarsCanvas");
    if (!canvas) return;
    const rect = canvas.parentElement.getBoundingClientRect();
    const w = Math.max(300, rect.width);
    const h = Math.max(220, rect.height);
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    const ctx = canvas.getContext("2d");
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const stats = getStats();
    const litStars = Math.min(110, 18 + stats.learned * 2);
    const dots = [];
    for (let i = 0; i < litStars; i++) {
      const seed = (i * 9301 + 49297) % 233280;
      const rx = ((seed * 7) % 1000) / 1000;
      const ry = ((seed * 13) % 1000) / 1000;
      dots.push({
        x: 14 + rx * (w - 28),
        y: 12 + ry * (h * 0.56),
        r: i < stats.learned ? (1.6 + (i % 3) * 0.55) : (0.9 + (i % 2) * 0.4),
        gold: i < Math.max(6, stats.learned),
        phase: i * 0.9
      });
    }

    cancelAnimationFrame(skyAnimId);
    function tick(ts) {
      if (state.activeTab !== "today") return;
      ctx.clearRect(0, 0, w, h);
      const t = (ts || 0) * 0.0022;
      for (let i = 0; i < dots.length; i++) {
        const d = dots[i];
        const alpha = 0.35 + 0.55 * (0.5 + 0.5 * Math.sin(t + d.phase));
        ctx.beginPath();
        ctx.fillStyle = d.gold
          ? "rgba(242, 196, 109, " + alpha.toFixed(2) + ")"
          : "rgba(200, 218, 255, " + (alpha * 0.65).toFixed(2) + ")";
        ctx.arc(d.x, d.y, d.r, 0, Math.PI * 2);
        ctx.fill();
      }
      skyAnimId = requestAnimationFrame(tick);
    }
    skyAnimId = requestAnimationFrame(tick);
  }

  async function renderTodayTab() {
    const now = new Date();
    const weekdays = ["星期日", "星期一", "星期二", "星期三", "星期四", "星期五", "星期六"];
    document.getElementById("todayDateSub").textContent =
      (now.getMonth() + 1) + "月" + now.getDate() + "日 · " + weekdays[now.getDay()];

    const hr = now.getHours();
    document.getElementById("todayGreeting").textContent =
      hr < 5 ? "夜深了，早點休息" : hr < 12 ? "早安，今天也點亮幾顆星" : hr < 18 ? "午安，來背幾個單字吧" : "晚上好";

    const stats = getStats();
    document.getElementById("todayStreakPill").textContent = "🔥 連續 " + state.streak + " 天";
    document.getElementById("skyLitBadge").textContent = "✦ 已點亮 " + stats.learned + " 顆星";

    const sess = buildSessionPlan(false);
    const totalSteps = sess.steps.length;
    const remSteps = Math.max(0, totalSteps - sess.pos);
    const estMin = Math.max(1, Math.round(remSteps * 0.32));

    document.getElementById("heroNewNum").textContent = String(sess.newIndices.length);
    const dueEl = document.getElementById("heroDueSpan");
    dueEl.textContent = sess.dueCount > 0 ? ("＋ 待複習 " + sess.dueCount) : "· 複習已清零";

    const ctaBtn = document.getElementById("btnStartDailySession");
    if (sess.completed || remSteps === 0) {
      document.getElementById("heroEstimateTxt").textContent = "🎉 今日目標已全部完成！夜空更加璀璨了。";
      ctaBtn.innerHTML = "➕ 再加練一組 10 個新詞 →";
      ctaBtn.onclick = function () {
        const extra = pickCandidateNewWords(10, new Set(sess.newIndices));
        const steps = [];
        for (let s = 0; s < extra.length; s += 5) {
          const ch = extra.slice(s, s + 5);
          ch.forEach(function (idx) { steps.push({ type: "expose", idx: idx, batchStart: s }); });
          ch.forEach(function (idx) { steps.push({ type: "cloze", idx: idx, isReview: false, firstTry: true }); });
        }
        state.session = { date: todayKey(), pos: 0, dueCount: 0, newIndices: extra, steps: steps, completed: false };
        saveState();
        openLearnSession();
      };
    } else if (sess.pos > 0) {
      document.getElementById("heroEstimateTxt").textContent =
        "本輪進行中 · 還剩 " + remSteps + " 步（約 " + estMin + " 分鐘）";
      ctaBtn.innerHTML = "繼續今日學習（" + sess.pos + "/" + totalSteps + "）→";
      ctaBtn.onclick = openLearnSession;
    } else {
      document.getElementById("heroEstimateTxt").textContent =
        "預計 " + estMin + " 分鐘 · 5 詞一組「看圖認詞 → 語境填空」";
      ctaBtn.innerHTML = "開始今日學習 →";
      ctaBtn.onclick = openLearnSession;
    }

    // 5 Rounded Preview Thumbnails
    const previewIds = sess.newIndices.slice(0, 5).map(function (idx) { return INDEX.words[idx]; });
    document.getElementById("heroPreviewThumbs").innerHTML = previewIds.map(function (r) {
      return imgHtml(r[0], "thumb", r[1], 'title="' + esc(r[1]) + '"');
    }).join("");

    // Quick Adjust Chips
    document.getElementById("chipCurrentScope").innerHTML =
      "🎯 <strong>" + esc(scopeLabel(state.levelScope)) + "</strong> · 調整";
    document.getElementById("chipCurrentQuota").innerHTML =
      "📅 每日 <strong>" + state.dailyQuota + " 詞</strong> ▾";

    // Word of the Day (deterministic daily B1/B2 word)
    const b12List = [];
    for (let i = 0; i < INDEX.words.length; i++) {
      if (INDEX.words[i][4] === 2 || INDEX.words[i][4] === 3) b12List.push(i);
    }
    const daySeed = now.getFullYear() * 366 + now.getMonth() * 31 + now.getDate();
    const wodIdx = b12List[daySeed % b12List.length];
    const wodRow = INDEX.words[wodIdx];
    const wodBox = document.getElementById("wodContainer");
    wodBox.innerHTML =
      '<div class="wod-layout" id="wodCardTap" style="cursor:pointer;">' +
        imgHtml(wodRow[0], "thumb", wodRow[1], "") +
        '<div style="flex:1;min-width:0;">' +
          '<div style="display:flex;align-items:center;gap:6px;">' +
            '<span class="badge-cefr">' + INDEX.cefr[wodRow[4]] + '</span>' +
            '<span style="font-size:11.5px;color:var(--ink-3);">' + esc(INDEX.topics[wodRow[5]][1]) + '</span>' +
          '</div>' +
          '<div style="font-family:var(--serif);font-size:21px;font-weight:700;margin-top:2px;line-height:1.2;">' + esc(wodRow[1]) +
            ' <span style="display:inline-block;font-family:var(--mono);font-size:12px;color:var(--ink-3);font-weight:400;">' + esc(wodRow[3]) + '</span></div>' +
          '<div style="font-size:13.5px;color:var(--ink-2);margin-top:2px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">' + esc(wodRow[2]) + '</div>' +
        '</div>' +
        '<button class="icon-btn" id="btnWodSpeak" title="發音">🔊</button>' +
      '</div>';
    document.getElementById("btnWodSpeak").onclick = function (e) {
      e.stopPropagation();
      speakWord(wodRow[0], wodRow[1], state.accent, wodRow[6]);
    };
    document.getElementById("wodCardTap").onclick = function () { openWordSheet(wodIdx); };

    // Daily Reading Preview
    const story = window.IELTS_PASSAGES[daySeed % window.IELTS_PASSAGES.length];
    document.getElementById("dailyStoryTitle").textContent = story.title;
    document.getElementById("dailyStoryZh").textContent = story.zhTitle;
    document.getElementById("btnGoDailyStory").onclick = function () {
      state.activeStoryIdx = window.IELTS_PASSAGES.indexOf(story);
      switchTab("read");
    };

    requestAnimationFrame(drawHeroNightSky);
  }

  // =========================================================================
  // IMMERSIVE FULL-SCREEN DAILY STUDY SESSION (#learnOverlay)
  // =========================================================================
  function openLearnSession() {
    clearInterval(loopSpeakTimer);
    document.getElementById("learnOverlay").classList.add("open");
    document.body.style.overflow = "hidden";
    renderLearnStep();
  }

  function closeLearnSession() {
    clearInterval(loopSpeakTimer);
    document.getElementById("learnOverlay").classList.remove("open");
    document.body.style.overflow = "";
    saveState();
    renderTodayTab();
  }

  function makeTappableSentenceHtml(sentence, targetHeadword) {
    const stem = (targetHeadword || "").toLowerCase().replace(/[^a-z]/g, "");
    const base = stem.length >= 5 ? stem.slice(0, -1) : stem;
    const tokens = sentence.split(/([A-Za-z][A-Za-z'-]*)/g);
    return tokens.map(function (tok) {
      if (!/^[A-Za-z]/.test(tok)) return esc(tok);
      const low = tok.toLowerCase();
      const isTarget = base.length >= 2 && low.indexOf(base) === 0 && low.length <= base.length + 4;
      return '<span class="tap-w' + (isTarget ? ' target-hl' : '') + '" data-tap-word="' + esc(tok) + '">' + esc(tok) + '</span>';
    }).join("");
  }

  function makeBlankedSentenceHtml(sentence, targetHeadword, fillWord) {
    const stem = (targetHeadword || "").toLowerCase().replace(/[^a-z]/g, "");
    const base = stem.length >= 5 ? stem.slice(0, -1) : stem;
    const re = new RegExp("\\b(" + base + "[a-zA-Z]{0,5})\\b", "i");
    const safe = esc(sentence);
    const replacement = fillWord
      ? '<span class="cloze-blank" style="border-bottom-color:var(--mint);color:var(--mint);">' + esc(fillWord) + '</span>'
      : '<span class="cloze-blank">&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;</span>';
    if (re.test(safe)) return safe.replace(re, replacement);
    return safe + " (" + replacement + ")";
  }

  async function renderLearnStep() {
    clearInterval(loopSpeakTimer);
    const sess = state.session;
    const scroller = document.getElementById("learnScrollBody");
    const footer = document.getElementById("learnFooterBar");
    scroller.scrollTop = 0;

    if (!sess || sess.pos >= sess.steps.length) {
      // Session Celebration!
      if (sess) sess.completed = true;
      const tk = todayKey();
      if (state.lastStudyDate && state.lastStudyDate !== tk) {
        const diff = Math.round((new Date(tk) - new Date(state.lastStudyDate)) / 86400000);
        state.streak = diff === 1 ? state.streak + 1 : 1;
      }
      state.lastStudyDate = tk;
      saveState();
      window.AtlasAudio.playChime("star");

      const acc = state.firstTryTotal > 0 ? Math.round((state.firstTryRight / state.firstTryTotal) * 100) : 100;
      document.getElementById("learnProgBar").style.width = "100%";
      document.getElementById("learnStepCounter").textContent = "完成";

      const wordPills = (sess ? sess.newIndices : []).map(function (idx) {
        const r = INDEX.words[idx];
        return '<button class="mini-pill" data-done-idx="' + idx + '" style="padding:6px 11px;font-size:13px;">' +
          '<strong>' + esc(r[1]) + '</strong> · ' + esc(r[2].replace(/^[a-z]+\.\s*/i, "").split("；")[0]) + '</button>';
      }).join("");

      scroller.innerHTML =
        '<div style="text-align:center;padding:28px 6px 14px;">' +
          '<div style="font-size:52px;">🌟</div>' +
          '<h2 style="font-family:var(--serif);font-size:27px;margin-top:8px;">今日 ' + (sess ? sess.newIndices.length : state.dailyQuota) + ' 詞全部點亮！</h2>' +
          '<p style="color:var(--ink-2);font-size:14px;margin-top:6px;">夜空又多了一片屬於妳的星座，FSRS 已自動安排最佳複習時間。</p>' +
          '<div class="kpi-grid" style="margin-top:18px;">' +
            '<div class="kpi-box"><div class="kpi-val">' + state.streak + ' 天</div><div class="kpi-lbl">連續學習</div></div>' +
            '<div class="kpi-box"><div class="kpi-val">' + acc + '%</div><div class="kpi-lbl">首次正確率</div></div>' +
            '<div class="kpi-box"><div class="kpi-val">' + getStats().learned + '</div><div class="kpi-lbl">累計已學</div></div>' +
          '</div>' +
        '</div>' +
        '<div class="section-card">' +
          '<div class="sec-header"><span>今日點亮單字一覽（點擊可重聽／查看）</span></div>' +
          '<div class="m-extra-notes">' + wordPills + '</div>' +
        '</div>';

      scroller.querySelectorAll("[data-done-idx]").forEach(function (b) {
        b.onclick = function () { openWordSheet(parseInt(b.getAttribute("data-done-idx"), 10)); };
      });

      footer.innerHTML = '<button class="btn-next-step" id="btnFinishBackHome">回到今日首頁 ✓</button>';
      document.getElementById("btnFinishBackHome").onclick = closeLearnSession;
      return;
    }

    const step = sess.steps[sess.pos];
    const total = sess.steps.length;
    const pct = Math.round(((sess.pos + 1) / total) * 100);
    document.getElementById("learnProgBar").style.width = pct + "%";
    document.getElementById("learnStepCounter").textContent = (sess.pos + 1) + "/" + total;

    const entry = await getEntry(step.idx);
    const row = INDEX.words[step.idx];
    if (!entry) return;

    const starBtn = document.getElementById("btnStarLearn");
    starBtn.textContent = state.starred[entry.id] ? "⭐" : "☆";
    starBtn.classList.toggle("active", !!state.starred[entry.id]);
    starBtn.onclick = function () {
      if (state.starred[entry.id]) {
        delete state.starred[entry.id];
        showToast("已取消收藏");
      } else {
        state.starred[entry.id] = true;
        showToast("⭐ 已加入收藏本");
      }
      starBtn.textContent = state.starred[entry.id] ? "⭐" : "☆";
      starBtn.classList.toggle("active", !!state.starred[entry.id]);
      saveState();
    };

    if (step.type === "expose") {
      renderExposeStep(step, entry, row, scroller, footer);
    } else {
      renderClozeStep(step, entry, row, scroller, footer);
    }
  }

  function renderExposeStep(step, entry, row, scroller, footer) {
    const topicName = INDEX.topics[row[5]][1];
    const sensesHtml = entry.senses.map(function (s) {
      return '<div class="s-row">' +
        '<div><span class="s-pos">' + esc(s.pos) + '</span><span class="s-zh">' + esc(s.zh) + '</span></div>' +
        '<div class="s-en">' + esc(s.en) + '</div>' +
      '</div>';
    }).join("");

    const exHtml = (entry.ex || []).map(function (ex, idx) {
      return '<div class="m-ex-box">' +
        '<div class="m-ex-top">' +
          '<span>' + (idx === 0 ? "💬 日常例句（點句中任何單字可即查）" : "🎓 進階學術例句") + '</span>' +
          '<button class="mini-pill btn-ex-speak" data-ex-i="' + idx + '" style="cursor:pointer;">🔊 朗讀</button>' +
        '</div>' +
        '<div class="m-ex-en">' + makeTappableSentenceHtml(ex.en, entry.w) + '</div>' +
        '<div class="m-ex-zh">' + esc(ex.zh) + '</div>' +
      '</div>';
    }).join("");

    const extras = [];
    (entry.col || []).slice(0, 4).forEach(function (c) { extras.push("搭配：" + c.replace("｜", " ")); });
    (entry.fam || []).slice(0, 2).forEach(function (f) { extras.push("詞族：" + f); });
    (entry.syn || []).slice(0, 2).forEach(function (s) { extras.push("近義：" + s); });

    scroller.innerHTML =
      '<div class="phase-tag">● 認識新詞</div>' +
      '<div class="study-illust">' + imgHtml(entry.id, "img", entry.w, 'loading="eager"') + '</div>' +
      '<div class="meta-badges">' +
        '<span class="badge-cefr">' + esc(entry.cefr) + '</span>' +
        '<span class="badge-topic">' + esc(topicName) + '</span>' +
        '<span style="font-size:11.5px;color:var(--ink-3);font-family:var(--mono);">詞條 #' + (step.idx + 1) + '</span>' +
      '</div>' +
      '<h1 class="study-headword">' + esc(entry.w) + '</h1>' +
      '<div class="thumb-audio-row">' +
        '<button class="thumb-audio-btn" id="btnExpUk"><span>🔊</span><div><span class="acc-lbl">英音 UK</span><span class="ipa-txt">' + esc(entry.uk || "") + '</span></div></button>' +
        '<button class="thumb-audio-btn" id="btnExpUs"><span>🔊</span><div><span class="acc-lbl">美音 US</span><span class="ipa-txt">' + esc(entry.us || "") + '</span></div></button>' +
        '<button class="thumb-audio-btn" id="btnExpLoop" style="flex:0 0 auto;padding:0 13px;justify-content:center;" title="循環跟讀">🔄</button>' +
      '</div>' +
      '<div class="study-senses">' + sensesHtml + '</div>' +
      '<div class="study-examples">' + exHtml + '</div>' +
      (extras.length ? '<div class="m-extra-notes">' + extras.map(function (x) { return '<span class="mini-pill">' + esc(x) + '</span>'; }).join("") + '</div>' : '') +
      (entry.tip ? '<div class="m-tip-box">💡 ' + esc(entry.tip) + '</div>' : '');

    document.getElementById("btnExpUk").onclick = function () { speakWord(entry.id, entry.w, "uk", row[6]); };
    document.getElementById("btnExpUs").onclick = function () { speakWord(entry.id, entry.w, "us", row[6]); };
    document.getElementById("btnExpLoop").onclick = function (e) {
      if (loopSpeakTimer) {
        clearInterval(loopSpeakTimer);
        loopSpeakTimer = null;
        e.currentTarget.classList.remove("playing");
      } else {
        e.currentTarget.classList.add("playing");
        speakWord(entry.id, entry.w, state.accent, row[6]);
        loopSpeakTimer = setInterval(function () {
          window.AtlasAudio.playEntryAudio(entry.id, entry.w, state.accent, row[6]);
        }, 2300);
      }
    };

    scroller.querySelectorAll(".btn-ex-speak").forEach(function (b) {
      b.onclick = function () {
        const i = parseInt(b.getAttribute("data-ex-i"), 10) || 0;
        const txt = entry.ex && entry.ex[i] ? entry.ex[i].en : entry.w;
        speakWord(entry.id, txt, i === 0 ? "ex" : "ex2", row[6]);
      };
    });

    wireTappableWords(scroller);

    if (state.autoSpeak) {
      speakWord(entry.id, entry.w, state.accent, row[6]);
    }

    footer.innerHTML =
      '<button class="btn-too-easy" id="btnSkipKnown" title="已經很熟，直接標記精通並換一個新詞">太熟換詞</button>' +
      '<button class="btn-next-step" id="btnExposeNext">記住了，繼續 →</button>';

    document.getElementById("btnExposeNext").onclick = function () {
      state.session.pos += 1;
      saveState();
      renderLearnStep();
    };

    // Smart "Already Know This Word" button: marks Mastered & swaps in a fresh B1/B2 word!
    document.getElementById("btnSkipKnown").onclick = function () {
      const c = window.AtlasFSRS.scheduleCard(state.cards[entry.id] || window.AtlasFSRS.initCard(entry.id), 4, Date.now(), 0.9);
      c.state = 2;
      c.s = 30;
      state.cards[entry.id] = c;

      const usedSet = new Set(state.session.steps.map(function (s) { return s.idx; }));
      const replacement = pickCandidateNewWords(1, usedSet);
      if (replacement.length > 0) {
        const newIdx = replacement[0];
        const oldIdx = step.idx;
        state.session.steps.forEach(function (st, k) {
          if (k >= state.session.pos && st.idx === oldIdx) st.idx = newIdx;
        });
        const niPos = state.session.newIndices.indexOf(oldIdx);
        if (niPos !== -1) state.session.newIndices[niPos] = newIdx;
        saveState();
        showToast("✨ 已標記熟練，為妳換上新單字！");
        renderLearnStep();
      } else {
        state.session.pos += 1;
        saveState();
        renderLearnStep();
      }
    };
  }

  function pickClozeDistractors(targetIdx) {
    const targetRow = INDEX.words[targetIdx];
    const targetCefr = targetRow[4];
    const pool = [];
    for (let i = 0; i < INDEX.words.length; i++) {
      if (i !== targetIdx && Math.abs(INDEX.words[i][4] - targetCefr) <= 1) {
        pool.push(i);
      }
    }
    const opts = [targetIdx];
    while (opts.length < 4 && pool.length > 0) {
      const pick = pool[Math.floor(Math.random() * pool.length)];
      if (opts.indexOf(pick) === -1) opts.push(pick);
    }
    return opts.sort(function () { return Math.random() - 0.5; });
  }

  function renderClozeStep(step, entry, row, scroller, footer) {
    const exObj = (entry.ex && entry.ex[0]) ? entry.ex[0] : { en: entry.w, zh: entry.senses[0].zh };
    const options = pickClozeDistractors(step.idx);

    scroller.innerHTML =
      '<div class="phase-tag quiz">● ' + (step.isReview ? "記憶複習 · 看圖補全句子" : "看圖，補全這句話") + '</div>' +
      '<div class="study-illust">' + imgHtml(entry.id, "img", "quiz", 'loading="eager"') + '</div>' +
      '<div class="cloze-sentence" id="clozeSentenceBox">' + makeBlankedSentenceHtml(exObj.en, entry.w, null) + '</div>' +
      '<div class="cloze-zh-hint">' + (state.showClozeZh ? esc(exObj.zh) : '<button class="mini-pill" id="btnPeekZh">👁 點此看中文句意提示</button>') + '</div>' +
      '<div class="thumb-options" id="clozeOptionsStack">' +
        options.map(function (oIdx, k) {
          return '<button class="thumb-opt" data-choice-idx="' + oIdx + '">' +
            '<span class="num-box">' + (k + 1) + '</span>' +
            '<span>' + esc(INDEX.words[oIdx][1]) + '</span>' +
          '</button>';
        }).join("") +
      '</div>' +
      '<div id="clozeFeedbackArea"></div>';

    const peekBtn = document.getElementById("btnPeekZh");
    if (peekBtn) {
      peekBtn.onclick = function () {
        peekBtn.parentElement.textContent = exObj.zh;
      };
    }

    footer.innerHTML =
      '<button class="btn-too-easy" id="btnClozeDontKnow" style="width:100%;">想不起來，看答案並稍後重測</button>';

    function settleAnswer(chosenIdx) {
      const isRight = chosenIdx === step.idx;
      scroller.querySelectorAll("[data-choice-idx]").forEach(function (b) {
        b.disabled = true;
        const bIdx = parseInt(b.getAttribute("data-choice-idx"), 10);
        if (bIdx === step.idx) b.classList.add("correct");
        else if (bIdx === chosenIdx && !isRight) b.classList.add("wrong");
      });

      document.getElementById("clozeSentenceBox").innerHTML = makeBlankedSentenceHtml(exObj.en, entry.w, entry.w);

      if (step.firstTry) {
        state.firstTryTotal += 1;
        if (isRight) state.firstTryRight += 1;
      }

      const tk = todayKey();
      const prevCard = state.cards[entry.id] || window.AtlasFSRS.initCard(entry.id);
      if (isRight) {
        window.AtlasAudio.playChime("correct");
        const wasNew = !prevCard.reps;
        state.cards[entry.id] = window.AtlasFSRS.scheduleCard(prevCard, 3, Date.now(), 0.9);
        if (wasNew) {
          state.historyDays[tk] = (state.historyDays[tk] || 0) + 1;
        }
      } else {
        window.AtlasAudio.playChime("wrong");
        state.starred[entry.id] = true; // Auto-add to mistake/review book
        state.cards[entry.id] = window.AtlasFSRS.scheduleCard(prevCard, 1, Date.now(), 0.9);
        // Re-insert 3 steps later in current session so she masters it today!
        const insertAt = Math.min(state.session.steps.length, state.session.pos + 4);
        state.session.steps.splice(insertAt, 0, {
          type: "cloze",
          idx: step.idx,
          isReview: step.isReview,
          firstTry: false
        });
      }

      speakWord(entry.id, entry.w, state.accent, row[6]);
      saveState();

      const fb = document.getElementById("clozeFeedbackArea");
      fb.innerHTML =
        '<div class="quiz-explain-card">' +
          '<div style="display:flex;justify-content:space-between;align-items:center;">' +
            '<strong style="color:' + (isRight ? 'var(--mint)' : 'var(--coral)') + ';font-size:15px;">' +
              (isRight ? "✓ 答對了！" : "✦ 正確答案：" + esc(entry.w) + "（已安排稍後再複習一次）") +
            '</strong>' +
            '<button class="mini-pill" id="btnReplayAnsAudio" style="cursor:pointer;">🔊 ' + esc(entry.us || entry.uk || "") + '</button>' +
          '</div>' +
          '<div style="font-size:14px;margin-top:6px;"><strong>' + esc(entry.senses[0].pos + " " + entry.senses[0].zh) + '</strong></div>' +
          '<div style="font-size:12.5px;color:var(--ink-2);margin-top:3px;">' + esc(exObj.zh) + '</div>' +
        '</div>';

      document.getElementById("btnReplayAnsAudio").onclick = function () {
        speakWord(entry.id, exObj.en, "ex", row[6]);
      };

      footer.innerHTML =
        '<button class="btn-next-step ' + (isRight ? 'good-green' : '') + '" id="btnAfterQuizNext">繼續 →</button>';
      document.getElementById("btnAfterQuizNext").onclick = function () {
        state.session.pos += 1;
        saveState();
        renderLearnStep();
      };
      setTimeout(function () {
        scroller.scrollTo({ top: scroller.scrollHeight, behavior: "smooth" });
      }, 60);
    }

    scroller.querySelectorAll("[data-choice-idx]").forEach(function (btn) {
      btn.onclick = function () {
        settleAnswer(parseInt(btn.getAttribute("data-choice-idx"), 10));
      };
    });

    document.getElementById("btnClozeDontKnow").onclick = function () {
      settleAnswer(-1);
    };
  }

  // ---------- Tappable Word Instant Lookup Bottom Sheet ----------
  function wireTappableWords(container) {
    container.querySelectorAll("[data-tap-word]").forEach(function (span) {
      span.onclick = function (e) {
        e.stopPropagation();
        const raw = span.getAttribute("data-tap-word");
        const idx = window.AtlasLemmatizer.resolveWordIndex(raw, wordToIdx);
        if (idx >= 0) {
          openWordSheet(idx);
        } else {
          window.AtlasAudio.speakWebSpeech(raw, state.accent);
          showToast("🔊 " + raw);
        }
      };
    });
  }

  async function openWordSheet(idx) {
    const entry = await getEntry(idx);
    const row = INDEX.words[idx];
    if (!entry) return;

    const sheet = document.getElementById("wordSheetBackdrop");
    const box = document.getElementById("wordSheetBody");
    const isStar = !!state.starred[entry.id];

    box.innerHTML =
      '<div style="display:flex;gap:14px;align-items:center;">' +
        '<div style="width:96px;height:96px;border-radius:16px;overflow:hidden;flex-shrink:0;border:1px solid var(--line);">' +
          imgHtml(entry.id, "img", entry.w, 'style="width:100%;height:100%;object-fit:cover;"') +
        '</div>' +
        '<div style="flex:1;min-width:0;">' +
          '<div class="meta-badges">' +
            '<span class="badge-cefr">' + esc(entry.cefr) + '</span>' +
            '<span class="badge-topic">' + esc(INDEX.topics[row[5]][1]) + '</span>' +
          '</div>' +
          '<div style="font-family:var(--serif);font-size:26px;font-weight:700;margin-top:2px;">' + esc(entry.w) + '</div>' +
          '<div style="display:flex;gap:6px;margin-top:5px;flex-wrap:wrap;">' +
            '<button class="mini-pill" id="shUk" style="cursor:pointer;">🇬🇧 ' + esc(entry.uk || "") + ' 🔊</button>' +
            '<button class="mini-pill" id="shUs" style="cursor:pointer;">🇺🇸 ' + esc(entry.us || "") + ' 🔊</button>' +
          '</div>' +
        '</div>' +
      '</div>' +
      '<div class="study-senses" style="margin-top:12px;">' +
        entry.senses.map(function (s) {
          return '<div class="s-row"><span class="s-pos">' + esc(s.pos) + '</span><span class="s-zh">' + esc(s.zh) + '</span><div class="s-en">' + esc(s.en) + '</div></div>';
        }).join("") +
      '</div>' +
      '<div class="study-examples">' +
        (entry.ex || []).slice(0, 1).map(function (ex, i) {
          return '<div class="m-ex-box"><div class="m-ex-top"><span>語境例句</span><button class="mini-pill sh-ex-audio" data-i="' + i + '" style="cursor:pointer;">🔊</button></div>' +
            '<div class="m-ex-en">' + esc(ex.en) + '</div><div class="m-ex-zh">' + esc(ex.zh) + '</div></div>';
        }).join("") +
      '</div>' +
      (entry.tip ? '<div class="m-tip-box">💡 ' + esc(entry.tip) + '</div>' : '') +
      '<div style="display:flex;gap:8px;margin-top:14px;">' +
        '<button class="btn-too-easy" id="shStarBtn" style="flex:1;">' + (isStar ? "⭐ 已在收藏/錯詞本" : "☆ 加入收藏本") + '</button>' +
        '<button class="btn-next-step" id="shCloseBtn" style="flex:1;height:46px;font-size:14.5px;">關閉</button>' +
      '</div>';

    sheet.classList.add("open");
    speakWord(entry.id, entry.w, state.accent, row[6]);

    document.getElementById("shUk").onclick = function () { speakWord(entry.id, entry.w, "uk", row[6]); };
    document.getElementById("shUs").onclick = function () { speakWord(entry.id, entry.w, "us", row[6]); };
    box.querySelectorAll(".sh-ex-audio").forEach(function (b) {
      b.onclick = function () {
        const i = parseInt(b.getAttribute("data-i"), 10) || 0;
        speakWord(entry.id, entry.ex[i].en, i === 0 ? "ex" : "ex2", row[6]);
      };
    });
    document.getElementById("shStarBtn").onclick = function (e) {
      if (state.starred[entry.id]) delete state.starred[entry.id];
      else state.starred[entry.id] = true;
      saveState();
      e.currentTarget.textContent = state.starred[entry.id] ? "⭐ 已在收藏/錯詞本" : "☆ 加入收藏本";
    };
    document.getElementById("shCloseBtn").onclick = function () { sheet.classList.remove("open"); };
  }

  // =========================================================================
  // TAB 2: 圖鑑 (2-Column Visual Grid / List / 3D Star Galaxy)
  // =========================================================================
  function renderAtlasTab() {
    const cefrs = [
      ["B1_B2", "B1+B2 高中核心"], ["ALL", "全部 7,298"],
      ["B1", "B1 進階"], ["B2", "B2 中高級"], ["C1", "C1 學術"], ["A1_A2", "A1–A2 基礎"]
    ];
    const cBar = document.getElementById("mAtlasCefrRow");
    cBar.innerHTML = cefrs.map(function (c) {
      return '<button class="m-pill ' + (state.atlasCefr === c[0] ? "active" : "") + '" data-mc="' + c[0] + '">' + c[1] + '</button>';
    }).join("");
    cBar.querySelectorAll("[data-mc]").forEach(function (b) {
      b.onclick = function () { state.atlasCefr = b.getAttribute("data-mc"); state.atlasLimit = 36; renderAtlasTab(); };
    });

    const tBar = document.getElementById("mAtlasTopicRow");
    let tHtml = '<button class="m-pill ' + (state.atlasTopic === -1 ? "active" : "") + '" data-mt="-1">全部話題</button>';
    INDEX.topics.forEach(function (t, i) {
      tHtml += '<button class="m-pill ' + (state.atlasTopic === i ? "active" : "") + '" data-mt="' + i + '">' + esc(t[1]) + '</button>';
    });
    tBar.innerHTML = tHtml;
    tBar.querySelectorAll("[data-mt]").forEach(function (b) {
      b.onclick = function () { state.atlasTopic = parseInt(b.getAttribute("data-mt"), 10); state.atlasLimit = 36; renderAtlasTab(); };
    });

    document.querySelectorAll("[data-ms]").forEach(function (b) {
      b.classList.toggle("active", b.getAttribute("data-ms") === state.atlasStatus);
      b.onclick = function () { state.atlasStatus = b.getAttribute("data-ms"); state.atlasLimit = 36; renderAtlasTab(); };
    });

    document.querySelectorAll("[data-mmode]").forEach(function (b) {
      b.classList.toggle("active", b.getAttribute("data-mmode") === state.atlasMode);
      b.onclick = function () { state.atlasMode = b.getAttribute("data-mmode"); renderAtlasTab(); };
    });

    const body = document.getElementById("mAtlasResults");
    const moreBtn = document.getElementById("btnMAtlasMore");

    if (state.atlasMode === "galaxy") {
      if (moreBtn) moreBtn.style.display = "none";
      body.innerHTML =
        '<div class="m-galaxy-box">' +
          '<canvas id="mGalaxyCanvas" style="width:100%;height:100%;display:block;"></canvas>' +
          '<div id="mGalaxyTip" class="galaxy-tooltip" style="position:absolute;display:none;background:rgba(12,17,34,0.94);padding:8px;border-radius:12px;width:180px;pointer-events:none;border:1px solid rgba(242,196,109,0.35);font-size:12px;"></div>' +
          '<div style="position:absolute;top:12px;left:14px;right:14px;display:flex;justify-content:space-between;align-items:center;pointer-events:none;">' +
            '<span style="font-size:12px;color:#f2c46d;background:rgba(11,16,32,0.75);padding:4px 10px;border-radius:99px;">✦ 雙指或滾輪縮放 · 點擊星星看詞卡</span>' +
            '<button id="btnMGalaxyDemo" class="m-pill" style="pointer-events:auto;font-size:11.5px;">✨ 預覽星系</button>' +
          '</div>' +
        '</div>';
      const cv = document.getElementById("mGalaxyCanvas");
      const tip = document.getElementById("mGalaxyTip");
      mobileGalaxy = new window.AtlasGalaxy.GalaxyEngine(cv, tip, function (idx) { openWordSheet(idx); });
      mobileGalaxy.setData(INDEX, cardStatus);
      if (state.atlasTopic >= 0) mobileGalaxy.filterTopic = state.atlasTopic;
      mobileGalaxy.start();
      document.getElementById("btnMGalaxyDemo").onclick = function (e) {
        mobileGalaxy.demoLitMode = !mobileGalaxy.demoLitMode;
        e.currentTarget.classList.toggle("active", mobileGalaxy.demoLitMode);
      };
      return;
    } else if (mobileGalaxy) {
      mobileGalaxy.stop();
    }

    const q = state.atlasSearch.trim().toLowerCase();
    const matches = [];
    for (let i = 0; i < INDEX.words.length; i++) {
      const r = INDEX.words[i];
      if (!matchesScopeCefr(r[4], state.atlasCefr)) continue;
      if (state.atlasTopic >= 0 && r[5] !== state.atlasTopic) continue;
      const st = cardStatus(r[0]);
      if (state.atlasStatus === "starred" && !state.starred[r[0]]) continue;
      if (state.atlasStatus === "learned" && st !== 1 && st !== 2) continue;
      if (state.atlasStatus === "new" && st !== 0) continue;
      if (q) {
        if (r[1].toLowerCase().indexOf(q) === -1 && r[2].toLowerCase().indexOf(q) === -1 && (!r[7] || r[7].toLowerCase().indexOf(q) === -1)) continue;
      }
      matches.push(i);
    }

    document.getElementById("mAtlasCountTxt").textContent = "共 " + matches.length.toLocaleString() + " 個單字";
    const slice = matches.slice(0, state.atlasLimit);

    if (state.atlasMode === "list") {
      body.innerHTML = '<div style="display:flex;flex-direction:column;gap:8px;margin-top:10px;">' +
        slice.map(function (idx) {
          const r = INDEX.words[idx];
          return '<div class="s-row" data-tap-idx="' + idx + '" style="display:flex;justify-content:space-between;align-items:center;cursor:pointer;">' +
            '<div style="min-width:0;flex:1;">' +
              '<div><strong style="font-family:var(--serif);font-size:17px;">' + esc(r[1]) + '</strong> ' +
              '<span class="badge-cefr">' + INDEX.cefr[r[4]] + '</span></div>' +
              '<div style="font-size:13px;color:var(--ink-2);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">' + esc(r[2]) + '</div>' +
            '</div>' +
            '<span style="color:var(--ink-3);font-size:14px;">›</span>' +
          '</div>';
        }).join("") + '</div>';
    } else {
      body.innerHTML = '<div class="m-grid-2">' +
        slice.map(function (idx) {
          const r = INDEX.words[idx];
          const st = cardStatus(r[0]);
          const mark = st === 2 ? " ✨" : (state.starred[r[0]] ? " ⭐" : "");
          return '<div class="m-wcard" data-tap-idx="' + idx + '">' +
            '<div class="m-wcard-img">' +
              imgHtml(r[0], "thumb", r[1], 'loading="lazy"') +
              '<span class="m-wcard-tag">' + INDEX.cefr[r[4]] + mark + '</span>' +
            '</div>' +
            '<div class="m-wcard-body">' +
              '<div class="m-wcard-w">' + esc(r[1]) + '</div>' +
              '<div class="m-wcard-zh">' + esc(r[2]) + '</div>' +
            '</div>' +
          '</div>';
        }).join("") + '</div>';
    }

    body.querySelectorAll("[data-tap-idx]").forEach(function (el) {
      el.onclick = function () { openWordSheet(parseInt(el.getAttribute("data-tap-idx"), 10)); };
    });

    if (moreBtn) {
      moreBtn.style.display = matches.length > state.atlasLimit ? "block" : "none";
      moreBtn.onclick = function () { state.atlasLimit += 36; renderAtlasTab(); };
    }
  }

  // =========================================================================
  // TAB 3: 書房 (Bite-Sized Graded Bilingual Reading)
  // =========================================================================
  function renderReadTab() {
    const listEl = document.getElementById("mStorySelector");
    listEl.innerHTML = window.IELTS_PASSAGES.map(function (p, i) {
      return '<button class="m-pill ' + (state.activeStoryIdx === i ? "active" : "") + '" data-story-i="' + i + '">' +
        esc(p.zhTitle.slice(0, 10)) + '…</button>';
    }).join("");
    listEl.querySelectorAll("[data-story-i]").forEach(function (b) {
      b.onclick = function () { state.activeStoryIdx = parseInt(b.getAttribute("data-story-i"), 10); renderReadTab(); };
    });

    const p = window.IELTS_PASSAGES[state.activeStoryIdx] || window.IELTS_PASSAGES[0];
    const zhs = STORY_TRANSLATIONS[p.id] || [];
    document.getElementById("mReadTitle").textContent = p.title;
    document.getElementById("mReadZhTitle").textContent = p.zhTitle;
    document.getElementById("btnToggleStoryZh").textContent = state.showStoryZh ? "🙈 隱藏段落中譯" : "📖 顯示段落中譯";
    document.getElementById("btnToggleStoryZh").onclick = function () {
      state.showStoryZh = !state.showStoryZh;
      renderReadTab();
    };

    const html = p.paragraphs.map(function (para, pIdx) {
      const tokens = para.split(/([A-Za-z][A-Za-z'-]*)/g);
      const enHtml = tokens.map(function (tok) {
        if (!/^[A-Za-z]/.test(tok) || tok.length < 3) return esc(tok);
        const idx = window.AtlasLemmatizer.resolveWordIndex(tok, wordToIdx);
        if (idx < 0) return esc(tok);
        const cefrIdx = INDEX.words[idx][4];
        return '<span class="' + (cefrIdx >= 2 ? 'hl-b12' : 'tap-w') + '" data-story-widx="' + idx + '">' + esc(tok) + '</span>';
      }).join("");
      const zhBlock = (state.showStoryZh && zhs[pIdx])
        ? '<div style="font-family:var(--sans);font-size:13.5px;color:var(--ink-2);margin:-6px 0 16px;padding-left:10px;border-left:2px solid var(--gold);">' + esc(zhs[pIdx]) + '</div>'
        : "";
      return "<p>" + enHtml + "</p>" + zhBlock;
    }).join("");

    const body = document.getElementById("mReadBody");
    body.innerHTML = html;
    body.querySelectorAll("[data-story-widx]").forEach(function (sp) {
      sp.onclick = function () { openWordSheet(parseInt(sp.getAttribute("data-story-widx"), 10)); };
    });
  }

  // =========================================================================
  // TAB 4: 練習 (Quick Single-Thumb Mini Drills & Mistake Book Review)
  // =========================================================================
  async function renderPracticeTab() {
    document.querySelectorAll("[data-dmode]").forEach(function (b) {
      b.classList.toggle("active", b.getAttribute("data-dmode") === state.drillMode);
      b.onclick = function () {
        state.drillMode = b.getAttribute("data-dmode");
        renderPracticeTab();
      };
    });

    const stage = document.getElementById("mDrillStage");
    const pool = [];
    if (state.drillMode === "mistakes") {
      Object.keys(state.starred).forEach(function (id) {
        if (state.starred[id] && idToIdx.has(id)) pool.push(idToIdx.get(id));
      });
      if (pool.length === 0) {
        stage.innerHTML =
          '<div style="text-align:center;padding:30px 14px;">' +
            '<div style="font-size:38px;">✨</div>' +
            '<div style="font-weight:700;margin-top:8px;">目前錯詞／收藏本是空的！</div>' +
            '<p style="font-size:13px;color:var(--ink-2);margin-top:4px;">在每日背詞中答錯或點按 ☆ 收藏的單字，都會自動收錄在這裡供妳隨時強化。</p>' +
          '</div>';
        return;
      }
    } else {
      for (let i = 0; i < INDEX.words.length; i++) {
        if (matchesScopeCefr(INDEX.words[i][4], state.levelScope)) pool.push(i);
      }
    }

    const targetIdx = pool[Math.floor(Math.random() * pool.length)];
    const entry = await getEntry(targetIdx);
    const row = INDEX.words[targetIdx];
    const opts = pickClozeDistractors(targetIdx);

    document.getElementById("mDrillScoreTxt").textContent = "已答對 " + state.drillRight + " / " + state.drillCount + " 題";

    if (state.drillMode === "spell") {
      const hintMask = entry.w[0] + " " + entry.w.slice(1).replace(/[a-zA-Z]/g, "_ ");
      stage.innerHTML =
        '<div class="study-illust" style="max-height:190px;">' + imgHtml(entry.id, "img", "spell", "") + '</div>' +
        '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;">' +
          '<span class="badge-cefr">' + entry.cefr + '</span>' +
          '<button class="mini-pill" id="btnDrillAudio" style="cursor:pointer;">🔊 重聽發音 ' + esc(entry.us || "") + '</button>' +
        '</div>' +
        '<div class="s-row"><span class="s-pos">' + esc(entry.senses[0].pos) + '</span><span class="s-zh">' + esc(entry.senses[0].zh) + '</span></div>' +
        '<div style="font-family:var(--mono);font-size:14px;color:var(--gold);text-align:center;margin:12px 0 8px;">' + esc(hintMask) + '（' + entry.w.length + ' 字母）</div>' +
        '<form id="mSpellForm" style="display:flex;gap:8px;">' +
          '<input type="text" id="mSpellInp" class="m-search" style="padding-left:14px;font-family:var(--mono);font-size:17px;text-align:center;" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="輸入單字拼寫…">' +
          '<button type="submit" class="btn-next-step" style="flex:0 0 88px;height:44px;font-size:14px;">送出</button>' +
        '</form>' +
        '<div id="mDrillFb"></div>';

      speakWord(entry.id, entry.w, state.accent, row[6]);
      document.getElementById("btnDrillAudio").onclick = function () { speakWord(entry.id, entry.w, state.accent, row[6]); };
      document.getElementById("mSpellForm").onsubmit = function (e) {
        e.preventDefault();
        const val = document.getElementById("mSpellInp").value.trim().toLowerCase();
        const ok = val === entry.w.toLowerCase();
        state.drillCount++;
        if (ok) { state.drillRight++; window.AtlasAudio.playChime("correct"); }
        else { state.starred[entry.id] = true; window.AtlasAudio.playChime("wrong"); saveState(); }
        speakWord(entry.id, entry.w, state.accent, row[6]);
        document.getElementById("mDrillFb").innerHTML =
          '<div class="quiz-explain-card">' +
            '<strong>' + (ok ? "✓ 拼寫完全正確！" : "✦ 正確拼法：" + esc(entry.w)) + '</strong>' +
            '<button class="btn-next-step" id="btnNextDrill" style="margin-top:10px;height:42px;font-size:14px;">下一題 →</button>' +
          '</div>';
        document.getElementById("btnNextDrill").onclick = renderPracticeTab;
      };
      return;
    }

    const ex = (entry.ex && entry.ex[0]) ? entry.ex[0] : { en: entry.w, zh: "" };
    const isVisual = state.drillMode === "visual";
    stage.innerHTML =
      '<div class="study-illust" style="max-height:190px;">' + imgHtml(entry.id, "img", "drill", "") + '</div>' +
      (isVisual
        ? '<div class="s-row"><span class="s-pos">' + esc(entry.senses[0].pos) + '</span><span class="s-zh">' + esc(entry.senses[0].zh) + '</span><div class="s-en">' + esc(entry.senses[0].en) + '</div></div>'
        : '<div class="cloze-sentence">' + makeBlankedSentenceHtml(ex.en, entry.w, null) + '</div><div class="cloze-zh-hint">' + esc(ex.zh) + '</div>') +
      '<div class="thumb-options">' +
        opts.map(function (oIdx, k) {
          return '<button class="thumb-opt" data-dopt="' + oIdx + '"><span class="num-box">' + (k + 1) + '</span><span>' + esc(INDEX.words[oIdx][1]) + '</span></button>';
        }).join("") +
      '</div>' +
      '<div id="mDrillFb"></div>';

    stage.querySelectorAll("[data-dopt]").forEach(function (btn) {
      btn.onclick = function () {
        const picked = parseInt(btn.getAttribute("data-dopt"), 10);
        const ok = picked === targetIdx;
        stage.querySelectorAll("[data-dopt]").forEach(function (b) {
          b.disabled = true;
          const bi = parseInt(b.getAttribute("data-dopt"), 10);
          if (bi === targetIdx) b.classList.add("correct");
          else if (bi === picked && !ok) b.classList.add("wrong");
        });
        state.drillCount++;
        if (ok) { state.drillRight++; window.AtlasAudio.playChime("correct"); }
        else { state.starred[entry.id] = true; window.AtlasAudio.playChime("wrong"); saveState(); }
        speakWord(entry.id, entry.w, state.accent, row[6]);
        document.getElementById("mDrillScoreTxt").textContent = "已答對 " + state.drillRight + " / " + state.drillCount + " 題";
        document.getElementById("mDrillFb").innerHTML =
          '<div class="quiz-explain-card">' +
            '<strong>' + (ok ? "✓ 答對了！" : "✦ 正確答案：" + esc(entry.w)) + '</strong> · ' + esc(entry.senses[0].zh) +
            '<button class="btn-next-step" id="btnNextDrill" style="margin-top:10px;height:42px;font-size:14px;">下一題 →</button>' +
          '</div>';
        document.getElementById("btnNextDrill").onclick = renderPracticeTab;
      };
    });
  }

  // =========================================================================
  // TAB 5: 我的 (Stats, 7-Day FSRS Forecast, 16-Week Heatmap & Settings)
  // =========================================================================
  function renderMeTab() {
    const st = getStats();
    const acc = state.firstTryTotal > 0 ? Math.round((state.firstTryRight / state.firstTryTotal) * 100) + "%" : "—";
    document.getElementById("meKpiStreak").textContent = state.streak + "天";
    document.getElementById("meKpiLearned").textContent = String(st.learned);
    document.getElementById("meKpiMastered").textContent = String(st.mastered);
    document.getElementById("meKpiAcc").textContent = acc;
    document.getElementById("meKpiStarred").textContent = String(st.starred);

    // Count B1 & B2 mastery specifically
    let b1Tot = 0, b1Done = 0, b2Tot = 0, b2Done = 0;
    INDEX.words.forEach(function (r) {
      if (r[4] === 2) { b1Tot++; if (cardStatus(r[0]) >= 1) b1Done++; }
      if (r[4] === 3) { b2Tot++; if (cardStatus(r[0]) >= 1) b2Done++; }
    });
    document.getElementById("meKpiB12").textContent = (b1Done + b2Done) + "/" + (b1Tot + b2Tot);

    // 7-Day FSRS Review Forecast
    const DAY = 86400000;
    const startOfToday = new Date(todayKey()).getTime();
    const buckets = [0, 0, 0, 0, 0, 0, 0];
    Object.keys(state.cards).forEach(function (id) {
      const c = state.cards[id];
      if (!c || !c.reps) return;
      const diffDays = Math.floor((c.due - startOfToday) / DAY);
      if (diffDays <= 0) buckets[0]++;
      else if (diffDays < 7) buckets[diffDays]++;
    });
    const maxB = Math.max(5, Math.max.apply(null, buckets));
    const labels = ["今天", "明天"];
    for (let d = 2; d < 7; d++) {
      const dt = new Date(startOfToday + d * DAY);
      labels.push((dt.getMonth() + 1) + "/" + dt.getDate());
    }
    document.getElementById("meForecastChart").innerHTML = buckets.map(function (cnt, i) {
      const h = Math.max(4, Math.round((cnt / maxB) * 44));
      return '<div class="f-col">' +
        '<span style="font-size:11.5px;font-family:var(--mono);font-weight:700;">' + cnt + '</span>' +
        '<div class="f-bar-wrap"><div class="f-bar" style="height:' + h + 'px;opacity:' + (cnt > 0 ? 1 : 0.25) + '"></div></div>' +
        '<span style="font-size:11px;color:var(--ink-3);">' + labels[i] + '</span>' +
      '</div>';
    }).join("");

    // Past 64 Days Compact Heatmap (16x4)
    const cells = [];
    for (let back = 63; back >= 0; back--) {
      const dt = new Date(Date.now() - back * DAY);
      const key = dt.getFullYear() + "-" + String(dt.getMonth() + 1).padStart(2, "0") + "-" + String(dt.getDate()).padStart(2, "0");
      const cnt = state.historyDays[key] || (key === todayKey() && st.learned > 0 ? st.learned : 0);
      const cls = cnt >= 25 ? "l3" : cnt >= 12 ? "l2" : cnt > 0 ? "l1" : "";
      cells.push('<div class="hm-cell ' + cls + '" title="' + key + ': ' + cnt + ' 詞"></div>');
    }
    document.getElementById("meHeatmapGrid").innerHTML = cells.join("");

    // Settings Sync: Daily Quota (15 / 20 / 25 / 30 + Stepper)
    document.getElementById("meQuotaVal").textContent = state.dailyQuota;
    document.querySelectorAll("[data-qseg]").forEach(function (b) {
      b.classList.toggle("active", parseInt(b.getAttribute("data-qseg"), 10) === state.dailyQuota);
      b.onclick = function () {
        updateDailyQuota(parseInt(b.getAttribute("data-qseg"), 10));
        renderMeTab();
      };
    });

    // Level Scope Cards
    document.querySelectorAll("[data-lscope]").forEach(function (card) {
      card.classList.toggle("active", card.getAttribute("data-lscope") === state.levelScope);
      card.onclick = function () {
        state.levelScope = card.getAttribute("data-lscope");
        buildSessionPlan(true);
        saveState();
        renderMeTab();
        showToast("🎯 已切換範圍：" + scopeLabel(state.levelScope));
      };
    });

    document.getElementById("meAccentSelect").value = state.accent;
    document.getElementById("meAutoSpeakChk").checked = !!state.autoSpeak;
    document.getElementById("meShowClozeZhChk").checked = !!state.showClozeZh;
  }

  function updateDailyQuota(newQ) {
    state.dailyQuota = Math.max(5, Math.min(100, newQ));
    buildSessionPlan(true);
    saveState();
    showToast("📅 已設定為每日 " + state.dailyQuota + " 個新單字");
  }

  // ---------- Tab Navigation & Global Wiring ----------
  function switchTab(tab) {
    state.activeTab = tab;
    if (mobileGalaxy && tab !== "atlas") mobileGalaxy.stop();

    document.querySelectorAll(".b-tab").forEach(function (b) {
      b.classList.toggle("active", b.getAttribute("data-tab") === tab);
    });
    document.querySelectorAll(".m-view").forEach(function (v) {
      v.classList.toggle("active", v.id === "tab-" + tab);
    });

    window.scrollTo({ top: 0, behavior: "instant" });
    if (tab === "today") renderTodayTab();
    if (tab === "atlas") renderAtlasTab();
    if (tab === "read") renderReadTab();
    if (tab === "practice") renderPracticeTab();
    if (tab === "me") renderMeTab();
  }

  function applyTheme(t) {
    state.theme = t;
    document.documentElement.setAttribute("data-theme", t);
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) metaTheme.setAttribute("content", t === "light" ? "#f6f1e7" : "#0b1020");
    document.getElementById("btnThemeTop").textContent = t === "light" ? "🌙" : "☀️";
    saveState();
  }

  function init() {
    loadState();
    initMaps();
    applyTheme(state.theme);

    // Bottom 5 tabs
    document.querySelectorAll(".b-tab").forEach(function (btn) {
      btn.onclick = function () { switchTab(btn.getAttribute("data-tab")); };
    });

    // Top bar utilities
    document.getElementById("btnSearchTop").onclick = function () {
      switchTab("atlas");
      setTimeout(function () { document.getElementById("mAtlasSearchInp").focus(); }, 80);
    };
    document.getElementById("btnAmbientTop").onclick = cycleAmbient;
    document.getElementById("btnAmbientLearn").onclick = cycleAmbient;
    document.getElementById("btnThemeTop").onclick = function () {
      applyTheme(state.theme === "dark" ? "light" : "dark");
    };

    // Quick chips on Today
    document.getElementById("chipCurrentScope").onclick = function () { switchTab("me"); };
    document.getElementById("chipCurrentQuota").onclick = function () {
      const cycle = [20, 25, 30];
      const next = cycle[(cycle.indexOf(state.dailyQuota) + 1) % cycle.length];
      updateDailyQuota(next);
      renderTodayTab();
    };

    // Learn overlay close
    document.getElementById("btnCloseLearn").onclick = closeLearnSession;

    // Word Sheet backdrop close
    document.getElementById("wordSheetBackdrop").onclick = function (e) {
      if (e.target.id === "wordSheetBackdrop") e.currentTarget.classList.remove("open");
    };

    // Atlas search
    const sInp = document.getElementById("mAtlasSearchInp");
    let stTimer = null;
    sInp.oninput = function () {
      clearTimeout(stTimer);
      stTimer = setTimeout(function () {
        state.atlasSearch = sInp.value;
        state.atlasLimit = 36;
        renderAtlasTab();
      }, 90);
    };

    // Me Settings controls
    document.getElementById("btnQuotaMinus").onclick = function () {
      updateDailyQuota(state.dailyQuota - 5);
      renderMeTab();
    };
    document.getElementById("btnQuotaPlus").onclick = function () {
      updateDailyQuota(state.dailyQuota + 5);
      renderMeTab();
    };
    document.getElementById("meAccentSelect").onchange = function (e) {
      state.accent = e.target.value;
      saveState();
      showToast(state.accent === "us" ? "🇺🇸 已設為美音優先" : "🇬🇧 已設為英音優先");
    };
    document.getElementById("meAutoSpeakChk").onchange = function (e) {
      state.autoSpeak = e.target.checked;
      saveState();
    };
    document.getElementById("meShowClozeZhChk").onchange = function (e) {
      state.showClozeZh = e.target.checked;
      saveState();
    };

    // Backup Export / Import
    document.getElementById("btnMeExport").onclick = function () {
      const payload = {
        shared: JSON.parse(localStorage.getItem(STORAGE_KEY) || "{}"),
        mobile: JSON.parse(localStorage.getItem(MOBILE_KEY) || "{}")
      };
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "word-atlas-backup-" + todayKey() + ".json";
      document.body.appendChild(a);
      a.click();
      setTimeout(function () { URL.revokeObjectURL(url); a.remove(); }, 300);
      showToast("💾 已匯出學習備份檔");
    };

    document.getElementById("inpMeImport").onchange = function (e) {
      const f = e.target.files && e.target.files[0];
      if (!f) return;
      const r = new FileReader();
      r.onload = function () {
        try {
          const data = JSON.parse(r.result);
          if (data.shared) localStorage.setItem(STORAGE_KEY, JSON.stringify(data.shared));
          if (data.mobile) localStorage.setItem(MOBILE_KEY, JSON.stringify(data.mobile));
          loadState();
          switchTab("me");
          showToast("✅ 已成功還原學習紀錄！");
        } catch (_) {
          showToast("❌ 備份檔格式不正確");
        }
      };
      r.readAsText(f);
    };

    switchTab("today");
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
