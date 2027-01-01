// Authoritative 60Hz Neon Pong Engine (1-4 players, AI fallback, optional power-ups)

export const ARENA_W = 1000;
export const ARENA_H = 600;
const PADDLE_W = 16;
const BASE_PADDLE_H = 112;
const BALL_R = 11;

const SPEED_PRESETS = {
  chill: { base: 430, max: 820, ramp: 20 },
  classic: { base: 540, max: 1020, ramp: 28 },
  turbo: { base: 670, max: 1220, ramp: 36 }
};

const AI_PRESETS = {
  chill: { speed: 340, reactZone: 460, jitter: 28 },
  classic: { speed: 480, reactZone: 320, jitter: 14 },
  pro: { speed: 660, reactZone: 120, jitter: 5 }
};

// Slot layout: strict 3-color palette (Primary #FF4D1A + White #FFFFFF + Soft Neutral #D4D4D8)
const SLOT_CONFIG = [
  { side: 'left', x: 42, color: '#FF4D1A', label: 'P1' },
  { side: 'right', x: ARENA_W - 42, color: '#FFFFFF', label: 'P2' },
  { side: 'left', x: 112, color: '#FF4D1A', label: 'P3' },
  { side: 'right', x: ARENA_W - 112, color: '#D4D4D8', label: 'P4' }
];

export class PongEngine {
  constructor(room) {
    this.room = room;
    this.tickRate = 60;
    this.settings = {
      winScore: 7,
      speed: 'classic',
      aiLevel: 'classic',
      powerups: true
    };
    this.phase = 'lobby'; // lobby | countdown | playing | paused | gameover
    this.countdown = 0;
    this.scores = { left: 0, right: 0 };
    this.rally = 0;
    this.bestRally = 0;
    this.winner = null;
    this.lastHitSide = null;
    this.lastHitPlayerId = null;
    this.serveSide = 'right';
    this.paddles = new Map(); // id -> { id, name, side, x, y, h, vy, targetY, dir, color, isAi, boostTimer, shrinkTimer }
    this.ball = { x: ARENA_W / 2, y: ARENA_H / 2, vx: 0, vy: 0, r: BALL_R, trail: [] };
    this.powerup = null; // { x, y, r, type, spawnAt }
    this.powerupCooldown = 6;
    this.aiTargetOffset = 0;
    this.aiRetargetTimer = 0;
    this.events = [];
    this.syncPaddlesFromPlayers();
  }

  updateSettings(patch = {}) {
    if ([5, 7, 11].includes(Number(patch.winScore))) {
      this.settings.winScore = Number(patch.winScore);
    }
    if (['chill', 'classic', 'turbo'].includes(patch.speed)) {
      this.settings.speed = patch.speed;
    }
    if (['chill', 'classic', 'pro'].includes(patch.aiLevel)) {
      this.settings.aiLevel = patch.aiLevel;
    }
    if (typeof patch.powerups === 'boolean') {
      this.settings.powerups = patch.powerups;
    }
  }

  syncPaddlesFromPlayers() {
    const humans = this.room.getActivePlayers().slice(0, 4);
    const keepIds = new Set();

    humans.forEach((p, idx) => {
      const cfg = SLOT_CONFIG[idx];
      keepIds.add(p.id);
      const existing = this.paddles.get(p.id);
      const baseH = humans.length >= 3 ? 96 : BASE_PADDLE_H;
      if (existing) {
        existing.name = p.name;
        existing.side = cfg.side;
        existing.x = cfg.x;
        existing.color = p.color || cfg.color;
        existing.slot = idx;
        existing.baseH = baseH;
        existing.isAi = false;
      } else {
        this.paddles.set(p.id, {
          id: p.id,
          name: p.name,
          side: cfg.side,
          slot: idx,
          x: cfg.x,
          y: ARENA_H / 2,
          baseH,
          h: baseH,
          vy: 0,
          targetY: null,
          dir: 0,
          color: p.color || cfg.color,
          isAi: false,
          boostTimer: 0,
          shrinkTimer: 0
        });
      }
      p.side = cfg.side;
      p.slot = idx;
      p.color = p.color || cfg.color;
    });

    // If 0 or 1 human player, add AI opponent on the right (and if 0 humans, AI on left too for attract/TV play)
    const hasRightHuman = humans.some((_, i) => SLOT_CONFIG[i].side === 'right');
    if (!hasRightHuman) {
      keepIds.add('ai-right');
      const existing = this.paddles.get('ai-right');
      if (!existing) {
        this.paddles.set('ai-right', {
          id: 'ai-right',
          name: `AI (${this.settings.aiLevel})`,
          side: 'right',
          slot: 1,
          x: SLOT_CONFIG[1].x,
          y: ARENA_H / 2,
          baseH: BASE_PADDLE_H,
          h: BASE_PADDLE_H,
          vy: 0,
          targetY: ARENA_H / 2,
          dir: 0,
          color: SLOT_CONFIG[1].color,
          isAi: true,
          boostTimer: 0,
          shrinkTimer: 0
        });
      } else {
        existing.name = `AI (${this.settings.aiLevel})`;
      }
    }

    // Allow TV remote to control left paddle if 0 phones connected
    const hasLeftHuman = humans.some((_, i) => SLOT_CONFIG[i].side === 'left');
    if (!hasLeftHuman) {
      keepIds.add('tv-local');
      if (!this.paddles.has('tv-local')) {
        this.paddles.set('tv-local', {
          id: 'tv-local',
          name: 'TV Remote',
          side: 'left',
          slot: 0,
          x: SLOT_CONFIG[0].x,
          y: ARENA_H / 2,
          baseH: BASE_PADDLE_H,
          h: BASE_PADDLE_H,
          vy: 0,
          targetY: null,
          dir: 0,
          color: SLOT_CONFIG[0].color,
          isAi: false,
          boostTimer: 0,
          shrinkTimer: 0
        });
      }
    }

    for (const id of Array.from(this.paddles.keys())) {
      if (!keepIds.has(id)) this.paddles.delete(id);
    }
  }

