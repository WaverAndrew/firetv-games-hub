// Modern Minimal Arcade Renderers for ALL 5 Games: Pong, Kart, Wordle, Connect 4, Impostor
// Strict 3-color system: Black (#0A0A0C), White (#FFFFFF), Primary (#FF4D1A) + Outfit font

const PRIMARY = '#FF4D1A';
const WHITE = '#FFFFFF';
const BLACK = '#0A0A0C';
const SURFACE = '#141418';
const SURFACE2 = '#1E1E24';
const FONT = '"Outfit", sans-serif';

function roundRect(ctx, x, y, w, h, r) {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

export class PongRenderer {
  constructor(canvas, { isMini = false } = {}) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.isMini = isMini;
    this.particles = [];
    this.shake = 0;
  }

  spawnParticles(x, y, color, count = 14, speed = 260) {
    const n = this.isMini ? Math.ceil(count * 0.45) : count;
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = (0.3 + Math.random() * 0.85) * speed;
      this.particles.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: 0.35 + Math.random() * 0.25, maxLife: 0.6, r: (this.isMini ? 2.5 : 3.5) + Math.random() * 2, color });
    }
  }

  ingestEvents(events = [], audio = null, myPlayerId = null) {
    for (const ev of events) {
      if (ev.type === 'hit') {
        this.spawnParticles(ev.x, ev.y, ev.side === 'left' ? PRIMARY : WHITE, 14, 280);
        this.shake = Math.max(this.shake, 2.5);
        audio?.hit(ev.rally || 1);
        if (myPlayerId && ev.playerId === myPlayerId && navigator.vibrate) navigator.vibrate(14);
      } else if (ev.type === 'wall') {
        this.spawnParticles(ev.x, ev.y, 'rgba(255,255,255,0.65)', 6, 140);
        audio?.wall();
      } else if (ev.type === 'powerup') {
        this.spawnParticles(ev.x, ev.y, PRIMARY, 22, 340);
        audio?.powerup();
      } else if (ev.type === 'score') {
        this.spawnParticles(ev.side === 'left' ? 968 : 32, 300, ev.side === 'left' ? PRIMARY : WHITE, 28, 380);
        this.shake = 10;
        audio?.score();
        if (navigator.vibrate) navigator.vibrate([22, 36, 22]);
      } else if (ev.type === 'countdown') audio?.countdown(ev.sec);
      else if (ev.type === 'serve') audio?.serve();
      else if (ev.type === 'win') audio?.win();
    }
  }

  draw(snap, dt = 0.016) {
    const ctx = this.ctx;
    const W = 1000, H = 600;
    if (this.canvas.width !== W || this.canvas.height !== H) { this.canvas.width = W; this.canvas.height = H; }

    ctx.save();
    if (this.shake > 0.2) {
      ctx.translate((Math.random() - 0.5) * this.shake, (Math.random() - 0.5) * this.shake);
      this.shake *= Math.pow(0.06, dt);
    } else this.shake = 0;

    ctx.fillStyle = BLACK;
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = '#111114';
    roundRect(ctx, 12, 12, W - 24, H - 24, 34);
    ctx.fill();

    ctx.fillStyle = 'rgba(255, 255, 255, 0.14)';
    for (let y = 46; y <= H - 46; y += 26) { ctx.beginPath(); ctx.arc(W / 2, y, 3.5, 0, Math.PI * 2); ctx.fill(); }

    ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
    ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(W / 2, H / 2, 68, 0, Math.PI * 2); ctx.stroke();

    if (!snap) { ctx.restore(); return; }

    ctx.save();
    ctx.font = `700 138px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = 'rgba(255, 77, 26, 0.24)';
    ctx.fillText(String(snap.scores?.left ?? 0), W * 0.29, 134);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.18)';
    ctx.fillText(String(snap.scores?.right ?? 0), W * 0.71, 134);

    if (snap.rally > 1 && snap.phase === 'playing' && !this.isMini) {
      ctx.fillStyle = 'rgba(255, 255, 255, 0.08)';
      roundRect(ctx, W / 2 - 36, 30, 72, 32, 16); ctx.fill();
      ctx.font = `600 16px ${FONT}`;
      ctx.fillStyle = WHITE;
      ctx.fillText(`${snap.rally}×`, W / 2, 47);
    }
    ctx.restore();

    if (snap.powerup) {
      const pu = snap.powerup;
      const pulse = 1 + Math.sin(performance.now() / 160) * 0.1;
      const tag = pu.type === 'big' ? '+' : pu.type === 'turbo' ? '2×' : '−';
      ctx.fillStyle = PRIMARY;
      ctx.beginPath(); ctx.arc(pu.x, pu.y, pu.r * pulse, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = WHITE;
      ctx.font = `700 16px ${FONT}`;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(tag, pu.x, pu.y + 1);
    }

    for (const p of snap.paddles || []) {
      const isPrimary = p.side === 'left';
      ctx.fillStyle = isPrimary ? PRIMARY : WHITE;
      roundRect(ctx, p.x - p.w / 2, p.y - p.h / 2, p.w, p.h, p.w / 2); ctx.fill();
      if (!this.isMini && p.name) {
        ctx.font = `600 13px ${FONT}`;
        ctx.fillStyle = 'rgba(255, 255, 255, 0.55)';
        ctx.textAlign = p.side === 'left' ? 'left' : 'right';
        const tx = p.side === 'left' ? p.x + 18 : p.x - 18;
        const ty = p.y - p.h / 2 - 12 > 34 ? p.y - p.h / 2 - 12 : p.y + p.h / 2 + 22;
        ctx.fillText(p.name, tx, ty);
      }
    }

    const ball = snap.ball;
    if (ball) {
      const trail = ball.trail || [];
      for (let i = 0; i < trail.length; i++) {
        const pt = trail[i];
        const frac = (i + 1) / (trail.length + 1);
        ctx.beginPath(); ctx.arc(pt.x, pt.y, ball.r * frac * 0.86, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(255, 77, 26, ${(frac * 0.34).toFixed(3)})`; ctx.fill();
      }
      ctx.fillStyle = WHITE;
      ctx.beginPath(); ctx.arc(ball.x, ball.y, ball.r, 0, Math.PI * 2); ctx.fill();
    }

    for (let i = this.particles.length - 1; i >= 0; i--) {
      const pt = this.particles[i];
      pt.x += pt.vx * dt; pt.y += pt.vy * dt; pt.vx *= 0.94; pt.vy *= 0.94; pt.life -= dt;
      if (pt.life <= 0) { this.particles.splice(i, 1); continue; }
      ctx.save(); ctx.globalAlpha = Math.max(0, pt.life / pt.maxLife);
      ctx.fillStyle = pt.color; ctx.beginPath(); ctx.arc(pt.x, pt.y, pt.r, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    }

    if (snap.phase === 'countdown') {
      const num = Math.max(1, Math.ceil(snap.countdown || 1));
      ctx.fillStyle = PRIMARY;
      ctx.beginPath(); ctx.arc(W / 2, H / 2, 64, 0, Math.PI * 2); ctx.fill();
      ctx.font = `700 68px ${FONT}`;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillStyle = WHITE;
      ctx.fillText(String(num), W / 2, H / 2 + 2);
    }
    ctx.restore();
  }
}

