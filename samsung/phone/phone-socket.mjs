// Phone side: replaces the WebSocket used by public/phone.js with a WebRTC link to the TV.
import { Peer } from 'peerjs';
import countries from '../../public/data/world-countries.json';

const params = new URLSearchParams(location.search);
const tvId = params.get('tv') || localStorage.getItem('tvgames_tv');
if (params.get('tv')) localStorage.setItem('tvgames_tv', tvId);

let current = null;
document.addEventListener('visibilitychange', () => { if (!document.hidden) current?.check(); });

class TvSocket {
  constructor() {
    current = this;
    this.readyState = 0;
    this.lastSeen = Date.now();
    setTimeout(() => this.start(), 0);
  }
  start() {
    if (!tvId) {
      document.getElementById('conn-label').textContent = 'Scan the QR code on the TV';
      return;
    }
    document.getElementById('conn-label').textContent = 'Connecting…';
    this.peer = new Peer();
    this.peer.on('error', () => this.close());
    this.peer.on('open', () => {
      this.conn = this.peer.connect(tvId, { serialization: 'raw', reliable: true });
      this.conn.on('open', () => { this.readyState = 1; this.lastSeen = Date.now(); this.openFast(); this.onopen?.(); });
      this.conn.on('data', data => { this.lastSeen = Date.now(); this.onmessage?.({ data }); });
      this.conn.on('close', () => this.close());
      this.conn.on('error', () => this.close());
    });
    this.timer = setInterval(() => {
      if (Date.now() - this.lastSeen > 5000) this.close();
      else if (this.readyState === 1) this.send(JSON.stringify({ type: 'ping' }));
    }, 1500);
  }
  // A second channel that never waits for lost messages, so that steering has no hiccups.
  openFast() {
    try {
      const fast = this.conn.peerConnection.createDataChannel('fast', { negotiated: true, id: 100, ordered: false, maxRetransmits: 0 });
      fast.onmessage = () => { this.fast = fast; }; // the TV answered, so it knows this channel
      fast.onclose = () => { this.fast = null; };
      let tries = 0;
      const hello = setInterval(() => {
        if (this.fast || this.readyState === 3 || ++tries > 20) clearInterval(hello);
        else if (fast.readyState === 'open') fast.send('hello');
      }, 200);
    } catch {}
  }
  sendFast(data) {
    if (this.readyState !== 1 || this.fast?.readyState !== 'open') return false;
    try { this.fast.send(data); return true; } catch { return false; }
  }
  // Back from a locked screen or another app: find out quickly whether the TV is still there.
  check() {
    if (this.readyState !== 1) return;
    const asked = Date.now();
    this.send(JSON.stringify({ type: 'ping' }));
    setTimeout(() => { if (this.lastSeen < asked) this.close(); }, 1200);
  }
  send(data) { if (this.readyState === 1) this.conn.send(data); }
  close() {
    if (this.readyState === 3) return;
    this.readyState = 3;
    clearInterval(this.timer);
    this.peer?.destroy();
    this.onclose?.();
  }
}
window.WebSocket = new Proxy(window.WebSocket, {
  // PeerJS still needs real WebSockets for its introduction service.
  construct: (Real, args) => (new URL(args[0], location.href).host === location.host ? new TvSocket() : new Real(...args))
});

const realFetch = window.fetch.bind(window);
window.fetch = async (input, init) => {
  const path = new URL(input, location.href).pathname;
  if (path.startsWith('/api/')) return { ok: false, json: async () => ({}) };
  if (path.endsWith('/world-countries.json')) return { ok: true, json: async () => countries };
  return realFetch(input, init);
};

// Share a link that includes this TV, instead of the server addresses.
document.getElementById('btn-ctrl-share').addEventListener('click', async e => {
  e.stopImmediatePropagation();
  const room = document.getElementById('ctrl-room-badge').textContent;
  const url = `${location.origin}${location.pathname}?tv=${tvId}&room=${room}`;
  try { if (navigator.share) await navigator.share({ title: 'Games', url }); else await navigator.clipboard.writeText(url); } catch {}
}, true);
