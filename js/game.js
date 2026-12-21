/* ============================================================
   Pinball Brasil — motor do jogo (física, regras e render)
   ============================================================ */
(function () {
  'use strict';

  const T = window.PinballTable;
  const Sfx = window.PinballAudio;
  const TAU = Math.PI * 2;
  const W = T.W, H = T.H, R = T.R, lane = T.lane;

  // ------------------------------ DOM ------------------------------
  const canvas = document.getElementById('table');
  const ctx = canvas.getContext('2d');
  const D = {
    score: document.getElementById('scoreValue'),
    balls: document.getElementById('ballsValue'),
    mult: document.getElementById('multValue'),
    overlay: document.getElementById('overlay'),
    eyebrow: document.getElementById('cardEyebrow'),
    title: document.getElementById('cardTitle'),
    text: document.getElementById('cardText'),
    stats: document.getElementById('cardStats'),
    btn: document.getElementById('cardBtn'),
    keys: document.getElementById('cardKeys'),
    sound: document.getElementById('soundBtn'),
    pause: document.getElementById('pauseBtn')
  };

  const BEST_KEY = 'pinball-brasil.recorde';
  const BEST_DEFAULT = 0;

  // --------------------------- constantes ---------------------------
  const GRAV = 950;
  const DAMP = 0.22;
  const MAX_SPEED = 1700;
  const WALL_E = 0.42;
  const FLIP_E = 0.25;
  const FLIP_UP = 13.5;       // rad/s
  const FLIP_DOWN = 11;       // rad/s
  const FRICTION = 420;       // px/s² no contato com o flipper
  const SUB = 1 / 300;        // passo fixo da física
  const BUMPER_KICK = 560;
  const CHARGE_TIME = 0.8;
  // Velocidades do lançamento: o mínimo já leva a bola até o teto do arco
  // (que a redireciona para o campo) em vez de voltar pelo canal.
  const LAUNCH_MIN = 1480;
  const LAUNCH_MAX = 1900;
  const DRAIN_Y = 786;
  const TARGET_SCORE = 500;
  const TARGET_SET_BONUS = 2500;
  const ROLLOVER_SCORE = 250;
  const PIN_BONUS = 3000;
  const BUMPER_SCORE = 100;
  const SLING_SCORE = 50;
  const MAX_MULT = 5;
  const EXTRA_BALL_AT = 50000;

  // ----------------------------- estado -----------------------------
  const game = {
    state: 'idle',           // idle | ready | play | paused | over
    score: 0,
    balls: 3,
    totalBalls: 3,
    mult: 1,
    best: 0,
    charging: false,
    charge: 0,
    extraGiven: false,
    targetResetT: 0,
    pinResetT: 0,
    stuckT: 0,
    time: 0,
    bestAtStart: 0
  };

  const ball = { x: lane.parkX, y: lane.parkY, vx: 0, vy: 0, r: R, trail: [] };
  const particles = [];
  const texts = [];

  // --------------------------- elementos ---------------------------
  const bumpers = T.bumpers.map(b => ({ x: b.x, y: b.y, r: b.r, hue: b.hue, flash: 0 }));
  const posts = T.posts.map(p => ({ x: p.x, y: p.y, r: p.r, flash: 0 }));
  const targets = T.targets.map(t => ({ x: t.x, y: t.y, w: t.w, r: t.r, down: false, flash: 0 }));
  const rollovers = T.rollovers.map(r => ({ x: r.x, y: r.y, r: r.r, label: r.label, lit: false, flash: 0 }));

  const slings = T.slingshots.map(s => {
    const p = s.pts;
    const ex = p[1].x - p[0].x, ey = p[1].y - p[0].y;
    const l = Math.hypot(ex, ey) || 1;
    let nx = ey / l, ny = -ex / l;
    const mx = (p[0].x + p[1].x) / 2, my = (p[0].y + p[1].y) / 2;
    if (nx * (198 - mx) + ny * (470 - my) < 0) { nx = -nx; ny = -ny; }
    return {
      pts: p,
      nx: nx, ny: ny,
      flash: 0,
      edges: [
        { ax: p[0].x, ay: p[0].y, bx: p[1].x, by: p[1].y, kick: true },
        { ax: p[1].x, ay: p[1].y, bx: p[2].x, by: p[2].y, kick: false },
        { ax: p[2].x, ay: p[2].y, bx: p[0].x, by: p[0].y, kick: false }
      ]
    };
  });

  const flippers = T.flippers.map(f => ({
    px: f.px, py: f.py, len: f.len, r: f.r,
    rest: f.rest, up: f.up,
    angle: f.rest, omega: 0, pressed: false, flash: 0, side: f.side
  }));

  const flipperLeft = flippers[0];
  const flipperRight = flippers[1];

  // --------------------------- utilidades ---------------------------
  function closestOnSeg(px, py, ax, ay, bx, by) {
    const abx = bx - ax, aby = by - ay;
    const len2 = abx * abx + aby * aby || 1;
    let t = ((px - ax) * abx + (py - ay) * aby) / len2;
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    return { x: ax + abx * t, y: ay + aby * t };
  }

  function roundRect(c, x, y, w, h, r) {
    const rr = Math.min(r, w / 2, h / 2);
    c.beginPath();
    c.moveTo(x + rr, y);
    c.lineTo(x + w - rr, y);
    c.quadraticCurveTo(x + w, y, x + w, y + rr);
    c.lineTo(x + w, y + h - rr);
    c.quadraticCurveTo(x + w, y + h, x + w - rr, y + h);
    c.lineTo(x + rr, y + h);
    c.quadraticCurveTo(x, y + h, x, y + h - rr);
    c.lineTo(x, y + rr);
    c.quadraticCurveTo(x, y, x + rr, y);
    c.closePath();
  }

  function burst(x, y, color, n, power) {
    const p0 = power || 1;
    for (let i = 0; i < n; i++) {
      const a = Math.random() * TAU;
      const s = (60 + Math.random() * 260) * p0;
      particles.push({
        x: x, y: y,
        vx: Math.cos(a) * s, vy: Math.sin(a) * s,
        life: 0.35 + Math.random() * 0.45,
        max: 0.8,
        size: 1.6 + Math.random() * 2.6,
        color: color
      });
    }
  }

  function floatText(x, y, txt, color) {
    texts.push({ x: x, y: y, txt: txt, color: color || '#ffd24a', life: 1, max: 1 });
  }

  // ---------------------------- pontuação ----------------------------
  function addScore(points) {
    game.score += points;
    D.score.textContent = game.score.toLocaleString('pt-BR');
    D.score.classList.remove('is-pop');
    void D.score.offsetWidth;
    D.score.classList.add('is-pop');
    if (!game.extraGiven && game.score >= EXTRA_BALL_AT) {
      game.extraGiven = true;
      game.balls += 1;
      game.totalBalls += 1;
      Sfx.extraBall();
      floatText(198, 250, 'BOLA EXTRA!', '#4dffb8');
      renderBalls();
    }
    if (game.score > game.best) game.best = game.score;
  }

  function bumpMult() {
    if (game.mult < MAX_MULT) {
      game.mult += 1;
      D.mult.textContent = game.mult + '×';
      D.mult.classList.remove('is-pop');
      void D.mult.offsetWidth;
      D.mult.classList.add('is-pop');
    }
  }

  function renderBalls() {
    D.balls.innerHTML = '';
    const total = Math.max(game.totalBalls, game.balls);
    for (let i = 0; i < total; i++) {
      const dot = document.createElement('span');
      dot.className = 'ball-dot' + (i >= game.balls ? ' is-used' : '');
      D.balls.appendChild(dot);
    }
  }

  function resetHud() {
    D.score.textContent = '0';
    D.mult.textContent = '1×';
    renderBalls();
  }

  // --------------------------- física: formas ---------------------------
  // Resolve colisão com cápsula (segmento + raio). Retorna a velocidade de
  // aproximação (0 se não colidiu).
  function hitCapsule(b, ax, ay, bx, by, rad, e) {
    const c = closestOnSeg(b.x, b.y, ax, ay, bx, by);
    let dx = b.x - c.x, dy = b.y - c.y;
    const minD = b.r + rad;
    const d2 = dx * dx + dy * dy;
    if (d2 >= minD * minD) return 0;
    let d = Math.sqrt(d2);
    if (d < 1e-5) { dx = 0; dy = -1; d = 1; }
    const nx = dx / d, ny = dy / d;
    b.x = c.x + nx * minD;
    b.y = c.y + ny * minD;
    const vn = b.vx * nx + b.vy * ny;
    if (vn < 0) {
      b.vx -= (1 + e) * vn * nx;
      b.vy -= (1 + e) * vn * ny;
      return -vn;
    }
    return 0;
  }

  function hitCircle(b, cx, cy, rad, e) {
    let dx = b.x - cx, dy = b.y - cy;
    const minD = b.r + rad;
    const d2 = dx * dx + dy * dy;
    if (d2 >= minD * minD) return 0;
    let d = Math.sqrt(d2);
    if (d < 1e-5) { dx = 0; dy = -1; d = 1; }
    const nx = dx / d, ny = dy / d;
    b.x = cx + nx * minD;
    b.y = cy + ny * minD;
    const vn = b.vx * nx + b.vy * ny;
    if (vn < 0) {
      b.vx -= (1 + e) * vn * nx;
      b.vy -= (1 + e) * vn * ny;
      return -vn;
    }
    return 0;
  }

  // ------------------------- física: passo único -------------------------
  function stepPhysics(dt) {
    const b = ball;

    // gravidade + arrasto
    b.vy += GRAV * dt;
    const k = Math.exp(-DAMP * dt);
    b.vx *= k; b.vy *= k;

    const sp = Math.hypot(b.vx, b.vy);
    if (sp > MAX_SPEED) {
      const s = MAX_SPEED / sp;
      b.vx *= s; b.vy *= s;
    }

    b.x += b.vx * dt;
    b.y += b.vy * dt;

    // ---- paredes ----
    for (let i = 0; i < T.segments.length; i++) {
      const s = T.segments[i];
      const v = hitCapsule(b, s.ax, s.ay, s.bx, s.by, s.r, WALL_E);
      if (v > 260) Sfx.wallHit(v);
    }

    // ---- bumpers ----
    for (let i = 0; i < bumpers.length; i++) {
      const bp = bumpers[i];
      const v = hitCircle(b, bp.x, bp.y, bp.r, 0.5);
      if (v > 0) {
        const nx = (b.x - bp.x), ny = (b.y - bp.y);
        const l = Math.hypot(nx, ny) || 1;
        const out = Math.max(BUMPER_KICK, Math.min(v * 1.1, 900));
        b.vx = (nx / l) * out + (Math.random() - 0.5) * 90;
        b.vy = (ny / l) * out + (Math.random() - 0.5) * 90;
        bp.flash = 1;
        addScore(BUMPER_SCORE * game.mult);
        floatText(bp.x, bp.y - 26, '+' + (BUMPER_SCORE * game.mult), '#ff9ee0');
        burst(bp.x + (nx / l) * bp.r, bp.y + (ny / l) * bp.r, 'hsl(' + bp.hue + ', 95%, 70%)', 8, 0.7);
        Sfx.bumper();
      }
    }

    // ---- postes ----
    for (let i = 0; i < posts.length; i++) {
      const p = posts[i];
      const v = hitCircle(b, p.x, p.y, p.r, 0.55);
      if (v > 200) { p.flash = 1; Sfx.wallHit(v); }
    }

    // ---- balanças ----
    for (let i = 0; i < slings.length; i++) {
      const sl = slings[i];
      for (let j = 0; j < sl.edges.length; j++) {
        const ed = sl.edges[j];
        const v = hitCapsule(b, ed.ax, ed.ay, ed.bx, ed.by, 4, 0.4);
        if (!v) continue;
        if (ed.kick) {
          const vn = b.vx * sl.nx + b.vy * sl.ny;
          const need = 560;
          if (vn < need) {
            b.vx += (need - vn) * sl.nx;
            b.vy += (need - vn) * sl.ny;
          }
          sl.flash = 1;
          addScore(SLING_SCORE * game.mult);
          floatText((ed.ax + ed.bx) / 2 + sl.nx * 18, (ed.ay + ed.by) / 2 + sl.ny * 18,
            '+' + (SLING_SCORE * game.mult), '#9fd8ff');
          burst((ed.ax + ed.bx) / 2 + sl.nx * 8, (ed.ay + ed.by) / 2 + sl.ny * 8, '#29e0ff', 6, 0.6);
          Sfx.sling();
        } else if (v > 240) {
          Sfx.wallHit(v);
        }
      }
    }

    // ---- alvos de queda ----
    for (let i = 0; i < targets.length; i++) {
      const t = targets[i];
      if (t.down) continue;
      const v = hitCapsule(b, t.x, t.y, t.x + t.w, t.y, t.r, 0.35);
      if (v > 0) {
        t.down = true;
        t.flash = 1;
        addScore(TARGET_SCORE * game.mult);
        floatText(t.x + t.w / 2, t.y - 20, '+' + (TARGET_SCORE * game.mult), '#7ef0ff');
        burst(t.x + t.w / 2, t.y, '#7ef0ff', 10, 0.9);
        Sfx.target();
        if (targets.every(tt => tt.down)) {
          addScore(TARGET_SET_BONUS * game.mult);
          floatText(198, 470, 'ALVOS! +' + (TARGET_SET_BONUS * game.mult), '#ffd24a');
          bumpMult();
          Sfx.jackpot();
          game.targetResetT = 1.1;
        }
      }
    }

    // ---- rolamentos (sensores) ----
    for (let i = 0; i < rollovers.length; i++) {
      const r = rollovers[i];
      if (r.lit) continue;
      if (Math.abs(b.x - r.x) < r.r && Math.abs(b.y - r.y) < r.r) {
        r.lit = true;
        r.flash = 1;
        addScore(ROLLOVER_SCORE * game.mult);
        floatText(r.x, r.y - 22, '+' + (ROLLOVER_SCORE * game.mult), '#4dffb8');
        burst(r.x, r.y, '#4dffb8', 6, 0.6);
        Sfx.rollover(i);
        if (rollovers.every(rr => rr.lit)) {
          addScore(PIN_BONUS * game.mult);
          floatText(198, 400, 'PIN! +' + (PIN_BONUS * game.mult), '#ffd24a');
          bumpMult();
          Sfx.bonus();
          game.pinResetT = 1.0;
        }
      }
    }

    // ---- flippers ----
    for (let i = 0; i < flippers.length; i++) {
      hitFlipper(b, flippers[i], dt);
    }

    // ---- dreno ----
    if (b.y > DRAIN_Y && b.x < 384) drain();
  }

  function hitFlipper(b, f, dt) {
    const ca = Math.cos(f.angle), sa = Math.sin(f.angle);
    const tx = f.px + ca * f.len, ty = f.py + sa * f.len;
    const c = closestOnSeg(b.x, b.y, f.px, f.py, tx, ty);
    let dx = b.x - c.x, dy = b.y - c.y;
    const minD = b.r + f.r;
    const d2 = dx * dx + dy * dy;
    if (d2 >= minD * minD) return;

    let d = Math.sqrt(d2);
    let nx, ny;
    if (d < 1e-4) { nx = -sa; ny = ca; d = 1; }
    else { nx = dx / d; ny = dy / d; }

    b.x = c.x + nx * minD;
    b.y = c.y + ny * minD;

    // velocidade do ponto de contato do flipper
    const rx = c.x - f.px, ry = c.y - f.py;
    const vpx = -f.omega * ry;
    const vpy = f.omega * rx;

    const rvx = b.vx - vpx;
    const rvy = b.vy - vpy;
    const vn = rvx * nx + rvy * ny;

    if (vn < 0) {
      const j = -(1 + FLIP_E) * vn;
      b.vx += j * nx;
      b.vy += j * ny;
      if (f.omega < -1 || f.omega > 1) {
        f.flash = 0.7;
        if (-vn > 180) Sfx.flipper();
      }
    }

    // atrito tangencial (permite "segurar" a bola no flipper)
    const tanx = -ny, tany = nx;
    const vt = (b.vx - vpx) * tanx + (b.vy - vpy) * tany;
    const dv = Math.min(Math.abs(vt), FRICTION * dt);
    if (dv > 0) {
      const s = vt > 0 ? 1 : -1;
      b.vx -= s * dv * tanx;
      b.vy -= s * dv * tany;
    }
  }

  // --------------------------- flippers (update) ---------------------------
  function updateFlippers(dt) {
    for (let i = 0; i < flippers.length; i++) {
      const f = flippers[i];
      const target = f.pressed ? f.up : f.rest;
      const speed = f.pressed ? FLIP_UP : FLIP_DOWN;
      const prev = f.angle;
      if (f.angle !== target) {
        const dir = target > f.angle ? 1 : -1;
        f.angle += dir * speed * dt;
        if ((dir > 0 && f.angle > target) || (dir < 0 && f.angle < target)) f.angle = target;
      }
      f.omega = dt > 0 ? (f.angle - prev) / dt : 0;
    }
  }

  // ------------------------------ estados ------------------------------
  function parkBall() {
    ball.x = lane.parkX;
    ball.y = lane.parkY;
    ball.vx = 0; ball.vy = 0;
    ball.trail.length = 0;
    game.state = 'ready';
    game.charge = 0;
    game.charging = false;
    game.stuckT = 0;
    chargingPointer = null;
  }

  function startGame() {
    if (game.state === 'ready') return;
    Sfx.unlock();
    game.bestAtStart = game.best;
    D.pause.textContent = '⏸';
    D.pause.setAttribute('aria-label', 'Pausar jogo');
    D.pause.setAttribute('aria-pressed', 'false');
    game.score = 0;
    game.balls = 3;
    game.totalBalls = 3;
    game.mult = 1;
    game.extraGiven = false;
    game.targetResetT = 0;
    game.pinResetT = 0;
    targets.forEach(t => { t.down = false; t.flash = 0; });
    rollovers.forEach(r => { r.lit = false; r.flash = 0; });
    bumpers.forEach(b => (b.flash = 0));
    particles.length = 0;
    texts.length = 0;
    flippers.forEach(f => { f.pressed = false; f.angle = f.rest; f.omega = 0; });
    resetHud();
    parkBall();
    hideOverlay();
    Sfx.start();
  }

  function drain() {
    if (game.state !== 'play') return;
    Sfx.drain();
    burst(ball.x, 770, '#ff3ea5', 20, 1.1);
    game.balls -= 1;
    game.mult = 1;
    D.mult.textContent = '1×';
    renderBalls();
    ball.vx = 0; ball.vy = 0;
    ball.trail.length = 0;

    if (game.balls > 0) {
      parkBall();
      floatText(198, 600, 'BOLA ' + (4 - game.balls) + ' DE 3', '#ff9ee0');
    } else {
      gameOver();
    }
  }

  function gameOver() {
    game.state = 'over';
    ball.x = -100; ball.y = -100;
    flippers.forEach(f => { f.pressed = false; });
    Sfx.gameOver();

    const isRecord = game.score > 0 && game.score > game.bestAtStart;
    saveBest();
    showOverlay(
      isRecord ? 'Novo recorde!' : 'Fim de jogo',
      'FIM DE JOGO',
      isRecord ? 'Você acabou de bater seu próprio recorde.' : 'Que tal mais uma partida?',
      'Jogar de novo',
      [
        { k: 'Pontos', v: game.score.toLocaleString('pt-BR') },
        { k: 'Recorde', v: game.best.toLocaleString('pt-BR') },
        { k: 'Bônus', v: game.mult + '×' }
      ]
    );
  }

  function pauseGame() {
    game._prevState = game.state;
    game.state = 'paused';
    game.charging = false;
    chargingPointer = null;
    pointerSides.clear();
    flippers.forEach(f => (f.pressed = false));
    showOverlay('Pausado', 'PAUSA', 'Respire fundo. A mesa está esperando.', 'Continuar', null, true);
    D.pause.textContent = '▶';
    D.pause.setAttribute('aria-label', 'Continuar jogo');
    D.pause.setAttribute('aria-pressed', 'true');
  }

  function resumeGame() {
    game.state = game._prevState || 'play';
    hideOverlay();
    D.pause.textContent = '⏸';
    D.pause.setAttribute('aria-label', 'Pausar jogo');
    D.pause.setAttribute('aria-pressed', 'false');
  }

  function togglePause() {
    if (game.state === 'paused') { resumeGame(); return; }
    if (game.state === 'play' || game.state === 'ready') pauseGame();
  }

  // ------------------------------ overlay ------------------------------
  function showOverlay(eyebrow, title, text, btnLabel, stats, showKeys) {
    D.eyebrow.textContent = eyebrow;
    D.title.textContent = title;
    D.text.textContent = text;
    D.btn.textContent = btnLabel;

    D.stats.innerHTML = '';
    if (stats && stats.length) {
      stats.forEach(s => {
        const wrap = document.createElement('div');
        const dt = document.createElement('dt');
        dt.textContent = s.k;
        const dd = document.createElement('dd');
        dd.textContent = s.v;
        wrap.appendChild(dt);
        wrap.appendChild(dd);
        D.stats.appendChild(wrap);
      });
      D.stats.hidden = false;
    } else {
      D.stats.hidden = true;
    }

    D.keys.hidden = !showKeys;
    D.overlay.hidden = false;
  }

  function hideOverlay() {
    D.overlay.hidden = true;
  }

  // ---------------------------- recorde ----------------------------
  function loadBest() {
    let v = BEST_DEFAULT;
    try {
      const raw = window.localStorage.getItem(BEST_KEY);
      if (raw) {
        const n = parseInt(raw, 10);
        if (isFinite(n) && n > 0) v = n;
      }
    } catch (e) { /* armazenamento indisponível: segue sem recorde */ }
    game.best = v;
  }

  function saveBest() {
    try {
      window.localStorage.setItem(BEST_KEY, String(game.best));
    } catch (e) { /* ignora */ }
  }

  // ------------------------------ render ------------------------------
  let dpr = 1;
  let bg = null;

  function setupCanvas() {
    dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    bg = document.createElement('canvas');
    bg.width = Math.round(W * dpr);
    bg.height = Math.round(H * dpr);
    const bctx = bg.getContext('2d');
    bctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    T.drawStatic(bctx, 0, false);
  }

  function drawArcFx() {
    // tubo de neon animado
    ctx.save();
    ctx.lineCap = 'round';
    ctx.shadowColor = 'rgba(255, 62, 165, .9)';
    ctx.shadowBlur = 14;
    ctx.strokeStyle = 'rgba(255, 130, 205, .9)';
    ctx.lineWidth = 3;
    ctx.setLineDash([24, 16]);
    ctx.lineDashOffset = -game.time * 46;

    const arc = T.arcPts;
    ctx.beginPath();
    for (let i = 1; i < arc.length - 1; i++) {
      if (i === 1) ctx.moveTo(arc[i].x, arc[i].y);
      else ctx.lineTo(arc[i].x, arc[i].y);
    }
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();

    // luzes perseguindo
    const step = Math.floor(game.time * 7) % T.arcLights.length;
    for (let i = 0; i < T.arcLights.length; i++) {
      const l = T.arcLights[i];
      const on = i === step;
      ctx.beginPath();
      ctx.arc(l.x, l.y, on ? 4.6 : 2.6, 0, TAU);
      ctx.fillStyle = on ? '#ffe9a3' : 'rgba(140, 170, 230, .5)';
      if (on) {
        ctx.shadowColor = 'rgba(255, 210, 74, .95)';
        ctx.shadowBlur = 15;
      }
      ctx.fill();
      ctx.shadowBlur = 0;
    }
  }

  function drawRollovers() {
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (let i = 0; i < rollovers.length; i++) {
      const r = rollovers[i];
      ctx.beginPath();
      ctx.arc(r.x, r.y, r.r, 0, TAU);
      if (r.lit) {
        ctx.fillStyle = 'rgba(77, 255, 184, ' + (0.18 + r.flash * 0.25) + ')';
        ctx.strokeStyle = '#4dffb8';
        ctx.shadowColor = 'rgba(77, 255, 184, .85)';
        ctx.shadowBlur = 12 + r.flash * 12;
      } else {
        ctx.fillStyle = 'rgba(10, 16, 34, .55)';
        ctx.strokeStyle = 'rgba(140, 170, 230, .45)';
        ctx.shadowBlur = 0;
      }
      ctx.fill();
      ctx.lineWidth = 2.5;
      ctx.stroke();
      ctx.shadowBlur = 0;

      ctx.font = '700 15px "Trebuchet MS", sans-serif';
      ctx.fillStyle = r.lit ? '#eafff6' : 'rgba(160, 185, 230, .55)';
      ctx.fillText(r.label, r.x, r.y + 1);
    }
    ctx.textBaseline = 'alphabetic';
  }

  function drawTargets() {
    for (let i = 0; i < targets.length; i++) {
      const t = targets[i];
      if (t.down) {
        ctx.fillStyle = 'rgba(40, 60, 100, .55)';
        roundRect(ctx, t.x, t.y - 2, t.w, 4, 2);
        ctx.fill();
        continue;
      }
      const g = ctx.createLinearGradient(0, t.y - t.r, 0, t.y + t.r);
      if (t.flash > 0) {
        g.addColorStop(0, '#ffffff');
        g.addColorStop(1, '#bff2ff');
      } else {
        g.addColorStop(0, '#8ff3ff');
        g.addColorStop(0.55, '#37b6da');
        g.addColorStop(1, '#1c5f86');
      }
      ctx.fillStyle = g;
      ctx.shadowColor = 'rgba(41, 224, 255, .85)';
      ctx.shadowBlur = 8 + t.flash * 18;
      roundRect(ctx, t.x, t.y - t.r, t.w, t.r * 2, t.r);
      ctx.fill();
      ctx.shadowBlur = 0;
      ctx.fillStyle = 'rgba(255, 255, 255, .5)';
      roundRect(ctx, t.x + 4, t.y - t.r + 2.5, t.w - 8, 3, 1.5);
      ctx.fill();
    }
  }

  function drawBumpers() {
    for (let i = 0; i < bumpers.length; i++) {
      const b = bumpers[i];
      const hue = b.hue;
      const f = b.flash;

      // halo
      const halo = ctx.createRadialGradient(b.x, b.y, b.r * 0.4, b.x, b.y, b.r + 16 + f * 10);
      halo.addColorStop(0, 'hsla(' + hue + ', 95%, 65%, ' + (0.28 + f * 0.4) + ')');
      halo.addColorStop(1, 'hsla(' + hue + ', 95%, 65%, 0)');
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(b.x, b.y, b.r + 16 + f * 10, 0, TAU);
      ctx.fill();

      // anel externo
      ctx.beginPath();
      ctx.arc(b.x, b.y, b.r, 0, TAU);
      const ring = ctx.createLinearGradient(b.x - b.r, b.y - b.r, b.x + b.r, b.y + b.r);
      ring.addColorStop(0, 'hsl(' + hue + ', 95%, ' + (78 + f * 20) + '%)');
      ring.addColorStop(0.5, 'hsl(' + hue + ', 90%, ' + (52 + f * 30) + '%)');
      ring.addColorStop(1, 'hsl(' + hue + ', 80%, ' + (36 + f * 20) + '%)');
      ctx.fillStyle = ring;
      ctx.shadowColor = 'hsla(' + hue + ', 95%, 65%, ' + (0.55 + f * 0.45) + ')';
      ctx.shadowBlur = 14 + f * 18;
      ctx.fill();
      ctx.shadowBlur = 0;

      // parte interna
      ctx.beginPath();
      ctx.arc(b.x, b.y, b.r * 0.55, 0, TAU);
      const inner = ctx.createRadialGradient(b.x - 4, b.y - 5, 1, b.x, b.y, b.r * 0.6);
      inner.addColorStop(0, '#ffffff');
      inner.addColorStop(0.6, 'hsl(' + hue + ', 90%, ' + (70 + f * 25) + '%)');
      inner.addColorStop(1, 'hsl(' + hue + ', 85%, 40%)');
      ctx.fillStyle = inner;
      ctx.fill();

      // ponto de luz
      ctx.beginPath();
      ctx.arc(b.x - 4, b.y - 5, 2.2, 0, TAU);
      ctx.fillStyle = 'rgba(255, 255, 255, .95)';
      ctx.fill();
    }
  }

  function drawPosts() {
    for (let i = 0; i < posts.length; i++) {
      const p = posts[i];
      const g = ctx.createRadialGradient(p.x - 3, p.y - 3, 1, p.x, p.y, p.r);
      g.addColorStop(0, '#eef4ff');
      g.addColorStop(0.6, '#8a9cc4');
      g.addColorStop(1, '#37425e');
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, TAU);
      ctx.fillStyle = g;
      ctx.fill();
      if (p.flash > 0) {
        ctx.strokeStyle = 'rgba(255, 255, 255, ' + p.flash + ')';
        ctx.lineWidth = 3;
        ctx.stroke();
      }
    }
  }

  function drawSlings() {
    for (let i = 0; i < slings.length; i++) {
      const s = slings[i];
      const p = s.pts;

      ctx.beginPath();
      ctx.moveTo(p[0].x, p[0].y);
      ctx.lineTo(p[1].x, p[1].y);
      ctx.lineTo(p[2].x, p[2].y);
      ctx.closePath();
      const g = ctx.createLinearGradient(p[0].x, p[0].y, p[2].x, p[2].y);
      g.addColorStop(0, 'rgba(60, 110, 200, .85)');
      g.addColorStop(1, 'rgba(18, 30, 62, .9)');
      ctx.fillStyle = g;
      ctx.fill();
      ctx.strokeStyle = 'rgba(150, 190, 255, .35)';
      ctx.lineWidth = 1.5;
      ctx.stroke();

      // borracha da face de impulso
      ctx.beginPath();
      ctx.moveTo(p[0].x, p[0].y);
      ctx.lineTo(p[1].x, p[1].y);
      ctx.lineCap = 'round';
      ctx.lineWidth = 8;
      ctx.strokeStyle = s.flash > 0 ? '#ffffff' : '#ff3ea5';
      ctx.shadowColor = 'rgba(255, 62, 165, ' + (0.4 + s.flash * 0.6) + ')';
      ctx.shadowBlur = 6 + s.flash * 20;
      ctx.stroke();
      ctx.shadowBlur = 0;

      // luz interna
      ctx.beginPath();
      ctx.arc((p[0].x + p[1].x + p[2].x) / 3, (p[0].y + p[1].y + p[2].y) / 3, 4.5, 0, TAU);
      ctx.fillStyle = s.flash > 0 ? '#ffffff' : 'rgba(41, 224, 255, .9)';
      ctx.fill();
    }
  }

  function drawFlippers() {
    for (let i = 0; i < flippers.length; i++) {
      const f = flippers[i];
      const ca = Math.cos(f.angle), sa = Math.sin(f.angle);
      const tx = f.px + ca * f.len, ty = f.py + sa * f.len;

      // sombra
      ctx.beginPath();
      ctx.moveTo(f.px + 2, f.py + 4);
      ctx.lineTo(tx + 2, ty + 4);
      ctx.lineCap = 'round';
      ctx.lineWidth = f.r * 2;
      ctx.strokeStyle = 'rgba(0, 0, 0, .45)';
      ctx.stroke();

      // corpo
      const g = ctx.createLinearGradient(f.px, f.py, tx, ty);
      if (f.side === 'left') {
        g.addColorStop(0, '#ff8fd0');
        g.addColorStop(0.5, '#ff3ea5');
        g.addColorStop(1, '#8c1f66');
      } else {
        g.addColorStop(0, '#8fe9ff');
        g.addColorStop(0.5, '#29c4ff');
        g.addColorStop(1, '#125b8c');
      }
      ctx.beginPath();
      ctx.moveTo(f.px, f.py);
      ctx.lineTo(tx, ty);
      ctx.lineWidth = f.r * 2;
      ctx.strokeStyle = g;
      ctx.shadowColor = f.side === 'left' ? 'rgba(255, 62, 165, .6)' : 'rgba(41, 196, 255, .6)';
      ctx.shadowBlur = 10 + f.flash * 16;
      ctx.stroke();
      ctx.shadowBlur = 0;

      // brilho
      ctx.beginPath();
      ctx.moveTo(f.px + ca * 8, f.py + sa * 8 - 2);
      ctx.lineTo(tx - ca * 8, ty - sa * 8 - 2);
      ctx.lineWidth = 4;
      ctx.strokeStyle = 'rgba(255, 255, 255, .35)';
      ctx.stroke();

      // pivô
      ctx.beginPath();
      ctx.arc(f.px, f.py, f.r * 0.7, 0, TAU);
      ctx.fillStyle = '#dfe8ff';
      ctx.fill();
      ctx.beginPath();
      ctx.arc(f.px, f.py, f.r * 0.35, 0, TAU);
      ctx.fillStyle = '#3d4a68';
      ctx.fill();
    }
  }

  function drawBall() {
    if (game.state === 'over' || game.state === 'idle') return;

    // rastro
    for (let i = 0; i < ball.trail.length; i++) {
      const p = ball.trail[i];
      const a = (i + 1) / ball.trail.length;
      ctx.beginPath();
      ctx.arc(p.x, p.y, ball.r * (0.35 + 0.5 * a), 0, TAU);
      ctx.fillStyle = 'rgba(120, 200, 255, ' + (0.03 + a * 0.14) + ')';
      ctx.fill();
    }

    // sombra
    ctx.beginPath();
    ctx.ellipse(ball.x + 2.5, ball.y + 3.5, ball.r * 0.95, ball.r * 0.8, 0, 0, TAU);
    ctx.fillStyle = 'rgba(0, 0, 0, .4)';
    ctx.fill();

    // esfera
    const g = ctx.createRadialGradient(ball.x - 3.2, ball.y - 3.8, 0.8, ball.x, ball.y, ball.r);
    g.addColorStop(0, '#ffffff');
    g.addColorStop(0.32, '#e7eeff');
    g.addColorStop(0.7, '#93a6cd');
    g.addColorStop(1, '#33405e');
    ctx.beginPath();
    ctx.arc(ball.x, ball.y, ball.r, 0, TAU);
    ctx.fillStyle = g;
    ctx.fill();

    // reflexo
    ctx.beginPath();
    ctx.arc(ball.x - 3.2, ball.y - 3.6, 2.1, 0, TAU);
    ctx.fillStyle = 'rgba(255, 255, 255, .95)';
    ctx.fill();
  }

  function drawEffects() {
    for (let i = 0; i < particles.length; i++) {
      const p = particles[i];
      const a = Math.max(0, p.life / p.max);
      ctx.globalAlpha = a;
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size * (0.4 + a * 0.6), 0, TAU);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    ctx.textAlign = 'center';
    for (let i = 0; i < texts.length; i++) {
      const t = texts[i];
      const a = Math.max(0, t.life / t.max);
      ctx.globalAlpha = a;
      ctx.font = '700 15px "Trebuchet MS", sans-serif';
      ctx.fillStyle = t.color;
      ctx.shadowColor = 'rgba(0, 0, 0, .8)';
      ctx.shadowBlur = 6;
      ctx.fillText(t.txt, t.x, t.y);
      ctx.shadowBlur = 0;
    }
    ctx.globalAlpha = 1;
    ctx.textAlign = 'left';
  }

  function drawCharge() {
    if (game.state !== 'ready') return;
    const x = 396, w = 20, yBot = 778, hMax = 200;
    ctx.fillStyle = 'rgba(4, 8, 18, .7)';
    roundRect(ctx, x - 2, yBot - hMax - 2, w + 4, hMax + 4, 6);
    ctx.fill();

    const p = game.charge;
    const h = Math.max(2, hMax * p);
    const g = ctx.createLinearGradient(0, yBot - h, 0, yBot);
    g.addColorStop(0, '#4dffb8');
    g.addColorStop(0.6, '#ffd24a');
    g.addColorStop(1, '#ff5c5c');
    ctx.fillStyle = g;
    roundRect(ctx, x, yBot - h, w, h, 5);
    ctx.fill();

    if (p > 0.02) {
      ctx.font = '700 11px "Trebuchet MS", sans-serif';
      ctx.fillStyle = '#ffe9a3';
      ctx.textAlign = 'center';
      ctx.fillText(Math.round(p * 100) + '%', x + w / 2, yBot - h - 8);
      ctx.textAlign = 'left';
    }
  }

  function render() {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);

    if (bg) ctx.drawImage(bg, 0, 0, W, H);
    else T.drawStatic(ctx, game.time, true);

    drawArcFx();
    drawRollovers();
    drawTargets();
    drawBumpers();
    drawPosts();
    drawSlings();
    drawFlippers();
    drawBall();
    drawEffects();
    drawCharge();
  }

  // ------------------------------ update ------------------------------
  function updateEffects(dt) {
    // flashes
    for (let i = 0; i < bumpers.length; i++) if (bumpers[i].flash > 0) bumpers[i].flash = Math.max(0, bumpers[i].flash - dt * 2.4);
    for (let i = 0; i < posts.length; i++) if (posts[i].flash > 0) posts[i].flash = Math.max(0, posts[i].flash - dt * 4);
    for (let i = 0; i < targets.length; i++) if (targets[i].flash > 0) targets[i].flash = Math.max(0, targets[i].flash - dt * 4);
    for (let i = 0; i < rollovers.length; i++) if (rollovers[i].flash > 0) rollovers[i].flash = Math.max(0, rollovers[i].flash - dt * 3);
    for (let i = 0; i < slings.length; i++) if (slings[i].flash > 0) slings[i].flash = Math.max(0, slings[i].flash - dt * 4);
    for (let i = 0; i < flippers.length; i++) if (flippers[i].flash > 0) flippers[i].flash = Math.max(0, flippers[i].flash - dt * 3);

    // partículas
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.life -= dt;
      if (p.life <= 0) { particles.splice(i, 1); continue; }
      p.vy += 420 * dt;
      p.vx *= 0.99;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
    }

    // textos
    for (let i = texts.length - 1; i >= 0; i--) {
      const t = texts[i];
      t.life -= dt;
      t.y -= 26 * dt;
      if (t.life <= 0) texts.splice(i, 1);
    }

    // reset dos alvos
    if (game.targetResetT > 0) {
      game.targetResetT -= dt;
      if (game.targetResetT <= 0) {
        targets.forEach(t => { t.down = false; t.flash = 1; });
        Sfx.rollover(2);
      }
    }

    // reset dos rolamentos
    if (game.pinResetT > 0) {
      game.pinResetT -= dt;
      if (game.pinResetT <= 0) {
        rollovers.forEach(r => { r.lit = false; });
      }
    }
  }

  function update(dt) {
    game.time += dt;
    updateEffects(dt);

    if (game.state === 'paused') return;

    // carregamento do lançamento
    if (game.state === 'ready') {
      if (game.charging) {
        game.charge = Math.min(1, game.charge + dt / CHARGE_TIME);
      }
      updateFlippers(dt);
      return;
    }

    if (game.state !== 'play') {
      updateFlippers(dt);
      return;
    }

    // física com passo fixo
    let rest = Math.min(dt, 0.05);
    while (rest > 0) {
      const h = Math.min(SUB, rest);
      rest -= h;
      updateFlippers(h);
      stepPhysics(h);
      if (game.state !== 'play') break;
    }

    if (game.state !== 'play') return;

    // rastro
    ball.trail.push({ x: ball.x, y: ball.y });
    if (ball.trail.length > 9) ball.trail.shift();

    // bola parada no fundo do canal → volta para "pronto"
    if (game.state === 'play' && ball.x > 394 && ball.y > lane.floorY - 4 - R - 2 && Math.hypot(ball.vx, ball.vy) < 30) {
      parkBall();
      return;
    }

    // anti-travamento
    if (Math.hypot(ball.vx, ball.vy) < 28) {
      game.stuckT += dt;
      if (game.stuckT > 3) {
        game.stuckT = 0;
        ball.vx += (Math.random() - 0.5) * 260;
        ball.vy -= 180 + Math.random() * 120;
      }
    } else {
      game.stuckT = 0;
    }
  }

  // ------------------------------ lançamento ------------------------------
  function releaseLaunch() {
    if (game.state !== 'ready') return;
    const power = game.charge;
    game.charging = false;
    game.charge = 0;
    chargingPointer = null;

    const speed = LAUNCH_MIN + (LAUNCH_MAX - LAUNCH_MIN) * power;
    ball.vx = (Math.random() - 0.5) * 10;
    ball.vy = -speed;
    ball.trail.length = 0;
    game.state = 'play';
    game.stuckT = 0;
    Sfx.launch(power);
    burst(ball.x, ball.y + 8, '#ffd24a', 10, 0.6);
  }

  function beginCharge() {
    if (game.state !== 'ready') return;
    if (game.charging) return;
    game.charging = true;
    Sfx.unlock();
    Sfx.charge();
  }

  // ------------------------------ loop ------------------------------
  let lastT = 0;

  function frame(now) {
    const dt = Math.min(0.05, lastT ? (now - lastT) / 1000 : 0.016);
    lastT = now;
    update(dt);
    render();
    window.requestAnimationFrame(frame);
  }

  // ------------------------------ entrada ------------------------------
  function setFlipper(side, pressed) {
    const f = side === 'left' ? flipperLeft : flipperRight;
    if (f.pressed === pressed) return;
    f.pressed = pressed;
    if (pressed) {
      if (game.state === 'idle' || game.state === 'over') return;
      Sfx.unlock();
      Sfx.flipper();
    }
  }

  function onKeyDown(e) {
    if (e.repeat) {
      if (['ArrowLeft', 'ArrowRight', 'Space', 'KeyA', 'KeyD'].indexOf(e.code) >= 0) e.preventDefault();
      return;
    }
    switch (e.code) {
      case 'ArrowLeft': case 'KeyA': case 'ShiftLeft':
        e.preventDefault(); setFlipper('left', true); break;
      case 'ArrowRight': case 'KeyD': case 'ShiftRight':
        e.preventDefault(); setFlipper('right', true); break;
      case 'Space': case 'ArrowUp': case 'KeyW': case 'Enter':
        e.preventDefault();
        if (game.state === 'over' || game.state === 'idle') { startGame(); break; }
        if (game.state === 'paused') { togglePause(); break; }
        if (game.state === 'ready') beginCharge();
        break;
      case 'KeyP': case 'Escape':
        e.preventDefault(); togglePause(); break;
      case 'KeyM':
        e.preventDefault(); toggleSound(); break;
      default: break;
    }
  }

  function onKeyUp(e) {
    switch (e.code) {
      case 'ArrowLeft': case 'KeyA': case 'ShiftLeft':
        setFlipper('left', false); break;
      case 'ArrowRight': case 'KeyD': case 'ShiftRight':
        setFlipper('right', false); break;
      case 'Space': case 'ArrowUp': case 'KeyW': case 'Enter':
        releaseLaunch(); break;
      default: break;
    }
  }

  // Toque: com a bola no canal ('ready'), segurar em qualquer ponto da mesa
  // carrega o lançamento e soltar dispara. Em jogo, metade esquerda da mesa
  // aciona o flipper esquerdo e a direita, o direito.
  const pointerSides = new Map();
  let chargingPointer = null;

  function canvasPoint(e) {
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / rect.width) * W,
      y: ((e.clientY - rect.top) / rect.height) * H,
      nx: (e.clientX - rect.left) / rect.width
    };
  }

  function onCanvasDown(e) {
    if (game.state === 'idle' || game.state === 'over' || game.state === 'paused') return;
    e.preventDefault();
    Sfx.unlock();
    try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* ignora */ }

    if (game.state === 'ready') {
      chargingPointer = e.pointerId;
      beginCharge();
      return;
    }

    const p = canvasPoint(e);
    const side = p.nx < 0.5 ? 'left' : 'right';
    pointerSides.set(e.pointerId, side);
    setFlipper(side, true);
  }

  function onCanvasUp(e) {
    if (chargingPointer === e.pointerId) {
      chargingPointer = null;
      releaseLaunch();
      return;
    }
    const side = pointerSides.get(e.pointerId);
    if (!side) return;
    pointerSides.delete(e.pointerId);
    setFlipper(side, false);
  }

  function toggleSound() {
    const on = !Sfx.isEnabled();
    Sfx.setEnabled(on);
    D.sound.textContent = on ? '🔊' : '🔇';
    D.sound.setAttribute('aria-pressed', on ? 'true' : 'false');
    D.sound.setAttribute('aria-label', on ? 'Desligar som' : 'Ligar som');
  }

  // ------------------------------ inicialização ------------------------------
  function init() {
    setupCanvas();
    loadBest();
    renderBalls();

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);

    canvas.addEventListener('pointerdown', onCanvasDown);
    canvas.addEventListener('pointerup', onCanvasUp);
    canvas.addEventListener('pointercancel', onCanvasUp);
    canvas.addEventListener('contextmenu', e => e.preventDefault());

    D.btn.addEventListener('click', () => {
      if (game.state === 'paused') { resumeGame(); return; }
      startGame();
      D.btn.blur();
    });

    D.pause.addEventListener('click', () => {
      if (game.state === 'idle' || game.state === 'over') return;
      togglePause();
    });

    D.sound.addEventListener('click', toggleSound);

    document.addEventListener('visibilitychange', () => {
      if (document.hidden && (game.state === 'play' || game.state === 'ready')) pauseGame();
    });

    window.addEventListener('blur', () => {
      if (game.state === 'play' || game.state === 'ready') pauseGame();
    });

    window.addEventListener('pagehide', () => { saveBest(); });

    window.addEventListener('resize', () => {
      if (bg) { setupCanvas(); }
    });

    showOverlay(
      'Fliperama',
      'PINBALL',
      'Bata nos bumpers, derrube os alvos, complete P-I-N e multiplique seus pontos. Você tem 3 bolas.',
      'Jogar',
      null,
      true
    );

    window.requestAnimationFrame(frame);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }

  // expõe para depuração leve
  window.PinballGame = { game: game, ball: ball, start: startGame, targets: targets, rollovers: rollovers };
})();