export class KartRenderer {
  constructor(canvas, { isMini = false } = {}) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.isMini = isMini;
  }

  ingestEvents(events = [], audio = null, myPlayerId = null) {
    for (const ev of events) {
      if (ev.type === 'boost') audio?.powerup();
      else if (ev.type === 'item') audio?.hit(4);
      else if (ev.type === 'spin') { audio?.buzz(); if (myPlayerId && ev.kartId === myPlayerId && navigator.vibrate) navigator.vibrate([40, 30, 40]); }
      else if (ev.type === 'lap') audio?.serve();
      else if (ev.type === 'countdown') audio?.countdown(ev.sec);
      else if (ev.type === 'serve') audio?.serve();
      else if (ev.type === 'win') audio?.win();
    }
  }

  draw(snap) {
    const ctx = this.ctx;
    const W = 1000, H = 600;
    if (this.canvas.width !== W || this.canvas.height !== H) { this.canvas.width = W; this.canvas.height = H; }

    ctx.fillStyle = BLACK;
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = '#0F0F13';
    roundRect(ctx, 12, 12, W - 24, H - 24, 34);
    ctx.fill();

    const spline = snap?.track?.spline;
    if (!spline || spline.length < 3) return;
    const roadW = (snap.track.roadHalfW || 64) * 2;

    const traceTrack = () => {
      ctx.beginPath();
      ctx.moveTo(spline[0][0], spline[0][1]);
      for (let i = 1; i < spline.length; i++) ctx.lineTo(spline[i][0], spline[i][1]);
      ctx.closePath();
    };

    // Outer white curb
    ctx.save();
    ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    traceTrack();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
    ctx.lineWidth = roadW + 10;
    ctx.stroke();

    // Main asphalt road
    traceTrack();
    ctx.strokeStyle = '#1B1B22';
    ctx.lineWidth = roadW;
    ctx.stroke();

    // Dashed centerline
    ctx.setLineDash([12, 18]);
    traceTrack();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.1)';
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.restore();

    // Start / Finish checkered strip
    const s0 = spline[0], s1 = spline[1];
    const sAng = Math.atan2(s1[1] - s0[1], s1[0] - s0[0]);
    ctx.save();
    ctx.translate(s0[0], s0[1]);
    ctx.rotate(sAng);
    const cells = 8;
    const cellH = roadW / cells;
    for (let r = 0; r < cells; r++) {
      for (let c = 0; c < 2; c++) {
        ctx.fillStyle = (r + c) % 2 === 0 ? WHITE : PRIMARY;
        ctx.fillRect(-7 + c * 7, -roadW / 2 + r * cellH, 7, cellH);
      }
    }
    ctx.restore();

    // Boost pads
    for (const pad of snap.track.boostPads || []) {
      ctx.save();
      ctx.translate(pad.x, pad.y);
      ctx.rotate(pad.angle);
      ctx.fillStyle = 'rgba(255, 77, 26, 0.22)';
      roundRect(ctx, -20, -14, 40, 28, 12); ctx.fill();
      ctx.strokeStyle = PRIMARY;
      ctx.lineWidth = 3;
      ctx.lineCap = 'round';
      for (const ox of [-7, 5]) {
        ctx.beginPath(); ctx.moveTo(ox - 5, -7); ctx.lineTo(ox + 3, 0); ctx.lineTo(ox - 5, 7); ctx.stroke();
      }
      ctx.restore();
    }

    // Item boxes
    const pulse = 1 + Math.sin(performance.now() / 180) * 0.09;
    for (const box of snap.itemBoxes || []) {
      if (!box.active) continue;
      ctx.save();
      ctx.translate(box.x, box.y);
      ctx.scale(pulse, pulse);
      ctx.fillStyle = WHITE;
      roundRect(ctx, -14, -14, 28, 28, 9); ctx.fill();
      ctx.fillStyle = PRIMARY;
      ctx.font = `700 18px ${FONT}`;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText('?', 0, 1);
      ctx.restore();
    }

    // Dropped hazards (mines)
    for (const hz of snap.hazards || []) {
      ctx.fillStyle = PRIMARY;
      ctx.beginPath(); ctx.arc(hz.x, hz.y, 10, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = BLACK;
      ctx.beginPath(); ctx.arc(hz.x, hz.y, 4, 0, Math.PI * 2); ctx.fill();
    }

    // Karts
    for (const k of snap.karts || []) {
      ctx.save();
      ctx.translate(k.x, k.y);
      ctx.rotate(k.angle);

      if (k.shielded) {
        ctx.strokeStyle = WHITE;
        ctx.lineWidth = 2.5;
        ctx.beginPath(); ctx.arc(0, 0, 22, 0, Math.PI * 2); ctx.stroke();
      }
      if (k.boosted) {
        ctx.fillStyle = PRIMARY;
        ctx.beginPath(); ctx.moveTo(-14, -6); ctx.lineTo(-28 - Math.random() * 8, 0); ctx.lineTo(-14, 6); ctx.closePath(); ctx.fill();
      }

      // Wheels
      ctx.fillStyle = '#0A0A0C';
      roundRect(ctx, -11, -12, 8, 4, 2); ctx.fill();
      roundRect(ctx, -11, 8, 8, 4, 2); ctx.fill();
      roundRect(ctx, 4, -12, 8, 4, 2); ctx.fill();
      roundRect(ctx, 4, 8, 8, 4, 2); ctx.fill();

      // Kart body pill
      ctx.fillStyle = k.color;
      roundRect(ctx, -14, -9, 28, 18, 8); ctx.fill();

      // Nose visor dot
      ctx.fillStyle = k.color === PRIMARY ? WHITE : BLACK;
      ctx.beginPath(); ctx.arc(4, 0, 4.2, 0, Math.PI * 2); ctx.fill();
      ctx.restore();

      if (!this.isMini) {
        ctx.font = `600 11px ${FONT}`;
        ctx.textAlign = 'center';
        ctx.fillStyle = 'rgba(255,255,255,0.7)';
        ctx.fillText(k.name, k.x, k.y - 18);
      }
    }

    // Minimal Leaderboard Pill Strip (top-center inside canvas)
    if (!this.isMini && snap.karts?.length) {
      const sorted = [...snap.karts].sort((a, b) => a.rank - b.rank);
      const pillW = 144, gap = 10;
      const startX = (W - (sorted.length * pillW + (sorted.length - 1) * gap)) / 2;
      sorted.forEach((k, i) => {
        const px = startX + i * (pillW + gap);
        ctx.fillStyle = 'rgba(20, 20, 24, 0.9)';
        roundRect(ctx, px, 24, pillW, 30, 15); ctx.fill();
        ctx.fillStyle = k.color;
        ctx.beginPath(); ctx.arc(px + 15, 39, 5, 0, Math.PI * 2); ctx.fill();
        ctx.font = `600 12px ${FONT}`;
        ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
        ctx.fillStyle = WHITE;
        ctx.fillText(`${k.rank}. ${k.name.slice(0, 8)}`, px + 26, 39);
        ctx.textAlign = 'right';
        ctx.fillStyle = 'rgba(255,255,255,0.5)';
        ctx.fillText(`L${k.lap}/${snap.settings?.laps || 3}`, px + pillW - 10, 39);
      });
    }

    if (snap.phase === 'countdown') {
      const num = Math.max(1, Math.ceil(snap.countdown || 1));
      ctx.fillStyle = PRIMARY;
      ctx.beginPath(); ctx.arc(W / 2, H / 2, 64, 0, Math.PI * 2); ctx.fill();
      ctx.font = `700 68px ${FONT}`;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillStyle = WHITE;
      ctx.fillText(String(num), W / 2, H / 2 + 2);
    }
  }
}

