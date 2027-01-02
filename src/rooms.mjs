import { randomBytes } from 'node:crypto';
import { PongEngine } from './engines/pong.mjs';
import { WordleEngine } from './engines/wordle.mjs';
import { KartEngine } from './engines/kart.mjs';
import { Connect4Engine } from './engines/connect4.mjs';
import { ImpostorEngine } from './engines/impostor.mjs';
import { GlobleEngine } from './engines/globle.mjs';

const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const PLAYER_COLORS = ['#FF4D1A', '#FFFFFF', '#D4D4D8', '#A1A1AA', '#FFFFFF', '#FF4D1A', '#D4D4D8', '#FFFFFF'];

function makeCode(existing) {
  for (let tries = 0; tries < 50; tries++) {
    const buf = randomBytes(4);
    let code = '';
    for (let i = 0; i < 4; i++) code += CODE_CHARS[buf[i] % CODE_CHARS.length];
    if (!existing.has(code)) return code;
  }
  return 'GAME';
}

function createEngine(gameId, room) {
  if (gameId === 'pong') return new PongEngine(room);
  if (gameId === 'wordle') return new WordleEngine(room);
  if (gameId === 'kart') return new KartEngine(room);
  if (gameId === 'connect4') return new Connect4Engine(room);
  if (gameId === 'impostor') return new ImpostorEngine(room);
  if (gameId === 'globle') return new GlobleEngine(room);
  return null;
}

class GameRoom {
  constructor({ code, gameId, manager }) {
    this.code = code;
    this.gameId = gameId;
    this.manager = manager;
    this.createdAt = Date.now();
    this.lastActivity = Date.now();
    this.tvClients = new Set();
    this.players = new Map();
    this.engine = createEngine(gameId, this);
    this.timer = null;
    this.lastTick = performance.now();
    this.startLoop();
  }

  getMaxPlayers() {
    return this.engine?.maxPlayers || 4;
  }

  getActivePlayers() {
    return Array.from(this.players.values()).filter(p => p.connected || p.away);
  }

  getPlayerSummary() {
    return this.getActivePlayers().map((p, idx) => ({
      id: p.id,
      name: p.name,
      color: p.color,
      side: p.side || null,
      slot: typeof p.slot === 'number' ? p.slot : idx
    }));
  }

  addTv(ws) {
    this.tvClients.add(ws);
    this.lastActivity = Date.now();
    this.sendRoomState(ws, null);
  }

  removeTv(ws) {
    this.tvClients.delete(ws);
  }

  sendToPlayer(playerId, payload) {
    const p = this.players.get(playerId);
    if (p?.connected && p.ws?.readyState === 1) {
      p.ws.send(JSON.stringify(payload));
    }
  }

  broadcastError(message) {
    const msg = JSON.stringify({ type: 'error', message });
    for (const ws of this.tvClients) if (ws.readyState === 1) ws.send(msg);
    for (const p of this.players.values()) if (p.connected && p.ws?.readyState === 1) p.ws.send(msg);
  }

  joinPlayer({ playerId, name, ws }) {
    this.lastActivity = Date.now();
    const maxP = this.getMaxPlayers();
    const cleanName = String(name || '').trim().slice(0, 16) || `P${this.getActivePlayers().length + 1}`;
    let player = this.players.get(playerId);

    if (!player && this.getActivePlayers().length >= maxP) {
      return { error: `Room full (${maxP} max)` };
    }

    if (player) {
      player.name = cleanName;
      player.ws = ws;
      player.connected = true;
      player.away = false;
      player.lastSeen = Date.now();
    } else {
      const color = PLAYER_COLORS[this.getActivePlayers().length % PLAYER_COLORS.length];
      player = {
        id: playerId,
        name: cleanName,
        color,
        side: null,
        slot: this.getActivePlayers().length,
        ws,
        connected: true,
        lastSeen: Date.now()
      };
      this.players.set(playerId, player);
    }

    this.syncEnginePlayers();
    this.broadcastRoomState();
    this.manager.broadcastHubState();
    return { player };
  }

  // The phone dropped out (Wi-Fi, a call, a locked screen). Its seat, score and kart are kept for a
  // while so that the player can carry on.
  dropPlayer(playerId, ws) {
    const p = this.players.get(playerId);
    if (!p || p.ws !== ws) return; // already back on a newer connection
    this.engine?.handleInput?.(playerId, { steer: 0, brake: false, dir: 0 });
    p.connected = false;
    p.away = true;
    p.ws = null;
    const since = p.lastSeen = Date.now();
    setTimeout(() => {
      if (this.players.get(playerId) === p && p.away && p.lastSeen === since) this.leavePlayer(playerId);
    }, 20_000).unref?.();
    this.syncEnginePlayers();
    this.broadcastRoomState();
  }

