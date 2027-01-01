// Authoritative Flash Duel Reflex Engine (1-4 players)

const COLORS = ['#38f2b8', '#ff4d94', '#60a5fa', '#fbbf24'];

export class ReactionEngine {
  constructor(room) {
    this.room = room;
    this.tickRate = 30;
    this.settings = { winScore: 5 };
    this.phase = 'lobby'; // lobby | waiting | go | roundEnd | gameover
    this.players = new Map();
    this.round = 0;
    this.timer = 0;
    this.goAt = 0;
    this.roundWinner = null;
    this.roundResults = [];
    this.winner = null;
    this.events = [];
    this.syncPlayers();
  }

  updateSettings(patch = {}) {
    if ([3, 5, 7].includes(Number(patch.winScore))) this.settings.winScore = Number(patch.winScore);
  }

  syncPlayers() {
    const humans = this.room.getActivePlayers().slice(0, 4);
    const list = humans.length ? humans : [{ id: 'tv-local', name: 'TV Remote', color: COLORS[0] }];
    const keep = new Set();
    list.forEach((p, idx) => {
      keep.add(p.id);
      p.slot = idx;
      p.color = p.color || COLORS[idx];
      if (!this.players.has(p.id)) {
        this.players.set(p.id, {
          id: p.id,
          name: p.name,
          color: p.color,
          score: 0,
          lastMs: null,
          falseStart: false
        });
      } else {
        const entry = this.players.get(p.id);
        entry.name = p.name;
        entry.color = p.color;
      }
    });
    for (const id of Array.from(this.players.keys())) {
      if (!keep.has(id)) this.players.delete(id);
    }
  }

  startMatch() {
    this.players.clear();
    this.syncPlayers();
    this.round = 0;
    this.winner = null;
    this.startRound();
  }

  startRound() {
    this.round += 1;
    this.phase = 'waiting';
    this.timer = 1.6 + Math.random() * 3.1;
    this.goAt = 0;
    this.roundWinner = null;
    this.roundResults = [];
    for (const p of this.players.values()) {
      p.lastMs = null;
      p.falseStart = false;
    }
  }

  togglePause() {
    // No mid-flash pause
  }

  returnToLobby() {
    this.phase = 'lobby';
  }

  handleInput(playerId, input) {
    if (!input.tap) return;
    let p = this.players.get(playerId);
    if (!p && playerId === 'tv-local') p = this.players.values().next().value;
    if (!p) return;

    if (this.phase === 'waiting') {
      if (!p.falseStart) {
        p.falseStart = true;
        p.score = Math.max(0, p.score - 1);
        this.events.push({ type: 'falseStart', playerId: p.id, name: p.name });
      }
      return;
    }

    if (this.phase === 'go' && !p.falseStart && p.lastMs === null) {
      const ms = Math.max(1, Math.round(Date.now() - this.goAt));
      p.lastMs = ms;
      this.roundResults.push({ id: p.id, name: p.name, color: p.color, ms });
      this.events.push({ type: 'tap', playerId: p.id, ms });
      if (!this.roundWinner) {
        this.roundWinner = { id: p.id, name: p.name, color: p.color, ms };
        p.score += 1;
        this.phase = 'roundEnd';
        this.timer = 2.4;
        if (p.score >= this.settings.winScore) {
          this.phase = 'gameover';
          this.winner = p.name;
          this.events.push({ type: 'win', winner: p.name, ms });
          this.room.onMatchFinished({ winners: [p.name], bestMs: ms });
        }
      }
    }
  }

  step(dt) {
    this.events = [];
    if (this.phase === 'waiting') {
      this.timer -= dt;
      if (this.timer <= 0) {
        this.phase = 'go';
        this.goAt = Date.now();
        this.events.push({ type: 'flash' });
      }
    } else if (this.phase === 'roundEnd') {
      this.timer -= dt;
      if (this.timer <= 0) {
        this.startRound();
      }
    }
  }

  getSnapshot() {
    return {
      game: 'reaction',
      phase: this.phase,
      round: this.round,
      settings: this.settings,
      roundWinner: this.roundWinner,
      winner: this.winner,
      players: Array.from(this.players.values()),
      events: this.events
    };
  }
}