export class WordleRenderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
  }

  ingestEvents(events = [], audio = null) {
    for (const ev of events) {
      if (ev.type === 'solved') audio?.powerup();
      else if (ev.type === 'win') audio?.win();
    }
  }

  draw(snap) {
    const ctx = this.ctx;
    const W = 1000, H = 600;
    if (this.canvas.width !== W || this.canvas.height !== H) { this.canvas.width = W; this.canvas.height = H; }

    ctx.fillStyle = BLACK;
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = '#111114';
    roundRect(ctx, 12, 12, W - 24, H - 24, 34);
    ctx.fill();

    if (!snap) return;

    // Top round & timer pill
    ctx.fillStyle = SURFACE2;
    roundRect(ctx, W / 2 - 110, 28, 220, 36, 18); ctx.fill();
    ctx.font = `600 15px ${FONT}`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillStyle = WHITE;
    ctx.fillText(`Round ${snap.round}/${snap.totalRounds}  ·  ${snap.timeLeft}s`, W / 2, 46);

    // Revealed word pill at round end
    if (snap.secret) {
      ctx.fillStyle = PRIMARY;
      roundRect(ctx, W / 2 - 92, 76, 184, 42, 21); ctx.fill();
      ctx.font = `700 24px ${FONT}`;
      ctx.fillStyle = WHITE;
      ctx.fillText(snap.secret.split('').join(' '), W / 2, 98);
    }

    const players = snap.players || [];
    if (!players.length) {
      ctx.font = `500 22px ${FONT}`;
      ctx.fillStyle = 'rgba(255,255,255,0.45)';
      ctx.fillText('Join on phone to type guesses', W / 2, H / 2);
      return;
    }

    const cols = Math.min(players.length, 4);
    const cardW = Math.min(270, (W - 72 - (cols - 1) * 18) / cols);
    const startX = (W - (cols * cardW + (cols - 1) * 18)) / 2;
    const topY = snap.secret ? 136 : 96;
    const cardH = H - topY - 30;

    players.slice(0, 4).forEach((p, idx) => {
      const cx = startX + idx * (cardW + 18);
      ctx.fillStyle = SURFACE;
      roundRect(ctx, cx, topY, cardW, cardH, 26); ctx.fill();

      // Player header pill
      ctx.font = `600 16px ${FONT}`;
      ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
      ctx.fillStyle = p.solved ? PRIMARY : WHITE;
      ctx.fillText(p.name.slice(0, 12), cx + 18, topY + 28);
      ctx.textAlign = 'right';
      ctx.fillStyle = 'rgba(255,255,255,0.55)';
      ctx.fillText(`${p.score} pts`, cx + cardW - 18, topY + 28);

      // 6x5 rounded pill tile grid
      const pad = 16;
      const gap = 7;
      const tileSize = Math.min((cardW - pad * 2 - gap * 4) / 5, (cardH - 72 - gap * 5) / 6);
      const gridW = tileSize * 5 + gap * 4;
      const gx = cx + (cardW - gridW) / 2;
      const gy = topY + 54;

      for (let r = 0; r < 6; r++) {
        const g = p.guesses[r];
        for (let c = 0; c < 5; c++) {
          const tx = gx + c * (tileSize + gap);
          const ty = gy + r * (tileSize + gap);
          const st = g?.states?.[c];
          ctx.fillStyle = st === 'exact' ? PRIMARY : st === 'present' ? WHITE : st === 'miss' ? '#24242C' : '#18181E';
          roundRect(ctx, tx, ty, tileSize, tileSize, tileSize * 0.34); ctx.fill();

          const ch = g?.word?.[c]?.trim();
          if (ch) {
            ctx.font = `700 ${Math.round(tileSize * 0.52)}px ${FONT}`;
            ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
            ctx.fillStyle = st === 'present' ? BLACK : WHITE;
            ctx.fillText(ch, tx + tileSize / 2, ty + tileSize / 2 + 1);
          }
        }
      }
    });
  }
}