  startMatch() {
    this.syncPaddlesFromPlayers();
    this.scores = { left: 0, right: 0 };
    this.rally = 0;
    this.bestRally = 0;
    this.winner = null;
    this.powerup = null;
    this.powerupCooldown = 5.5;
    for (const p of this.paddles.values()) {
      p.y = ARENA_H / 2;
      p.vy = 0;
      p.boostTimer = 0;
      p.shrinkTimer = 0;
      p.h = p.baseH;
    }
    this.serveSide = Math.random() < 0.5 ? 'left' : 'right';
    this.beginRound(2.2);
  }

  togglePause() {
    if (this.phase === 'playing') {
      this.phase = 'paused';
    } else if (this.phase === 'paused') {
      this.phase = 'playing';
    }
  }

  returnToLobby() {
    this.phase = 'lobby';
    this.ball.x = ARENA_W / 2;
    this.ball.y = ARENA_H / 2;
    this.ball.vx = 0;
    this.ball.vy = 0;
    this.ball.trail = [];
    this.powerup = null;
  }

  beginRound(delaySec = 1.6) {
    this.phase = 'countdown';
    this.countdown = delaySec;
    this.rally = 0;
    this.lastHitSide = null;
    this.lastHitPlayerId = null;
    this.ball.x = ARENA_W / 2;
    this.ball.y = ARENA_H / 2;
    this.ball.vx = 0;
    this.ball.vy = 0;
    this.ball.trail = [];
    this.events.push({ type: 'countdown', sec: Math.ceil(delaySec) });
  }

  launchBall() {
    const preset = SPEED_PRESETS[this.settings.speed] || SPEED_PRESETS.classic;
    const angle = (Math.random() * 0.64 - 0.32); // +/- ~18 deg
    const dir = this.serveSide === 'right' ? 1 : -1;
    this.ball.vx = Math.cos(angle) * preset.base * dir;
    this.ball.vy = Math.sin(angle) * preset.base;
    this.phase = 'playing';
    this.events.push({ type: 'serve' });
  }

  handleInput(playerId, input) {
    // Allow TV remote ('tv-local') to drive P1 or tv-local paddle
    let paddle = this.paddles.get(playerId);
    if (!paddle && playerId === 'tv-local') {
      paddle = this.paddles.get('tv-local') || Array.from(this.paddles.values()).find(p => p.side === 'left' && !p.isAi);
    }
    if (!paddle || paddle.isAi) return;

    if (typeof input.y === 'number' && Number.isFinite(input.y)) {
      // Normalized 0..1 from phone touch slider
      const clamped = Math.max(0, Math.min(1, input.y));
      const padMargin = paddle.h / 2 + 12;
      paddle.targetY = padMargin + clamped * (ARENA_H - padMargin * 2);
      paddle.dir = 0;
    } else if (typeof input.dir === 'number') {
      paddle.dir = Math.max(-1, Math.min(1, Math.sign(input.dir)));
      if (paddle.dir !== 0) paddle.targetY = null;
    }
  }

