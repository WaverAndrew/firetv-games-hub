// Runs the game rooms inside the TV page, replacing the Node server.
// Must be imported before public/tv.js: it swaps window.WebSocket and window.fetch.
import { RoomManager } from '../../src/rooms.mjs';
import pong from '../../catalog/pong/manifest.json';
import kart from '../../catalog/kart/manifest.json';
import connect4 from '../../catalog/connect4/manifest.json';
import wordle from '../../catalog/wordle/manifest.json';
import globle from '../../catalog/globle/manifest.json';
import impostor from '../../catalog/impostor/manifest.json';
import countries from '../../public/data/world-countries.json';
import QRCode from 'qrcode';
import { startPhoneLink, phoneUrl } from '../phone/phone-link.mjs';

const GAMES = [pong, kart, connect4, wordle, globle, impostor].map(g => ({ ...g, installed: true }));
// These need text entry or secret information, so the TV remote alone is not enough.
const PHONE_PLAYERS = { wordle: 1, globle: 1, impostor: impostor.minPlayers };

const catalog = {
  list: () => GAMES,
  isInstalled: id => GAMES.some(g => g.id === id),
  recordMatch: async () => {}
};
const rooms = new RoomManager({ catalog });

let liveGame = null; // 'pong' | 'kart' while a match is running
let socket = null;

class LocalSocket {
  constructor() {
    this.readyState = 0;
    const handlers = {};
    this.peer = {
      readyState: 1,
      on: (type, fn) => { handlers[type] = fn; },
      send: data => setTimeout(() => {
        const msg = JSON.parse(data);
        if (msg.type === 'room:state') this.gameId = msg.room.gameId;
        if (msg.snapshot) {
          const live = ['playing', 'countdown'].includes(msg.snapshot.phase);
          liveGame = live && ['pong', 'kart'].includes(this.gameId) ? this.gameId : null;
        }
        this.onmessage?.({ data });
      }, 0)
    };
    this.handlers = handlers;
    socket = this;
    rooms.handleConnection(this.peer);
    setTimeout(() => { this.readyState = 1; this.onopen?.(); }, 0);
  }
  send(data) {
    const msg = JSON.parse(data);
    if (msg.type === 'tv:leave_game') liveGame = null;
    if (msg.type === 'room:action' && msg.action === 'start') {
      const need = PHONE_PLAYERS[this.peer._room?.gameId] || 0;
      if (this.peer._room?.getActivePlayers().length < need) {
        this.onmessage?.({ data: JSON.stringify({ type: 'error', message: `Scan the QR code: ${need} phone${need > 1 ? 's' : ''} needed` }) });
        return;
      }
    }
    this.handlers.message?.(data);
  }
  close() {}
}
const RealWebSocket = window.WebSocket;
window.WebSocket = new Proxy(RealWebSocket, {
  // tv.js connects to its own host; PeerJS uses wss:// to its introduction service.
  construct: (Real, args) => (String(args[0]).startsWith('wss://') ? new Real(...args) : new LocalSocket())
});

window.fetch = async input => {
  const url = new URL(input, 'http://tv.local');
  let body = null;
  let text = '';
  if (url.pathname === '/api/catalog') body = { games: GAMES };
  else if (url.pathname.endsWith('/world-countries.json')) body = countries;
  else if (url.pathname === '/api/qr') {
    const room = new URL(url.searchParams.get('text'), 'http://tv.local').searchParams.get('room');
    text = await QRCode.toString(phoneUrl(room), { type: 'svg', margin: 1, errorCorrectionLevel: 'M', color: { dark: '#0A0A0C', light: '#FFFFFF' } });
  }
  return { ok: Boolean(body || text), json: async () => body, text: async () => text };
};

startPhoneLink(rooms, online => document.body.classList.toggle('no-phones', !online));

const exitApp = () => { location.href = 'index.html'; }; // back to the home menu
window.TvBridge = { exitApp };

// Samsung's Back key has no standard key name. Arrow keys are tracked as held
// during Pong and Kart so movement is smooth and stops on release.
const TIZEN_BACK = 10009;
const ARROWS = { 38: 'UP', 40: 'DOWN', 37: 'LEFT', 39: 'RIGHT' };
let held = null;
let heldTimer = null;

function release() {
  if (held === null) return;
  clearInterval(heldTimer);
  held = null;
  if (liveGame) socket.send(JSON.stringify({ type: 'input', ...(liveGame === 'pong' ? { dir: 0 } : { steer: 0 }) }));
}

window.addEventListener('keydown', e => {
  if (e.keyCode === TIZEN_BACK) {
    e.preventDefault();
    e.stopImmediatePropagation();
    release();
    window.onTvKey('BACK');
    return;
  }
  const dir = ARROWS[e.keyCode];
  if (!dir || !liveGame) return;
  e.preventDefault();
  e.stopImmediatePropagation();
  if (held === e.keyCode) return;
  release();
  held = e.keyCode;
  window.onTvKey(dir);
  heldTimer = setInterval(() => (liveGame ? window.onTvKey(dir) : release()), 100);
}, true);
window.addEventListener('keyup', e => { if (e.keyCode === held) release(); }, true);
window.addEventListener('blur', release);
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) return;
  release();
  if (liveGame) window.onTvKey('BACK'); // pauses the match
});
