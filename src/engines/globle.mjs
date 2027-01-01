// Authoritative Multiplayer Globle + Worldle Engine (1-6 players)
// Supports both "globe" (3D heat-map Globle) and "shape" (Worldle country silhouette) modes.

import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const COUNTRIES_RAW = JSON.parse(
  readFileSync(path.resolve(__dirname, '../../public/data/world-countries.json'), 'utf8')
);

// Build fast lookup by normalized name, id, and aliases
function norm(s) {
  return String(s || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

const COUNTRIES = COUNTRIES_RAW.map(c => ({
  id: c.id,
  name: c.name,
  lat: c.lat,
  lon: c.lon,
  aliases: c.aliases || []
}));

const COUNTRY_BY_KEY = new Map();
for (const c of COUNTRIES) {
  COUNTRY_BY_KEY.set(norm(c.name), c);
  COUNTRY_BY_KEY.set(norm(c.id), c);
  for (const a of c.aliases) COUNTRY_BY_KEY.set(norm(a), c);
}

// Curated well-known mystery pool (still accepts ALL 173 countries as valid guesses!)
const POPULAR_MYSTERY = COUNTRIES.filter(c => [
  'Italy','France','Spain','Portugal','Germany','United Kingdom','Ireland','Norway','Sweden','Finland',
  'Iceland','Greece','Switzerland','Austria','Poland','Netherlands','Belgium','Croatia','Czechia','Turkey',
  'Ukraine','Russia','Egypt','Morocco','South Africa','Kenya','Nigeria','Ethiopia','Tanzania','Madagascar',
  'United States','Canada','Mexico','Brazil','Argentina','Chile','Peru','Colombia','Cuba','Jamaica',
  'Japan','South Korea','China','India','Thailand','Vietnam','Indonesia','Philippines','Malaysia','Australia',
  'New Zealand','Saudi Arabia','United Arab Emirates','Israel','Iran','Pakistan','Nepal','Mongolia','Kazakhstan',
  'Denmark','Hungary','Romania','Bulgaria','Serbia','Portugal','Algeria','Tunisia','Ghana','Senegal',
  'Ecuador','Bolivia','Uruguay','Venezuela','Panama','Costa Rica','Sri Lanka','Cambodia','Myanmar','Taiwan'
].includes(c.name));

const ARROWS = ['↑', '↗', '→', '↘', '↓', '↙', '←', '↖'];

function haversineKm(lat1, lon1, lat2, lon2) {
  const R = 6371;
  const toRad = d => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return Math.round(R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)));
}

function compassArrow(lat1, lon1, lat2, lon2) {
  const toRad = d => (d * Math.PI) / 180;
  const p1 = toRad(lat1), p2 = toRad(lat2);
  const dL = toRad(lon2 - lon1);
  const y = Math.sin(dL) * Math.cos(p2);
  const x = Math.cos(p1) * Math.sin(p2) - Math.sin(p1) * Math.cos(p2) * Math.cos(dL);
  const brng = ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
  return ARROWS[Math.round(brng / 45) % 8];
}

function calcHeat(distKm) {
  if (distKm <= 0) return 1;
  // Nonlinear perceptual heat: <1200km is blazing hot, >10000km is cool
  return Math.max(0.06, Math.min(0.95, Math.exp(-distKm / 3600)));
}

function calcProximity(distKm) {
  if (distKm <= 0) return 100;
  return Math.max(0, Math.min(99, Math.round(100 * (1 - distKm / 18000))));
}

export class GlobleEngine {
  constructor(room) {
    this.room = room;
    this.tickRate = 4;
    this.maxPlayers = 6;
    this.settings = { mode: 'globe', rounds: 3, timeLimit: 120 };
    this.phase = 'lobby'; // lobby | playing | roundEnd | gameover
    this.round = 0;
    this.secret = null;
    this.usedIds = new Set();
    this.timeLeft = 120;
    this.players = new Map();
    this.guessedMap = new Map(); // countryId -> { id, name, lat, lon, distKm, arrow, proximity, heat, exact, byName }
    this.lastGuess = null;
    this.focusLat = 20;
    this.focusLon = 10;
    this.roundWinner = null;
    this.winner = null;
    this.events = [];
    this.syncPlayers();
  }

  updateSettings(patch = {}) {
    if (['globe', 'shape'].includes(patch.mode)) this.settings.mode = patch.mode;
    if ([1, 3, 5].includes(Number(patch.rounds))) this.settings.rounds = Number(patch.rounds);
    if ([90, 120, 180].includes(Number(patch.timeLimit))) this.settings.timeLimit = Number(patch.timeLimit);
  }