export class Connect4Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
  }

  ingestEvents(events = [], audio = null) {
    for (const ev of events) {
      if (ev.type === 'drop') audio?.hit(2);
      else if (ev.type === 'win') audio?.win();
    }
  }

  draw(snap) {
    const ctx = this.ctx;
    const W = 1000, H = 600;
    if (this.canvas.width !== W || this.canvas.height !== H) { this.canvas.width = W; this.canvas.height = H; }

    ctx.fillStyle = BLACK;
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = '#111114';
    roundRect(ctx, 12, 12, W - 24, H - 24, 34);
    ctx.fill();

    if (!snap) return;

    // Player score pills left & right
    const p1 = snap.players?.[0], p2 = snap.players?.[1];
    const drawSidePill = (x, p, score, active, isPrimary) => {
      ctx.fillStyle = active ? (isPrimary ? PRIMARY : WHITE) : SURFACE2;
      roundRect(ctx, x, 240, 166, 96, 32); ctx.fill();
      ctx.font = `600 16px ${FONT}`;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillStyle = active ? (isPrimary ? WHITE : BLACK) : WHITE;
      ctx.fillText(p?.name?.slice(0, 10) || 'Player', x + 83, 272);
      ctx.font = `700 30px ${FONT}`;
      ctx.fillText(String(score ?? 0), x + 83, 308);
    };
    drawSidePill(36, p1, snap.scores?.[1], snap.phase === 'playing' && snap.turn === 1, true);
    drawSidePill(W - 202, p2, snap.scores?.[2], snap.phase === 'playing' && snap.turn === 2, false);

    // 7x6 Board centered
    const cell = 72;
    const bw = 7 * cell + 36;
    const bh = 6 * cell + 36;
    const bx = (W - bw) / 2;
    const by = (H - bh) / 2 + 12;

    ctx.fillStyle = SURFACE;
    roundRect(ctx, bx, by, bw, bh, 34); ctx.fill();

    // Column numbers above board
    ctx.font = `600 14px ${FONT}`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillStyle = 'rgba(255,255,255,0.35)';
    for (let c = 0; c < 7; c++) {
      ctx.fillText(String(c + 1), bx + 18 + (c + 0.5) * cell, by - 16);
    }

    // Column selector for TV remote play (phones pick columns on their own screen)
    if (this.cursorCol != null && snap.phase === 'playing' && snap.turn === 1 && p1?.name === 'TV') {
      const cx = bx + 18 + (this.cursorCol + 0.5) * cell;
      ctx.fillStyle = 'rgba(255,77,26,0.16)';
      roundRect(ctx, cx - cell / 2 + 2, by + 8, cell - 4, bh - 16, 28); ctx.fill();
      ctx.fillStyle = PRIMARY;
      ctx.beginPath(); ctx.arc(cx, by - 16, 15, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = WHITE;
      ctx.fillText(String(this.cursorCol + 1), cx, by - 16);
    }

    const winSet = new Set((snap.winCells || []).map(([r, c]) => `${r},${c}`));
    for (let r = 0; r < 6; r++) {
      for (let c = 0; c < 7; c++) {
        const cx = bx + 18 + (c + 0.5) * cell;
        const cy = by + 18 + (r + 0.5) * cell;
        const v = snap.board?.[r]?.[c] || 0;
        ctx.fillStyle = v === 1 ? PRIMARY : v === 2 ? WHITE : BLACK;
        ctx.beginPath(); ctx.arc(cx, cy, 26, 0, Math.PI * 2); ctx.fill();
        if (winSet.has(`${r},${c}`)) {
          ctx.strokeStyle = v === 1 ? WHITE : PRIMARY;
          ctx.lineWidth = 4;
          ctx.beginPath(); ctx.arc(cx, cy, 30, 0, Math.PI * 2); ctx.stroke();
        }
      }
    }
  }
}