  leavePlayer(playerId) {
    const p = this.players.get(playerId);
    if (!p) return;
    p.connected = false;
    p.away = false;
    p.ws = null;
    p.lastSeen = Date.now();
    setTimeout(() => {
      const cur = this.players.get(playerId);
      if (cur && !cur.connected && Date.now() - cur.lastSeen >= 4500) {
        this.players.delete(playerId);
        this.syncEnginePlayers();
        this.broadcastRoomState();
        this.manager.broadcastHubState();
      }
    }, 5000);
    this.syncEnginePlayers();
    this.broadcastRoomState();
    this.manager.broadcastHubState();
  }

  syncEnginePlayers() {
    if (this.engine?.syncPaddlesFromPlayers) this.engine.syncPaddlesFromPlayers();
    else if (this.engine?.syncPlayers) this.engine.syncPlayers();
  }

  handleInput(playerId, input) {
    this.lastActivity = Date.now();
    if (this.engine?.handleInput) {
      this.engine.handleInput(playerId, input);
    }
  }

  handleAction(action, payload = {}) {
    this.lastActivity = Date.now();
    if (!this.engine) return;
    if (action === 'start' || action === 'rematch') {
      this.engine.startMatch();
    } else if (action === 'pause') {
      this.engine.togglePause();
    } else if (action === 'lobby') {
      this.engine.returnToLobby();
    } else if (action === 'settings') {
      this.engine.updateSettings(payload);
      this.syncEnginePlayers();
    }
    this.broadcastRoomState();
  }

  onMatchFinished(summary) {
    this.manager.catalog.recordMatch(this.gameId, {
      roomCode: this.code,
      players: this.getActivePlayers().map(p => p.name),
      ...summary
    }).catch(() => {});
  }

  startLoop() {
    const tick = () => {
      if (!this.engine) return;
      const now = performance.now();
      const intervalMs = Math.max(16, Math.round(1000 / (this.engine.tickRate || 60)));
      // The limit absorbs hiccups. It must stay above the normal tick, or the clock of a slow game runs slow.
      const dt = Math.min(Math.max(0.05, intervalMs * 2 / 1000), Math.max(0.001, (now - this.lastTick) / 1000));
      this.lastTick = now;

      const activePhase = ['countdown', 'playing', 'roundEnd', 'clues', 'voting'].includes(this.engine.phase);
      if (activePhase) {
        this.engine.step(dt);
        this.broadcastFrame();
      }

      this.timer = setTimeout(tick, intervalMs);
    };
    this.timer = setTimeout(tick, 16);
  }

  stop() {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
  }

  getRoomMeta() {
    return {
      code: this.code,
      gameId: this.gameId,
      maxPlayers: this.getMaxPlayers(),
      phase: this.engine?.phase || 'lobby',
      players: this.getPlayerSummary(),
      tvConnected: this.tvClients.size > 0,
      settings: this.engine?.settings || {}
    };
  }

  hasPrivateState() {
    return this.gameId === 'wordle' || this.gameId === 'impostor' || this.gameId === 'globle';
  }

  sendRoomState(ws, viewerPlayerId = null) {
    if (!ws || ws.readyState !== 1) return;
    ws.send(JSON.stringify({
      type: 'room:state',
      room: this.getRoomMeta(),
      snapshot: this.engine ? this.engine.getSnapshot(viewerPlayerId) : null
    }));
  }

  broadcastRoomState() {
    const meta = this.getRoomMeta();
    const tvMsg = JSON.stringify({
      type: 'room:state',
      room: meta,
      snapshot: this.engine ? this.engine.getSnapshot(null) : null
    });
    for (const ws of this.tvClients) {
      if (ws.readyState === 1) ws.send(tvMsg);
    }
    const priv = this.hasPrivateState();
    for (const p of this.players.values()) {
      if (p.connected && p.ws?.readyState === 1) {
        p.ws.send(priv ? JSON.stringify({
          type: 'room:state',
          room: meta,
          snapshot: this.engine.getSnapshot(p.id)
        }) : tvMsg);
      }
    }
  }

