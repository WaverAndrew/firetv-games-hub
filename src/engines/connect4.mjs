// Authoritative Connect 4 Board Engine (1-2 players, Smart AI fallback)

const COLS = 7;
const ROWS = 6;

export class Connect4Engine {
  constructor(room) {
    this.room = room;
    this.tickRate = 10;
    this.maxPlayers = 2;
    this.settings = { aiLevel: 'classic' };
    this.phase = 'lobby'; // lobby | playing | gameover
    this.board = this.emptyBoard();
    this.turn = 1; // 1 (Primary #FF4D1A) or 2 (White #FFFFFF)
    this.players = [null, null]; // slot 0 = P1 (1), slot 1 = P2 or AI (2)
    this.scores = { 1: 0, 2: 0 };
    this.winCells = [];
    this.lastMove = null;
    this.winner = null;
    this.aiDelay = 0;
    this.events = [];
    this.syncPlayers();
  }

  emptyBoard() {
    return Array.from({ length: ROWS }, () => Array(COLS).fill(0));
  }

  updateSettings(patch = {}) {
    if (['chill', 'classic', 'pro'].includes(patch.aiLevel)) this.settings.aiLevel = patch.aiLevel;
  }

  syncPlayers() {
    const humans = this.room.getActivePlayers().slice(0, 2);
    if (humans[0]) {
      humans[0].slot = 0;
      humans[0].side = 'left';
      humans[0].color = '#FF4D1A';
      this.players[0] = { id: humans[0].id, name: humans[0].name, color: '#FF4D1A', isAi: false, disc: 1 };
    } else {
      this.players[0] = { id: 'tv-local', name: 'TV', color: '#FF4D1A', isAi: false, disc: 1 };
    }
    if (humans[1]) {
      humans[1].slot = 1;
      humans[1].side = 'right';
      humans[1].color = '#FFFFFF';
      this.players[1] = { id: humans[1].id, name: humans[1].name, color: '#FFFFFF', isAi: false, disc: 2 };
    } else {
      this.players[1] = { id: 'ai', name: 'AI', color: '#FFFFFF', isAi: true, disc: 2 };
    }
  }

  startMatch() {
    this.syncPlayers();
    this.board = this.emptyBoard();
    this.winCells = [];
    this.lastMove = null;
    this.winner = null;
    this.turn = 1;
    this.aiDelay = 0;
    this.phase = 'playing';
  }

  togglePause() {}

  returnToLobby() {
    this.phase = 'lobby';
  }

  dropInCol(col, disc) {
    if (col < 0 || col >= COLS) return null;
    for (let r = ROWS - 1; r >= 0; r--) {
      if (this.board[r][col] === 0) {
        this.board[r][col] = disc;
        return { r, c: col };
      }
    }
    return null;
  }

  findWin(disc) {
    const dirs = [[0, 1], [1, 0], [1, 1], [1, -1]];
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        if (this.board[r][c] !== disc) continue;
        for (const [dr, dc] of dirs) {
          const cells = [[r, c]];
          for (let k = 1; k < 4; k++) {
            const nr = r + dr * k, nc = c + dc * k;
            if (nr >= 0 && nr < ROWS && nc >= 0 && nc < COLS && this.board[nr][nc] === disc) {
              cells.push([nr, nc]);
            }
          }
          if (cells.length === 4) return cells;
        }
      }
    }
    return null;
  }

  handleInput(playerId, input) {
    if (this.phase !== 'playing') return;
    const col = Number(input.col);
    if (!Number.isInteger(col) || col < 0 || col >= COLS) return;

    const active = this.players[this.turn - 1];
    if (!active || active.isAi) return;
    if (playerId !== active.id && !(playerId === 'tv-local' && this.turn === 1)) return;

    this.playMove(col);
  }

  playMove(col) {
    const disc = this.turn;
    const placed = this.dropInCol(col, disc);
    if (!placed) return;
    this.lastMove = { ...placed, disc };
    this.events.push({ type: 'drop', ...placed, disc });

    const win = this.findWin(disc);
    if (win) {
      this.winCells = win;
      this.scores[disc] += 1;
      this.phase = 'gameover';
      this.winner = this.players[disc - 1].name;
      this.events.push({ type: 'win', winner: this.winner });
      this.room.onMatchFinished({ winners: [this.winner] });
      this.room.broadcastRoomState();
      return;
    }

    const full = this.board[0].every(v => v !== 0);
    if (full) {
      this.phase = 'gameover';
      this.winner = 'Draw';
      this.room.broadcastRoomState();
      return;
    }

    this.turn = disc === 1 ? 2 : 1;
    if (this.players[this.turn - 1]?.isAi) {
      this.aiDelay = 0.55;
    }
    this.room.broadcastRoomState();
  }

  chooseAiCol() {
    const valid = [];
    for (let c = 0; c < COLS; c++) if (this.board[0][c] === 0) valid.push(c);
    if (!valid.length) return -1;

    // 1. Win immediately if possible
    for (const c of valid) {
      const p = this.dropInCol(c, 2);
      const win = this.findWin(2);
      this.board[p.r][p.c] = 0;
      if (win) return c;
    }
    // 2. Block player's immediate win
    for (const c of valid) {
      const p = this.dropInCol(c, 1);
      const win = this.findWin(1);
      this.board[p.r][p.c] = 0;
      if (win) return c;
    }
    // 3. Prefer center columns
    valid.sort((a, b) => Math.abs(a - 3) - Math.abs(b - 3) + (Math.random() - 0.5) * 1.4);
    return valid[0];
  }

  step(dt) {
    this.events = [];
    if (this.phase === 'playing' && this.players[this.turn - 1]?.isAi) {
      this.aiDelay -= dt;
      if (this.aiDelay <= 0) {
        const col = this.chooseAiCol();
        if (col >= 0) this.playMove(col);
      }
    }
  }

  getSnapshot() {
    return {
      game: 'connect4',
      phase: this.phase,
      board: this.board,
      turn: this.turn,
      turnPlayerId: this.players[this.turn - 1]?.id || null,
      players: this.players,
      scores: this.scores,
      lastMove: this.lastMove,
      winCells: this.winCells,
      winner: this.winner,
      settings: this.settings,
      events: this.events
    };
  }
}