export class ImpostorRenderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
  }

  ingestEvents(events = [], audio = null) {
    for (const ev of events) {
      if (ev.type === 'win') audio?.win();
    }
  }

  draw(snap) {
    const ctx = this.ctx;
    const W = 1000, H = 600;
    if (this.canvas.width !== W || this.canvas.height !== H) { this.canvas.width = W; this.canvas.height = H; }

    ctx.fillStyle = BLACK;
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = '#111114';
    roundRect(ctx, 12, 12, W - 24, H - 24, 34);
    ctx.fill();

    if (!snap) return;

    // Category pill + timer pill
    ctx.fillStyle = PRIMARY;
    roundRect(ctx, W / 2 - 115, 42, 230, 48, 24); ctx.fill();
    ctx.font = `700 22px ${FONT}`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillStyle = WHITE;
    ctx.fillText(snap.category || 'Impostor', W / 2, 67);

    ctx.fillStyle = SURFACE2;
    roundRect(ctx, W / 2 - 74, 102, 148, 32, 16); ctx.fill();
    ctx.font = `600 14px ${FONT}`;
    ctx.fillStyle = 'rgba(255,255,255,0.7)';
    const phaseLabel = snap.phase === 'clues' ? `Clues · ${snap.timeLeft}s` : snap.phase === 'voting' ? `Vote · ${snap.voteCount}/${snap.totalPlayers}` : 'Reveal';
    ctx.fillText(phaseLabel, W / 2, 119);

    // Clue pills grid
    const clues = snap.clues || [];
    if (!clues.length) {
      ctx.font = `500 20px ${FONT}`;
      ctx.fillStyle = 'rgba(255,255,255,0.4)';
      ctx.fillText('Check your phone · Submit a 1-word clue', W / 2, H / 2 + 10);
    } else {
      const cols = Math.min(3, Math.max(2, Math.ceil(clues.length / 2)));
      const pw = 250, ph = 64, gx = 18, gy = 18;
      const rows = Math.ceil(clues.length / cols);
      const totalW = cols * pw + (cols - 1) * gx;
      const startX = (W - totalW) / 2;
      const startY = Math.max(166, (H - (rows * ph + (rows - 1) * gy)) / 2 + 20);

      clues.forEach((cl, i) => {
        const r = Math.floor(i / cols), c = i % cols;
        const x = startX + c * (pw + gx);
        const y = startY + r * (ph + gy);
        ctx.fillStyle = SURFACE2;
        roundRect(ctx, x, y, pw, ph, 32); ctx.fill();
        ctx.font = `600 13px ${FONT}`;
        ctx.textAlign = 'center';
        ctx.fillStyle = 'rgba(255,255,255,0.5)';
        ctx.fillText(cl.name, x + pw / 2, y + 21);
        ctx.font = `700 20px ${FONT}`;
        ctx.fillStyle = WHITE;
        ctx.fillText(cl.text, x + pw / 2, y + 45);
      });
    }
  }
}