  broadcastFrame() {
    const tvMsg = JSON.stringify({
      type: 'game:frame',
      roomCode: this.code,
      snapshot: this.engine.getSnapshot(null)
    });
    for (const ws of this.tvClients) {
      if (ws.readyState === 1) ws.send(tvMsg);
    }
    const priv = this.hasPrivateState();
    for (const p of this.players.values()) {
      if (p.connected && p.ws?.readyState === 1) {
        p.ws.send(priv ? JSON.stringify({
          type: 'game:frame',
          roomCode: this.code,
          snapshot: this.engine.getSnapshot(p.id)
        }) : tvMsg);
      }
    }
  }
}

export class RoomManager {
  constructor({ catalog }) {
    this.catalog = catalog;
    this.rooms = new Map();
    this.tvHubClients = new Set();
    this.phoneClients = new Set();
    this.activeTvRoomCode = null;
    this.cleanupTimer = setInterval(() => this.cleanupIdle(), 30_000);
    this.cleanupTimer.unref?.();
  }

  cleanupIdle() {
    const now = Date.now();
    for (const [code, room] of this.rooms.entries()) {
      const empty = room.tvClients.size === 0 && room.getActivePlayers().length === 0;
      if (empty && now - room.lastActivity > 5 * 60_000) {
        room.stop();
        this.rooms.delete(code);
        if (this.activeTvRoomCode === code) this.activeTvRoomCode = null;
      }
    }
  }

  listRooms() {
    return Array.from(this.rooms.values())
      .filter(r => r.tvClients.size > 0 || r.getActivePlayers().length > 0)
      .map(r => r.getRoomMeta());
  }

  getActiveTvRoom() {
    if (this.activeTvRoomCode && this.rooms.has(this.activeTvRoomCode)) {
      return this.rooms.get(this.activeTvRoomCode);
    }
    for (const r of this.rooms.values()) {
      if (r.tvClients.size > 0) return r;
    }
    return null;
  }

  openGameForTv(gameId, tvWs) {
    if (!this.catalog.isInstalled(gameId)) {
      return { error: 'Game is not installed' };
    }
    if (tvWs._room && tvWs._room.gameId !== gameId) {
      tvWs._room.removeTv(tvWs);
      tvWs._room = null;
    }
    let room = null;
    for (const r of this.rooms.values()) {
      if (r.gameId === gameId && (r.tvClients.size > 0 || (r.getActivePlayers().length > 0 && r.engine?.phase === 'lobby'))) {
        room = r;
        break;
      }
    }
    if (!room) {
      const code = makeCode(this.rooms);
      room = new GameRoom({ code, gameId, manager: this });
      this.rooms.set(code, room);
    }
    this.activeTvRoomCode = room.code;
    tvWs._room = room;
    room.addTv(tvWs);
    this.broadcastHubState();
    return { room };
  }

  launchGameOnTvFromPhone(gameId) {
    if (!this.catalog.isInstalled(gameId)) return { error: 'Game is not installed' };
    let room = null;
    for (const r of this.rooms.values()) {
      if (r.gameId === gameId && r.tvClients.size > 0) {
        room = r;
        break;
      }
    }
    if (!room) {
      const code = makeCode(this.rooms);
      room = new GameRoom({ code, gameId, manager: this });
      this.rooms.set(code, room);
    }
    this.activeTvRoomCode = room.code;
    for (const tvWs of this.tvHubClients) {
      if (tvWs._room && tvWs._room !== room) tvWs._room.removeTv(tvWs);
      tvWs._room = room;
      room.addTv(tvWs);
      if (tvWs.readyState === 1) {
        tvWs.send(JSON.stringify({ type: 'tv:open_room', gameId, roomCode: room.code }));
      }
    }
    this.broadcastHubState();
    return { room };
  }

  broadcastHubState() {
    const payload = JSON.stringify({
      type: 'hub:state',
      games: this.catalog.list(),
      rooms: this.listRooms(),
      activeTvRoomCode: this.activeTvRoomCode,
      tvOnline: this.tvHubClients.size > 0
    });
    for (const ws of this.tvHubClients) if (ws.readyState === 1) ws.send(payload);
    for (const ws of this.phoneClients) if (ws.readyState === 1) ws.send(payload);
  }