  step(dt) {
    this.events = [];
    const preset = SPEED_PRESETS[this.settings.speed] || SPEED_PRESETS.classic;

    // Update paddles (active even during countdown so players can warm up!)
    for (const p of this.paddles.values()) {
      if (p.boostTimer > 0) p.boostTimer = Math.max(0, p.boostTimer - dt);
      if (p.shrinkTimer > 0) p.shrinkTimer = Math.max(0, p.shrinkTimer - dt);
      let targetH = p.baseH;
      if (p.boostTimer > 0) targetH = p.baseH * 1.48;
      else if (p.shrinkTimer > 0) targetH = p.baseH * 0.68;
      p.h += (targetH - p.h) * Math.min(1, dt * 10);

      const prevY = p.y;
      if (p.isAi) {
        this.stepAi(p, dt);
      } else if (p.targetY !== null) {
        // Snappy exponential smoothing for touch drag
        const lerp = 1 - Math.exp(-26 * dt);
        p.y += (p.targetY - p.y) * lerp;
      } else if (p.dir !== 0) {
        p.y += p.dir * 640 * dt;
      }
      const half = p.h / 2 + 10;
      p.y = Math.max(half, Math.min(ARENA_H - half, p.y));
      p.vy = (p.y - prevY) / Math.max(dt, 0.001);
    }

    if (this.phase === 'countdown') {
      const prevSec = Math.ceil(this.countdown);
      this.countdown -= dt;
      const nextSec = Math.ceil(this.countdown);
      if (nextSec !== prevSec && nextSec > 0) {
        this.events.push({ type: 'countdown', sec: nextSec });
      }
      if (this.countdown <= 0) {
        this.launchBall();
      }
      return;
    }

    if (this.phase !== 'playing') return;

    // Power-up spawning
    if (this.settings.powerups && !this.powerup && this.rally >= 2) {
      this.powerupCooldown -= dt;
      if (this.powerupCooldown <= 0) {
        const types = ['big', 'turbo', 'shrink'];
        this.powerup = {
          x: ARENA_W * (0.38 + Math.random() * 0.24),
          y: 95 + Math.random() * (ARENA_H - 190),
          r: 22,
          type: types[Math.floor(Math.random() * types.length)]
        };
        this.powerupCooldown = 9 + Math.random() * 4;
      }
    }

    // Sub-step ball motion for anti-tunneling
    const subSteps = 2;
    const sdt = dt / subSteps;
    for (let s = 0; s < subSteps; s++) {
      this.ball.x += this.ball.vx * sdt;
      this.ball.y += this.ball.vy * sdt;

      // Top/bottom wall bounce
      if (this.ball.y - this.ball.r <= 10) {
        this.ball.y = 10 + this.ball.r;
        this.ball.vy = Math.abs(this.ball.vy);
        this.events.push({ type: 'wall', x: this.ball.x, y: 10 });
      } else if (this.ball.y + this.ball.r >= ARENA_H - 10) {
        this.ball.y = ARENA_H - 10 - this.ball.r;
        this.ball.vy = -Math.abs(this.ball.vy);
        this.events.push({ type: 'wall', x: this.ball.x, y: ARENA_H - 10 });
      }

      // Power-up pickup
      if (this.powerup && this.lastHitSide) {
        const dx = this.ball.x - this.powerup.x;
        const dy = this.ball.y - this.powerup.y;
        if (dx * dx + dy * dy <= (this.ball.r + this.powerup.r) ** 2) {
          this.applyPowerup(this.powerup);
          this.powerup = null;
        }
      }

      // Paddle collisions
      for (const p of this.paddles.values()) {
        const movingToward = (p.side === 'left' && this.ball.vx < 0) || (p.side === 'right' && this.ball.vx > 0);
        if (!movingToward) continue;
        const px1 = p.x - PADDLE_W / 2;
        const px2 = p.x + PADDLE_W / 2;
        const py1 = p.y - p.h / 2;
        const py2 = p.y + p.h / 2;

        if (
          this.ball.x + this.ball.r >= px1 &&
          this.ball.x - this.ball.r <= px2 &&
          this.ball.y + this.ball.r >= py1 &&
          this.ball.y - this.ball.r <= py2
        ) {
          const hitNorm = Math.max(-1, Math.min(1, (this.ball.y - p.y) / (p.h / 2)));
          const spin = Math.max(-0.28, Math.min(0.28, p.vy / 1600));
          const bounceAngle = Math.max(-1.05, Math.min(1.05, hitNorm * 0.92 + spin));
          const curSpeed = Math.hypot(this.ball.vx, this.ball.vy);
          const nextSpeed = Math.min(preset.max, Math.max(preset.base, curSpeed + preset.ramp));
          const dir = p.side === 'left' ? 1 : -1;

          this.ball.vx = Math.cos(bounceAngle) * nextSpeed * dir;
          this.ball.vy = Math.sin(bounceAngle) * nextSpeed;
          this.ball.x = p.side === 'left' ? px2 + this.ball.r + 1 : px1 - this.ball.r - 1;

          this.rally += 1;
          if (this.rally > this.bestRally) this.bestRally = this.rally;
          this.lastHitSide = p.side;
          this.lastHitPlayerId = p.id;
          this.events.push({ type: 'hit', side: p.side, playerId: p.id, x: this.ball.x, y: this.ball.y, color: p.color, rally: this.rally });
          break;
        }
      }

      // Scoring
      if (this.ball.x < -this.ball.r * 2) {
        this.onScore('right');
        break;
      } else if (this.ball.x > ARENA_W + this.ball.r * 2) {
        this.onScore('left');
        break;
      }
    }

    // Ball trail
    this.ball.trail.push({ x: Math.round(this.ball.x), y: Math.round(this.ball.y) });
    if (this.ball.trail.length > 10) this.ball.trail.shift();
  }

