// TV side of the phone connection. Phones reach the TV over WebRTC; the public
// PeerJS service only introduces the two devices, game traffic goes between them.
import { Peer } from 'peerjs';
import { lang } from '../games/games-i18n.mjs';

const ID_KEY = 'tvgames_tv_id';
const ALLOWED = new Set(['phone:launch_game', 'phone:join', 'phone:leave', 'input', 'room:action', 'ping']);
const SILENCE_MS = 12_000;
const LIVE_INPUT = ['steer', 'brake', 'y', 'dir'];

// A long random id acts as the secret: only phones that saw the QR code can connect.
let tvId = localStorage.getItem(ID_KEY);
if (!tvId) {
  tvId = 'tvgames-' + Array.from(crypto.getRandomValues(new Uint8Array(12)), b => b.toString(16).padStart(2, '0')).join('');
  localStorage.setItem(ID_KEY, tvId);
}

export const phoneUrl = room => `${PHONE_URL}?lang=${lang}&tv=${tvId}${room ? `&room=${room}` : ''}`;

function attachPhone(conn, rooms) {
  const handlers = {};
  let lastSeen = Date.now();
  let lastFrameAt = 0;
  let lastPhase = null;
  let frameMs = 30;
  let lastLive = 0;
  const client = {
    readyState: 1,
    on: (type, fn) => { handlers[type] = fn; },
    send: data => {
      // Phones get about 30 frames a second, or 4 when they show no picture. Phase changes are never skipped.
      if (data.startsWith('{"type":"game:frame"')) {
        const phase = /"phase":"(\w+)"/.exec(data)?.[1];
        const now = performance.now();
        if (phase === lastPhase && (now - lastFrameAt < frameMs || conn.dataChannel?.bufferedAmount > 12_000)) return;
        lastPhase = phase;
        lastFrameAt = now;
      }
      conn.send(data);
    }
  };
  let timer = null;
  const close = () => {
    if (client.readyState === 3) return;
    client.readyState = 3;
    clearInterval(timer);
    handlers.close?.();
    conn.close();
  };
  timer = setInterval(() => { if (Date.now() - lastSeen > SILENCE_MS) close(); }, 3000);
  conn.on('data', raw => {
    lastSeen = Date.now();
    let msg;
    try { msg = JSON.parse(raw); } catch { return; }
    if (msg?.type === 'hello') msg = { type: 'hello', role: 'phone' };
    else if (msg?.type === 'frames') { frameMs = Math.max(30, Math.min(1000, Number(msg.every) || 30)); return; }
    else if (!ALLOWED.has(msg?.type)) return;
    if (typeof msg.n === 'number') return live(msg);
    handlers.message?.(JSON.stringify(msg));
  });
  // Steering and paddle positions are numbered: an old one never replaces a newer one.
  function live(msg) {
    if (!(msg.n > lastLive)) return;
    lastLive = msg.n;
    const input = { type: 'input' };
    for (const key of LIVE_INPUT) if (key in msg) input[key] = msg[key];
    handlers.message?.(JSON.stringify(input));
  }
  try {
    const fast = conn.peerConnection.createDataChannel('fast', { negotiated: true, id: 100, ordered: false, maxRetransmits: 0 });
    fast.onmessage = e => {
      lastSeen = Date.now();
      if (e.data === 'hello') { fast.send('hello'); return; }
      let msg;
      try { msg = JSON.parse(e.data); } catch { return; }
      if (msg?.type === 'input' && typeof msg.n === 'number') live(msg);
    };
  } catch {}
  conn.on('close', close);
  conn.on('error', close);
  rooms.handleConnection(client);
}

export function startPhoneLink(rooms, onStatus) {
  onStatus(false);
  let peer = null;
  const open = () => {
    peer = new Peer(tvId);
    let retried = false;
    const retry = () => {
      if (retried) return;
      retried = true;
      onStatus(false);
      setTimeout(() => {
        // Keep phones that are already connected when only the introduction service dropped.
        if (peer.disconnected && !peer.destroyed) { retried = false; peer.reconnect(); }
        else { peer.destroy(); open(); }
      }, 4000);
    };
    peer.on('open', () => { retried = false; onStatus(true); });
    peer.on('connection', conn => conn.on('open', () => attachPhone(conn, rooms)));
    peer.on('disconnected', retry);
    peer.on('error', err => { if (!['peer-unavailable', 'webrtc'].includes(err.type)) retry(); });
  };
  open();
}
