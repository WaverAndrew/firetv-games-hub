// Authoritative 60Hz Top-Down Arcade Kart Racer (Mario Kart style: Boosts, Item Boxes, Hazards, 3 Laps)

export const ARENA_W = 1000;
export const ARENA_H = 600;

// Clean smooth closed-loop circuit waypoints (clockwise)
const TRACKS = {
  grand: {
    name: 'Grand',
    roadHalfW: 64,
    points: [
      { x: 500, y: 502 },
      { x: 250, y: 502 },
      { x: 132, y: 446 },
      { x: 112, y: 310 },
      { x: 158, y: 155 },
      { x: 295, y: 102 },
      { x: 455, y: 112 },
      { x: 530, y: 205 },
      { x: 640, y: 215 },
      { x: 740, y: 112 },
      { x: 868, y: 158 },
      { x: 888, y: 315 },
      { x: 855, y: 455 },
      { x: 720, y: 502 }
    ]
  },
  oval: {
    name: 'Oval',
    roadHalfW: 72,
    points: [
      { x: 500, y: 495 },
      { x: 245, y: 495 },
      { x: 120, y: 410 },
      { x: 120, y: 190 },
      { x: 245, y: 105 },
      { x: 500, y: 105 },
      { x: 755, y: 105 },
      { x: 880, y: 190 },
      { x: 880, y: 410 },
      { x: 755, y: 495 }
    ]
  }
};

