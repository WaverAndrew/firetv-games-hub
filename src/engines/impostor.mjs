// Authoritative Impostor Social Word Party Game (3-8 players, playable from 2+ for testing)
// Every phone secretly receives the Word, EXCEPT 1 random player who receives "Impostor" + Category.

const PACKS = [
  { category: 'Food', words: ['Pizza', 'Sushi', 'Taco', 'Gelato', 'Ramen', 'Burger', 'Croissant', 'Espresso'] },
  { category: 'Place', words: ['Airport', 'Library', 'Subway', 'Casino', 'Stadium', 'Museum', 'Beach', 'Hospital'] },
  { category: 'City', words: ['London', 'Tokyo', 'Rome', 'Paris', 'New York', 'Dubai', 'Seoul', 'Rio'] },
  { category: 'Movie', words: ['Titanic', 'Matrix', 'Avatar', 'Batman', 'Frozen', 'Shrek', 'Jaws', 'Alien'] },
  { category: 'Sport', words: ['Tennis', 'Surfing', 'Boxing', 'Chess', 'F1', 'Golf', 'Skiing', 'Archery'] },
  { category: 'Object', words: ['Guitar', 'Compass', 'Telescope', 'Umbrella', 'Camera', 'Drone', 'Anchor', 'Violin'] }
];

export class ImpostorEngine {
  constructor(room) {
    this.room = room;
    this.tickRate = 4;
    this.maxPlayers = 8;
    this.settings = { clueTime: 90 };
    this.phase = 'lobby'; // lobby | clues | voting | gameover
    this.category = '';
    this.secretWord = '';
    this.impostorId = null;
    this.players = new Map();
    this.clues = []; // { playerId, name, text }
    this.votes = new Map(); // voterId -> targetId
    this.timeLeft = 90;
    this.winner = null;
    this.resultDetail = '';
    this.events = [];
    this.syncPlayers();
  }

  updateSettings(patch = {}) {
    if ([60, 90, 120].includes(Number(patch.clueTime))) this.settings.clueTime = Number(patch.clueTime);
  }

  syncPlayers() {
    const humans = this.room.getActivePlayers().slice(0, this.maxPlayers);
    const keep = new Set();
    humans.forEach((p, idx) => {
      keep.add(p.id);
      p.slot = idx;
      p.color = idx === 0 ? '#FF4D1A' : '#FFFFFF';
      if (!this.players.has(p.id)) {
        this.players.set(p.id, { id: p.id, name: p.name, score: 0 });
      } else {
        this.players.get(p.id).name = p.name;
      }
    });
    for (const id of Array.from(this.players.keys())) {
      if (!keep.has(id)) this.players.delete(id);
    }
  }

  startMatch() {
    this.syncPlayers();
    const list = Array.from(this.players.values());
    if (list.length < 2) {
      this.room.broadcastError('Need at least 2 players');
      return;
    }
    const pack = PACKS[Math.floor(Math.random() * PACKS.length)];
    this.category = pack.category;
    this.secretWord = pack.words[Math.floor(Math.random() * pack.words.length)];
    this.impostorId = list[Math.floor(Math.random() * list.length)].id;
    this.clues = [];
    this.votes.clear();
    this.winner = null;
    this.resultDetail = '';
    this.timeLeft = this.settings.clueTime;
    this.phase = 'clues';
  }

  togglePause() {
    if (this.phase === 'clues') {
      this.phase = 'voting';
      this.timeLeft = 45;
    }
  }

  returnToLobby() {
    this.phase = 'lobby';
  }

  handleInput(playerId, input) {
    const p = this.players.get(playerId);
    if (!p) return;

    if (this.phase === 'clues' && typeof input.clue === 'string') {
      const text = input.clue.trim().slice(0, 24);
      if (!text) return;
      const existing = this.clues.find(c => c.playerId === playerId);
      if (existing) existing.text = text;
      else this.clues.push({ playerId, name: p.name, text });
      if (this.clues.length >= this.players.size) {
        this.phase = 'voting';
        this.timeLeft = 45;
      }
      this.room.broadcastRoomState();
      return;
    }

    if (this.phase === 'clues' && input.startVote) {
      this.phase = 'voting';
      this.timeLeft = 45;
      this.room.broadcastRoomState();
      return;
    }

    if (this.phase === 'voting' && input.voteFor) {
      if (!this.players.has(input.voteFor)) return;
      this.votes.set(playerId, input.voteFor);
      if (this.votes.size >= this.players.size) {
        this.tallyVotes();
      } else {
        this.room.broadcastRoomState();
      }
    }
  }

  tallyVotes() {
    const counts = new Map();
    for (const target of this.votes.values()) {
      counts.set(target, (counts.get(target) || 0) + 1);
    }
    let topId = null, topVotes = -1, tie = false;
    for (const [id, cnt] of counts.entries()) {
      if (cnt > topVotes) { topVotes = cnt; topId = id; tie = false; }
      else if (cnt === topVotes) { tie = true; }
    }
    const imp = this.players.get(this.impostorId);
    const caught = !tie && topId === this.impostorId;
    if (caught) {
      this.winner = 'Crew';
      this.resultDetail = `${imp?.name || 'Impostor'} caught · ${this.secretWord}`;
      for (const p of this.players.values()) if (p.id !== this.impostorId) p.score += 1;
    } else {
      this.winner = imp?.name || 'Impostor';
      this.resultDetail = `Impostor escaped · ${this.secretWord}`;
      if (imp) imp.score += 2;
    }
    this.phase = 'gameover';
    this.events.push({ type: 'win', winner: this.winner });
    this.room.onMatchFinished({ winners: [this.winner], word: this.secretWord });
    this.room.broadcastRoomState();
  }

  step(dt) {
    this.events = [];
    if (this.phase === 'clues') {
      this.timeLeft = Math.max(0, this.timeLeft - dt);
      if (this.timeLeft <= 0) {
        this.phase = 'voting';
        this.timeLeft = 45;
        this.room.broadcastRoomState();
      }
    } else if (this.phase === 'voting') {
      this.timeLeft = Math.max(0, this.timeLeft - dt);
      if (this.timeLeft <= 0) this.tallyVotes();
    }
  }

  getSnapshot(viewerPlayerId = null) {
    const reveal = this.phase === 'gameover';
    const isImpostor = viewerPlayerId && viewerPlayerId === this.impostorId;
    return {
      game: 'impostor',
      phase: this.phase,
      category: this.category,
      timeLeft: Math.ceil(this.timeLeft),
      settings: this.settings,
      clues: this.clues,
      voteCount: this.votes.size,
      totalPlayers: this.players.size,
      myRole: viewerPlayerId ? (isImpostor ? 'impostor' : 'crew') : null,
      myWord: viewerPlayerId ? (isImpostor ? null : this.secretWord) : (reveal ? this.secretWord : null),
      myVoted: viewerPlayerId ? this.votes.has(viewerPlayerId) : false,
      impostorName: reveal ? (this.players.get(this.impostorId)?.name || 'Impostor') : null,
      secretWord: reveal ? this.secretWord : null,
      winner: this.winner,
      resultDetail: this.resultDetail,
      players: Array.from(this.players.values()),
      events: this.events
    };
  }
}