  syncPlayers() {
    const humans = this.room.getActivePlayers().slice(0, this.maxPlayers);
    const keep = new Set();
    humans.forEach((p, idx) => {
      keep.add(p.id);
      p.slot = idx;
      p.color = idx === 0 ? '#FF4D1A' : '#FFFFFF';
      if (!this.players.has(p.id)) {
        this.players.set(p.id, {
          id: p.id,
          name: p.name,
          score: 0,
          bestDistKm: null,
          guesses: [],
          solved: false
        });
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
    this.round = 0;
    this.usedIds.clear();
    this.winner = null;
    for (const p of this.players.values()) p.score = 0;
    this.startRound();
  }

  startRound() {
    this.round += 1;
    const pool = (POPULAR_MYSTERY.length ? POPULAR_MYSTERY : COUNTRIES).filter(c => !this.usedIds.has(c.id));
    const pickFrom = pool.length ? pool : COUNTRIES;
    this.secret = pickFrom[Math.floor(Math.random() * pickFrom.length)];
    this.usedIds.add(this.secret.id);

    this.timeLeft = this.settings.timeLimit;
    this.phase = 'playing';
    this.guessedMap.clear();
    this.lastGuess = null;
    this.roundWinner = null;
    this.focusLat = 22;
    this.focusLon = 12;
    for (const p of this.players.values()) {
      p.guesses = [];
      p.bestDistKm = null;
      p.solved = false;
    }
    this.events.push({ type: 'roundStart', round: this.round });
  }

  togglePause() {
    if (this.phase === 'roundEnd') {
      if (this.round >= this.settings.rounds) this.finishMatch();
      else this.startRound();
    }
  }

  returnToLobby() {
    this.phase = 'lobby';
  }

  handleInput(playerId, input) {
    if (this.phase !== 'playing') return;

    // Allow manual globe rotation from TV remote or phone
    if (typeof input.spinLon === 'number' || typeof input.spinLat === 'number') {
      this.focusLon = ((this.focusLon + (input.spinLon || 0) + 540) % 360) - 180;
      this.focusLat = Math.max(-75, Math.min(75, this.focusLat + (input.spinLat || 0)));
      this.room.broadcastRoomState();
      return;
    }

    const p = this.players.get(playerId);
    if (!p || p.solved) return;

    const raw = norm(input.country || input.guess || '');
    const match = COUNTRY_BY_KEY.get(raw);
    if (!match) {
      this.room.sendToPlayer(playerId, { type: 'error', message: 'Country not found' });
      return;
    }

    if (p.guesses.some(g => g.id === match.id)) {
      this.room.sendToPlayer(playerId, { type: 'error', message: `Already guessed ${match.name}` });
      return;
    }

    const exact = match.id === this.secret.id;
    const distKm = exact ? 0 : haversineKm(match.lat, match.lon, this.secret.lat, this.secret.lon);
    const arrow = exact ? '★' : compassArrow(match.lat, match.lon, this.secret.lat, this.secret.lon);
    const proximity = calcProximity(distKm);
    const heat = calcHeat(distKm);

    const entry = {
      id: match.id,
      name: match.name,
      lat: match.lat,
      lon: match.lon,
      distKm,
      arrow,
      proximity,
      heat,
      exact,
      byName: p.name
    };

    p.guesses.push(entry);
    if (p.bestDistKm === null || distKm < p.bestDistKm) p.bestDistKm = distKm;
    this.guessedMap.set(match.id, entry);
    this.lastGuess = entry;
    this.focusLat = match.lat;
    this.focusLon = match.lon;

    if (exact) {
      p.solved = true;
      this.roundWinner = p.name;
      const bonus = Math.max(2, 10 - Math.min(7, p.guesses.length - 1));
      p.score += bonus;
      this.events.push({ type: 'solved', playerId: p.id, name: p.name, country: this.secret.name });
      this.endRound();
      return;
    }

    this.events.push({ type: 'guess', playerId: p.id, name: p.name, country: match.name, distKm, heat });
    this.room.broadcastRoomState();
  }

  endRound() {
    if (this.secret) {
      this.focusLat = this.secret.lat;
      this.focusLon = this.secret.lon;
      this.guessedMap.set(this.secret.id, {
        id: this.secret.id,
        name: this.secret.name,
        lat: this.secret.lat,
        lon: this.secret.lon,
        distKm: 0,
        arrow: '★',
        proximity: 100,
        heat: 1,
        exact: true,
        byName: this.roundWinner || 'Answer'
      });
    }
    if (this.round >= this.settings.rounds) {
      this.finishMatch();
    } else {
      this.phase = 'roundEnd';
      this.timeLeft = 6;
      this.room.broadcastRoomState();
    }
  }

  finishMatch() {
    this.phase = 'gameover';
    const sorted = Array.from(this.players.values()).sort((a, b) => b.score - a.score);
    this.winner = sorted[0]?.name || 'Complete';
    this.events.push({ type: 'win', winner: this.winner });
    this.room.onMatchFinished({ winners: [this.winner], country: this.secret?.name || '' });
    this.room.broadcastRoomState();
  }

  step(dt) {
    this.events = [];
    if (this.phase === 'playing') {
      this.timeLeft = Math.max(0, this.timeLeft - dt);
      if (this.timeLeft <= 0) this.endRound();
    } else if (this.phase === 'roundEnd') {
      this.timeLeft = Math.max(0, this.timeLeft - dt);
      if (this.timeLeft <= 0) {
        this.startRound();
        this.room.broadcastRoomState();
      }
    }
  }

  getSnapshot(viewerPlayerId = null) {
    const reveal = this.phase === 'roundEnd' || this.phase === 'gameover';
    const me = viewerPlayerId ? this.players.get(viewerPlayerId) : null;
    return {
      game: 'globle',
      phase: this.phase,
      mode: this.settings.mode,
      round: this.round,
      totalRounds: this.settings.rounds,
      timeLeft: Math.ceil(this.timeLeft),
      settings: this.settings,
      // In "shape" (Worldle) mode, pass the country ID so client draws its silhouette without leaking the name!
      shapeId: this.settings.mode === 'shape' && this.secret ? this.secret.id : null,
      secretName: reveal && this.secret ? this.secret.name : null,
      secretId: reveal && this.secret ? this.secret.id : null,
      roundWinner: this.roundWinner,
      winner: this.winner,
      focusLat: this.focusLat,
      focusLon: this.focusLon,
      lastGuess: this.lastGuess,
      guessed: Array.from(this.guessedMap.values()),
      myGuesses: me ? [...me.guesses].sort((a, b) => a.distKm - b.distKm) : undefined,
      players: Array.from(this.players.values()).map(p => ({
        id: p.id,
        name: p.name,
        score: p.score,
        guessCount: p.guesses.length,
        bestDistKm: p.bestDistKm,
        solved: p.solved
      })),
      events: this.events
    };
  }
}