// Cached world country polygons loader (shared between TV & Phone mirrors)
let worldDataPromise = null;
let worldDataCache = null;

export function loadWorldCountries(prefix = '') {
  if (worldDataCache) return Promise.resolve(worldDataCache);
  if (!worldDataPromise) {
    worldDataPromise = fetch(`${prefix}/data/world-countries.json`)
      .then(r => r.json())
      .then(list => {
        worldDataCache = list;
        return list;
      })
      .catch(() => []);
  }
  return worldDataPromise;
}

function heatFill(entry) {
  if (entry.exact) return PRIMARY;
  const h = entry.heat || 0;
  // Strict 3-color heat ramp: muted white (far) -> pure white (mid) -> electric vermilion #FF4D1A (hot)
  if (h >= 0.55) {
    const t = Math.min(1, (h - 0.55) / 0.4);
    const r = 255;
    const g = Math.round(255 - t * (255 - 77));
    const b = Math.round(255 - t * (255 - 26));
    return `rgb(${r},${g},${b})`;
  }
  const alpha = (0.34 + (h / 0.55) * 0.62).toFixed(2);
  return `rgba(255,255,255,${alpha})`;
}

export class GlobleRenderer {
  constructor(canvas, { isMini = false, basePrefix = '' } = {}) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.isMini = isMini;
    this.curLon = 12;
    this.curLat = 22;
    this.countries = worldDataCache || [];
    loadWorldCountries(basePrefix).then(list => { this.countries = list; });
  }

  ingestEvents(events = [], audio = null) {
    for (const ev of events) {
      if (ev.type === 'guess') audio?.hit(Math.round((ev.heat || 0) * 8) + 1);
      else if (ev.type === 'solved') audio?.powerup();
      else if (ev.type === 'win') audio?.win();
    }
  }

  draw(snap, dt = 0.016) {
    const ctx = this.ctx;
    const W = 1000, H = 600;
    if (this.canvas.width !== W || this.canvas.height !== H) { this.canvas.width = W; this.canvas.height = H; }

    ctx.fillStyle = BLACK;
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = '#111114';
    roundRect(ctx, 12, 12, W - 24, H - 24, 34);
    ctx.fill();

    if (!snap) return;

    // Top round + timer pill
    if (!this.isMini) {
      ctx.fillStyle = SURFACE2;
      roundRect(ctx, W / 2 - 118, 24, 236, 34, 17); ctx.fill();
      ctx.font = `600 14px ${FONT}`;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillStyle = WHITE;
      const modeTag = snap.mode === 'shape' ? 'Worldle' : 'Globle';
      ctx.fillText(`${modeTag}  ·  ${snap.round}/${snap.totalRounds}  ·  ${snap.timeLeft}s`, W / 2, 41);
    }

    if (snap.mode === 'shape' && snap.phase === 'playing') {
      this.drawSilhouetteMode(ctx, W, H, snap);
    } else {
      this.drawGlobeMode(ctx, W, H, snap, dt);
    }

    // Answer reveal pill at round end
    if (snap.secretName && !this.isMini) {
      const label = snap.roundWinner ? `${snap.secretName}  ·  ${snap.roundWinner}` : snap.secretName;
      ctx.font = `700 20px ${FONT}`;
      const tw = Math.max(180, ctx.measureText(label).width + 44);
      ctx.fillStyle = PRIMARY;
      roundRect(ctx, W / 2 - tw / 2, H - 72, tw, 44, 22); ctx.fill();
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillStyle = WHITE;
      ctx.fillText(label, W / 2, H - 49);
    } else if (snap.lastGuess && !this.isMini) {
      const g = snap.lastGuess;
      const distLabel = g.adjacent ? `Adjacent ${g.arrow}` : `${g.distKm.toLocaleString()} km ${g.arrow}`;
      const txt = g.exact
        ? `${g.name}  ★`
        : `${g.byName}: ${g.name}  ·  ${distLabel}  ·  ${g.proximity}%`;
      ctx.font = `600 15px ${FONT}`;
      const tw = Math.max(220, ctx.measureText(txt).width + 38);
      ctx.fillStyle = SURFACE2;
      roundRect(ctx, W / 2 - tw / 2, H - 64, tw, 38, 19); ctx.fill();
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillStyle = WHITE;
      ctx.fillText(txt, W / 2, H - 44);
    }

    // Side HUD pills on TV (left: players, right: closest guesses)
    if (!this.isMini) {
      this.drawSidePills(ctx, W, H, snap);
    }
  }

  drawSidePills(ctx, W, H, snap) {
    // Left: players
    const players = [...(snap.players || [])].sort((a, b) => b.score - a.score);
    players.slice(0, 5).forEach((p, i) => {
      const y = 92 + i * 54;
      ctx.fillStyle = SURFACE;
      roundRect(ctx, 28, y, 188, 44, 22); ctx.fill();
      ctx.fillStyle = p.solved ? PRIMARY : WHITE;
      ctx.beginPath(); ctx.arc(48, y + 22, 5, 0, Math.PI * 2); ctx.fill();
      ctx.font = `600 13px ${FONT}`;
      ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
      ctx.fillStyle = WHITE;
      ctx.fillText(p.name.slice(0, 10), 61, y + 16);
      ctx.font = `500 11px ${FONT}`;
      ctx.fillStyle = 'rgba(255,255,255,0.5)';
      const sub = p.solved ? 'Solved' : p.bestDistKm === null ? '—' : p.bestDistKm === 0 ? 'Adjacent' : `${p.bestDistKm.toLocaleString()} km`;
      ctx.fillText(sub, 61, y + 32);
      ctx.textAlign = 'right';
      ctx.font = `700 14px ${FONT}`;
      ctx.fillStyle = p.score > 0 ? PRIMARY : 'rgba(255,255,255,0.6)';
      ctx.fillText(String(p.score), 202, y + 22);
    });

    // Right: closest guesses
    const closest = [...(snap.guessed || [])].sort((a, b) => a.distKm - b.distKm).slice(0, 6);
    closest.forEach((g, i) => {
      const y = 92 + i * 50;
      ctx.fillStyle = g.exact ? PRIMARY : SURFACE;
      roundRect(ctx, W - 226, y, 198, 40, 20); ctx.fill();
      ctx.fillStyle = g.exact ? WHITE : heatFill(g);
      ctx.beginPath(); ctx.arc(W - 208, y + 20, 5, 0, Math.PI * 2); ctx.fill();
      ctx.font = `600 12.5px ${FONT}`;
      ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
      ctx.fillStyle = WHITE;
      ctx.fillText(g.name.slice(0, 11), W - 196, y + 20);
      ctx.textAlign = 'right';
      ctx.font = `600 11.5px ${FONT}`;
      ctx.fillStyle = g.exact ? WHITE : 'rgba(255,255,255,0.65)';
      ctx.fillText(g.exact ? '★' : g.adjacent ? `Adjacent ${g.arrow}` : `${g.distKm.toLocaleString()} ${g.arrow}`, W - 40, y + 20);
    });
  }

  drawSilhouetteMode(ctx, W, H, snap) {
    const target = this.countries.find(c => c.id === snap.shapeId);
    if (!target || !target.p?.length) return;

    // Pick mainland + significant rings (ignore far-flung tiny islands for silhouette clarity)
    const cosLat = Math.max(0.25, Math.cos((target.lat * Math.PI) / 180));
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    const rings = target.p;
    for (const ring of rings) {
      for (const [lon, lat] of ring) {
        // Keep points reasonably near country centroid to avoid antimeridian wrap distortion
        let dLon = lon - target.lon;
        if (dLon > 180) dLon -= 360;
        if (dLon < -180) dLon += 360;
        if (Math.abs(dLon) > 45 && rings.length > 1) continue;
        const x = dLon * cosLat;
        const y = -(lat - target.lat);
        if (x < minX) minX = x; if (x > maxX) maxX = x;
        if (y < minY) minY = y; if (y > maxY) maxY = y;
      }
    }
    const spanX = Math.max(0.5, maxX - minX);
    const spanY = Math.max(0.5, maxY - minY);
    const boxSize = this.isMini ? 360 : 340;
    const scale = boxSize / Math.max(spanX, spanY);
    const cx = W / 2;
    const cy = H / 2 - (this.isMini ? 0 : 8);

    // Subtle circular backdrop behind silhouette
    ctx.fillStyle = '#0B0B0F';
    ctx.beginPath(); ctx.arc(cx, cy, this.isMini ? 240 : 215, 0, Math.PI * 2); ctx.fill();

    ctx.fillStyle = PRIMARY;
    ctx.strokeStyle = WHITE;
    ctx.lineWidth = 2;
    ctx.lineJoin = 'round';
    for (const ring of rings) {
      let skip = false;
      ctx.beginPath();
      ring.forEach(([lon, lat], idx) => {
        let dLon = lon - target.lon;
        if (dLon > 180) dLon -= 360;
        if (dLon < -180) dLon += 360;
        if (Math.abs(dLon) > 45 && rings.length > 1) { skip = true; return; }
        const px = cx + (dLon * cosLat - (minX + maxX) / 2) * scale;
        const py = cy + (-(lat - target.lat) - (minY + maxY) / 2) * scale;
        if (idx === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      });
      if (!skip) { ctx.closePath(); ctx.fill(); ctx.stroke(); }
    }
  }

  drawGlobeMode(ctx, W, H, snap, dt) {
    // Smoothly rotate 3D globe toward focus point (or gentle idle spin before first guess)
    if (!snap.guessed?.length && snap.phase === 'playing') {
      this.curLon = ((this.curLon + 10 * dt + 540) % 360) - 180;
      this.curLat += (20 - this.curLat) * Math.min(1, dt * 3);
    } else {
      let dLon = (snap.focusLon ?? 10) - this.curLon;
      if (dLon > 180) dLon -= 360;
      if (dLon < -180) dLon += 360;
      const lerp = 1 - Math.exp(-5.2 * dt);
      this.curLon = ((this.curLon + dLon * lerp + 540) % 360) - 180;
      this.curLat += ((snap.focusLat ?? 20) - this.curLat) * lerp;
    }

    const cx = W / 2;
    const cy = this.isMini ? H / 2 : H / 2 - 4;
    const R = this.isMini ? 250 : 216;
    const rad = Math.PI / 180;
    const lam0 = this.curLon * rad;
    const phi0 = this.curLat * rad;
    const sinPhi0 = Math.sin(phi0);
    const cosPhi0 = Math.cos(phi0);

    const project = (lonDeg, latDeg) => {
      const lam = lonDeg * rad;
      const phi = latDeg * rad;
      const sinPhi = Math.sin(phi), cosPhi = Math.cos(phi);
      const dLam = lam - lam0;
      const cosC = sinPhi0 * sinPhi + cosPhi0 * cosPhi * Math.cos(dLam);
      const x = cx + R * cosPhi * Math.sin(dLam);
      const y = cy - R * (cosPhi0 * sinPhi - sinPhi0 * cosPhi * Math.cos(dLam));
      return { x, y, cosC };
    };

    ctx.save();
    // Clip to 3D sphere
    ctx.beginPath();
    ctx.arc(cx, cy, R, 0, Math.PI * 2);
    ctx.fillStyle = '#0B0B0F';
    ctx.fill();
    ctx.clip();

    // Subtle graticule lines
    ctx.strokeStyle = 'rgba(255,255,255,0.05)';
    ctx.lineWidth = 1;
    for (let lat = -60; lat <= 60; lat += 30) {
      ctx.beginPath();
      let started = false;
      for (let lon = -180; lon <= 180; lon += 6) {
        const pt = project(lon, lat);
        if (pt.cosC > 0) {
          if (!started) { ctx.moveTo(pt.x, pt.y); started = true; }
          else ctx.lineTo(pt.x, pt.y);
        } else started = false;
      }
      ctx.stroke();
    }
    for (let lon = -180; lon < 180; lon += 30) {
      ctx.beginPath();
      let started = false;
      for (let lat = -84; lat <= 84; lat += 6) {
        const pt = project(lon, lat);
        if (pt.cosC > 0) {
          if (!started) { ctx.moveTo(pt.x, pt.y); started = true; }
          else ctx.lineTo(pt.x, pt.y);
        } else started = false;
      }
      ctx.stroke();
    }

    // Build lookup of guessed countries
    const guessedById = new Map((snap.guessed || []).map(g => [g.id, g]));

    // Draw all visible country polygons
    for (const country of this.countries) {
      const g = guessedById.get(country.id);
      const fill = g ? heatFill(g) : '#1D1D25';
      const stroke = g?.exact ? WHITE : '#0B0B0F';
      ctx.fillStyle = fill;
      ctx.strokeStyle = stroke;
      ctx.lineWidth = g?.exact ? 2 : 0.9;

      for (const ring of country.p) {
        // Quick visibility test on ring
        let anyVisible = false;
        const pts = [];
        for (let i = 0; i < ring.length; i++) {
          const p = project(ring[i][0], ring[i][1]);
          if (p.cosC > -0.05) anyVisible = true;
          pts.push(p);
        }
        if (!anyVisible) continue;

        ctx.beginPath();
        let moved = false;
        for (let i = 0; i < pts.length; i++) {
          let { x, y, cosC } = pts[i];
          if (cosC < 0) {
            // Clamp back-hemisphere vertex to sphere rim so large polygons don't fold across globe
            const dx = x - cx, dy = y - cy;
            const d = Math.hypot(dx, dy) || 1;
            x = cx + (dx / d) * R;
            y = cy + (dy / d) * R;
          }
          if (!moved) { ctx.moveTo(x, y); moved = true; }
          else ctx.lineTo(x, y);
        }
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }
    }

    // Pin marker on last guessed country
    if (snap.lastGuess) {
      const pin = project(snap.lastGuess.lon, snap.lastGuess.lat);
      if (pin.cosC > 0) {
        ctx.fillStyle = snap.lastGuess.exact ? WHITE : PRIMARY;
        ctx.beginPath(); ctx.arc(pin.x, pin.y, 6, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = BLACK;
        ctx.lineWidth = 2;
        ctx.stroke();
      }
    }
    ctx.restore();

    // Clean rim outline around 3D sphere
    ctx.strokeStyle = 'rgba(255,255,255,0.14)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(cx, cy, R, 0, Math.PI * 2);
    ctx.stroke();
  }
}