  handleConnection(ws) {
    ws._role = null;
    ws._room = null;
    ws._playerId = null;

    ws.on('message', raw => {
      let msg;
      try { msg = JSON.parse(String(raw)); } catch { return; }
      const type = msg?.type;

      if (type === 'hello') {
        ws._role = msg.role === 'tv' ? 'tv' : 'phone';
        if (ws._role === 'tv') this.tvHubClients.add(ws);
        else this.phoneClients.add(ws);
        ws.send(JSON.stringify({
          type: 'hub:state',
          games: this.catalog.list(),
          rooms: this.listRooms(),
          activeTvRoomCode: this.activeTvRoomCode,
          tvOnline: this.tvHubClients.size > 0
        }));
        if (ws._role === 'tv') this.broadcastHubState();
        return;
      }

      if (type === 'tv:open_game') {
        const res = this.openGameForTv(msg.gameId, ws);
        if (res.error) ws.send(JSON.stringify({ type: 'error', message: res.error }));
        return;
      }

      if (type === 'tv:leave_game') {
        if (ws._room) {
          const leftCode = ws._room.code;
          ws._room.removeTv(ws);
          ws._room = null;
          if (this.activeTvRoomCode === leftCode) this.activeTvRoomCode = null;
          this.broadcastHubState();
        }
        return;
      }

      if (type === 'phone:launch_game') {
        const res = this.launchGameOnTvFromPhone(msg.gameId);
        if (res.error) { ws.send(JSON.stringify({ type: 'error', message: res.error })); return; }
        const room = res.room;
        if (msg.autoJoin) {
          const pid = String(msg.playerId || randomBytes(6).toString('hex'));
          ws._playerId = pid;
          if (ws._room && ws._room !== room) ws._room.leavePlayer(pid);
          ws._room = room;
          const joined = room.joinPlayer({ playerId: pid, name: msg.name, ws });
          if (joined.error) ws.send(JSON.stringify({ type: 'error', message: joined.error }));
          else ws.send(JSON.stringify({
            type: 'phone:joined',
            playerId: pid,
            player: { id: joined.player.id, name: joined.player.name, color: joined.player.color, side: joined.player.side, slot: joined.player.slot },
            room: room.getRoomMeta(),
            snapshot: room.engine.getSnapshot(pid)
          }));
        }
        return;
      }

      if (type === 'phone:join') {
        const code = String(msg.roomCode || '').trim().toUpperCase();
        let room = code ? this.rooms.get(code) : this.getActiveTvRoom();
        if (!room && msg.gameId && this.catalog.isInstalled(msg.gameId)) {
          room = this.launchGameOnTvFromPhone(msg.gameId).room || null;
        }
        if (!room) {
          ws.send(JSON.stringify({ type: 'error', message: code ? `Room ${code} not found` : 'No active TV room' }));
          return;
        }
        const pid = String(msg.playerId || randomBytes(6).toString('hex'));
        if (ws._room && ws._room !== room && ws._playerId) ws._room.leavePlayer(ws._playerId);
        ws._playerId = pid;
        ws._room = room;
        const joined = room.joinPlayer({ playerId: pid, name: msg.name, ws });
        if (joined.error) { ws.send(JSON.stringify({ type: 'error', message: joined.error })); return; }
        ws.send(JSON.stringify({
          type: 'phone:joined',
          playerId: pid,
          player: { id: joined.player.id, name: joined.player.name, color: joined.player.color, side: joined.player.side, slot: joined.player.slot },
          room: room.getRoomMeta(),
          snapshot: room.engine.getSnapshot(pid)
        }));
        return;
      }

      if (type === 'phone:leave') {
        if (ws._room && ws._playerId) {
          ws._room.leavePlayer(ws._playerId);
          ws._room = null;
        }
        return;
      }

      if (type === 'input') {
        if (!ws._room) return;
        const pid = ws._role === 'tv' ? 'tv-local' : ws._playerId;
        if (pid) ws._room.handleInput(pid, msg);
        return;
      }

      if (type === 'room:action') {
        if (!ws._room) return;
        ws._room.handleAction(msg.action, msg.payload || {});
        return;
      }

      if (type === 'ping') {
        ws.send(JSON.stringify({ type: 'pong', t: msg.t || Date.now() }));
      }
    });

    ws.on('close', () => {
      if (ws._role === 'tv') {
        this.tvHubClients.delete(ws);
        if (ws._room) {
          const code = ws._room.code;
          ws._room.removeTv(ws);
          if (ws._room.tvClients.size === 0 && this.activeTvRoomCode === code) this.activeTvRoomCode = null;
        }
        this.broadcastHubState();
      } else {
        this.phoneClients.delete(ws);
        if (ws._room && ws._playerId) ws._room.dropPlayer(ws._playerId, ws);
      }
    });

    ws.on('error', () => {});
  }
}