function catmullRomSample(pts, samplesPerSeg = 14) {
  const out = [];
  const n = pts.length;
  for (let i = 0; i < n; i++) {
    const p0 = pts[(i - 1 + n) % n];
    const p1 = pts[i];
    const p2 = pts[(i + 1) % n];
    const p3 = pts[(i + 2) % n];
    for (let s = 0; s < samplesPerSeg; s++) {
      const t = s / samplesPerSeg;
      const t2 = t * t;
      const t3 = t2 * t;
      const x = 0.5 * ((2 * p1.x) + (-p0.x + p2.x) * t + (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * t2 + (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * t3);
      const y = 0.5 * ((2 * p1.y) + (-p0.y + p2.y) * t + (2 * p0.y - 5 * p1.y + 4 * p2.y - p3.y) * t2 + (-p0.y + 3 * p1.y - 3 * p2.y + p3.y) * t3);
      out.push({ x, y });
    }
  }
  return out;
}

const KART_STYLES = [
  { color: '#FF4D1A', tag: '1' },
  { color: '#FFFFFF', tag: '2' },
  { color: '#D4D4D8', tag: '3' },
  { color: '#A1A1AA', tag: '4' }
];

export class KartEngine {
  constructor(room) {
    this.room = room;
    this.tickRate = 60;
    this.maxPlayers = 4;
    this.settings = { laps: 3, track: 'grand', items: true };
    this.phase = 'lobby'; // lobby | countdown | playing | paused | gameover
    this.countdown = 0;
    this.karts = new Map();
    this.hazards = []; // { id, x, y, ownerId }
    this.itemBoxes = [];
    this.boostPads = [];
    this.spline = [];
    this.roadHalfW = 64;
    this.winner = null;
    this.finishOrder = [];
    this.events = [];
    this.hazardSeq = 1;
    this.buildTrack();
    this.syncPlayers();
  }

  buildTrack() {
    const t = TRACKS[this.settings.track] || TRACKS.grand;
    this.roadHalfW = t.roadHalfW;
    this.spline = catmullRomSample(t.points, 12);
    const len = this.spline.length;

    // Place 4 Mario-Kart style item boxes & 3 turbo boost pads along the circuit
    this.itemBoxes = [0.22, 0.48, 0.72, 0.88].map((frac, i) => {
      const pt = this.spline[Math.floor(frac * len)];
      return { id: i, x: Math.round(pt.x), y: Math.round(pt.y), active: true, respawn: 0 };
    });
    this.boostPads = [0.14, 0.58, 0.82].map(frac => {
      const idx = Math.floor(frac * len);
      const pt = this.spline[idx];
      const next = this.spline[(idx + 2) % len];
      return { x: Math.round(pt.x), y: Math.round(pt.y), angle: Math.atan2(next.y - pt.y, next.x - pt.x) };
    });
  }

  updateSettings(patch = {}) {
    if ([2, 3, 5].includes(Number(patch.laps))) this.settings.laps = Number(patch.laps);
    if (TRACKS[patch.track]) {
      this.settings.track = patch.track;
      this.buildTrack();
    }
    if (typeof patch.items === 'boolean') this.settings.items = patch.items;
  }

  syncPlayers() {
    const humans = this.room.getActivePlayers().slice(0, 4);
    const keep = new Set();
    const startPt = this.spline[0];
    const nextPt = this.spline[2];
    const startAngle = Math.atan2(nextPt.y - startPt.y, nextPt.x - startPt.x);
    const nx = -Math.sin(startAngle);
    const ny = Math.cos(startAngle);

    // Build 4 karts: human players + AI bots to keep race lively
    const slots = [];
    humans.forEach((p, idx) => {
      p.slot = idx;
      p.color = KART_STYLES[idx].color;
      slots.push({ id: p.id, name: p.name, isAi: false, away: Boolean(p.away), slot: idx });
    });
    if (slots.length === 0) {
      slots.push({ id: 'tv-local', name: 'TV', isAi: false, slot: 0 });
    }
    let botNum = 1;
    while (slots.length < 4) {
      const idx = slots.length;
      slots.push({ id: `bot-${botNum}`, name: `Bot ${botNum}`, isAi: true, slot: idx });
      botNum++;
    }

    slots.forEach((s, idx) => {
      keep.add(s.id);
      const row = Math.floor(idx / 2);
      const lane = idx % 2 === 0 ? -18 : 18;
      const sx = startPt.x - Math.cos(startAngle) * (18 + row * 34) + nx * lane;
      const sy = startPt.y - Math.sin(startAngle) * (18 + row * 34) + ny * lane;

      const existing = this.karts.get(s.id);
      if (existing) {
        existing.name = s.name;
        existing.isAi = s.isAi;
        existing.away = s.away;
        existing.slot = idx;
        existing.color = KART_STYLES[idx].color;
      } else {
        this.karts.set(s.id, {
          id: s.id,
          name: s.name,
          isAi: s.isAi,
          slot: idx,
          color: KART_STYLES[idx].color,
          x: sx,
          y: sy,
          angle: startAngle,
          speed: 0,
          steer: 0, // -1..1
          brake: false,
          lap: 1,
          passedHalf: false,
          splineIdx: 0,
          progress: 0,
          finished: false,
          finishRank: 0,
          item: null, // 'turbo' | 'mine' | 'shield'
          boostTimer: 0,
          spinTimer: 0,
          shieldTimer: 0,
          aiBias: (idx - 1.5) * 14
        });
      }
    });

    for (const id of Array.from(this.karts.keys())) {
      if (!keep.has(id)) this.karts.delete(id);
    }
  }

  startMatch() {
    this.buildTrack();
    this.karts.clear();
    this.hazards = [];
    this.finishOrder = [];
    this.winner = null;
    this.syncPlayers();
    this.phase = 'countdown';
    this.countdown = 2.6;
    this.events.push({ type: 'countdown', sec: 3 });
  }

  togglePause() {
    if (this.phase === 'playing') this.phase = 'paused';
    else if (this.phase === 'paused') this.phase = 'playing';
  }

  returnToLobby() {
    this.phase = 'lobby';
  }

  handleInput(playerId, input) {
    let k = this.karts.get(playerId);
    if (!k && playerId === 'tv-local') k = Array.from(this.karts.values()).find(x => !x.isAi);
    if (!k || k.isAi) return;

    if (typeof input.steer === 'number' && Number.isFinite(input.steer)) {
      k.steer = Math.max(-1, Math.min(1, input.steer));
    }
    if (typeof input.brake === 'boolean') {
      k.brake = input.brake;
    }
    if (input.useItem && this.phase === 'playing' && !k.finished) {
      this.activateItem(k);
    }
  }

  activateItem(k) {
    if (!k.item) return;
    const item = k.item;
    k.item = null;
    if (item === 'turbo') {
      k.boostTimer = 2.1;
      this.events.push({ type: 'boost', kartId: k.id, x: k.x, y: k.y });
    } else if (item === 'shield') {
      k.shieldTimer = 5.5;
      k.boostTimer = Math.max(k.boostTimer, 0.7);
      this.events.push({ type: 'shield', kartId: k.id });
    } else if (item === 'mine') {
      const mx = k.x - Math.cos(k.angle) * 28;
      const my = k.y - Math.sin(k.angle) * 28;
      this.hazards.push({ id: this.hazardSeq++, x: Math.round(mx), y: Math.round(my), ownerId: k.id, ttl: 24 });
      if (this.hazards.length > 10) this.hazards.shift();
      this.events.push({ type: 'drop', x: mx, y: my });
    }
  }

  nearestSplineIdx(x, y, hintIdx) {
    const n = this.spline.length;
    let bestIdx = hintIdx;
    let bestDist = Infinity;
    // Search window around hint first, fallback full if far
    for (let offset = -18; offset <= 24; offset++) {
      const idx = (hintIdx + offset + n) % n;
      const p = this.spline[idx];
      const d = (p.x - x) ** 2 + (p.y - y) ** 2;
      if (d < bestDist) {
        bestDist = d;
        bestIdx = idx;
      }
    }
    return { idx: bestIdx, dist: Math.sqrt(bestDist) };
  }

  step(dt) {
    this.events = [];
    if (this.phase === 'countdown') {
      const prev = Math.ceil(this.countdown);
      this.countdown -= dt;
      const next = Math.ceil(this.countdown);
      if (next !== prev && next > 0) this.events.push({ type: 'countdown', sec: next });
      if (this.countdown <= 0) {
        this.phase = 'playing';
        this.events.push({ type: 'serve' });
      }
      return;
    }
    if (this.phase !== 'playing') return;

    // Respawn item boxes
    for (const box of this.itemBoxes) {
      if (!box.active) {
        box.respawn -= dt;
        if (box.respawn <= 0) box.active = true;
      }
    }
    // Hazard TTL
    for (let i = this.hazards.length - 1; i >= 0; i--) {
      this.hazards[i].ttl -= dt;
      if (this.hazards[i].ttl <= 0) this.hazards.splice(i, 1);
    }

    const n = this.spline.length;
    const allKarts = Array.from(this.karts.values());

    for (const k of allKarts) {
      if (k.boostTimer > 0) k.boostTimer = Math.max(0, k.boostTimer - dt);
      if (k.shieldTimer > 0) k.shieldTimer = Math.max(0, k.shieldTimer - dt);
      if (k.spinTimer > 0) {
        k.spinTimer = Math.max(0, k.spinTimer - dt);
        k.angle += 10 * dt;
        k.speed *= Math.pow(0.15, dt);
        k.x += Math.cos(k.angle) * k.speed * dt;
        k.y += Math.sin(k.angle) * k.speed * dt;
        continue;
      }

      // AI steering
      if (k.isAi || k.finished || k.away) { // drives itself while its phone is reconnecting
        const targetIdx = (k.splineIdx + 9) % n;
        const tp = this.spline[targetIdx];
        const nextTp = this.spline[(targetIdx + 2) % n];
        const segA = Math.atan2(nextTp.y - tp.y, nextTp.x - tp.x);
        const tx = tp.x - Math.sin(segA) * k.aiBias;
        const ty = tp.y + Math.cos(segA) * k.aiBias;
        const desired = Math.atan2(ty - k.y, tx - k.x);
        let diff = desired - k.angle;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        k.steer = Math.max(-1, Math.min(1, diff * 2.4));
        k.brake = false;
        if (k.isAi && k.item && Math.random() < 0.025) this.activateItem(k);
      }

      const near = this.nearestSplineIdx(k.x, k.y, k.splineIdx);
      const offRoad = near.dist > this.roadHalfW;

      const baseMax = k.isAi ? 218 : 235;
      const topSpeed = (k.boostTimer > 0 ? baseMax * 1.44 : baseMax) * (offRoad && k.boostTimer <= 0 ? 0.62 : 1) * (k.brake ? 0.45 : 1);
      const accel = k.boostTimer > 0 ? 520 : 260;

      if (k.speed < topSpeed) k.speed = Math.min(topSpeed, k.speed + accel * dt);
      else k.speed = Math.max(topSpeed, k.speed - 280 * dt);

      const turnRate = (k.brake ? 3.9 : 3.25) * (0.45 + 0.55 * Math.min(1, k.speed / 140));
      k.angle += k.steer * turnRate * dt;

      k.x += Math.cos(k.angle) * k.speed * dt;
      k.y += Math.sin(k.angle) * k.speed * dt;

      // Arena bounds
      k.x = Math.max(24, Math.min(ARENA_W - 24, k.x));
      k.y = Math.max(24, Math.min(ARENA_H - 24, k.y));

      // Lap & progress tracking (only count full laps after crossing midpoint)
      const prevIdx = k.splineIdx;
      const updated = this.nearestSplineIdx(k.x, k.y, prevIdx);
      if (updated.idx > n * 0.42 && updated.idx < n * 0.72) k.passedHalf = true;
      const delta = updated.idx - prevIdx;
      if (delta < -n * 0.5 && k.passedHalf) {
        k.passedHalf = false;
        k.lap += 1;
        this.events.push({ type: 'lap', kartId: k.id, lap: k.lap });
        if (!k.finished && k.lap > this.settings.laps) {
          k.finished = true;
          this.finishOrder.push(k);
          k.finishRank = this.finishOrder.length;
          if (!this.winner) this.winner = k.name;
          this.events.push({ type: 'finish', kartId: k.id, name: k.name, rank: k.finishRank });
        }
      }
      k.splineIdx = updated.idx;
      const normalizedIdx = (k.passedHalf || k.splineIdx < n * 0.85) ? k.splineIdx : k.splineIdx - n;
      k.progress = (k.lap - 1) * n + normalizedIdx;

      // Boost pads
      for (const pad of this.boostPads) {
        if ((k.x - pad.x) ** 2 + (k.y - pad.y) ** 2 < 30 * 30) {
          if (k.boostTimer < 0.7) {
            k.boostTimer = 1.25;
            this.events.push({ type: 'boost', kartId: k.id, x: pad.x, y: pad.y });
          }
        }
      }

      // Item boxes
      if (this.settings.items && !k.item) {
        for (const box of this.itemBoxes) {
          if (box.active && (k.x - box.x) ** 2 + (k.y - box.y) ** 2 < 26 * 26) {
            box.active = false;
            box.respawn = 5.5;
            const pool = ['turbo', 'mine', 'shield'];
            k.item = pool[Math.floor(Math.random() * pool.length)];
            this.events.push({ type: 'item', kartId: k.id, item: k.item });
            break;
          }
        }
      }

      // Hazard collision
      for (let i = this.hazards.length - 1; i >= 0; i--) {
        const hz = this.hazards[i];
        if ((k.x - hz.x) ** 2 + (k.y - hz.y) ** 2 < 22 * 22) {
          this.hazards.splice(i, 1);
          if (k.shieldTimer > 0) {
            k.shieldTimer = 0;
          } else {
            k.spinTimer = 0.85;
            this.events.push({ type: 'spin', kartId: k.id, x: k.x, y: k.y });
          }
          break;
        }
      }
    }

    // Soft kart-to-kart bumps
    for (let i = 0; i < allKarts.length; i++) {
      for (let j = i + 1; j < allKarts.length; j++) {
        const a = allKarts[i], b = allKarts[j];
        const dx = b.x - a.x, dy = b.y - a.y;
        const d = Math.hypot(dx, dy);
        if (d > 0 && d < 24) {
          const push = (24 - d) * 0.5;
          const ux = dx / d, uy = dy / d;
          a.x -= ux * push; a.y -= uy * push;
          b.x += ux * push; b.y += uy * push;
        }
      }
    }

    // End race once all human players finish (or first finishes + 4s)
    const humans = allKarts.filter(k => !k.isAi);
    if (humans.length > 0 && humans.every(h => h.finished)) {
      this.phase = 'gameover';
      const ranked = this.getRankedKarts();
      this.winner = ranked[0]?.name || this.winner || 'Winner';
      this.events.push({ type: 'win', winner: this.winner });
      this.room.onMatchFinished({ winners: [this.winner] });
    }
  }

  getRankedKarts() {
    return Array.from(this.karts.values()).sort((a, b) => {
      if (a.finished && b.finished) return a.finishRank - b.finishRank;
      if (a.finished) return -1;
      if (b.finished) return 1;
      return b.progress - a.progress;
    });
  }

  getSnapshot() {
    const ranked = this.getRankedKarts();
    const rankMap = new Map(ranked.map((k, i) => [k.id, i + 1]));
    return {
      game: 'kart',
      phase: this.phase,
      countdown: Math.max(0, Number(this.countdown.toFixed(1))),
      settings: this.settings,
      winner: this.winner,
      track: {
        id: this.settings.track,
        roadHalfW: this.roadHalfW,
        spline: this.spline.filter((_, i) => i % 2 === 0).map(p => [Math.round(p.x), Math.round(p.y)]),
        boostPads: this.boostPads
      },
      itemBoxes: this.itemBoxes,
      hazards: this.hazards.map(h => ({ x: h.x, y: h.y })),
      karts: Array.from(this.karts.values()).map(k => ({
        id: k.id,
        name: k.name,
        color: k.color,
        isAi: k.isAi,
        x: Math.round(k.x * 10) / 10,
        y: Math.round(k.y * 10) / 10,
        angle: Math.round(k.angle * 100) / 100,
        lap: Math.min(k.lap, this.settings.laps),
        rank: rankMap.get(k.id) || 1,
        item: k.item,
        boosted: k.boostTimer > 0,
        shielded: k.shieldTimer > 0,
        spinning: k.spinTimer > 0
      })),
      events: this.events
    };
  }
}
