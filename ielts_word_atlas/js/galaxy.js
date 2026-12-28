/* ==========================================================================
   詞光星圖 3D Spiral Galaxy Renderer (7,298 Stars × 19 IELTS Topic Arms)
   ========================================================================== */
(function () {
  "use strict";

  const TOPIC_COLORS = [
    "#f2c46d", "#ef8f6b", "#8fd0c8", "#9fb8ff", "#9be38f",
    "#ff9fa8", "#f7d9a8", "#c6a7ff", "#ffd36b", "#7fc4ff",
    "#ffb38a", "#86e0b5", "#d8c3a5", "#b5e48c", "#ffe6b0",
    "#ff8fc3", "#a8d8ff", "#ffcf7a", "#e0b0ff"
  ];

  function hashSeed(str) {
    let h = 2166136261 >>> 0;
    for (let i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 16777619) >>> 0;
    }
    return h || 1;
  }

  function makeRand(seed) {
    let s = seed >>> 0 || 1;
    return function () {
      s = (s + 0x6d2b79f5) >>> 0;
      let t = s;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function hexToRgb(hex) {
    return [
      parseInt(hex.slice(1, 3), 16),
      parseInt(hex.slice(3, 5), 16),
      parseInt(hex.slice(5, 7), 16)
    ];
  }

  class GalaxyEngine {
    constructor(canvas, tooltipEl, onSelectWord) {
      this.canvas = canvas;
      this.ctx = canvas.getContext("2d");
      this.tooltip = tooltipEl;
      this.onSelectWord = onSelectWord;

      this.words = [];
      this.topics = [];
      this.cefrList = [];
      this.stars = [];
      this.topicCenters = [];
      this.projected = [];

      this.yaw = 0.45;
      this.pitch = 0.62;
      this.zoom = 1.08;
      this.autoRotate = true;
      this.demoLitMode = false;
      this.filterTopic = -1;
      this.hoveredIdx = -1;

      this.dragging = false;
      this.dragMoved = false;
      this.lastX = 0;
      this.lastY = 0;
      this.running = false;
      this.rafId = 0;
      this.getCardStatus = function () { return 0; };

      this._bindEvents();
    }

    setData(indexData, getCardStatusFn) {
      this.words = indexData.words || [];
      this.topics = indexData.topics || [];
      this.cefrList = indexData.cefr || ["A1", "A2", "B1", "B2", "C1", "C2"];
      if (getCardStatusFn) this.getCardStatus = getCardStatusFn;

      const n = this.words.length;
      const arms = Math.max(1, this.topics.length);
      const counts = new Array(arms).fill(0);
      for (let i = 0; i < n; i++) counts[this.words[i][5]]++;
      const avg = n / arms;

      this.stars = new Array(n);
      for (let i = 0; i < n; i++) {
        const row = this.words[i];
        const id = row[0];
        const cefrIdx = row[4];
        const topicIdx = row[5];
        const r = makeRand(hashSeed(id));
        const gauss = function () { return (r() + r() + r() - 1.5) / 1.5; };
        const radius = 0.10 + (cefrIdx / 5) * 0.74 + r() * 0.15;
        const armAngle = (topicIdx / arms) * Math.PI * 2;
        const spread = Math.sqrt(Math.max(0.6, counts[topicIdx] / avg));
        const angle = armAngle + radius * 3.35 + gauss() * (0.048 + 0.028 / radius) * spread;
        const thick = 0.055 * (1 - radius * 0.58) * spread;

        const hex = TOPIC_COLORS[topicIdx % TOPIC_COLORS.length];
        const rgb = hexToRgb(hex);
        this.stars[i] = {
          idx: i,
          id: id,
          word: row[1],
          zh: row[2],
          cefrIdx: cefrIdx,
          topicIdx: topicIdx,
          x: Math.cos(angle) * radius,
          y: gauss() * thick,
          z: Math.sin(angle) * radius,
          hex: hex,
          rgb: rgb,
          twinkle: r() * Math.PI * 2
        };
      }

      const mid = 0.62;
      this.topicCenters = this.topics.map(function (t, idx) {
        const a = (idx / arms) * Math.PI * 2 + mid * 3.35;
        return {
          idx: idx,
          slug: t[0],
          label: t[1],
          color: TOPIC_COLORS[idx % TOPIC_COLORS.length],
          x: Math.cos(a) * mid,
          y: 0.02,
          z: Math.sin(a) * mid
        };
      });
    }

    start() {
      if (this.running) return;
      this.running = true;
      this.resize();
      const loop = (ts) => {
        if (!this.running) return;
        this.render(ts || 0);
        this.rafId = requestAnimationFrame(loop);
      };
      this.rafId = requestAnimationFrame(loop);
    }

    stop() {
      this.running = false;
      if (this.rafId) cancelAnimationFrame(this.rafId);
      if (this.tooltip) this.tooltip.style.display = "none";
    }

    resize() {
      const rect = this.canvas.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      this.width = Math.max(300, rect.width);
      this.height = Math.max(300, rect.height);
      this.canvas.width = Math.round(this.width * dpr);
      this.canvas.height = Math.round(this.height * dpr);
      this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }

    _project(x, y, z, cosY, sinY, cosP, sinP, cx, cy, scale) {
      const x1 = x * cosY - z * sinY;
      const z1 = x * sinY + z * cosY;
      const y2 = y * cosP - z1 * sinP;
      const z2 = y * sinP + z1 * cosP;
      const depth = 2.35 + z2;
      if (depth <= 0.15) return null;
      const persp = scale / depth;
      return {
        sx: cx + x1 * persp,
        sy: cy + y2 * persp,
        depth: depth,
        persp: persp
      };
    }

    render(ts) {
      if (this.autoRotate && !this.dragging) {
        this.yaw += 0.0018;
      }
      const ctx = this.ctx;
      const w = this.width;
      const h = this.height;
      ctx.clearRect(0, 0, w, h);

      const cx = w * 0.5;
      const cy = h * 0.5;
      const scale = Math.min(w, h) * 0.96 * this.zoom;

      const cosY = Math.cos(this.yaw);
      const sinY = Math.sin(this.yaw);
      const cosP = Math.cos(this.pitch);
      const sinP = Math.sin(this.pitch);

      // Core nebula glow
      const grad = ctx.createRadialGradient(cx, cy, 4, cx, cy, scale * 0.42);
      grad.addColorStop(0, "rgba(255, 222, 158, 0.22)");
      grad.addColorStop(0.35, "rgba(130, 165, 255, 0.09)");
      grad.addColorStop(1, "rgba(10, 15, 32, 0)");
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);

      const n = this.stars.length;
      const projList = [];
      const timeSec = ts * 0.002;

      for (let i = 0; i < n; i++) {
        const st = this.stars[i];
        if (this.filterTopic >= 0 && st.topicIdx !== this.filterTopic) continue;
        const p = this._project(st.x, st.y, st.z, cosY, sinY, cosP, sinP, cx, cy, scale);
        if (!p) continue;
        if (p.sx < -20 || p.sx > w + 20 || p.sy < -20 || p.sy > h + 20) continue;
        projList.push({ st: st, sx: p.sx, sy: p.sy, depth: p.depth });
      }

      // Painter's sort back-to-front
      projList.sort(function (a, b) { return b.depth - a.depth; });
      this.projected = projList;

      for (let i = 0; i < projList.length; i++) {
        const item = projList[i];
        const st = item.st;
        // status: 0 unlearned, 1 learning, 2 mastered, 3 starred
        let status = this.getCardStatus(st.id);
        if (this.demoLitMode && status === 0) {
          // Deterministic preview constellation illumination (~38% lit)
          status = (st.idx % 5 === 0) ? 2 : (st.idx % 3 === 0 ? 1 : 0);
        }

        const isHover = st.idx === this.hoveredIdx;
        const [r, g, b] = st.rgb;
        let alpha = 0.28;
        let radius = 1.45;

        if (status === 2) {
          alpha = 0.95;
          radius = 2.9 + 0.35 * Math.sin(timeSec + st.twinkle);
        } else if (status === 1 || status === 3) {
          alpha = 0.78;
          radius = 2.25;
        } else if (this.filterTopic >= 0) {
          alpha = 0.58;
          radius = 2.0;
        }

        if (isHover) {
          radius = 5.5;
          alpha = 1;
        }

        if (status >= 1 || isHover) {
          ctx.beginPath();
          ctx.fillStyle = "rgba(" + r + "," + g + "," + b + "," + (isHover ? 0.38 : 0.18) + ")";
          ctx.arc(item.sx, item.sy, radius * 2.4, 0, Math.PI * 2);
          ctx.fill();
        }

        ctx.beginPath();
        ctx.fillStyle = "rgba(" + r + "," + g + "," + b + "," + alpha.toFixed(2) + ")";
        ctx.arc(item.sx, item.sy, radius, 0, Math.PI * 2);
        ctx.fill();
      }

      // Floating 19 IELTS Topic Constellation Labels
      const narrow = w < 460;
      ctx.font = (narrow ? "600 10.5px " : "600 12px ") + "Inter, 'Microsoft JhengHei', sans-serif";
      ctx.textAlign = "center";
      for (let t = 0; t < this.topicCenters.length; t++) {
        if (this.filterTopic >= 0 && this.filterTopic !== t) continue;
        const tc = this.topicCenters[t];
        const p = this._project(tc.x, tc.y, tc.z, cosY, sinY, cosP, sinP, cx, cy, scale);
        if (!p) continue;
        if (narrow && this.filterTopic < 0 && p.depth > 2.48 && this.zoom < 1.35) continue;
        ctx.fillStyle = "rgba(10, 14, 28, 0.74)";
        const text = tc.label;
        const tw = ctx.measureText(text).width + (narrow ? 10 : 14);
        const bh = narrow ? 18 : 22;
        ctx.beginPath();
        ctx.roundRect(p.sx - tw / 2, p.sy - bh / 2, tw, bh, bh / 2);
        ctx.fill();
        ctx.strokeStyle = tc.color;
        ctx.lineWidth = 1;
        ctx.stroke();
        ctx.fillStyle = tc.color;
        ctx.fillText(text, p.sx, p.sy + (narrow ? 3.5 : 4));
      }
    }

    _pickStar(mx, my) {
      let best = -1;
      let bestDist2 = 144; // 12px pick radius
      for (let i = this.projected.length - 1; i >= 0; i--) {
        const p = this.projected[i];
        const dx = p.sx - mx;
        const dy = p.sy - my;
        const d2 = dx * dx + dy * dy;
        if (d2 < bestDist2) {
          bestDist2 = d2;
          best = p.st.idx;
        }
      }
      return best;
    }

    _bindEvents() {
      window.addEventListener("resize", () => {
        if (this.running) this.resize();
      });

      this.canvas.addEventListener("pointerdown", (e) => {
        this.dragging = true;
        this.dragMoved = false;
        this.lastX = e.clientX;
        this.lastY = e.clientY;
      });

      window.addEventListener("pointerup", () => {
        this.dragging = false;
      });

      this.canvas.addEventListener("pointermove", (e) => {
        const rect = this.canvas.getBoundingClientRect();
        const mx = e.clientX - rect.left;
        const my = e.clientY - rect.top;

        if (this.dragging) {
          const dx = e.clientX - this.lastX;
          const dy = e.clientY - this.lastY;
          if (Math.abs(dx) + Math.abs(dy) > 3) this.dragMoved = true;
          this.yaw += dx * 0.0065;
          this.pitch = Math.max(-1.25, Math.min(1.25, this.pitch + dy * 0.0065));
          this.lastX = e.clientX;
          this.lastY = e.clientY;
          if (this.tooltip) this.tooltip.style.display = "none";
          return;
        }

        const picked = this._pickStar(mx, my);
        this.hoveredIdx = picked;
        if (picked >= 0 && this.tooltip) {
          const st = this.stars[picked];
          const cefr = this.cefrList[st.cefrIdx] || "B2";
          const topicName = (this.topics[st.topicIdx] && this.topics[st.topicIdx][1]) || "";
          const encId = encodeURIComponent(st.id);
          this.tooltip.innerHTML =
            '<img src="atlas/thumb/' + encId + '.webp" alt="' + st.word + '" onerror="window.__atlasImgFallback&&window.__atlasImgFallback(this,\'thumb\',\'' + encId.replace(/'/g, "\\'") + '\')">' +
            '<div style="display:flex;justify-content:space-between;align-items:center;gap:6px;">' +
              '<strong style="font-size:16px;font-family:Georgia,serif;">' + st.word + '</strong>' +
              '<span class="cefr-badge cefr-' + cefr + '">' + cefr + '</span>' +
            '</div>' +
            '<div style="font-size:12.5px;color:#d6d0c4;margin-top:3px;">' + st.zh + '</div>' +
            '<div style="font-size:11px;color:' + st.hex + ';margin-top:4px;">✦ ' + topicName + ' · 點擊開啟詞卡</div>';
          this.tooltip.style.display = "block";
          const left = Math.min(this.width - 235, Math.max(10, mx + 16));
          const top = Math.min(this.height - 215, Math.max(10, my - 20));
          this.tooltip.style.left = left + "px";
          this.tooltip.style.top = top + "px";
          this.canvas.style.cursor = "pointer";
        } else {
          if (this.tooltip) this.tooltip.style.display = "none";
          this.canvas.style.cursor = this.dragging ? "grabbing" : "grab";
        }
      });

      this.canvas.addEventListener("pointerleave", () => {
        this.hoveredIdx = -1;
        if (this.tooltip) this.tooltip.style.display = "none";
      });

      this.canvas.addEventListener("click", (e) => {
        if (this.dragMoved) return;
        const rect = this.canvas.getBoundingClientRect();
        const picked = this._pickStar(e.clientX - rect.left, e.clientY - rect.top);
        if (picked >= 0 && this.onSelectWord) {
          this.onSelectWord(picked);
        }
      });

      this.canvas.addEventListener("wheel", (e) => {
        e.preventDefault();
        const factor = e.deltaY < 0 ? 1.1 : 0.91;
        this.zoom = Math.max(0.55, Math.min(3.8, this.zoom * factor));
      }, { passive: false });
    }
  }

  window.AtlasGalaxy = {
    TOPIC_COLORS: TOPIC_COLORS,
    GalaxyEngine: GalaxyEngine
  };
})();
