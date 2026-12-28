/* ==========================================================================
   英語星空 · 國中五冊全方位學習應用 (js/junior_app.js)
   2,284 單字插畫 · 224 段課文逐句點讀 · 108 文法句型考點(639題) · 276 篇會考閱讀
   ========================================================================== */
(function () {
  "use strict";

  const STORAGE_KEY = "junior_starry_sky_tw_v1";

  const BOOKS = [
    { id: "7a", name: "國一上（七上）", short: "國一上", words: 285, cover: "brand/book-7a.webp" },
    { id: "7b", name: "國一下（七下）", short: "國一下", words: 453, cover: "brand/book-7b.webp" },
    { id: "8a", name: "國二上（八上）", short: "國二上", words: 538, cover: "brand/book-8a.webp" },
    { id: "8b", name: "國二下（八下）", short: "國二下", words: 554, cover: "brand/book-8b.webp" },
    { id: "9",  name: "國三全（九年級）", short: "國三全", words: 454, cover: "brand/book-9.webp" }
  ];

  const BADGE_DEFS = [
    { id: "first5", img: "badges/checkins.webp", name: "初點星光", desc: "學會前 5 個單字", need: function (st) { return st.learned >= 5; } },
    { id: "w50", img: "badges/answers.webp", name: "五十星芒", desc: "累計點亮 50 個單字", need: function (st) { return st.learned >= 50; } },
    { id: "w200", img: "badges/excellent.webp", name: "星河行者", desc: "累計點亮 200 個單字", need: function (st) { return st.learned >= 200; } },
    { id: "lesson1", img: "badges/music.webp", name: "開口朗讀", desc: "完成課文點讀跟讀", need: function (st) { return st.lessonsPlayed >= 1; } },
    { id: "gram5", img: "badges/perfect.webp", name: "文法破關", desc: "答對 5 題文法考點", need: function (st) { return st.grammarRight >= 5; } },
    { id: "read1", img: "badges/challenges.webp", name: "閱讀挑戰者", desc: "完成 1 篇會考閱讀測驗", need: function (st) { return st.readingDone >= 1; } },
    { id: "fact3", img: "badges/facts.webp", name: "冷知識達人", desc: "收集 3 張英語冷知識卡", need: function (st) { return st.factsSeen >= 3; } },
    { id: "streak3", img: "badges/chests.webp", name: "連勝寶箱", desc: "連續學習 3 天", need: function (st) { return st.streak >= 3; } }
  ];

  const RAW_OWN_BASE = "https://raw.githubusercontent.com/yienou/flashcard01/main/junior_starry_sky/";
  const RAW_UPSTREAM_BASE = "https://raw.githubusercontent.com/wenchester8-droid/english-starry-sky/main/public/";
  const GJ_BASE = "https://gjenglish.com/";

  window.__jssImgFb = function (el, relPath) {
    const step = parseInt(el.getAttribute("data-fb") || "0", 10);
    if (step === 0) { el.setAttribute("data-fb", "1"); el.src = RAW_OWN_BASE + relPath; }
    else if (step === 1) { el.setAttribute("data-fb", "2"); el.src = RAW_UPSTREAM_BASE + relPath; }
    else if (step === 2) { el.setAttribute("data-fb", "3"); el.src = GJ_BASE + relPath; }
  };

  function esc(s) {
    return String(s == null ? "" : s)
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  }

  function relAtlasImgPath(book, id, kind) {
    return "atlas/" + (book === "7a" ? "" : book + "/") + kind + "/" + encodeURIComponent(id) + ".webp";
  }

  function atlasImgTag(book, id, kind, alt, extra) {
    const rel = relAtlasImgPath(book, id, kind);
    return '<img src="' + rel + '" alt="' + esc(alt || id) + '" ' + (extra || "") +
      ' onerror="window.__jssImgFb&&window.__jssImgFb(this,\'' + rel.replace(/'/g, "\\'") + '\')">';
  }

  function assetImgTag(rel, alt, extra) {
    return '<img src="' + esc(rel) + '" alt="' + esc(alt || "") + '" ' + (extra || "") +
      ' onerror="window.__jssImgFb&&window.__jssImgFb(this,\'' + rel.replace(/'/g, "\\'") + '\')">';
  }

  const state = {
    theme: "dark",
    book: "7a",
    dailyQuota: 15,         // Junior high sweet spot: 15 words (~10 mins), adjustable 10/15/20/25
    activeTab: "today",     // 'today' | 'atlas' | 'lessons' | 'reading' | 'me'

    cards: {},              // { '7a:unit': FSRSCard }
    starred: {},            // { '7a:unit': true }
    grammarMistakes: {},    // { '7a:su1-greet:0': true }
    readingSolved: {},      // { articleId: score }
    streak: 1,
    lastStudyDate: "",
    lessonsPlayed: 0,
    grammarRight: 0,
    factsSeen: 1,
    factIdx: 0,

    session: null,          // { date, book, pos, newIndices, dueKeys, steps, completed }

    // Atlas tab
    atlasSearch: "",
    atlasCrossBook: false,
    atlasUnit: -1,
    atlasTopic: -1,
    atlasStatus: "all",
    atlasView: "grid",      // 'grid' | 'list' | 'galaxy'
    atlasLimit: 36,

    // Lessons & Grammar tab
    bookSubmode: "lessons", // 'lessons' | 'points'
    lessonUnitIdx: 0,
    lessonIdx: 0,
    showLessonZh: true,
    playingLineIdx: -1,
    autoPlaySeq: false,

    pointUnitFilter: "ALL",
    pointCatFilter: "ALL",
    activePoint: null,      // opened grammar point object

    // Reading Challenge tab
    readingFilter: "ALL",   // 'ALL' | 'ok' | 'stretch' | 'hard'
    readingQuery: "",
    readingLimit: 20,
    activeArticle: null
  };

  const pendingScripts = {};

  function todayKey() {
    const d = new Date();
    return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
  }

  function toast(msg) {
    const el = document.getElementById("jToast");
    if (!el) return;
    el.textContent = msg;
    el.classList.add("show");
    clearTimeout(toast._t);
    toast._t = setTimeout(function () { el.classList.remove("show"); }, 2200);
  }

  function cardKey(book, id) { return book + ":" + id; }

  function bookMeta(id) {
    return BOOKS.find(function (b) { return b.id === id; }) || BOOKS[0];
  }

  function bookIndex(book) {
    return (window.JSS_INDICES && window.JSS_INDICES[book]) || window.JSS_INDICES["7a"];
  }

  // ---------- Storage ----------
  function loadStorage() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const s = JSON.parse(raw);
        ["theme", "book", "dailyQuota", "cards", "starred", "grammarMistakes",
         "readingSolved", "streak", "lastStudyDate", "lessonsPlayed",
         "grammarRight", "factsSeen", "factIdx", "session"].forEach(function (k) {
          if (s[k] !== undefined) state[k] = s[k];
        });
      }
    } catch (_) {}
    if (state.session && (state.session.date !== todayKey() || state.session.book !== state.book)) {
      state.session = null;
    }
  }

  function saveStorage() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({
        theme: state.theme,
        book: state.book,
        dailyQuota: state.dailyQuota,
        cards: state.cards,
        starred: state.starred,
        grammarMistakes: state.grammarMistakes,
        readingSolved: state.readingSolved,
        streak: state.streak,
        lastStudyDate: state.lastStudyDate,
        lessonsPlayed: state.lessonsPlayed,
        grammarRight: state.grammarRight,
        factsSeen: state.factsSeen,
        factIdx: state.factIdx,
        session: state.session
      }));
    } catch (_) {}
  }

  // ---------- Dynamic Zero-CORS Script Loaders ----------
  function loadScriptOnce(src) {
    if (pendingScripts[src]) return pendingScripts[src];
    pendingScripts[src] = new Promise(function (resolve, reject) {
      const s = document.createElement("script");
      s.src = src;
      s.onload = resolve;
      s.onerror = function (e) { delete pendingScripts[src]; reject(e); };
      document.head.appendChild(s);
    });
    return pendingScripts[src];
  }

  async function getWordEntry(book, wordIdx) {
    const idx = bookIndex(book);
    if (!idx || wordIdx < 0 || wordIdx >= idx.words.length) return null;
    const chunkSize = idx.chunk || 100;
    const cNum = Math.floor(wordIdx / chunkSize);
    const off = wordIdx % chunkSize;
    if (!(window.JSS_CHUNKS && window.JSS_CHUNKS[book] && window.JSS_CHUNKS[book][cNum])) {
      const path = "atlas/" + (book === "7a" ? "" : book + "/") + "entries-tw/" + cNum + ".js";
      await loadScriptOnce(path);
    }
    return (window.JSS_CHUNKS && window.JSS_CHUNKS[book] && window.JSS_CHUNKS[book][cNum][off]) || null;
  }

  async function getBookData(book, kind) {
    const k = book + "-" + kind;
    if (window.JSS_DATA && window.JSS_DATA[k]) return window.JSS_DATA[k];
    await loadScriptOnce("data/" + k + "-tw.js");
    return (window.JSS_DATA && window.JSS_DATA[k]) || null;
  }

  async function getReadingData() {
    if (window.JSS_READING) return window.JSS_READING;
    await loadScriptOnce("data/reading-tw.js");
    return window.JSS_READING || { articles: [] };
  }

  function getGlobalStats() {
    let learned = 0, mastered = 0, due = 0;
    const now = Date.now();
    const learnedLowerSet = new Set();
    Object.keys(state.cards).forEach(function (ck) {
      const c = state.cards[ck];
      if (c && c.reps > 0) {
        learned++;
        if (window.JuniorFSRS.isMastered(c)) mastered++;
        if (c.due <= now) due++;
        const parts = ck.split(":");
        if (parts[1]) learnedLowerSet.add(parts[1].toLowerCase());
      }
    });
    return {
      learned: learned,
      mastered: mastered,
      due: due,
      learnedSet: learnedLowerSet,
      streak: state.streak,
      lessonsPlayed: state.lessonsPlayed,
      grammarRight: state.grammarRight,
      readingDone: Object.keys(state.readingSolved).length,
      factsSeen: state.factsSeen
    };
  }

  function getBookLearnedCount(book) {
    const idx = bookIndex(book);
    let c = 0;
    idx.words.forEach(function (r) {
      const card = state.cards[cardKey(book, r[0])];
      if (card && card.reps > 0) c++;
    });
    return c;
  }

  // ---------- Book Picker Bottom Sheet ----------
  function updateTopBookHeader() {
    const bm = bookMeta(state.book);
    document.getElementById("topBookName").textContent = bm.short;
    const done = getBookLearnedCount(state.book);
    document.getElementById("topBookProg").textContent = done + "/" + bm.words;
  }

  function openBookPicker() {
    const sheet = document.getElementById("jSheetMask");
    const body = document.getElementById("jSheetBody");
    body.innerHTML =
      '<div style="font-size:16px;font-weight:800;margin-bottom:10px;">📚 選擇國中學期課本（隨時切換）</div>' +
      '<div class="book-pick-grid">' +
        BOOKS.map(function (b) {
          const done = getBookLearnedCount(b.id);
          const pct = Math.round((done / b.words) * 100);
          return '<button class="book-pick-row ' + (state.book === b.id ? "active" : "") + '" data-pick-book="' + b.id + '">' +
            assetImgTag(b.cover, b.name, "") +
            '<div style="flex:1;">' +
              '<div style="font-weight:800;font-size:15.5px;">' + esc(b.name) + '</div>' +
              '<div style="font-size:12px;color:var(--ink-2);margin-top:2px;">共 ' + b.words + ' 個單字 · 已點亮 ' + done + ' 詞 (' + pct + '%)</div>' +
            '</div>' +
            '<span style="color:var(--gold);font-weight:800;">' + (state.book === b.id ? "目前使用" : "切換 ›") + '</span>' +
          '</button>';
        }).join("") +
      '</div>';

    sheet.classList.add("open");
    body.querySelectorAll("[data-pick-book]").forEach(function (btn) {
      btn.onclick = function () {
        const nb = btn.getAttribute("data-pick-book");
        if (nb !== state.book) {
          state.book = nb;
          state.session = null;
          state.atlasUnit = -1;
          state.lessonUnitIdx = 0;
          state.lessonIdx = 0;
          state.activePoint = null;
          saveStorage();
          updateTopBookHeader();
          toast("📘 已切換至 " + bookMeta(nb).name);
        }
        sheet.classList.remove("open");
        switchTab(state.activeTab);
      };
    });
  }

  // =========================================================================
  // TAB 1: 🌟 今日 (Today 10-Min Study Plan + 5-Word Micro-Batch + Trivia)
  // =========================================================================
  function buildDailySession(force) {
    const tk = todayKey();
    if (!force && state.session && state.session.date === tk && state.session.book === state.book && state.session.steps.length > 0) {
      return state.session;
    }

    const idx = bookIndex(state.book);
    const now = Date.now();
    const dueIndices = [];
    const newIndices = [];

    for (let i = 0; i < idx.words.length; i++) {
      const id = idx.words[i][0];
      const c = state.cards[cardKey(state.book, id)];
      if (c && c.reps > 0) {
        if (c.due <= now && dueIndices.length < 15) dueIndices.push(i);
      } else if (newIndices.length < state.dailyQuota) {
        newIndices.push(i);
      }
    }

    const steps = [];
    dueIndices.forEach(function (wi) {
      steps.push({ mode: "cloze", wi: wi, review: true });
    });

    for (let s = 0; s < newIndices.length; s += 5) {
      const group = newIndices.slice(s, s + 5);
      group.forEach(function (wi) {
        steps.push({ mode: "expose", wi: wi });
      });
      group.forEach(function (wi, k) {
        steps.push({ mode: k % 2 === 0 ? "cloze" : "meaning", wi: wi, review: false });
      });
    }

    state.session = {
      date: tk,
      book: state.book,
      pos: 0,
      dueCount: dueIndices.length,
      newIndices: newIndices,
      steps: steps,
      completed: false
    };
    saveStorage();
    return state.session;
  }

  function drawStarCanvas() {
    const cv = document.getElementById("jHeroStars");
    if (!cv || !cv.parentElement) return;
    const rect = cv.parentElement.getBoundingClientRect();
    const w = Math.max(300, rect.width), h = Math.max(200, rect.height);
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    cv.width = Math.round(w * dpr);
    cv.height = Math.round(h * dpr);
    const ctx = cv.getContext("2d");
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    for (let i = 0; i < 42; i++) {
      const x = ((i * 73 + 19) % 97) / 97 * (w - 20) + 10;
      const y = ((i * 41 + 7) % 89) / 89 * (h * 0.62) + 8;
      const r = (i % 4 === 0) ? 1.8 : 1.1;
      ctx.beginPath();
      ctx.fillStyle = i % 3 === 0 ? "rgba(245, 198, 99, 0.72)" : "rgba(210, 225, 255, 0.45)";
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function renderTodayTab() {
    updateTopBookHeader();
    const bm = bookMeta(state.book);
    const idx = bookIndex(state.book);
    const sess = buildDailySession(false);
    const doneInBook = getBookLearnedCount(state.book);

    const now = new Date();
    const wdays = ["週日", "週一", "週二", "週三", "週四", "週五", "週六"];
    document.getElementById("jDateTxt").textContent = (now.getMonth() + 1) + "月" + now.getDate() + "日 · " + wdays[now.getDay()];
    document.getElementById("jStreakBadge").textContent = "🔥 連續 " + state.streak + " 天";

    document.getElementById("jHeroCover").src = bm.cover;
    document.getElementById("jHeroBookTitle").textContent = bm.name;
    document.getElementById("jHeroBookProg").textContent = "已點亮 " + doneInBook + " / " + bm.words + " 顆課本單字星";
    document.getElementById("jHeroNewNum").textContent = String(sess.newIndices.length);
    document.getElementById("jHeroDueTxt").textContent = sess.dueCount > 0 ? ("＋ 待複習 " + sess.dueCount) : "· 複習已清零";

    const rem = Math.max(0, sess.steps.length - sess.pos);
    const estMin = Math.max(1, Math.round(rem * 0.28));
    const cta = document.getElementById("btnJStartLearn");

    if (sess.completed || rem === 0) {
      document.getElementById("jHeroEst").textContent = "🎉 今日課本單字任務已完成！去聽聽課文點讀或挑戰閱讀吧！";
      cta.textContent = "➕ 再多學 10 個課本新詞 →";
      cta.onclick = function () {
        state.dailyQuota += 10;
        buildDailySession(true);
        openStudyOverlay();
      };
    } else if (sess.pos > 0) {
      document.getElementById("jHeroEst").textContent = "本輪還剩 " + rem + " 步 · 約 " + estMin + " 分鐘完成";
      cta.textContent = "繼續今日點亮（" + sess.pos + "/" + sess.steps.length + "）→";
      cta.onclick = openStudyOverlay;
    } else {
      document.getElementById("jHeroEst").textContent = "每天約 " + estMin + " 分鐘 · 5 詞一組「看圖聽原聲 → 趣味回想」";
      cta.textContent = "開始今日點亮 →";
      cta.onclick = openStudyOverlay;
    }

    document.getElementById("jHeroThumbs").innerHTML = sess.newIndices.slice(0, 5).map(function (wi) {
      const r = idx.words[wi];
      return atlasImgTag(state.book, r[0], "thumb", r[1], "");
    }).join("") + '<span style="font-size:12px;color:rgba(246,240,228,0.72);white-space:nowrap;margin-left:2px;">今日新詞</span>';

    document.getElementById("btnQuickSwitchBook").innerHTML = "📘 課本：<strong>" + esc(bm.short) + "</strong> · 換冊";
    document.getElementById("btnQuickQuota").innerHTML = "📅 每日 <strong>" + state.dailyQuota + " 詞</strong> ▾";

    // Trivia Card
    const facts = window.JSS_FACTS || [];
    if (facts.length > 0) {
      const f = facts[state.factIdx % facts.length];
      document.getElementById("jFactTitle").textContent = f.title;
      document.getElementById("jFactText").textContent = f.text;
    }

    requestAnimationFrame(drawStarCanvas);
  }

  // ---------- Full-Screen 5-Word Study Overlay ----------
  async function openStudyOverlay() {
    document.getElementById("jStudyOverlay").classList.add("open");
    document.body.style.overflow = "hidden";
    // Preload exams data for the golden exam-frequency banner!
    getBookData(state.book, "exams").catch(function () {});
    renderStudyStep();
  }

  function closeStudyOverlay() {
    window.JuniorAudio.stopAll();
    document.getElementById("jStudyOverlay").classList.remove("open");
    document.body.style.overflow = "";
    saveStorage();
    renderTodayTab();
  }

  function pickDistractorsInBook(targetWi) {
    const words = bookIndex(state.book).words;
    const pool = [];
    for (let i = 0; i < words.length; i++) {
      if (i !== targetWi) pool.push(i);
    }
    const opts = [targetWi];
    while (opts.length < 4 && pool.length > 0) {
      const pick = pool[Math.floor(Math.random() * pool.length)];
      if (opts.indexOf(pick) === -1) opts.push(pick);
    }
    return opts.sort(function () { return Math.random() - 0.5; });
  }

  function formatExamBannerHtml(examsObj, wordId) {
    if (!examsObj || !examsObj.words || !examsObj.words[wordId]) return "";
    const info = examsObj.words[wordId];
    const n = info.n || {};
    const total = (n.zk || 0) + (n.mock || 0) + (n.school || 0);
    if (total <= 0) return "";
    const hits = (info.h || []).slice(0, 3);
    return (
      '<div class="exam-freq-bar" id="examFreqToggle">' +
        '<div style="display:flex;justify-content:space-between;align-items:center;">' +
          '<span>🔥 <strong>大考高頻提示</strong>：在歷屆會考與模擬卷出現過 <strong>' + total + '</strong> 次</span>' +
          '<span style="color:var(--gold);font-weight:700;">看真題句 ▾</span>' +
        '</div>' +
        '<div class="exam-hits-list" id="examHitsBox">' +
          hits.map(function (h) {
            const hl = esc(h.t).replace(/【([^】]+)】/g, '<strong style="color:var(--gold);">[$1]</strong>');
            return '<div>• ' + hl + ' <span style="opacity:0.7;">(' + esc(h.sec || "試題") + ')</span></div>';
          }).join("") +
        '</div>' +
      '</div>'
    );
  }

  async function renderStudyStep() {
    const sess = state.session;
    const scroller = document.getElementById("jOvScroll");
    const footer = document.getElementById("jOvFooter");
    scroller.scrollTop = 0;

    if (!sess || sess.pos >= sess.steps.length) {
      if (sess) sess.completed = true;
      const tk = todayKey();
      if (state.lastStudyDate && state.lastStudyDate !== tk) {
        const diff = Math.round((new Date(tk) - new Date(state.lastStudyDate)) / 86400000);
        state.streak = diff === 1 ? state.streak + 1 : 1;
      }
      state.lastStudyDate = tk;
      state.factsSeen += 1;
      state.factIdx = (state.factIdx + 1) % Math.max(1, (window.JSS_FACTS || []).length);
      saveStorage();
      window.JuniorAudio.playChime("star");

      const f = (window.JSS_FACTS || [])[state.factIdx] || { title: "英語小知識", text: "每天十分鐘，把課本單字變成星空！" };
      document.getElementById("jOvProgFill").style.width = "100%";
      document.getElementById("jOvStepTxt").textContent = "完成";

      scroller.innerHTML =
        '<div style="text-align:center;padding:24px 8px 12px;">' +
          assetImgTag("brand/done.webp", "done", 'style="width:120px;height:120px;object-fit:contain;margin:0 auto;display:block;border-radius:20px;"') +
          '<h2 style="font-family:var(--serif);font-size:25px;margin-top:12px;">太棒了！今日單字全部點亮 ✨</h2>' +
          '<p style="font-size:13.5px;color:var(--ink-2);margin-top:4px;">FSRS 記憶系統已為妳安排好下次最佳複習時間。</p>' +
        '</div>' +
        '<div class="j-card" style="border-color:rgba(245,198,99,0.35);">' +
          '<div class="j-card-head"><span style="color:var(--gold);">🎁 解鎖新英語冷知識卡</span><span>#' + (state.factIdx + 1) + '</span></div>' +
          '<div style="font-weight:800;font-size:16px;margin-bottom:5px;">' + esc(f.title) + '</div>' +
          '<div style="font-size:13.5px;color:var(--ink-2);">' + esc(f.text) + '</div>' +
        '</div>';

      footer.innerHTML = '<button class="cta-pill" id="btnJDoneBack">回到今日首頁 ✓</button>';
      document.getElementById("btnJDoneBack").onclick = closeStudyOverlay;
      return;
    }

    const step = sess.steps[sess.pos];
    const idx = bookIndex(state.book);
    const row = idx.words[step.wi];
    const entry = await getWordEntry(state.book, step.wi);
    const examsObj = await getBookData(state.book, "exams");
    if (!entry) return;

    const pct = Math.round(((sess.pos + 1) / sess.steps.length) * 100);
    document.getElementById("jOvProgFill").style.width = pct + "%";
    document.getElementById("jOvStepTxt").textContent = (sess.pos + 1) + "/" + sess.steps.length;

    const ck = cardKey(state.book, entry.id);
    const starBtn = document.getElementById("btnJOvStar");
    starBtn.textContent = state.starred[ck] ? "⭐" : "☆";
    starBtn.onclick = function () {
      if (state.starred[ck]) delete state.starred[ck];
      else state.starred[ck] = true;
      starBtn.textContent = state.starred[ck] ? "⭐" : "☆";
      saveStorage();
    };

    if (step.mode === "expose") {
      const catLabel = (idx.topics[row[5]] && idx.topics[row[5]][1]) || "課本詞彙";
      scroller.innerHTML =
        '<div style="font-size:13px;font-weight:800;color:var(--gold);margin-bottom:8px;">● 初見新詞 · 看畫面記單字</div>' +
        '<div class="illust-43">' + atlasImgTag(state.book, entry.id, "img", entry.w, "") + '</div>' +
        '<div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;">' +
          '<span class="book-tag-pill">' + esc(entry.cefr || "Unit") + '</span>' +
          '<span class="pill-btn" style="padding:2px 9px;font-size:11.5px;">' + esc(catLabel) + '</span>' +
          (entry.page ? '<span style="font-size:11.5px;color:var(--ink-3);">課本 P.' + entry.page + '</span>' : '') +
        '</div>' +
        '<h1 style="font-family:var(--serif);font-size:34px;margin-top:6px;line-height:1.15;">' + esc(entry.w) + '</h1>' +
        '<div class="audio-2col">' +
          '<button class="aud-btn" id="btnJUk"><span>🔊</span><div><div style="font-size:11px;color:var(--ink-2);font-weight:700;">課本原聲</div><div style="font-family:var(--mono);font-size:12.5px;">' + esc(entry.uk || row[3] || "") + '</div></div></button>' +
          '<button class="aud-btn" id="btnJUs"><span>🔊</span><div><div style="font-size:11px;color:var(--ink-2);font-weight:700;">美式發音</div><div style="font-family:var(--mono);font-size:12.5px;">' + esc(entry.us || entry.uk || "") + '</div></div></button>' +
        '</div>' +
        '<div style="margin-top:12px;display:flex;flex-direction:column;gap:7px;">' +
          (entry.senses || []).map(function (s) {
            return '<div style="padding:10px 13px;border-radius:13px;background:var(--card);border:1px solid var(--line);">' +
              '<strong style="color:var(--coral);font-family:var(--mono);margin-right:6px;">' + esc(s.pos) + '</strong>' +
              '<strong style="font-size:16px;">' + esc(s.zh) + '</strong></div>';
          }).join("") +
        '</div>' +
        '<div style="margin-top:11px;display:flex;flex-direction:column;gap:8px;">' +
          (entry.ex || []).map(function (ex, i) {
            return '<div style="padding:11px 13px;border-radius:14px;background:var(--card);border:1px solid var(--line);">' +
              '<div style="display:flex;justify-content:space-between;font-size:11px;color:var(--ink-3);margin-bottom:4px;">' +
                '<span>' + esc(ex.src || (i === 0 ? "課本例句" : "會考實戰句")) + '</span>' +
                '<button class="pill-btn j-ex-aud" data-i="' + i + '" style="padding:1px 8px;font-size:11px;">🔊 朗讀</button>' +
              '</div>' +
              '<div style="font-size:15px;font-weight:600;">' + esc(ex.en) + '</div>' +
              '<div style="font-size:13px;color:var(--ink-2);margin-top:3px;">' + esc(ex.zh) + '</div>' +
            '</div>';
          }).join("") +
        '</div>' +
        formatExamBannerHtml(examsObj, entry.id);

      document.getElementById("btnJUk").onclick = function () { window.JuniorAudio.playWordAudio(state.book, entry.id, entry.w, "uk", row[6]); };
      document.getElementById("btnJUs").onclick = function () { window.JuniorAudio.playWordAudio(state.book, entry.id, entry.w, "us", row[6]); };
      scroller.querySelectorAll(".j-ex-aud").forEach(function (b) {
        b.onclick = function () {
          const i = parseInt(b.getAttribute("data-i"), 10) || 0;
          window.JuniorAudio.playWordAudio(state.book, entry.id, entry.ex[i].en, i === 0 ? "ex" : "ex2", row[6]);
        };
      });
      const freqToggle = document.getElementById("examFreqToggle");
      if (freqToggle) {
        freqToggle.onclick = function () {
          document.getElementById("examHitsBox").classList.toggle("open");
        };
      }

      window.JuniorAudio.playWordAudio(state.book, entry.id, entry.w, "uk", row[6]);

      footer.innerHTML =
        '<button class="pill-btn" id="btnJAlreadyKnow" style="height:50px;padding:0 14px;">已熟跳過</button>' +
        '<button class="cta-pill" id="btnJExposeNext" style="flex:1;">記住了，繼續 →</button>';

      document.getElementById("btnJExposeNext").onclick = function () {
        sess.pos++;
        saveStorage();
        renderStudyStep();
      };
      document.getElementById("btnJAlreadyKnow").onclick = function () {
        const c = window.JuniorFSRS.scheduleCard(state.cards[ck] || window.JuniorFSRS.initCard(ck), 4, Date.now());
        c.s = 21;
        state.cards[ck] = c;
        sess.pos++;
        saveStorage();
        toast("✨ 已標記熟練！");
        renderStudyStep();
      };
      return;
    }

    // Active-Recall Step: 'cloze' or 'meaning'
    const opts = pickDistractorsInBook(step.wi);
    const isMeaning = step.mode === "meaning";
    const ex0 = (entry.ex && entry.ex[0]) ? entry.ex[0] : { en: entry.w, zh: row[2] };
    const stem = entry.w.replace(/[^a-zA-Z]/g, "");
    const blankedEn = stem.length >= 2
      ? ex0.en.replace(new RegExp("\\b" + stem.slice(0, Math.max(2, stem.length - 1)) + "[a-zA-Z]*\\b", "i"), "________")
      : "________";

    scroller.innerHTML =
      '<div style="font-size:13px;font-weight:800;color:var(--sky);margin-bottom:8px;">● ' +
        (isMeaning ? "聽音看圖 · 選出正確意思" : "看圖，補全課本例句") + '</div>' +
      '<div class="illust-43">' + atlasImgTag(state.book, entry.id, "img", "quiz", "") + '</div>' +
      (isMeaning
        ? '<div style="text-align:center;margin:6px 0 10px;"><strong style="font-family:var(--serif);font-size:30px;">' + esc(entry.w) + '</strong> ' +
          '<button class="pill-btn" id="btnQuizAudio" style="margin-left:6px;">🔊 ' + esc(row[3] || "") + '</button></div>'
        : '<div style="font-size:17.5px;font-weight:700;text-align:center;line-height:1.5;">' + esc(blankedEn) + '</div>' +
          '<div style="font-size:13px;color:var(--ink-2);text-align:center;margin:4px 0 10px;">' + esc(ex0.zh) + '</div>') +
      '<div class="opt-stack">' +
        opts.map(function (owi, k) {
          const label = isMeaning ? idx.words[owi][2] : idx.words[owi][1];
          return '<button class="opt-btn" data-qopt="' + owi + '"><span class="opt-idx">' + (k + 1) + '</span><span>' + esc(label) + '</span></button>';
        }).join("") +
      '</div>' +
      '<div id="jQuizFb"></div>';

    if (isMeaning) {
      window.JuniorAudio.playWordAudio(state.book, entry.id, entry.w, "uk", row[6]);
      const qa = document.getElementById("btnQuizAudio");
      if (qa) qa.onclick = function () { window.JuniorAudio.playWordAudio(state.book, entry.id, entry.w, "uk", row[6]); };
    }

    footer.innerHTML = '<button class="pill-btn" id="btnJDontKnow" style="width:100%;height:48px;">想不起來，看答案並稍後再練</button>';

    function resolveQuiz(chosenWi) {
      const ok = chosenWi === step.wi;
      scroller.querySelectorAll("[data-qopt]").forEach(function (b) {
        b.disabled = true;
        const bi = parseInt(b.getAttribute("data-qopt"), 10);
        if (bi === step.wi) b.classList.add("correct");
        else if (bi === chosenWi && !ok) b.classList.add("wrong");
      });

      const prev = state.cards[ck] || window.JuniorFSRS.initCard(ck);
      if (ok) {
        window.JuniorAudio.playChime("correct");
        state.cards[ck] = window.JuniorFSRS.scheduleCard(prev, 3, Date.now());
      } else {
        window.JuniorAudio.playChime("wrong");
        state.starred[ck] = true;
        state.cards[ck] = window.JuniorFSRS.scheduleCard(prev, 1, Date.now());
        const ins = Math.min(sess.steps.length, sess.pos + 3);
        sess.steps.splice(ins, 0, { mode: isMeaning ? "cloze" : "meaning", wi: step.wi, review: true });
      }
      window.JuniorAudio.playWordAudio(state.book, entry.id, entry.w, "uk", row[6]);
      saveStorage();

      document.getElementById("jQuizFb").innerHTML =
        '<div class="j-card" style="margin-top:11px;background:var(--card-2);">' +
          '<strong style="color:' + (ok ? 'var(--mint)' : 'var(--coral)') + ';">' +
            (ok ? "✓ 答對了！點亮一顆星" : "✦ 正確答案：" + esc(entry.w) + "（" + esc(row[2]) + "）") +
          '</strong>' +
          '<div style="font-size:13px;color:var(--ink-2);margin-top:4px;">' + esc(ex0.en) + ' — ' + esc(ex0.zh) + '</div>' +
        '</div>';

      footer.innerHTML = '<button class="cta-pill" id="btnJQuizNext" style="' + (ok ? 'background:var(--mint);color:#08180e;' : '') + '">繼續 →</button>';
      document.getElementById("btnJQuizNext").onclick = function () {
        sess.pos++;
        saveStorage();
        renderStudyStep();
      };
    }

    scroller.querySelectorAll("[data-qopt]").forEach(function (b) {
      b.onclick = function () { resolveQuiz(parseInt(b.getAttribute("data-qopt"), 10)); };
    });
    document.getElementById("btnJDontKnow").onclick = function () { resolveQuiz(-1); };
  }

  // ---------- Word Detail Bottom Sheet ----------
  async function openWordSheet(book, wi) {
    const idx = bookIndex(book);
    const row = idx.words[wi];
    const entry = await getWordEntry(book, wi);
    const examsObj = await getBookData(book, "exams");
    if (!entry) return;

    const ck = cardKey(book, entry.id);
    const sheet = document.getElementById("jSheetMask");
    const body = document.getElementById("jSheetBody");

    body.innerHTML =
      '<div style="display:flex;gap:13px;align-items:center;">' +
        '<div style="width:94px;height:94px;border-radius:16px;overflow:hidden;flex-shrink:0;border:1px solid var(--line);">' +
          atlasImgTag(book, entry.id, "img", entry.w, 'style="width:100%;height:100%;object-fit:cover;"') +
        '</div>' +
        '<div style="flex:1;min-width:0;">' +
          '<div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap;">' +
            '<span class="book-tag-pill">' + esc(bookMeta(book).short) + ' · ' + esc(entry.cefr) + '</span>' +
            (entry.page ? '<span style="font-size:11px;color:var(--ink-3);">P.' + entry.page + '</span>' : '') +
          '</div>' +
          '<div style="font-family:var(--serif);font-size:25px;font-weight:700;margin-top:2px;">' + esc(entry.w) + '</div>' +
          '<div style="display:flex;gap:6px;margin-top:5px;">' +
            '<button class="pill-btn" id="shWUk" style="padding:3px 10px;font-size:12px;">🔊 原聲 ' + esc(entry.uk || row[3] || "") + '</button>' +
          '</div>' +
        '</div>' +
      '</div>' +
      '<div style="margin-top:10px;">' +
        (entry.senses || []).map(function (s) {
          return '<div style="padding:9px 12px;border-radius:12px;background:var(--bg-2);margin-bottom:6px;">' +
            '<strong style="color:var(--coral);margin-right:6px;">' + esc(s.pos) + '</strong><strong>' + esc(s.zh) + '</strong></div>';
        }).join("") +
      '</div>' +
      (entry.ex || []).map(function (ex, i) {
        return '<div style="padding:10px 12px;border-radius:12px;background:var(--bg-2);margin-bottom:7px;">' +
          '<div style="display:flex;justify-content:space-between;font-size:11px;color:var(--ink-3);margin-bottom:3px;">' +
            '<span>' + esc(ex.src || "例句") + '</span><button class="pill-btn sh-ex-b" data-i="' + i + '" style="padding:1px 7px;font-size:11px;">🔊</button></div>' +
          '<div style="font-size:14px;font-weight:600;">' + esc(ex.en) + '</div>' +
          '<div style="font-size:12.5px;color:var(--ink-2);margin-top:2px;">' + esc(ex.zh) + '</div></div>';
      }).join("") +
      formatExamBannerHtml(examsObj, entry.id) +
      '<div style="display:flex;gap:8px;margin-top:12px;">' +
        '<button class="pill-btn" id="shStarToggle" style="flex:1;height:44px;">' + (state.starred[ck] ? "⭐ 已在錯詞/收藏本" : "☆ 加入收藏本") + '</button>' +
        '<button class="cta-pill" id="shClose" style="flex:1;height:44px;font-size:14.5px;">關閉</button>' +
      '</div>';

    sheet.classList.add("open");
    window.JuniorAudio.playWordAudio(book, entry.id, entry.w, "uk", row[6]);

    document.getElementById("shWUk").onclick = function () { window.JuniorAudio.playWordAudio(book, entry.id, entry.w, "uk", row[6]); };
    body.querySelectorAll(".sh-ex-b").forEach(function (b) {
      b.onclick = function () {
        const i = parseInt(b.getAttribute("data-i"), 10) || 0;
        window.JuniorAudio.playWordAudio(book, entry.id, entry.ex[i].en, i === 0 ? "ex" : "ex2", row[6]);
      };
    });
    const ft = body.querySelector("#examFreqToggle");
    if (ft) ft.onclick = function () { body.querySelector("#examHitsBox").classList.toggle("open"); };
    document.getElementById("shStarToggle").onclick = function (e) {
      if (state.starred[ck]) delete state.starred[ck];
      else state.starred[ck] = true;
      saveStorage();
      e.currentTarget.textContent = state.starred[ck] ? "⭐ 已在錯詞/收藏本" : "☆ 加入收藏本";
    };
    document.getElementById("shClose").onclick = function () { sheet.classList.remove("open"); };
  }

  // =========================================================================
  // TAB 2: 🖼 圖鑑 (Unit Visual Atlas + Cross-Book Search + Unit Constellations)
  // =========================================================================
  function renderAtlasTab() {
    updateTopBookHeader();
    const idx = bookIndex(state.book);

    // Unit filter pills
    const uRow = document.getElementById("jAtlasUnits");
    let uHtml = '<button class="pill-btn ' + (state.atlasUnit === -1 ? "active" : "") + '" data-au="-1">全部單元</button>';
    idx.cefr.forEach(function (uName, ui) {
      uHtml += '<button class="pill-btn ' + (state.atlasUnit === ui ? "active" : "") + '" data-au="' + ui + '">' + esc(uName) + '</button>';
    });
    uRow.innerHTML = uHtml;
    uRow.querySelectorAll("[data-au]").forEach(function (b) {
      b.onclick = function () { state.atlasUnit = parseInt(b.getAttribute("data-au"), 10); state.atlasLimit = 36; renderAtlasTab(); };
    });

    // Category pills
    const tRow = document.getElementById("jAtlasCats");
    let tHtml = '<button class="pill-btn ' + (state.atlasTopic === -1 ? "active" : "") + '" data-at="-1">全部類型</button>';
    idx.topics.forEach(function (t, ti) {
      tHtml += '<button class="pill-btn ' + (state.atlasTopic === ti ? "active" : "") + '" data-at="' + ti + '">' + esc(t[1]) + '</button>';
    });
    tRow.innerHTML = tHtml;
    tRow.querySelectorAll("[data-at]").forEach(function (b) {
      b.onclick = function () { state.atlasTopic = parseInt(b.getAttribute("data-at"), 10); state.atlasLimit = 36; renderAtlasTab(); };
    });

    document.querySelectorAll("[data-av]").forEach(function (b) {
      b.classList.toggle("active", b.getAttribute("data-av") === state.atlasView);
      b.onclick = function () { state.atlasView = b.getAttribute("data-av"); renderAtlasTab(); };
    });

    const box = document.getElementById("jAtlasBody");
    const moreBtn = document.getElementById("btnJAtlasMore");

    if (state.atlasView === "galaxy") {
      if (moreBtn) moreBtn.style.display = "none";
      renderUnitConstellationCanvas(box, idx);
      return;
    }

    const q = state.atlasSearch.trim().toLowerCase();
    const results = [];
    const booksToScan = q ? BOOKS.map(function (b) { return b.id; }) : [state.book];

    booksToScan.forEach(function (bId) {
      const bIdx = bookIndex(bId);
      bIdx.words.forEach(function (r, wi) {
        if (!q) {
          if (state.atlasUnit >= 0 && r[4] !== state.atlasUnit) return;
          if (state.atlasTopic >= 0 && r[5] !== state.atlasTopic) return;
        } else {
          if (r[1].toLowerCase().indexOf(q) === -1 && r[2].toLowerCase().indexOf(q) === -1) return;
        }
        results.push({ book: bId, wi: wi, row: r, unitName: bIdx.cefr[r[4]] });
      });
    });

    document.getElementById("jAtlasCount").textContent =
      (q ? "跨五冊搜尋命中 " : (bookMeta(state.book).short + " 符合 ")) + results.length + " 個單字";

    const slice = results.slice(0, state.atlasLimit);
    if (state.atlasView === "list") {
      box.innerHTML = '<div style="display:flex;flex-direction:column;gap:7px;margin-top:10px;">' +
        slice.map(function (item) {
          const r = item.row;
          return '<div class="lesson-line" data-open-b="' + item.book + '" data-open-wi="' + item.wi + '" style="display:flex;justify-content:space-between;align-items:center;margin:0;">' +
            '<div style="min-width:0;flex:1;">' +
              '<div><strong style="font-family:var(--serif);font-size:16.5px;">' + esc(r[1]) + '</strong> ' +
              '<span class="book-tag-pill">' + esc(q ? bookMeta(item.book).short : item.unitName) + '</span></div>' +
              '<div style="font-size:12.5px;color:var(--ink-2);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">' + esc(r[2]) + '</div>' +
            '</div><span style="color:var(--ink-3);">›</span></div>';
        }).join("") + '</div>';
    } else {
      box.innerHTML = '<div class="grid-2">' +
        slice.map(function (item) {
          const r = item.row;
          const ck = cardKey(item.book, r[0]);
          const lit = state.cards[ck] && state.cards[ck].reps > 0 ? " ✨" : (state.starred[ck] ? " ⭐" : "");
          return '<div class="w-tile" data-open-b="' + item.book + '" data-open-wi="' + item.wi + '">' +
            '<div class="w-tile-img">' +
              atlasImgTag(item.book, r[0], "thumb", r[1], 'loading="lazy"') +
              '<span class="w-tile-badge">' + esc(q ? bookMeta(item.book).short : item.unitName) + lit + '</span>' +
            '</div>' +
            '<div class="w-tile-body">' +
              '<div class="w-tile-word">' + esc(r[1]) + '</div>' +
              '<div class="w-tile-zh">' + esc(r[2]) + '</div>' +
            '</div></div>';
        }).join("") + '</div>';
    }

    box.querySelectorAll("[data-open-wi]").forEach(function (el) {
      el.onclick = function () {
        openWordSheet(el.getAttribute("data-open-b"), parseInt(el.getAttribute("data-open-wi"), 10));
      };
    });

    if (moreBtn) {
      moreBtn.style.display = results.length > state.atlasLimit ? "block" : "none";
      moreBtn.onclick = function () { state.atlasLimit += 36; renderAtlasTab(); };
    }
  }

  function renderUnitConstellationCanvas(container, idx) {
    container.innerHTML =
      '<div style="position:relative;height:430px;border-radius:22px;overflow:hidden;background:radial-gradient(circle,#152145 0%,#070b18 82%);border:1px solid var(--line-strong);margin-top:10px;">' +
        '<canvas id="unitStarCanvas" style="width:100%;height:100%;display:block;"></canvas>' +
        '<div style="position:absolute;top:12px;left:14px;right:14px;display:flex;justify-content:space-between;align-items:center;pointer-events:none;">' +
          '<span style="font-size:12px;color:#f5c663;background:rgba(11,17,34,0.78);padding:4px 10px;border-radius:99px;">✦ 每個單元是一座星座 · 點擊星星看單字卡</span>' +
          '<button id="btnDemoStars" class="pill-btn" style="pointer-events:auto;font-size:11.5px;">✨ 預覽點亮</button>' +
        '</div>' +
      '</div>';

    const cv = document.getElementById("unitStarCanvas");
    const rect = cv.parentElement.getBoundingClientRect();
    const w = Math.max(300, rect.width), h = 430;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    cv.width = Math.round(w * dpr);
    cv.height = Math.round(h * dpr);
    const ctx = cv.getContext("2d");
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const COLORS = ["#f5c663", "#f08a65", "#74cc9a", "#7cb6f4", "#d19eff", "#ff9bb5", "#8ee3d8", "#ffd480", "#a6c8ff", "#b8e994"];
    const uCount = Math.max(1, idx.cefr.length);
    let demoLit = false;
    const pts = [];

    function layoutAndDraw() {
      ctx.clearRect(0, 0, w, h);
      pts.length = 0;
      const byUnit = idx.cefr.map(function () { return []; });
      idx.words.forEach(function (r, wi) { byUnit[r[4]].push({ r: r, wi: wi }); });

      byUnit.forEach(function (list, ui) {
        if (state.atlasUnit >= 0 && state.atlasUnit !== ui) return;
        const angleCenter = (ui / uCount) * Math.PI * 2 - Math.PI / 2;
        const cx = w * 0.5 + (state.atlasUnit >= 0 ? 0 : Math.cos(angleCenter) * (w * 0.31));
        const cy = h * 0.52 + (state.atlasUnit >= 0 ? 0 : Math.sin(angleCenter) * (h * 0.33));
        const col = COLORS[ui % COLORS.length];
        const uPts = [];

        list.forEach(function (item, k) {
          const spiralR = (state.atlasUnit >= 0 ? 22 : 10) + Math.sqrt(k) * (state.atlasUnit >= 0 ? 18 : 7.5);
          const a = k * 1.15 + ui;
          const sx = cx + Math.cos(a) * spiralR;
          const sy = cy + Math.sin(a) * spiralR;
          const ck = cardKey(state.book, item.r[0]);
          const isLit = (state.cards[ck] && state.cards[ck].reps > 0) || (demoLit && k % 2 === 0);
          const pObj = { sx: sx, sy: sy, wi: item.wi, lit: isLit, col: col };
          pts.push(pObj);
          uPts.push(pObj);
        });

        // Connect lit constellation lines
        ctx.strokeStyle = col + "44";
        ctx.lineWidth = 1;
        ctx.beginPath();
        for (let k = 1; k < Math.min(14, uPts.length); k++) {
          if (uPts[k - 1].lit && uPts[k].lit) {
            ctx.moveTo(uPts[k - 1].sx, uPts[k - 1].sy);
            ctx.lineTo(uPts[k].sx, uPts[k].sy);
          }
        }
        ctx.stroke();

        uPts.forEach(function (p) {
          ctx.beginPath();
          ctx.fillStyle = p.lit ? p.col : "rgba(190, 205, 240, 0.28)";
          ctx.arc(p.sx, p.sy, p.lit ? 3.1 : 1.7, 0, Math.PI * 2);
          ctx.fill();
        });

        ctx.font = "700 11px Inter, 'Microsoft JhengHei', sans-serif";
        ctx.fillStyle = col;
        ctx.textAlign = "center";
        ctx.fillText(idx.cefr[ui], cx, cy - (state.atlasUnit >= 0 ? 150 : 34));
      });
    }

    layoutAndDraw();
    document.getElementById("btnDemoStars").onclick = function (e) {
      demoLit = !demoLit;
      e.currentTarget.classList.toggle("active", demoLit);
      layoutAndDraw();
    };
    cv.onclick = function (e) {
      const r = cv.getBoundingClientRect();
      const mx = e.clientX - r.left, my = e.clientY - r.top;
      let best = null, bd = 196;
      pts.forEach(function (p) {
        const d = (p.sx - mx) * (p.sx - mx) + (p.sy - my) * (p.sy - my);
        if (d < bd) { bd = d; best = p; }
      });
      if (best) openWordSheet(state.book, best.wi);
    };
  }

  // =========================================================================
  // TAB 3: 🎧 課本 (224 Tap-to-Read Lessons + 108 Grammar & Sentence Checkpoints)
  // =========================================================================
  async function renderLessonsTab() {
    updateTopBookHeader();
    window.JuniorAudio.stopAll();
    state.autoPlaySeq = false;

    document.querySelectorAll("[data-bsub]").forEach(function (b) {
      b.classList.toggle("active", b.getAttribute("data-bsub") === state.bookSubmode);
      b.onclick = function () {
        state.bookSubmode = b.getAttribute("data-bsub");
        renderLessonsTab();
      };
    });

    const container = document.getElementById("jBookContent");
    container.innerHTML = '<div style="padding:28px;text-align:center;color:var(--ink-3);">載入課本資料中…</div>';

    if (state.bookSubmode === "lessons") {
      const lesData = await getBookData(state.book, "lessons");
      const units = (lesData && lesData.units) || [];
      if (!units.length) {
        container.innerHTML = '<div class="j-card">本冊尚無課文點讀資料。</div>';
        return;
      }
      if (state.lessonUnitIdx >= units.length) state.lessonUnitIdx = 0;
      const curUnit = units[state.lessonUnitIdx];
      const lessons = curUnit.lessons || [];
      if (state.lessonIdx >= lessons.length) state.lessonIdx = 0;
      const curLesson = lessons[state.lessonIdx];

      const uPills = units.map(function (u, i) {
        return '<button class="pill-btn ' + (state.lessonUnitIdx === i ? "active" : "") + '" data-lu="' + i + '">' + esc(u.unit) + '</button>';
      }).join("");

      const lPills = lessons.map(function (l, i) {
        return '<button class="pill-btn ' + (state.lessonIdx === i ? "active" : "") + '" data-ll="' + i + '">' + esc(l.title) + '</button>';
      }).join("");

      const linesHtml = (curLesson.lines || []).map(function (ln, li) {
        return '<div class="lesson-line" id="lesLine' + li + '" data-li="' + li + '">' +
          '<div class="lesson-en">🔊 ' + esc(ln.t) + '</div>' +
          (state.showLessonZh && ln.zh ? '<div class="lesson-zh">' + esc(ln.zh) + '</div>' : '') +
        '</div>';
      }).join("");

      container.innerHTML =
        '<div class="h-pills" id="lesUnitBar">' + uPills + '</div>' +
        '<div class="h-pills" id="lesSecBar" style="margin-top:5px;">' + lPills + '</div>' +
        '<div style="display:flex;justify-content:space-between;align-items:center;margin:11px 0 9px;gap:8px;">' +
          '<button class="cta-pill" id="btnPlayAllLesson" style="height:40px;font-size:13.5px;flex:1;">▶ 全段連播跟讀</button>' +
          '<button class="pill-btn" id="btnToggleLesZh" style="height:40px;">' + (state.showLessonZh ? "🙈 隱藏中譯" : "譯 顯示中譯") + '</button>' +
        '</div>' +
        '<div id="lesLinesWrap">' + linesHtml + '</div>';

      container.querySelectorAll("[data-lu]").forEach(function (b) {
        b.onclick = function () { state.lessonUnitIdx = parseInt(b.getAttribute("data-lu"), 10); state.lessonIdx = 0; renderLessonsTab(); };
      });
      container.querySelectorAll("[data-ll]").forEach(function (b) {
        b.onclick = function () { state.lessonIdx = parseInt(b.getAttribute("data-ll"), 10); renderLessonsTab(); };
      });
      document.getElementById("btnToggleLesZh").onclick = function () {
        state.showLessonZh = !state.showLessonZh;
        renderLessonsTab();
      };

      function playLineAt(li, keepGoing) {
        const lines = curLesson.lines || [];
        if (li < 0 || li >= lines.length) {
          state.autoPlaySeq = false;
          const pb = document.getElementById("btnPlayAllLesson");
          if (pb) pb.textContent = "▶ 全段連播跟讀";
          return;
        }
        container.querySelectorAll(".lesson-line.playing").forEach(function (el) { el.classList.remove("playing"); });
        const rowEl = document.getElementById("lesLine" + li);
        if (rowEl) {
          rowEl.classList.add("playing");
          rowEl.scrollIntoView({ block: "nearest", behavior: "smooth" });
        }
        state.lessonsPlayed += 1;
        saveStorage();
        const ln = lines[li];
        window.JuniorAudio.playLessonSegment(curLesson.audio, ln.s || 0, ln.e || ((ln.s || 0) + 2.5), ln.t, function () {
          if (rowEl) rowEl.classList.remove("playing");
          if (keepGoing && state.autoPlaySeq) {
            playLineAt(li + 1, true);
          }
        });
      }

      container.querySelectorAll("[data-li]").forEach(function (el) {
        el.onclick = function () {
          state.autoPlaySeq = false;
          const pb = document.getElementById("btnPlayAllLesson");
          if (pb) pb.textContent = "▶ 全段連播跟讀";
          playLineAt(parseInt(el.getAttribute("data-li"), 10), false);
        };
      });

      document.getElementById("btnPlayAllLesson").onclick = function (e) {
        if (state.autoPlaySeq) {
          state.autoPlaySeq = false;
          window.JuniorAudio.stopAll();
          e.currentTarget.textContent = "▶ 全段連播跟讀";
        } else {
          state.autoPlaySeq = true;
          e.currentTarget.textContent = "⏸ 停止連播";
          playLineAt(0, true);
        }
      };
      return;
    }

    // Submode B: 108 Grammar & Sentence Checkpoints (639 Exercises)
    const ptsData = await getBookData(state.book, "points");
    const units = (ptsData && ptsData.units) || [];
    const allPoints = [];
    units.forEach(function (u) {
      (u.points || []).forEach(function (pt) {
        allPoints.push(Object.assign({ unit: u.unit }, pt));
      });
    });

    if (state.activePoint) {
      renderSingleGrammarPoint(container, state.activePoint);
      return;
    }

    const catPills =
      '<button class="pill-btn ' + (state.pointCatFilter === "ALL" ? "active" : "") + '" data-pcat="ALL">全部考點 (' + allPoints.length + ')</button>' +
      '<button class="pill-btn ' + (state.pointCatFilter === "grammar" ? "active" : "") + '" data-pcat="grammar">📐 核心文法</button>' +
      '<button class="pill-btn ' + (state.pointCatFilter === "sentence" ? "active" : "") + '" data-pcat="sentence">💬 句型與交際</button>';

    const filtered = allPoints.filter(function (pt) {
      return state.pointCatFilter === "ALL" || pt.cat === state.pointCatFilter;
    });

    container.innerHTML =
      '<div class="h-pills" style="margin-bottom:10px;">' + catPills + '</div>' +
      filtered.map(function (pt, idx) {
        const qCount = (pt.questions || []).length;
        return '<div class="point-card" data-open-pt="' + idx + '" style="cursor:pointer;">' +
          '<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;">' +
            '<span class="book-tag-pill">' + esc(pt.unit) + ' · ' + esc(pt.kp) + '</span>' +
            '<span style="font-size:12px;color:var(--gold);font-weight:700;">實戰 ' + qCount + ' 題 ›</span>' +
          '</div>' +
          '<div style="font-weight:800;font-size:16.5px;margin-top:6px;">' + esc(pt.title) + '</div>' +
          '<div style="font-size:12.5px;color:var(--ink-2);margin-top:4px;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;">' + esc(pt.explain) + '</div>' +
        '</div>';
      }).join("");

    container.querySelectorAll("[data-pcat]").forEach(function (b) {
      b.onclick = function () { state.pointCatFilter = b.getAttribute("data-pcat"); renderLessonsTab(); };
    });
    container.querySelectorAll("[data-open-pt]").forEach(function (card) {
      card.onclick = function () {
        state.activePoint = filtered[parseInt(card.getAttribute("data-open-pt"), 10)];
        renderLessonsTab();
      };
    });
  }

  function renderSingleGrammarPoint(container, pt) {
    const qs = pt.questions || [];
    let qPos = 0;

    function drawPoint() {
      const q = qs[qPos];
      let qHtml = "";

      if (q) {
        if (q.t === "choice") {
          qHtml =
            '<div style="font-size:16px;font-weight:700;white-space:pre-line;margin-bottom:10px;">' + esc(q.q) + '</div>' +
            '<div class="opt-stack">' +
              (q.o || []).map(function (optTxt, oi) {
                return '<button class="opt-btn" data-gchoice="' + oi + '"><span class="opt-idx">' + String.fromCharCode(65 + oi) + '</span><span>' + esc(optTxt) + '</span></button>';
              }).join("") +
            '</div>';
        } else if (q.t === "fill") {
          qHtml =
            '<div style="font-size:16px;font-weight:700;white-space:pre-line;margin-bottom:10px;">' + esc(q.q) + '</div>' +
            '<form id="gFillForm" style="display:flex;gap:8px;">' +
              '<input type="text" id="gFillInp" class="search-box" style="padding-left:14px;" autocomplete="off" placeholder="填入正確英文詞彙…">' +
              '<button type="submit" class="cta-pill" style="width:92px;height:43px;font-size:14px;">核對</button>' +
            '</form>';
        } else if (q.t === "order") {
          qHtml =
            '<div style="font-size:13.5px;color:var(--ink-2);margin-bottom:6px;">點選下方單字積木，重組出正確英文句子：</div>' +
            '<div class="order-zone" id="gOrderTarget"><span style="color:var(--ink-3);font-size:13px;">點擊下方單字排入此處…</span></div>' +
            '<div style="display:flex;flex-wrap:wrap;gap:7px;margin-bottom:10px;" id="gOrderPool">' +
              (q.w || []).map(function (tok, ti) {
                return '<button class="word-brick" data-brick="' + ti + '">' + esc(tok) + '</button>';
              }).join("") +
            '</div>' +
            '<div style="display:flex;gap:8px;">' +
              '<button class="pill-btn" id="btnOrderReset" style="height:42px;">↺ 重排</button>' +
              '<button class="cta-pill" id="btnOrderCheck" style="flex:1;height:42px;font-size:14.5px;">送出重組答案</button>' +
            '</div>';
        }
      }

      container.innerHTML =
        '<button class="pill-btn" id="btnBackPoints" style="margin-bottom:10px;">← 返回文法考點列表</button>' +
        '<div class="point-card">' +
          '<span class="book-tag-pill">' + esc(pt.unit) + ' · ' + esc(pt.kp) + '</span>' +
          '<h3 style="font-size:19px;margin-top:6px;">' + esc(pt.title) + '</h3>' +
          '<div class="point-explain">' + esc(pt.explain) + '</div>' +
          (pt.examples || []).map(function (ex) {
            return '<div style="font-size:13.5px;padding:6px 0;border-top:1px solid var(--line);">' +
              '<strong>' + esc(ex.en) + '</strong> <span style="color:var(--ink-2);">— ' + esc(ex.zh) + '</span></div>';
          }).join("") +
        '</div>' +
        (q
          ? '<div class="point-card">' +
              '<div class="j-card-head"><span>✍️ 考點隨堂演練（第 ' + (qPos + 1) + ' / ' + qs.length + ' 題）</span>' +
              '<span>' + (q.t === "order" ? "重組句子" : q.t === "fill" ? "填空題" : "單選題") + '</span></div>' +
              qHtml +
              '<div id="gExplainBox"></div>' +
            '</div>'
          : '');

      document.getElementById("btnBackPoints").onclick = function () {
        state.activePoint = null;
        renderLessonsTab();
      };

      if (!q) return;

      function showPointFeedback(isRight, rightAnswerStr) {
        if (isRight) {
          state.grammarRight += 1;
          window.JuniorAudio.playChime("correct");
        } else {
          state.grammarMistakes[state.book + ":" + pt.id + ":" + qPos] = true;
          window.JuniorAudio.playChime("wrong");
        }
        saveStorage();
        if (q.s) window.JuniorAudio.speakTTS(q.s, "us");

        document.getElementById("gExplainBox").innerHTML =
          '<div style="margin-top:12px;padding:12px;border-radius:13px;background:var(--bg-2);border:1px solid var(--line-strong);">' +
            '<strong style="color:' + (isRight ? 'var(--mint)' : 'var(--coral)') + ';">' +
              (isRight ? "✓ 答對了！" : "✦ 正確答案：" + esc(rightAnswerStr)) +
            '</strong>' +
            '<div style="font-size:13px;color:var(--ink-2);margin-top:5px;">💡 解析：' + esc(q.e || "") + '</div>' +
            (qPos + 1 < qs.length
              ? '<button class="cta-pill" id="btnNextPtQ" style="margin-top:10px;height:42px;font-size:14px;">下一題 (' + (qPos + 2) + '/' + qs.length + ') →</button>'
              : '<button class="pill-btn" id="btnDonePtQ" style="margin-top:10px;width:100%;height:42px;">🎉 完成本考點練習，返回列表</button>') +
          '</div>';

        const nxt = document.getElementById("btnNextPtQ");
        if (nxt) nxt.onclick = function () { qPos++; drawPoint(); };
        const dn = document.getElementById("btnDonePtQ");
        if (dn) dn.onclick = function () { state.activePoint = null; renderLessonsTab(); };
      }

      if (q.t === "choice") {
        container.querySelectorAll("[data-gchoice]").forEach(function (b) {
          b.onclick = function () {
            const picked = parseInt(b.getAttribute("data-gchoice"), 10);
            container.querySelectorAll("[data-gchoice]").forEach(function (x) {
              x.disabled = true;
              const xi = parseInt(x.getAttribute("data-gchoice"), 10);
              if (xi === q.a) x.classList.add("correct");
              else if (xi === picked) x.classList.add("wrong");
            });
            showPointFeedback(picked === q.a, q.o[q.a]);
          };
        });
      } else if (q.t === "fill") {
        document.getElementById("gFillForm").onsubmit = function (e) {
          e.preventDefault();
          const val = document.getElementById("gFillInp").value.trim().toLowerCase();
          const validList = Array.isArray(q.a) ? q.a : [String(q.a)];
          const ok = validList.some(function (ans) { return ans.toLowerCase() === val; });
          showPointFeedback(ok, validList.join(" / "));
        };
      } else if (q.t === "order") {
        const pickedIndices = [];
        const targetZone = document.getElementById("gOrderTarget");
        function refreshZone() {
          if (!pickedIndices.length) {
            targetZone.innerHTML = '<span style="color:var(--ink-3);font-size:13px;">點擊下方單字排入此處…</span>';
          } else {
            targetZone.innerHTML = pickedIndices.map(function (pi, pos) {
              return '<button class="word-brick" data-unpick="' + pos + '">' + esc(q.w[pi]) + '</button>';
            }).join("");
            targetZone.querySelectorAll("[data-unpick]").forEach(function (ub) {
              ub.onclick = function () {
                const pos = parseInt(ub.getAttribute("data-unpick"), 10);
                const removed = pickedIndices.splice(pos, 1)[0];
                const poolBtn = container.querySelector('[data-brick="' + removed + '"]');
                if (poolBtn) poolBtn.classList.remove("used");
                refreshZone();
              };
            });
          }
        }
        container.querySelectorAll("[data-brick]").forEach(function (bb) {
          bb.onclick = function () {
            const bi = parseInt(bb.getAttribute("data-brick"), 10);
            if (pickedIndices.indexOf(bi) !== -1) return;
            pickedIndices.push(bi);
            bb.classList.add("used");
            refreshZone();
          };
        });
        document.getElementById("btnOrderReset").onclick = function () {
          pickedIndices.length = 0;
          container.querySelectorAll("[data-brick]").forEach(function (bb) { bb.classList.remove("used"); });
          refreshZone();
        };
        document.getElementById("btnOrderCheck").onclick = function () {
          const built = pickedIndices.map(function (pi) { return q.w[pi]; }).join(" ").replace(/\s+([?.!,])/g, "$1");
          const norm = function (s) { return s.toLowerCase().replace(/[^a-z0-9']/g, ""); };
          showPointFeedback(norm(built) === norm(q.a), q.a);
        };
      }
    }
    drawPoint();
  }

  // =========================================================================
  // TAB 4: 🏆 挑戰 (276 Real Junior-High Reading Comprehension Passages)
  // =========================================================================
  function cleanArticleTitle(t) {
    const s = String(t || "").trim();
    if (s.length >= 58 && !/[.?!)"']$/.test(s)) {
      const sp = s.lastIndexOf(" ");
      return (sp > 20 ? s.slice(0, sp) : s) + "…";
    }
    return s;
  }

  function classifyArticleDifficulty(art, learnedSet) {
    const cands = art.cand || [];
    let unknown = 0;
    for (let i = 0; i < cands.length; i++) {
      const w = String(cands[i][0] || "").toLowerCase();
      if (w && !learnedSet.has(w)) unknown++;
    }
    if (unknown <= 4) return { level: "ok", label: "🟢 目前能讀", unknown: unknown };
    if (unknown <= 10) return { level: "stretch", label: "🟡 稍微挑戰", unknown: unknown };
    return { level: "hard", label: "🔴 進階衝刺", unknown: unknown };
  }

  async function renderReadingTab() {
    updateTopBookHeader();
    const box = document.getElementById("jReadingBody");
    box.innerHTML = '<div style="padding:28px;text-align:center;color:var(--ink-3);">載入 276 篇會考閱讀題庫中…</div>';

    const rd = await getReadingData();
    const articles = rd.articles || [];
    const st = getGlobalStats();

    if (state.activeArticle) {
      renderSingleReadingArticle(box, state.activeArticle);
      return;
    }

    document.querySelectorAll("[data-rfilt]").forEach(function (b) {
      b.classList.toggle("active", b.getAttribute("data-rfilt") === state.readingFilter);
      b.onclick = function () { state.readingFilter = b.getAttribute("data-rfilt"); state.readingLimit = 20; renderReadingTab(); };
    });

    const filtered = [];
    for (let i = 0; i < articles.length; i++) {
      const a = articles[i];
      const info = classifyArticleDifficulty(a, st.learnedSet);
      if (state.readingFilter !== "ALL" && info.level !== state.readingFilter) continue;
      filtered.push({ art: a, info: info });
    }

    const slice = filtered.slice(0, state.readingLimit);
    box.innerHTML =
      '<div style="font-size:12px;color:var(--ink-3);margin:8px 0;">共篩選出 ' + filtered.length + ' 篇實戰閱讀測驗</div>' +
      slice.map(function (item, idx) {
        const a = item.art;
        const solved = state.readingSolved[a.id];
        return '<div class="point-card" data-open-art="' + idx + '" style="cursor:pointer;">' +
          '<div style="display:flex;justify-content:space-between;align-items:center;gap:6px;">' +
            '<span class="read-level-tag lvl-' + item.info.level + '">' + item.info.label + '</span>' +
            '<span style="font-size:11.5px;color:var(--ink-3);">' + a.words + ' 詞 · ' + (a.qs || []).length + ' 題' + (solved ? " · ✅ " + solved : "") + '</span>' +
          '</div>' +
          '<div style="font-family:var(--serif);font-weight:700;font-size:16.5px;margin-top:6px;">' + esc(cleanArticleTitle(a.title)) + '</div>' +
          '<div style="font-size:12px;color:var(--ink-3);margin-top:4px;">來源：' + esc(a.src) + '</div>' +
        '</div>';
      }).join("") +
      (filtered.length > state.readingLimit
        ? '<button class="pill-btn" id="btnMoreReading" style="width:100%;height:44px;margin-top:6px;">載入更多閱讀文章</button>'
        : '');

    box.querySelectorAll("[data-open-art]").forEach(function (el) {
      el.onclick = function () {
        state.activeArticle = slice[parseInt(el.getAttribute("data-open-art"), 10)].art;
        window.scrollTo({ top: 0, behavior: "instant" });
        renderReadingTab();
      };
    });
    const mb = document.getElementById("btnMoreReading");
    if (mb) mb.onclick = function () { state.readingLimit += 20; renderReadingTab(); };
  }

  function renderSingleReadingArticle(container, art) {
    const bodyHtml = (art.body || []).map(function (para) {
      // Convert [圖:reading/...] or [图:reading/...] into responsive inline images!
      const withImgs = esc(para).replace(/\[(?:圖|图):(reading\/[^\]]+)\]/g, function (_, imgRel) {
        return assetImgTag(imgRel, "圖表", 'class="reading-inline-img"');
      });
      return "<p>" + withImgs + "</p>";
    }).join("");

    const qs = art.qs || [];
    const answersPicked = {};

    container.innerHTML =
      '<button class="pill-btn" id="btnBackReadingList" style="margin-bottom:10px;">← 返回閱讀挑戰館 (276 篇)</button>' +
      '<article class="point-card">' +
        '<div style="font-size:12px;color:var(--gold);font-weight:700;">' + esc(art.src) + ' · 約 ' + art.words + ' 字</div>' +
        '<h3 style="font-family:var(--serif);font-size:20px;margin:4px 0 12px;">' + esc(cleanArticleTitle(art.title)) + '</h3>' +
        '<div class="reading-article-body">' + bodyHtml + '</div>' +
      '</article>' +
      qs.map(function (q, qi) {
        return '<div class="point-card" id="rqCard' + qi + '">' +
          '<div style="font-weight:700;font-size:15px;margin-bottom:9px;">' + (qi + 1) + '. ' + esc(q.stem) + '</div>' +
          '<div class="opt-stack">' +
            (q.opts || []).map(function (op) {
              return '<button class="opt-btn" data-rqi="' + qi + '" data-rop="' + esc(op[0]) + '" style="min-height:46px;font-size:14px;">' +
                '<span class="opt-idx">' + esc(op[0]) + '</span><span>' + esc(op[1]) + '</span></button>';
            }).join("") +
          '</div>' +
          '<div id="rqExp' + qi + '"></div>' +
        '</div>';
      }).join("");

    document.getElementById("btnBackReadingList").onclick = function () {
      state.activeArticle = null;
      renderReadingTab();
    };

    container.querySelectorAll("[data-rqi]").forEach(function (btn) {
      btn.onclick = function () {
        const qi = parseInt(btn.getAttribute("data-rqi"), 10);
        const letter = btn.getAttribute("data-rop");
        const q = qs[qi];
        const ok = letter === q.ans;
        answersPicked[qi] = ok;

        const card = document.getElementById("rqCard" + qi);
        card.querySelectorAll("[data-rop]").forEach(function (b) {
          b.disabled = true;
          const bl = b.getAttribute("data-rop");
          if (bl === q.ans) b.classList.add("correct");
          else if (bl === letter && !ok) b.classList.add("wrong");
        });

        window.JuniorAudio.playChime(ok ? "correct" : "wrong");
        const ex = q.ex || {};
        document.getElementById("rqExp" + qi).innerHTML =
          '<div style="margin-top:10px;padding:11px;border-radius:12px;background:var(--bg-2);font-size:13px;">' +
            '<strong style="color:' + (ok ? 'var(--mint)' : 'var(--coral)') + ';">' + (ok ? "✓ 答對了！" : "✦ 正確答案：" + esc(q.ans)) + '</strong>' +
            (ex.ev ? '<div style="margin-top:4px;color:var(--gold);">📌 原文線索：' + esc(ex.ev) + '</div>' : '') +
            (ex.why ? '<div style="margin-top:4px;color:var(--ink-2);">💡 解析：' + esc(ex.why) + '</div>' : '') +
          '</div>';

        if (Object.keys(answersPicked).length === qs.length) {
          const rightCnt = Object.values(answersPicked).filter(Boolean).length;
          state.readingSolved[art.id] = rightCnt + "/" + qs.length;
          saveStorage();
          toast("🏆 完成本篇閱讀測驗！答對 " + rightCnt + "/" + qs.length + " 題");
        }
      };
    });
  }

  // =========================================================================
  // TAB 5: 👤 我的 (5-Semester Progress, Badges Wall, Daily Goal & Backup)
  // =========================================================================
  function renderMeTab() {
    updateTopBookHeader();
    const st = getGlobalStats();

    document.getElementById("jMeLearned").textContent = String(st.learned);
    document.getElementById("jMeGrammar").textContent = String(st.grammarRight);
    document.getElementById("jMeReading").textContent = String(st.readingDone);

    // 5-Semester Book Progress Bars
    document.getElementById("jMeBooksProg").innerHTML = BOOKS.map(function (b) {
      const done = getBookLearnedCount(b.id);
      const pct = Math.round((done / b.words) * 100);
      return '<div style="margin-bottom:10px;">' +
        '<div style="display:flex;justify-content:space-between;font-size:13px;font-weight:700;margin-bottom:4px;">' +
          '<span>' + esc(b.name) + '</span>' +
          '<span style="color:var(--gold);font-family:var(--mono);">' + done + ' / ' + b.words + ' (' + pct + '%)</span>' +
        '</div>' +
        '<div style="height:8px;border-radius:99px;background:var(--bg-2);overflow:hidden;">' +
          '<div style="height:100%;width:' + pct + '%;background:linear-gradient(90deg,var(--coral),var(--gold));border-radius:99px;"></div>' +
        '</div>' +
      '</div>';
    }).join("");

    // Quota selector (10 / 15 / 20 / 25)
    document.querySelectorAll("[data-jq]").forEach(function (b) {
      b.classList.toggle("active", parseInt(b.getAttribute("data-jq"), 10) === state.dailyQuota);
      b.onclick = function () {
        state.dailyQuota = parseInt(b.getAttribute("data-jq"), 10);
        buildDailySession(true);
        saveStorage();
        renderMeTab();
        toast("📅 已設為每日 " + state.dailyQuota + " 個新單字");
      };
    });

    // Achievement Badges Wall
    document.getElementById("jBadgeWall").innerHTML = BADGE_DEFS.map(function (bd) {
      const unlocked = bd.need(st);
      return '<div class="badge-cell ' + (unlocked ? "" : "locked") + '">' +
        assetImgTag(bd.img, bd.name, "") +
        '<div style="font-size:11.5px;font-weight:700;margin-top:4px;">' + esc(bd.name) + '</div>' +
        '<div style="font-size:10px;color:var(--ink-3);margin-top:1px;">' + esc(bd.desc) + '</div>' +
      '</div>';
    }).join("");
  }

  // ---------- Tab Router & Init ----------
  function switchTab(tab) {
    window.JuniorAudio.stopAll();
    state.activeTab = tab;
    document.querySelectorAll(".b-nav-item").forEach(function (b) {
      b.classList.toggle("active", b.getAttribute("data-jtab") === tab);
    });
    document.querySelectorAll(".j-view").forEach(function (v) {
      v.classList.toggle("active", v.id === "jtab-" + tab);
    });
    window.scrollTo({ top: 0, behavior: "instant" });

    if (tab === "today") renderTodayTab();
    if (tab === "atlas") renderAtlasTab();
    if (tab === "lessons") renderLessonsTab();
    if (tab === "reading") renderReadingTab();
    if (tab === "me") renderMeTab();
  }

  function applyTheme(t) {
    state.theme = t;
    document.documentElement.setAttribute("data-theme", t);
    document.getElementById("btnJTheme").textContent = t === "light" ? "🌙" : "☀️";
    saveStorage();
  }

  function init() {
    loadStorage();
    applyTheme(state.theme);

    document.getElementById("btnBookPicker").onclick = openBookPicker;
    document.getElementById("btnQuickSwitchBook").onclick = openBookPicker;
    document.getElementById("btnQuickQuota").onclick = function () {
      const arr = [10, 15, 20, 25];
      state.dailyQuota = arr[(arr.indexOf(state.dailyQuota) + 1) % arr.length];
      buildDailySession(true);
      saveStorage();
      renderTodayTab();
      toast("📅 已調整為每日 " + state.dailyQuota + " 個新詞");
    };

    document.getElementById("btnJSearchTop").onclick = function () {
      switchTab("atlas");
      setTimeout(function () { document.getElementById("jAtlasSearchInp").focus(); }, 80);
    };
    document.getElementById("btnJTheme").onclick = function () {
      applyTheme(state.theme === "dark" ? "light" : "dark");
    };

    document.getElementById("btnNextFact").onclick = function () {
      const facts = window.JSS_FACTS || [];
      if (!facts.length) return;
      state.factIdx = (state.factIdx + 1) % facts.length;
      state.factsSeen += 1;
      saveStorage();
      renderTodayTab();
    };

    document.getElementById("btnGoLessonsQuick").onclick = function () {
      state.bookSubmode = "lessons";
      switchTab("lessons");
    };
    document.getElementById("btnGoGrammarQuick").onclick = function () {
      state.bookSubmode = "points";
      switchTab("lessons");
    };

    document.querySelectorAll(".b-nav-item").forEach(function (b) {
      b.onclick = function () { switchTab(b.getAttribute("data-jtab")); };
    });

    document.getElementById("btnJOvClose").onclick = closeStudyOverlay;
    document.getElementById("jSheetMask").onclick = function (e) {
      if (e.target.id === "jSheetMask") e.currentTarget.classList.remove("open");
    };

    const sInp = document.getElementById("jAtlasSearchInp");
    let st = null;
    sInp.oninput = function () {
      clearTimeout(st);
      st = setTimeout(function () {
        state.atlasSearch = sInp.value;
        state.atlasLimit = 36;
        renderAtlasTab();
      }, 90);
    };

    document.getElementById("btnJExport").onclick = function () {
      const blob = new Blob([localStorage.getItem(STORAGE_KEY) || "{}"], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "english-starry-sky-backup-" + todayKey() + ".json";
      document.body.appendChild(a);
      a.click();
      setTimeout(function () { URL.revokeObjectURL(url); a.remove(); }, 300);
      toast("💾 已匯出國中版學習紀錄");
    };

    document.getElementById("inpJImport").onchange = function (e) {
      const f = e.target.files && e.target.files[0];
      if (!f) return;
      const r = new FileReader();
      r.onload = function () {
        try {
          JSON.parse(r.result);
          localStorage.setItem(STORAGE_KEY, r.result);
          loadStorage();
          switchTab("me");
          toast("✅ 學習進度還原成功！");
        } catch (_) {
          toast("❌ 備份檔格式錯誤");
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
