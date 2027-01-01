// Authoritative Neon Snake Arena Engine (1-4 players)

const COLS = 38;
const ROWS = 22;
const COLORS = ['#38f2b8', '#ff4d94', '#60a5fa', '#fbbf24'];
const SPAWNS = [
  { x: 6, y: 6, dir: { x: 1, y: 0 } },
  { x: COLS - 7, y: ROWS - 7, dir: { x: -1, y: 0 } },
  { x: 6, y: ROWS - 7, dir: { x: 1, y: 0 } },
  { x: COLS - 7, y: 6, dir: { x: -1, y: 0 } }
];

export class SnakeEngine {
  constructor(room) {
    this.room = room;
    this.tickRate = 12;
    this.settings = { targetScore: 15, speed: 'classic' };
    this.phase = 'lobby';
    this.countdown = 0;
    this.snakes = new Map();
    this.foods = [];
    this.winner = null;
    this.events = [];
    this.syncSnakes();
  }

  updateSettings(patch = {}) {
    if ([10, 15, 25].includes(Number(patch.targetScore))) this.settings.targetScore = Number(patch.targetScore);
    if (['chill', 'classic', 'turbo'].includes(patch.speed)) {
      this.settings.speed = patch.speed;
      this.tickRate = patch.speed === 'chill' ? 9 : patch.speed === 'turbo' ? 16 : 12;
    }
  }

  syncSnakes() {
    const humans = this.room.getActivePlayers().slice(0, 4);
    const keep = new Set();
    const list = humans.length ? humans : [{ id: 'tv-local', name: 'TV Remote', color: COLORS[0] }];

    list.forEach((p, idx) => {
      keep.add(p.id);
      p.slot = idx;
      p.color = p.color || COLORS[idx];
      if (!this.snakes.has(p.id)) {
        const sp = SPAWNS[idx];
        this.snakes.set(p.id, {
          id: p.id,
          name: p.name,
          color: p.color,
          body: [
            { x: sp.x, y: sp.y },
            { x: sp.x - sp.dir.x, y: sp.y - sp.dir.y },
            { x: sp.x - sp.dir.x * 2, y: sp.y - sp.dir.y * 2 }
          ],
          dir: { ...sp.dir },
          nextDir: { ...sp.dir },
          alive: true,
          score: 0,
          grow: 0
        });
      } else {
        const s = this.snakes.get(p.id);
        s.name = p.name;
        s.color = p.color;
      }
    });

    for (const id of Array.from(this.snakes.keys())) {
      if (!keep.has(id)) this.snakes.delete(id);
    }
  }

  startMatch() {
    this.snakes.clear();
    this.syncSnakes();
    this.foods = [];
    for (let i = 0; i < 3; i++) this.spawnFood();
    this.winner = null;
    this.phase = 'countdown';
    this.countdown = 1.8;
  }

  togglePause() {
    if (this.phase === 'playing') this.phase = 'paused';
    else if (this.phase === 'paused') this.phase = 'playing';
  }

  returnToLobby() {
    this.phase = 'lobby';
  }

  handleInput(playerId, input) {
    let s = this.snakes.get(playerId);
    if (!s && playerId === 'tv-local') s = this.snakes.values().next().value;
    if (!s || !s.alive) return;
    const map = { up: { x: 0, y: -1 }, down: { x: 0, y: 1 }, left: { x: -1, y: 0 }, right: { x: 1, y: 0 } };
    const d = map[input.steer];
    if (!d) return;
    if (d.x === -s.dir.x && d.y === -s.dir.y) return; // no 180 reversal
    s.nextDir = d;
  }

  spawnFood() {
    const occupied = new Set();
    for (const s of this.snakes.values()) {
      for (const seg of s.body) occupied.add(`${seg.x},${seg.y}`);
    }
    for (const f of this.foods) occupied.add(`${f.x},${f.y}`);
    for (let tries = 0; tries < 80; tries++) {
      const x = 1 + Math.floor(Math.random() * (COLS - 2));
      const y = 1 + Math.floor(Math.random() * (ROWS - 2));
      if (!occupied.has(`${x},${y}`)) {
        this.foods.push({ x, y });
        return;
      }
    }
  }

  step(dt) {
    this.events = [];
    if (this.phase === 'countdown') {
      this.countdown -= dt;
      if (this.countdown <= 0) this.phase = 'playing';
      return;
    }
    if (this.phase !== 'playing') return;

    const aliveSnakes = Array.from(this.snakes.values()).filter(s => s.alive);
    const occupied = new Set();
    for (const s of aliveSnakes) {
      for (const seg of s.body) occupied.add(`${seg.x},${seg.y}`);
    }

    for (const s of aliveSnakes) {
      s.dir = { ...s.nextDir };
      const head = s.body[0];
      const nx = (head.x + s.dir.x + COLS) % COLS;
      const ny = (head.y + s.dir.y + ROWS) % ROWS;
      const key = `${nx},${ny}`;

      if (occupied.has(key)) {
        s.alive = false;
        this.events.push({ type: 'crash', playerId: s.id, name: s.name });
        continue;
      }

      s.body.unshift({ x: nx, y: ny });
      occupied.add(key);

      const foodIdx = this.foods.findIndex(f => f.x === nx && f.y === ny);
      if (foodIdx >= 0) {
        this.foods.splice(foodIdx, 1);
        s.score += 1;
        s.grow += 2;
        this.spawnFood();
        this.events.push({ type: 'eat', playerId: s.id, x: nx, y: ny, color: s.color });
        if (s.score >= this.settings.targetScore) {
          this.finish(s.name);
          return;
        }
      }

      if (s.grow > 0) s.grow -= 1;
      else s.body.pop();
    }

    const remaining = Array.from(this.snakes.values()).filter(s => s.alive);
    const total = this.snakes.size;
    if ((total === 1 && remaining.length === 0) || (total > 1 && remaining.length <= 1)) {
      const top = remaining[0] || Array.from(this.snakes.values()).sort((a, b) => b.score - a.score)[0];
      this.finish(top ? top.name : 'Draw');
    }
  }

  finish(winnerName) {
    this.phase = 'gameover';
    this.winner = winnerName;
    this.events.push({ type: 'win', winner: winnerName });
    this.room.onMatchFinished({ winners: [winnerName] });
  }

  getSnapshot() {
    return {
      game: 'snake',
      cols: COLS,
      rows: ROWS,
      phase: this.phase,
      countdown: Math.max(0, Number(this.countdown.toFixed(1))),
      settings: this.settings,
      winner: this.winner,
      foods: this.foods,
      snakes: Array.from(this.snakes.values()).map(s => ({
        id: s.id,
        name: s.name,
        color: s.color,
        body: s.body,
        alive: s.alive,
        score: s.score
      })),
      events: this.events
    };
  }
}
