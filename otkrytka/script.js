/* =========================================================
   МОНОХРОМНАЯ ОТКРЫТКА — script.js
   Сердце СОБИРАЕТСЯ поэтапно и НИКОГДА не исчезает:
     1) контур — по одной «I love you» вдоль кривой,
     2) заполнение — рядами снизу вверх, от краёв к центру,
     3) финал — всё светится и мягко «дышит».
   Вокруг — мультиязычный амбиент (fade in / out).
   ========================================================= */
(() => {
  'use strict';

  /* ---------------------------------------------------------
     НАСТРОЙКИ
     --------------------------------------------------------- */
  const START_DATE = new Date(2026, 5, 14, 0, 0, 0); // 14 июня 2026, 00:00

  // Сердце
  const N_CONTOUR       = 80;      // частиц по контуру
  const N_FILL_TARGET   = 150;     // желаемое число частиц внутри
  const PHASE1_MS       = 5500;    // длительность этапа «контур», мс
  const PHASE2_MS       = 5000;    // длительность этапа «заполнение», мс
  const REVEAL_FADE_MS  = 420;     // fade-in каждой надписи

  const HEART_SIZES = [0.9, 1.05, 1.2];

  // Амбиент
  const MAX_AMBIENT   = 110;
  const SPAWN_AMBIENT = 22;
  const AMBIENT_SIZES = [0.7, 0.85, 1.0];
  const AMBIENT_COLORS = ['#ffffff', '#d4d4d4'];

  const AMBIENT_PHRASES = [
    'Я тебя люблю',
    'Мин сине яратам',
    "Je t'aime",
    'Te amo',
    'Ti amo',
    '사랑해',
    '愛してる',
    'Ich liebe dich',
    'Seni seviyorum'
  ];

  const FONT_STACK =
    'Inter, "Helvetica Neue", Arial, "Noto Sans", ' +
    '"Apple SD Gothic Neo", "Malgun Gothic", ' +
    '"Hiragino Sans", "Yu Gothic", sans-serif';

  /* ---------------------------------------------------------
     ГЕОМЕТРИЯ СЕРДЦА
     --------------------------------------------------------- */
  function heartRaw(t) {
    const s = Math.sin(t);
    const x = 16 * s * s * s;
    const y = 13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t);
    return { x, y: -y };
  }

  const HB = (() => {
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    const STEPS = 720;
    for (let i = 0; i < STEPS; i++) {
      const p = heartRaw((i / STEPS) * Math.PI * 2);
      if (p.x < minX) minX = p.x;
      if (p.x > maxX) maxX = p.x;
      if (p.y < minY) minY = p.y;
      if (p.y > maxY) maxY = p.y;
    }
    return { cx: (minX + maxX) / 2, cy: (minY + maxY) / 2, w: maxX - minX, h: maxY - minY };
  })();

  function heartUnit(t) {
    const p = heartRaw(t);
    return { x: p.x - HB.cx, y: p.y - HB.cy };
  }

  const CONTOUR_STEPS = 500;
  const POLY_STEPS = 80;
  let contourPts = null;
  let contourLen = null;
  let contourTotal = 0;
  let heartPolygon = null;
  let heartBBox = null;

  function buildHeartGeometry() {
    const pts = [];
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;

    for (let i = 0; i <= CONTOUR_STEPS; i++) {
      const t = (i / CONTOUR_STEPS) * Math.PI * 2;
      const p = heartUnit(t);
      pts.push(p);
      if (p.x < minX) minX = p.x;
      if (p.x > maxX) maxX = p.x;
      if (p.y < minY) minY = p.y;
      if (p.y > maxY) maxY = p.y;
    }

    const lens = [0];
    for (let i = 1; i < pts.length; i++) {
      lens.push(lens[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y));
    }

    const poly = [];
    for (let i = 0; i < POLY_STEPS; i++) {
      poly.push(pts[Math.floor((i / POLY_STEPS) * CONTOUR_STEPS)]);
    }

    contourPts = pts;
    contourLen = lens;
    contourTotal = lens[lens.length - 1];
    heartPolygon = poly;
    heartBBox = { minX, maxX, minY, maxY };
  }

  function contourPointAtArcLength(s) {
    if (s <= 0) return contourPts[0];
    if (s >= contourTotal) return contourPts[contourPts.length - 1];

    let lo = 0, hi = contourLen.length - 1;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (contourLen[mid] < s) lo = mid + 1;
      else hi = mid;
    }
    const i = Math.max(1, lo);
    const seg = (contourLen[i] - contourLen[i - 1]) || 1;
    const k = (s - contourLen[i - 1]) / seg;
    const p0 = contourPts[i - 1];
    const p1 = contourPts[i];
    return { x: p0.x + (p1.x - p0.x) * k, y: p0.y + (p1.y - p0.y) * k };
  }

  function isInsideHeart(x, y) {
    const poly = heartPolygon;
    let inside = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const xi = poly[i].x, yi = poly[i].y;
      const xj = poly[j].x, yj = poly[j].y;
      if (((yi > y) !== (yj > y)) &&
          (x < ((xj - xi) * (y - yi)) / (yj - yi) + xi)) {
        inside = !inside;
      }
    }
    return inside;
  }

  /* ---------------------------------------------------------
     ЦЕЛИ СЕРДЦА (pre-computed, неизменны)
     --------------------------------------------------------- */
  function buildHeartTargets() {
    const targets = [];

    // ---------- ЭТАП 1: контур ----------
    const contourStep = PHASE1_MS / N_CONTOUR;
    for (let i = 0; i < N_CONTOUR; i++) {
      const s = (i / N_CONTOUR) * contourTotal;
      const p = contourPointAtArcLength(s);
      targets.push({
        x: p.x,
        y: p.y,
        sizeMul: HEART_SIZES[i % HEART_SIZES.length],
        baseAlpha: 0.82 + Math.random() * 0.14,   // 0.82 – 0.96 (яркий контур)
        phase: Math.random() * Math.PI * 2,
        breathSpeed: 0.35 + Math.random() * 0.45,
        revealAt: i * contourStep
      });
    }

    // ---------- ЭТАП 2: заполнение рядами снизу вверх ----------
    const rows = 18;
    const fillPositions = [];

    for (let j = 0; j < rows; j++) {
      // j = 0 → низ, j = rows-1 → верх
      const y = heartBBox.maxY - (heartBBox.maxY - heartBBox.minY) * (j + 0.5) / rows;

      // Где эта строка лежит внутри сердца
      const samples = [];
      const sampleN = 300;
      for (let i = 0; i < sampleN; i++) {
        const x = heartBBox.minX + (heartBBox.maxX - heartBBox.minX) * i / (sampleN - 1);
        if (isInsideHeart(x, y)) samples.push(x);
      }
      if (samples.length < 2) continue;

      // Разбиваем на отрезки (у сердца сверху две доли — две группы)
      const segments = [[samples[0], samples[0]]];
      for (let i = 1; i < samples.length; i++) {
        if (samples[i] - samples[i - 1] > 0.5) {
          segments.push([samples[i], samples[i]]);
        } else {
          segments[segments.length - 1][1] = samples[i];
        }
      }

      const totalW = segments.reduce((a, [lo, hi]) => a + (hi - lo), 0);
      if (totalW < 0.5) continue;

      // ~1 частица на 2.5 ед. ширины ряда
      const count = Math.max(1, Math.round(totalW / 2.5));

      for (let k = 0; k < count; k++) {
        const t = (k + 0.5) / count;
        let acc = 0;
        for (const [lo, hi] of segments) {
          const w = hi - lo;
          if (t * totalW <= acc + w + 0.001) {
            const localT = w > 0.01 ? (t * totalW - acc) / w : 0.5;
            fillPositions.push({ x: lo + localT * w, y });
            break;
          }
          acc += w;
        }
      }
    }

    // Прореживаем до N_FILL_TARGET, чтобы не переборщить
    let finalFill = fillPositions;
    if (fillPositions.length > N_FILL_TARGET) {
      finalFill = [];
      const step = fillPositions.length / N_FILL_TARGET;
      for (let i = 0; i < N_FILL_TARGET; i++) {
        finalFill.push(fillPositions[Math.floor(i * step)]);
      }
    }

    const PHASE2_START = PHASE1_MS;
    const fillStep = PHASE2_MS / finalFill.length;

    for (let i = 0; i < finalFill.length; i++) {
      const pos = finalFill[i];
      targets.push({
        x: pos.x,
        y: pos.y,
        sizeMul: HEART_SIZES[i % HEART_SIZES.length],
        baseAlpha: 0.45 + Math.random() * 0.22,   // 0.45 – 0.67 (внутри тише)
        phase: Math.random() * Math.PI * 2,
        breathSpeed: 0.35 + Math.random() * 0.45,
        revealAt: PHASE2_START + i * fillStep
      });
    }

    return targets;
  }

  /* ---------------------------------------------------------
     CANVAS / STATE
     --------------------------------------------------------- */
  const canvas = document.getElementById('heartCanvas');
  const ctx = canvas.getContext('2d', { alpha: true });

  let W = 0, H = 0, DPR = 1;
  let originX = 0, originY = 0, scale = 1;
  let baseFont = 12;
  let glowGradient = null;

  let heartTargets = [];       // финальные позиции (не меняются)
  let ambientParticles = [];
  const sprites = new Map();

  let assemblyElapsed = 0;     // мс с начала сборки
  let ambientSpawnAcc = 0;
  let lastTs = 0;

  function getSprite(text, color, sizeMul) {
    const key = text + '|' + color + '|' + sizeMul;
    let sprite = sprites.get(key);
    if (sprite) return sprite;

    const fontSize = Math.round(baseFont * sizeMul * 2) / 2;

    ctx.font = `400 ${fontSize}px ${FONT_STACK}`;
    const metrics = ctx.measureText(text);

    const padX = 6, padY = 4;
    const w = Math.ceil(metrics.width) + padX * 2;
    const h = Math.ceil(fontSize * 1.5) + padY * 2;

    const c = document.createElement('canvas');
    c.width  = Math.ceil(w * DPR);
    c.height = Math.ceil(h * DPR);

    const g = c.getContext('2d');
    g.scale(DPR, DPR);
    g.font = `400 ${fontSize}px ${FONT_STACK}`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillStyle = color;
    g.fillText(text, w / 2, h / 2);

    sprite = { canvas: c, w, h };
    sprites.set(key, sprite);
    return sprite;
  }

  function resize() {
    DPR = Math.min(window.devicePixelRatio || 1, 2);
    W = window.innerWidth;
    H = window.innerHeight;

    canvas.width  = Math.round(W * DPR);
    canvas.height = Math.round(H * DPR);
    canvas.style.width  = W + 'px';
    canvas.style.height = H + 'px';
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);

    originX = W / 2;
    originY = H * 0.36;

    const availW = W * 0.84;
    const availH = H * 0.46;
    scale = Math.min(availW / HB.w, availH / HB.h, 34);

    baseFont = Math.max(10, Math.min(15, scale * 0.62));

    const glowR = scale * 14;
    glowGradient = ctx.createRadialGradient(originX, originY, 0, originX, originY, glowR);
    glowGradient.addColorStop(0,   'rgba(210, 224, 255, 0.05)');
    glowGradient.addColorStop(0.6, 'rgba(210, 224, 255, 0.015)');
    glowGradient.addColorStop(1,   'rgba(210, 224, 255, 0)');

    sprites.clear();
    for (const p of heartTargets)    p.sprite = null;
    for (const p of ambientParticles) p.sprite = null;
  }

  /* ---------------------------------------------------------
     АМБИЕНТ
     --------------------------------------------------------- */
  function createAmbientParticle() {
    let sx = 0.5, sy = 0.5;
    for (let i = 0; i < 10; i++) {
      sx = Math.random();
      sy = Math.random();
      const dx = (sx * W - originX) / scale;
      const dy = (sy * H - originY) / scale;
      const inside =
        dx > heartBBox.minX - 1.5 && dx < heartBBox.maxX + 1.5 &&
        dy > heartBBox.minY - 1.5 && dy < heartBBox.maxY + 1.5;
      if (!inside) break;
    }

    return {
      sx, sy,
      text: AMBIENT_PHRASES[(Math.random() * AMBIENT_PHRASES.length) | 0],
      sizeMul: AMBIENT_SIZES[(Math.random() * AMBIENT_SIZES.length) | 0],
      color:   AMBIENT_COLORS[(Math.random() * AMBIENT_COLORS.length) | 0],
      maxAlpha: 0.25 + Math.random() * 0.20,   // 0.25 – 0.45
      life: 0,
      maxLife: 4200 + Math.random() * 4200,
      phase: Math.random() * Math.PI * 2,
      pulseSpeed: 0.4 + Math.random() * 0.9,
      driftAmp: 1.6 + Math.random() * 3.4,
      driftSpeed: 0.25 + Math.random() * 0.75,
      driftPhase: Math.random() * Math.PI * 2,
      sprite: null
    };
  }

  function updateAmbient(dt) {
    ambientSpawnAcc += dt * SPAWN_AMBIENT;
    while (ambientSpawnAcc >= 1) {
      ambientSpawnAcc -= 1;
      if (ambientParticles.length >= MAX_AMBIENT) { ambientSpawnAcc = 0; break; }
      ambientParticles.push(createAmbientParticle());
    }
    for (let i = ambientParticles.length - 1; i >= 0; i--) {
      const p = ambientParticles[i];
      p.life  += dt * 1000;
      p.phase += p.pulseSpeed * dt;
      if (p.life >= p.maxLife) {
        ambientParticles[i] = ambientParticles[ambientParticles.length - 1];
        ambientParticles.pop();
      }
    }
  }

  /* ---------------------------------------------------------
     UPDATE
     --------------------------------------------------------- */
  function update(dt) {
    assemblyElapsed += dt * 1000;
    updateAmbient(dt);
  }

  /* ---------------------------------------------------------
     RENDER
     --------------------------------------------------------- */
  function drawHeart() {
    const tSec = assemblyElapsed * 0.001;

    for (let i = 0; i < heartTargets.length; i++) {
      const p = heartTargets[i];
      const age = assemblyElapsed - p.revealAt;
      if (age < 0) continue;

      // Fade-in
      const revealK = age < REVEAL_FADE_MS ? age / REVEAL_FADE_MS : 1;

      // «Дыхание» — мягкие колебания яркости
      const breath = 0.5 + 0.5 * Math.sin(tSec * p.breathSpeed + p.phase);
      const breathAlpha = p.baseAlpha * (0.82 + 0.18 * breath);

      ctx.globalAlpha = revealK * breathAlpha;

      if (!p.sprite) p.sprite = getSprite('I love you', '#ffffff', p.sizeMul);
      const s = p.sprite;
      const px = originX + p.x * scale;
      const py = originY + p.y * scale;
      ctx.drawImage(s.canvas, px - s.w / 2, py - s.h / 2, s.w, s.h);
    }
  }

  function drawAmbient() {
    for (let i = 0; i < ambientParticles.length; i++) {
      const p = ambientParticles[i];
      const k = p.life / p.maxLife;

      let fade;
      if (k < 0.20)      fade = k / 0.20;
      else if (k > 0.58) fade = 1 - (k - 0.58) / 0.42;
      else               fade = 1;
      if (fade <= 0) continue;
      fade *= fade;

      const pulse = 0.78 + 0.22 * Math.sin(p.phase);
      ctx.globalAlpha = p.maxAlpha * fade * pulse;

      const tm = p.life * 0.001;
      const px = p.sx * W + Math.sin(p.driftPhase + tm * p.driftSpeed) * p.driftAmp;
      const py = p.sy * H + Math.cos(p.driftPhase + tm * p.driftSpeed * 0.8) * p.driftAmp;

      if (!p.sprite) p.sprite = getSprite(p.text, p.color, p.sizeMul);
      const s = p.sprite;
      ctx.drawImage(s.canvas, px - s.w / 2, py - s.h / 2, s.w, s.h);
    }
  }

  function render() {
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    ctx.clearRect(0, 0, W, H);

    // Мягкое свечение за сердцем
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
    ctx.fillStyle = glowGradient;
    ctx.fillRect(0, 0, W, H);

    // Оба слоя на additive
    ctx.globalCompositeOperation = 'lighter';
    drawAmbient();
    drawHeart();

    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
  }

  function frame(ts) {
    if (!lastTs) lastTs = ts;
    let dt = (ts - lastTs) / 1000;
    lastTs = ts;
    if (dt > 0.08) dt = 0.08;
    if (dt < 0)    dt = 0;

    update(dt);
    render();
    requestAnimationFrame(frame);
  }

  /* ---------------------------------------------------------
     СЧЁТЧИК
     --------------------------------------------------------- */
  const els = {
    days:    document.getElementById('days'),
    hours:   document.getElementById('hours'),
    minutes: document.getElementById('minutes'),
    seconds: document.getElementById('seconds')
  };

  const pad2 = (n) => (n < 10 ? '0' + n : '' + n);

  function tickTimer() {
    let diff = Date.now() - START_DATE.getTime();
    if (diff < 0) diff = 0;
    const total = Math.floor(diff / 1000);
    els.days.textContent    = pad2(Math.floor(total / 86400));
    els.hours.textContent   = pad2(Math.floor((total % 86400) / 3600));
    els.minutes.textContent = pad2(Math.floor((total % 3600) / 60));
    els.seconds.textContent = pad2(total % 60);
  }

  /* ---------------------------------------------------------
     INIT
     --------------------------------------------------------- */
  let resizeTimer = null;
  window.addEventListener('resize', () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(resize, 120);
  });
  window.addEventListener('orientationchange', () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(resize, 250);
  });
  document.addEventListener('visibilitychange', () => { lastTs = 0; });

  buildHeartGeometry();
  heartTargets = buildHeartTargets();

  resize();
  tickTimer();
  setInterval(tickTimer, 1000);

  requestAnimationFrame(frame);

  if (document.fonts && document.fonts.ready) {
    document.fonts.ready.then(() => resize());
  }
})();