  stepAi(p, dt) {
    const ai = AI_PRESETS[this.settings.aiLevel] || AI_PRESETS.classic;
    this.aiRetargetTimer -= dt;
    if (this.aiRetargetTimer <= 0) {
      this.aiTargetOffset = (Math.random() * 2 - 1) * ai.jitter;
      this.aiRetargetTimer = 0.25 + Math.random() * 0.35;
    }
    let desired = ARENA_H / 2;
    if (this.phase === 'playing' && this.ball.vx > 0 && this.ball.x > ai.reactZone) {
      // Predict intersection roughly
      const t = Math.max(0, (p.x - this.ball.x) / Math.max(120, this.ball.vx));
      let predY = this.ball.y + this.ball.vy * t;
      // Reflect once if out of bounds
      while (predY < 20 || predY > ARENA_H - 20) {
        if (predY < 20) predY = 40 - predY;
        if (predY > ARENA_H - 20) predY = 2 * (ARENA_H - 20) - predY;
      }
      desired = predY + this.aiTargetOffset;
    }
    const diff = desired - p.y;
    const maxStep = ai.speed * dt;
    if (Math.abs(diff) <= maxStep) p.y = desired;
    else p.y += Math.sign(diff) * maxStep;
  }

  applyPowerup(pu) {
    if (pu.type === 'big') {
      for (const p of this.paddles.values()) {
        if (p.side === this.lastHitSide) p.boostTimer = 7.5;
      }
    } else if (pu.type === 'shrink') {
      const foe = this.lastHitSide === 'left' ? 'right' : 'left';
      for (const p of this.paddles.values()) {
        if (p.side === foe) p.shrinkTimer = 6.5;
      }
    } else if (pu.type === 'turbo') {
      this.ball.vx *= 1.24;
      this.ball.vy *= 1.15;
    }
    this.events.push({ type: 'powerup', powerup: pu.type, side: this.lastHitSide, x: pu.x, y: pu.y });
  }

  onScore(side) {
    this.scores[side] += 1;
    this.serveSide = side === 'left' ? 'right' : 'left';
    this.powerup = null;
    this.events.push({ type: 'score', side, scores: { ...this.scores } });

    if (this.scores[side] >= this.settings.winScore) {
      this.phase = 'gameover';
      this.winner = side;
      this.ball.vx = 0;
      this.ball.vy = 0;
      const winners = Array.from(this.paddles.values()).filter(p => p.side === side).map(p => p.name);
      this.events.push({ type: 'win', side, winners, scores: { ...this.scores }, bestRally: this.bestRally });
      this.room.onMatchFinished({
        winnerSide: side,
        winners,
        scores: { ...this.scores },
        bestRally: this.bestRally
      });
    } else {
      this.beginRound(1.4);
    }
  }

  getSnapshot() {
    return {
      game: 'pong',
      phase: this.phase,
      countdown: Math.max(0, Number(this.countdown.toFixed(1))),
      scores: this.scores,
      rally: this.rally,
      bestRally: this.bestRally,
      winner: this.winner,
      settings: this.settings,
      ball: {
        x: Math.round(this.ball.x * 10) / 10,
        y: Math.round(this.ball.y * 10) / 10,
        vx: Math.round(this.ball.vx),
        vy: Math.round(this.ball.vy),
        r: this.ball.r,
        trail: this.ball.trail
      },
      paddles: Array.from(this.paddles.values()).map(p => ({
        id: p.id,
        name: p.name,
        side: p.side,
        x: p.x,
        y: Math.round(p.y * 10) / 10,
        w: PADDLE_W,
        h: Math.round(p.h),
        color: p.color,
        isAi: p.isAi,
        boosted: p.boostTimer > 0,
        shrunk: p.shrinkTimer > 0
      })),
      powerup: this.powerup,
      events: this.events
    };
  }
}
