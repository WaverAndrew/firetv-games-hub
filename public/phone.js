import { PongRenderer, KartRenderer, Connect4Renderer, GlobleRenderer, loadWorldCountries } from './renderers.js';

const $ = id => document.getElementById(id);
const basePrefix = location.pathname.startsWith('/games') ? '/games' : '';
const api = p => `${basePrefix}${p}`;

let ws = null;
let serverInfo = null;
let games = [];
let roomsList = [];
let activeTvRoomCode = null;
let phoneTab = 'installed';

let myPlayerId = localStorage.getItem('tvgames_pid') || (crypto.randomUUID ? crypto.randomUUID().slice(0, 12) : String(Math.random()).slice(2, 14));
localStorage.setItem('tvgames_pid', myPlayerId);
let myPlayer = null;
let currentRoom = null;
let currentSnapshot = null;
let mirrorEnabled = localStorage.getItem('tvgames_mirror') !== '0';
let renderer = null;
let lastFrame = performance.now();

// What the player is doing right now: steering, braking or moving the paddle. Only the latest state
// matters, so it can use the quick channel, where a lost message is replaced by the next one.
let control = {};
let controlSeq = 0;
let controlSentAt = 0;
let controlChangedAt = 0;
let controlTimer = null;
const CONTROL_MS = 16;
function setControl(next) {
  control = next;
  controlChangedAt = performance.now();
  sendControl(); // at once, also when only a repeat was waiting
}
function sendControl() {
  clearTimeout(controlTimer);
  controlTimer = null;
  const now = performance.now();
  const wait = CONTROL_MS - (now - controlSentAt);
  if (wait > 1) { controlTimer = setTimeout(sendControl, wait); return; }
  if (!currentRoom || ws?.readyState !== 1) return;
  controlSentAt = now;
  const text = JSON.stringify({ type: 'input', ...control, n: ++controlSeq });
  if (!ws.sendFast?.(text)) { ws.send(text); return; }
  // Repeated, because messages on the quick channel can get lost.
  if (control.steer || control.dir || control.brake || now - controlChangedAt < 500) controlTimer = setTimeout(sendControl, 50);
}
function setSteer(steer) { if (steer !== control.steer) setControl({ steer, brake: Boolean(control.brake) }); }

// Without touches, as when steering by tilting, the phone would switch its screen off.
let wakeLock = null;
async function keepAwake(on) {
  try {
    if (!on) { await wakeLock?.release(); wakeLock = null; }
    else if (!document.hidden && (!wakeLock || wakeLock.released)) wakeLock = await navigator.wakeLock?.request('screen');
  } catch {}
}
document.addEventListener('visibilitychange', () => {
  if (!currentRoom) return;
  if (document.hidden) setControl(currentRoom.gameId === 'kart' ? { steer: 0, brake: false } : { dir: 0 });
  else keepAwake(true);
});
function tellFrameRate() {
  if (ws?.readyState === 1) ws.send(JSON.stringify({ type: 'frames', every: mirrorShown() ? 30 : 250 }));
}
const mirrorShown = () => mirrorEnabled && $('mirror-wrap').offsetParent !== null;

// Wordle draft & Impostor peek state
let wordleDraft = '';
let impostorPeek = false;

// Gyroscope Tilt Control (works on LAN HTTPS :8450 & Tailscale HTTPS :8449!)
let tiltEnabled = false;
let tiltZero = null;
let tiltBound = false;
let tiltHold = null; // how the phone is held: 0, 90, 180 or 270 degrees
let tiltSeen = false;
let wheelAwaySince = 0;
const WHEEL_LOCK = { Soft: 62, Normal: 50, Quick: 38 }; // degrees for full steering
let wheelFeel = localStorage.getItem('tvgames_wheel') in WHEEL_LOCK ? localStorage.getItem('tvgames_wheel') : 'Normal';
const wantsTilt = () => !tiltEnabled && window.isSecureContext && typeof DeviceOrientationEvent !== 'undefined'
  && localStorage.getItem('tvgames_tilt') === '1' && ['pong', 'kart'].includes(currentRoom?.gameId);

const PLAY_SVG = '<path d="M8 5.6v12.8c0 1.1 1.2 1.78 2.14 1.22l10.3-6.4a1.42 1.42 0 0 0 0-2.44L10.14 4.38A1.42 1.42 0 0 0 8 5.6Z"/>';
const PAUSE_SVG = '<rect x="6.5" y="5" width="4" height="14" rx="2"/><rect x="13.5" y="5" width="4" height="14" rx="2"/>';
const GLYPHS = { pong: '▕●▏', kart: '⚑', wordle: 'W', globle: '◎', connect4: '●', impostor: '?' };
let countryCatalog = [];
loadWorldCountries(basePrefix).then(list => { countryCatalog = list; });

function toast(msg) {
  const el = $('toast');
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(toast._t);
  toast._t = setTimeout(() => el.classList.remove('show'), 2600);
}

function getPlayerName() {
  const v = $('player-name').value.trim();
  if (v) localStorage.setItem('tvgames_name', v);
  return v || 'Player';
}

function renderHome() {
  $('p-tab-installed').classList.toggle('active', phoneTab === 'installed');
  $('p-tab-store').classList.toggle('active', phoneTab === 'store');

  const liveRoom = roomsList.find(r => r.code === activeTvRoomCode) || roomsList.find(r => r.tvConnected) || roomsList[0] || null;
  if (liveRoom) {
    const g = games.find(x => x.id === liveRoom.gameId);
    $('live-room-pill').hidden = false;
    $('live-room-name').textContent = g?.name || liveRoom.gameId;
    $('live-room-code').textContent = liveRoom.code;
    $('live-room-players').textContent = `${liveRoom.players.length}/${liveRoom.maxPlayers || 4}`;
    $('live-room-pill').dataset.code = liveRoom.code;
  } else {
    $('live-room-pill').hidden = true;
  }

  const list = phoneTab === 'installed' ? games.filter(g => g.installed) : games;
  const stage = $('phone-stage');
  stage.replaceChildren();

  for (const g of list) {
    const row = document.createElement('div');
    row.className = 'game-pill-row';
    row.innerHTML = `
      <div class="game-glyph ${g.installed ? 'primary' : ''}">${GLYPHS[g.id] || '●'}</div>
      <div class="game-row-info">
        <strong>${g.name}</strong>
        <span class="mini-chip">${g.players}</span>
      </div>
      ${phoneTab === 'store'
        ? (g.installed
          ? `<button class="pill-btn" data-op="uninstall" data-id="${g.id}">Remove</button>`
          : `<button class="pill-btn primary" data-op="install" data-id="${g.id}">Install</button>`)
        : `<button class="pill-btn primary" data-op="play" data-id="${g.id}">Play</button>`
      }
    `;
    stage.appendChild(row);
  }

  stage.querySelectorAll('button[data-op]').forEach(btn => {
    btn.onclick = () => {
      if (btn.dataset.op === 'play') launchAndJoin(btn.dataset.id);
      else toggleInstall(btn.dataset.id, btn.dataset.op);
    };
  });
}

async function toggleInstall(gameId, op) {
  try {
    const r = await fetch(api(`/api/games/${encodeURIComponent(gameId)}/${op}`), { method: 'POST' });
    const d = await r.json();
    if (!r.ok) throw new Error(d.error || 'Failed');
    games = d.games || games;
    toast(op === 'install' ? `${d.game.name} installed` : `${d.game.name} removed`);
    renderHome();
  } catch (e) { toast(e.message); }
}

function playAction() {
  const code = $('room-code-input').value.trim().toUpperCase();
  if (code.length === 4) { joinRoom(code); return; }
  const liveRoom = roomsList.find(r => r.code === activeTvRoomCode) || roomsList.find(r => r.tvConnected) || roomsList[0];
  if (liveRoom) { joinRoom(liveRoom.code); return; }
  const firstInstalled = games.find(g => g.installed);
  if (firstInstalled) launchAndJoin(firstInstalled.id);
}

function joinRoom(roomCode) {
  if (!ws || ws.readyState !== 1) { toast('Reconnecting'); return; }
  ws.send(JSON.stringify({ type: 'phone:join', roomCode: String(roomCode || '').trim().toUpperCase(), playerId: myPlayerId, name: getPlayerName() }));
}

function launchAndJoin(gameId) {
  if (!ws || ws.readyState !== 1) { toast('Reconnecting'); return; }
  ws.send(JSON.stringify({ type: 'phone:launch_game', gameId, autoJoin: true, playerId: myPlayerId, name: getPlayerName() }));
}

function leaveController() {
  stopTilt();
  keepAwake(false);
  if (ws && ws.readyState === 1) ws.send(JSON.stringify({ type: 'phone:leave' }));
  currentRoom = null;
  currentSnapshot = null;
  myPlayer = null;
  renderer = null;
  wordleDraft = '';
  impostorPeek = false;
  $('controller-view').hidden = true;
  $('home-view').hidden = false;
  renderHome();
}

function ensureMirrorRenderer(gameId) {
  const canvas = $('mirror-canvas');
  if (gameId === 'pong' && !(renderer instanceof PongRenderer)) renderer = new PongRenderer(canvas, { isMini: true });
  else if (gameId === 'kart' && !(renderer instanceof KartRenderer)) renderer = new KartRenderer(canvas, { isMini: true });
  else if (gameId === 'connect4' && !(renderer instanceof Connect4Renderer)) renderer = new Connect4Renderer(canvas);
  else if (gameId === 'globle' && !(renderer instanceof GlobleRenderer)) renderer = new GlobleRenderer(canvas, { isMini: true, basePrefix });
  else if (!['pong', 'kart', 'connect4', 'globle'].includes(gameId)) renderer = null;
}

function renderControllerState() {
  if (!currentRoom || !currentSnapshot) return;
  $('home-view').hidden = true;
  $('controller-view').hidden = false;

  const gid = currentRoom.gameId;
  const latestMe = (currentRoom.players || []).find(p => p.id === myPlayerId);
  if (latestMe) myPlayer = latestMe;

  const isPrimary = (myPlayer?.slot ?? 0) === 0;
  $('ctrl-player-dot').style.background = isPrimary ? '#FF4D1A' : '#FFFFFF';
  $('ctrl-player-name').textContent = myPlayer?.name || getPlayerName();
  $('ctrl-side-badge').textContent = gid === 'pong' ? (myPlayer?.side === 'right' ? 'R' : 'L') : `P${(myPlayer?.slot ?? 0) + 1}`;
  $('ctrl-room-badge').textContent = currentRoom.code;

  // Score pill per game
  if (gid === 'pong') {
    $('ctrl-score').textContent = `${currentSnapshot.scores?.left ?? 0} — ${currentSnapshot.scores?.right ?? 0}`;
    $('pong-thumb').classList.toggle('white-paddle', myPlayer?.side === 'right');
  } else if (gid === 'kart') {
    const k = (currentSnapshot.karts || []).find(x => x.id === myPlayerId);
    $('ctrl-score').textContent = k ? `#${k.rank} · L${k.lap}/${currentSnapshot.settings?.laps || 3}` : 'Kart';
    const itemBtn = $('btn-kart-item');
    itemBtn.textContent = k?.item ? k.item.toUpperCase() : 'No Item';
    itemBtn.classList.toggle('ready', Boolean(k?.item));
    $('kart-tilt-bar').hidden = !tiltEnabled;
    $('pad-kart').classList.toggle('tilting', tiltEnabled);
  } else if (gid === 'wordle') {
    $('ctrl-score').textContent = `R${currentSnapshot.round || 1} · ${currentSnapshot.timeLeft || 0}s`;
    renderWordleUi();
  } else if (gid === 'connect4') {
    $('ctrl-score').textContent = `${currentSnapshot.scores?.[1] ?? 0} — ${currentSnapshot.scores?.[2] ?? 0}`;
    renderConnect4Ui();
  } else if (gid === 'impostor') {
    $('ctrl-score').textContent = currentSnapshot.phase === 'voting' ? 'Vote' : `${currentSnapshot.timeLeft || 0}s`;
    renderImpostorUi();
  } else if (gid === 'globle') {
    $('ctrl-score').textContent = `R${currentSnapshot.round || 1} · ${currentSnapshot.timeLeft || 0}s`;
    renderGlobleUi();
  }

  // Mirror canvas visibility
  const supportsMirror = ['pong', 'kart', 'connect4', 'globle'].includes(gid);
  $('mirror-wrap').hidden = !supportsMirror || !mirrorEnabled;
  $('btn-toggle-mirror').classList.toggle('active', supportsMirror && mirrorEnabled);
  $('btn-toggle-tilt').hidden = !['pong', 'kart'].includes(gid);
  $('btn-toggle-tilt').classList.toggle('active', tiltEnabled);
  $('wheel-feel-label').textContent = wheelFeel;

  $('pad-pong').hidden = gid !== 'pong';
  $('pad-kart').hidden = gid !== 'kart';
  $('pad-wordle').hidden = gid !== 'wordle';
  $('pad-connect4').hidden = gid !== 'connect4';
  $('pad-impostor').hidden = gid !== 'impostor';
  $('pad-globle').hidden = gid !== 'globle';

  $('controller-view').dataset.game = gid;
  $('ctrl-primary-icon').innerHTML = ['pong', 'kart'].includes(gid) && ['playing', 'countdown'].includes(currentSnapshot.phase) ? PAUSE_SVG : PLAY_SVG;
  $('btn-ctrl-primary').disabled = !primaryAction();
  layoutController();
}

/* WORDLE UI */
function renderWordleUi() {
  const me = (currentSnapshot?.players || []).find(p => p.id === myPlayerId);
  const guesses = me?.guesses || [];
  const board = $('wordle-board');
  board.replaceChildren();
  for (let r = 0; r < 6; r++) {
    const row = document.createElement('div');
    row.className = 'w-row';
    const g = guesses[r];
    const isDraftRow = !g && r === guesses.length && currentSnapshot.phase === 'playing' && !me?.solved && !me?.failed;
    for (let c = 0; c < 5; c++) {
      const tile = document.createElement('div');
      tile.className = 'w-tile' + (g ? ` ${g.states[c]}` : '');
      tile.textContent = g ? g.word[c] : (isDraftRow ? (wordleDraft[c] || '') : '');
      row.appendChild(tile);
    }
    board.appendChild(row);
  }

  const kb = $('wordle-kb');
  if (!kb.childElementCount) {
    const rows = ['QWERTYUIOP', 'ASDFGHJKL', 'ENTER,Z,X,C,V,B,N,M,DEL'];
    rows.forEach((r, idx) => {
      const div = document.createElement('div');
      div.className = 'kb-row';
      const keys = idx === 2 ? r.split(',') : r.split('');
      for (const k of keys) {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'kb-key' + (k.length > 1 ? ' wide' : '');
        b.dataset.key = k;
        b.textContent = k === 'DEL' ? '⌫' : k === 'ENTER' ? 'OK' : k;
        b.onclick = () => onWordleKey(k);
        div.appendChild(b);
      }
      kb.appendChild(div);
    });
  }
  const states = me?.keyStates || {};
  kb.querySelectorAll('.kb-key').forEach(b => {
    const st = states[b.dataset.key] || '';
    b.classList.remove('exact', 'present', 'miss');
    if (st) b.classList.add(st);
  });
}

function onWordleKey(k) {
  if (currentSnapshot?.phase !== 'playing') return;
  if (k === 'DEL') { wordleDraft = wordleDraft.slice(0, -1); renderWordleUi(); return; }
  if (k === 'ENTER') {
    if (wordleDraft.length < 5) { toast('5 letters'); return; }
    if (ws?.readyState === 1) ws.send(JSON.stringify({ type: 'input', guess: wordleDraft }));
    wordleDraft = '';
    renderWordleUi();
    return;
  }
  if (wordleDraft.length < 5) { wordleDraft += k; renderWordleUi(); }
}

/* CONNECT 4 UI */
function renderConnect4Ui() {
  const myTurn = currentSnapshot?.phase === 'playing' && currentSnapshot.turnPlayerId === myPlayerId;
  const pill = $('c4-turn-pill');
  pill.classList.toggle('mine', myTurn);
  pill.textContent = currentSnapshot.phase === 'lobby' ? 'Tap Play' : currentSnapshot.phase === 'gameover' ? `${currentSnapshot.winner || 'Done'}` : myTurn ? 'Your Turn' : 'Waiting';

  const wrap = $('c4-cols');
  if (!wrap.childElementCount) {
    for (let c = 0; c < 7; c++) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'c4-col-btn';
      b.textContent = String(c + 1);
      b.onclick = () => {
        if (ws?.readyState === 1) ws.send(JSON.stringify({ type: 'input', col: c }));
        if (navigator.vibrate) navigator.vibrate(10);
      };
      wrap.appendChild(b);
    }
  }
  wrap.querySelectorAll('.c4-col-btn').forEach(b => b.classList.toggle('active', myTurn));
}

/* IMPOSTOR UI */
let peekTimer = null;
let votedFor = null;
function setPeek(on) { // hides again by itself, so that nobody reads it over your shoulder
  impostorPeek = on;
  clearTimeout(peekTimer);
  if (on) peekTimer = setTimeout(() => { setPeek(false); if (currentRoom?.gameId === 'impostor') renderImpostorUi(); }, 4000);
}
function renderImpostorUi() {
  const snap = currentSnapshot;
  $('imp-cat').textContent = snap.category || 'Impostor';
  const card = $('imp-role-pill');
  const isImp = snap.myRole === 'impostor';
  card.classList.toggle('impostor', impostorPeek && isImp);
  if (snap.phase === 'lobby') $('imp-secret').textContent = 'Ready';
  else if (snap.phase === 'gameover') $('imp-secret').textContent = snap.secretWord || snap.winner;
  else $('imp-secret').textContent = impostorPeek ? (isImp ? 'IMPOSTOR' : (snap.myWord || '...')) : 'Tap to peek';

  $('imp-clue-wrap').hidden = snap.phase !== 'clues';
  const vWrap = $('imp-vote-wrap');
  vWrap.hidden = snap.phase !== 'voting';
  if (snap.phase === 'voting') {
    vWrap.replaceChildren();
    for (const p of snap.players || []) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'vote-btn' + (votedFor === p.id ? ' voted' : '');
      b.textContent = p.name;
      b.onclick = () => {
        if (ws?.readyState === 1) ws.send(JSON.stringify({ type: 'input', voteFor: p.id }));
        votedFor = p.id;
        vWrap.querySelectorAll('.vote-btn').forEach(x => x.classList.toggle('voted', x === b));
        toast(`Voted ${p.name}`);
      };
      vWrap.appendChild(b);
    }
  }
}

$('imp-role-pill').onclick = () => { setPeek(!impostorPeek); renderImpostorUi(); };
$('btn-imp-clue').onclick = () => {
  const clue = $('imp-clue-input').value.trim();
  if (!clue) return;
  if (ws?.readyState === 1) ws.send(JSON.stringify({ type: 'input', clue }));
  $('imp-clue-input').value = '';
  toast('Clue sent');
};

/* GLOBLE / WORLDLE AUTOCOMPLETE UI */
function renderGlobleUi() {
  const list = currentSnapshot?.myGuesses || [];
  const hist = $('globle-history');
  hist.replaceChildren();
  for (const g of list) {
    const row = document.createElement('div');
    row.className = 'guess-pill' + (g.exact ? ' exact' : '');
    const dotCol = g.exact ? '#FFFFFF' : g.heat >= 0.55 ? '#FF4D1A' : '#FFFFFF';
    const distTxt = g.exact ? '★ 100%' : g.adjacent ? `Adjacent ${g.arrow} · 99%` : `${g.distKm.toLocaleString()} km ${g.arrow} · ${g.proximity}%`;
    row.innerHTML = `<span class="status-dot" style="background:${dotCol}"></span><span>${g.name}</span><span class="guess-dist">${distTxt}</span>`;
    hist.appendChild(row);
  }
}

function submitCountryGuess(name) {
  const clean = String(name || '').trim();
  if (!clean) return;
  if (ws?.readyState === 1) ws.send(JSON.stringify({ type: 'input', country: clean }));
  $('globle-input').value = '';
  $('globle-suggest').replaceChildren();
}

function updateGlobleSuggestions() {
  const q = $('globle-input').value.trim().toLowerCase();
  const wrap = $('globle-suggest');
  wrap.replaceChildren();
  if (q.length < 1 || !countryCatalog.length) return;
  const guessedIds = new Set((currentSnapshot?.myGuesses || []).map(g => g.id));
  const matches = countryCatalog
    .filter(c => !guessedIds.has(c.id))
    .filter(c => c.name.toLowerCase().includes(q) || (c.aliases || []).some(a => a.toLowerCase().includes(q)))
    .sort((a, b) => {
      const aStarts = a.name.toLowerCase().startsWith(q) ? 0 : 1;
      const bStarts = b.name.toLowerCase().startsWith(q) ? 0 : 1;
      return aStarts - bStarts || a.name.localeCompare(b.name);
    })
    .slice(0, 5);
  for (const m of matches) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'suggest-pill';
    b.textContent = m.name;
    b.onclick = () => submitCountryGuess(m.name);
    wrap.appendChild(b);
  }
}

$('globle-input').addEventListener('input', updateGlobleSuggestions);
$('globle-input').addEventListener('keydown', e => {
  if (e.key === 'Enter') {
    e.preventDefault();
    const first = $('globle-suggest').firstElementChild;
    submitCountryGuess(first ? first.textContent : $('globle-input').value);
  }
});
$('btn-globle-send').onclick = () => {
  const first = $('globle-suggest').firstElementChild;
  submitCountryGuess(first ? first.textContent : $('globle-input').value);
};

/* GYROSCOPE TILT STEERING (Works on LAN HTTPS :8450 & Tailscale HTTPS :8449!) */
const DEG = 180 / Math.PI;

// How the browser has turned the page: 0, 90, 180 or 270 degrees. Its angle and its size change one
// after the other, in any order; what is drawn follows the size.
function pageAngle() {
  const angle = ((screen.orientation?.angle ?? window.orientation ?? 0) + 360) % 360;
  const wide = innerWidth > innerHeight;
  if (wide === (angle % 180 !== 0)) return angle;
  return wide ? (tiltHold % 180 ? tiltHold : 90) : 0;
}

// The upward direction as [right, top] of a phone held at this angle.
function upInHold(up, hold) {
  const c = Math.round(Math.cos(hold / DEG));
  const s = Math.round(Math.sin(hold / DEG));
  return [up[0] * c - up[1] * s, up[0] * s + up[1] * c];
}

// A wheel keeps the way it is held through every turn. It changes only when the phone stays level
// in another position: briefly before the race, longer during it.
function latchWheel(up) {
  const best = [0, 90, 270].reduce((a, b) => (upInHold(up, b)[1] > upInHold(up, a)[1] ? b : a));
  const [right, top] = upInHold(up, best);
  const level = top > 0.5 && Math.abs(right) < 0.2;
  if (tiltHold === null) {
    const flat = Math.hypot(up[0], up[1]) < 0.35;
    tiltHold = level || (!flat && pageAngle() === 0) ? best : pageAngle();
  } else {
    const now = performance.now();
    if (!level || best === tiltHold) { wheelAwaySince = 0; return; }
    wheelAwaySince ||= now;
    if (now - wheelAwaySince < (currentSnapshot?.phase === 'playing' ? 1500 : 400)) return;
    tiltHold = best;
  }
  wheelAwaySince = 0;
  layoutController();
  tellFrameRate();
}

// The room that is free with the page upright and with the page sideways. The wheel uses only what both
// have, so that its buttons keep their size when the browser turns the page.
const pageRoom = {};
function layoutController() {
  const css = getComputedStyle(document.documentElement);
  const [top, right, bottom, left] = ['top', 'right', 'bottom', 'left'].map(s => parseFloat(css.getPropertyValue(`--safe-${s}`)) || 0);
  if (innerWidth > innerHeight) pageRoom.wide = { long: innerWidth - 2 * Math.max(left, right), short: innerHeight, edge: bottom };
  else pageRoom.tall = { long: innerHeight - 2 * Math.max(top, bottom), short: innerWidth, edge: 0 };

  const view = $('controller-view');
  const wheel = tiltEnabled && tiltHold !== null && currentRoom?.gameId === 'kart';
  const turn = wheel ? (tiltHold - pageAngle() + 360) % 360 : 0;
  view.classList.toggle('wheel', wheel);
  view.classList.toggle('sideways', wheel ? tiltHold % 180 !== 0 : matchMedia('(orientation: landscape) and (max-height: 520px)').matches);
  for (const t of [90, 180, 270]) view.classList.toggle(`turn-${t}`, turn === t);
  const rooms = Object.values(pageRoom);
  view.style.setProperty('--long', `${Math.min(...rooms.map(r => r.long))}px`);
  view.style.setProperty('--short', `${Math.min(...rooms.map(r => r.short))}px`);
  view.style.setProperty('--edge', `${Math.max(10, ...rooms.map(r => r.edge))}px`);
  const toastHome = wheel ? view : $('app'); // messages turn with the controls
  if ($('toast').parentNode !== toastHome) toastHome.append($('toast'));
}

// Gentle around the centre, full steering at WHEEL_LOCK. Tuned with a simulated driver.
function wheelSteer(turn) {
  const dead = 2;
  const x = Math.max(0, Math.min(1, (Math.abs(turn) - dead) / (WHEEL_LOCK[wheelFeel] - dead)));
  return Math.sign(turn) * x ** 1.3;
}

function onDeviceOrientation(ev) {
  if (!tiltEnabled || !currentRoom || ev.beta === null || ev.gamma === null) return;
  tiltSeen = true;
  // Which way is up, seen from the phone. Unlike the raw angles this has no jumps, however it is held.
  const b = ev.beta / DEG;
  const g = ev.gamma / DEG;
  const up = [-Math.cos(b) * Math.sin(g), Math.sin(b), Math.cos(b) * Math.cos(g)];

  if (currentRoom.gameId === 'kart') {
    latchWheel(up);
    // Like a wheel: level is straight on. The last part keeps it calm when the phone lies almost flat.
    const [right, top] = upInHold(up, tiltHold);
    const steer = wheelSteer(-Math.atan2(right, Math.hypot(top, 0.6 * up[2])) * DEG);
    $('wheel-indicator').style.left = `calc(${50 + steer * 42}% - 22px)`;
    if (Math.abs(steer - (control.steer || 0)) > 0.015 || (!steer && control.steer)) setSteer(Number(steer.toFixed(3)));
    return;
  }
  if (currentRoom.gameId !== 'pong') return;

  let angle = ((screen.orientation?.angle ?? window.orientation ?? 0) + 360) % 360;
  if (angle % 180 === 0) {
    // With the rotation lock on, the page stays upright even when the phone is held sideways.
    // Between the two, as in a sharp turn, it stays as it was.
    if (Math.abs(up[0]) > 0.6 && Math.abs(up[1]) < 0.25) angle = up[0] > 0 ? 90 : 270;
    else if (tiltHold % 180 && !(Math.abs(up[1]) > 0.6 && Math.abs(up[0]) < 0.25)) angle = tiltHold;
  }
  if (angle !== tiltHold) { tiltHold = angle; tiltZero = null; }
  const pitch = Math.atan2(upInHold(up, angle)[1], up[2]) * DEG;
  const range = 15;
  if (tiltZero === null) tiltZero = pitch;
  let delta = ((pitch - tiltZero + 540) % 360) - 180;
  // Past the end the centre follows, so that turning back answers at once.
  if (Math.abs(delta) > range) { tiltZero += delta - Math.sign(delta) * range; delta = Math.sign(delta) * range; }
  const y = Number((0.5 + delta / (range * 2)).toFixed(4));
  if (Math.abs(y - (control.y ?? -1)) > 0.004) {
    const track = $('pong-track');
    const thumb = $('pong-thumb');
    thumb.style.top = `${y * (track.clientHeight - (thumb.offsetHeight || 74))}px`;
    setControl({ y });
  }
}

async function toggleTilt() {
  if (tiltEnabled) {
    stopTilt();
    localStorage.setItem('tvgames_tilt', '0');
    toast('Tilt off');
    renderControllerState();
    return;
  }
  if (!window.isSecureContext) {
    // Offer 1-tap switch to LAN HTTPS (:8450) + CA cert download for pure Wi-Fi Gyro!
    const bar = $('tilt-https-bar');
    const code = currentRoom?.code ? `/play?room=${currentRoom.code}` : '/';
    if (serverInfo?.lanHttpsUrl) {
      $('link-lan-https').href = serverInfo.lanHttpsUrl.replace(/\/$/, '') + code;
    } else if (serverInfo?.tailscaleUrl) {
      $('link-lan-https').href = serverInfo.tailscaleUrl.replace(/\/$/, '') + code;
    }
    bar.hidden = false;
    toast('Open HTTPS to enable Tilt');
    return;
  }
  try {
    if (typeof DeviceOrientationEvent !== 'undefined' && typeof DeviceOrientationEvent.requestPermission === 'function') {
      const res = await DeviceOrientationEvent.requestPermission();
      if (res !== 'granted') { toast('Motion permission denied'); return; }
    }
    localStorage.setItem('tvgames_tilt', '1');
    tiltEnabled = true;
    tiltZero = null;
    tiltHold = null;
    tiltSeen = false;
    clearTimeout(toggleTilt._t); // an earlier check must not judge this start
    toggleTilt._t = setTimeout(() => { if (tiltEnabled && !tiltSeen) { stopTilt(); renderControllerState(); toast('Gyro unavailable'); } }, 1500);
    $('tilt-https-bar').hidden = true;
    if (!tiltBound) {
      window.addEventListener('deviceorientation', onDeviceOrientation);
      tiltBound = true;
    }
    toast(currentRoom?.gameId === 'kart' ? 'Hold the phone like a steering wheel' : 'Tilt steering on');
    renderControllerState();
  } catch {
    toast('Gyro unavailable');
  }
}

function stopTilt() {
  tiltEnabled = false;
  tiltZero = null;
  tiltHold = null;
  layoutController();
  if (currentRoom?.gameId === 'kart') setSteer(0);
}

async function copyShareLink() {
  const code = currentRoom?.code || activeTvRoomCode || '';
  const lan = (serverInfo?.lanPhoneUrl || location.origin + '/').replace(/\/$/, '');
  const vpn = (serverInfo?.tailscaleIpUrl || '').replace(/\/$/, '');
  const q = code ? `/play?room=${code}` : '';
  const text = vpn ? `Wi-Fi: ${lan}${q}\nTailscale: ${vpn}${q}` : `${lan}${q}`;
  try { if (navigator.share) { await navigator.share({ title: 'Games', text, url: `${lan}${q}` }); return; } } catch {}
  try { await navigator.clipboard.writeText(text); toast('Link copied'); } catch { toast(`${lan}${q}`); }
}

/* TOUCH CONTROLS: PONG + KART */
function bindPongTrack() {
  const track = $('pong-track');
  const thumb = $('pong-thumb');
  let activePointer = null;
  const updateFromClientY = clientY => {
    const rect = track.getBoundingClientRect();
    const norm = Math.max(0, Math.min(1, (clientY - rect.top) / rect.height));
    thumb.style.top = `${norm * (rect.height - (thumb.offsetHeight || 74))}px`;
    setControl({ y: Number(norm.toFixed(4)) });
  };
  track.addEventListener('pointerdown', e => { e.preventDefault(); activePointer = e.pointerId; track.setPointerCapture?.(e.pointerId); updateFromClientY(e.clientY); });
  track.addEventListener('pointermove', e => { if (activePointer !== e.pointerId) return; e.preventDefault(); updateFromClientY(e.clientY); });
  const end = e => { if (activePointer === e.pointerId) activePointer = null; };
  track.addEventListener('pointerup', end); track.addEventListener('pointercancel', end);

  const bindHold = (id, on, off) => {
    const btn = $(id);
    let down = false;
    const start = e => { e.preventDefault(); down = true; btn.classList.add('pressed'); on(); };
    const stop = e => { e.preventDefault(); if (!down) return; down = false; btn.classList.remove('pressed'); off(); };
    btn.addEventListener('pointerdown', start); btn.addEventListener('pointerup', stop); btn.addEventListener('pointercancel', stop); btn.addEventListener('pointerleave', stop);
  };
  bindHold('btn-pong-up', () => setControl({ dir: -1 }), () => setControl({ dir: 0 }));
  bindHold('btn-pong-down', () => setControl({ dir: 1 }), () => setControl({ dir: 0 }));
  const brake = on => setControl({ steer: control.steer || 0, brake: on });
  bindHold('btn-kart-brake', () => brake(true), () => brake(false));
}

// The thumb can slide from one arrow to the other, and the newest finger decides.
function bindSteering() {
  const row = $('kart-steer-row');
  const fingers = new Map();
  const update = () => {
    const steer = [...fingers.values()].pop() || 0;
    $('btn-kart-left').classList.toggle('pressed', steer < 0);
    $('btn-kart-right').classList.toggle('pressed', steer > 0);
    setSteer(steer);
  };
  const put = e => {
    const side = e.clientX < innerWidth / 2 ? -1 : 1;
    if (fingers.get(e.pointerId) === side) return;
    fingers.set(e.pointerId, side);
    update();
  };
  row.addEventListener('pointerdown', e => { e.preventDefault(); row.setPointerCapture?.(e.pointerId); put(e); });
  row.addEventListener('pointermove', e => { if (fingers.has(e.pointerId)) put(e); });
  const lift = e => { if (fingers.delete(e.pointerId)) update(); };
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) row.addEventListener(type, lift);
}

// On touch, not on click: iPhones skip the click while another finger is steering.
$('btn-kart-item').onpointerdown = e => {
  e.preventDefault();
  if (ws?.readyState === 1) ws.send(JSON.stringify({ type: 'input', useItem: true }));
  if (navigator.vibrate) navigator.vibrate(15);
};

// Navigation & dock events
$('live-room-pill').onclick = () => joinRoom($('live-room-pill').dataset.code);
$('btn-code-join').onclick = () => {
  const code = $('room-code-input').value.trim().toUpperCase();
  if (code.length < 4) { toast('4-letter code'); return; }
  joinRoom(code);
};
$('p-tab-installed').onclick = () => { phoneTab = 'installed'; renderHome(); };
$('p-tab-store').onclick = () => { phoneTab = 'store'; renderHome(); };
$('p-dock-play').onclick = playAction;
$('btn-leave-room').onclick = leaveController;
$('btn-ctrl-share').onclick = copyShareLink;
$('btn-toggle-tilt').onclick = toggleTilt;
$('controller-view').addEventListener('click', e => {
  if (wantsTilt() && !e.target.closest('#btn-toggle-tilt, #btn-leave-room')) toggleTilt();
}, true);
$('btn-wheel-feel').onclick = () => {
  const feels = Object.keys(WHEEL_LOCK);
  wheelFeel = feels[(feels.indexOf(wheelFeel) + 1) % feels.length];
  localStorage.setItem('tvgames_wheel', wheelFeel);
  renderControllerState();
};
addEventListener('resize', () => { layoutController(); if (currentRoom) tellFrameRate(); });
addEventListener('orientationchange', () => { layoutController(); setTimeout(layoutController, 400); }); // the safe areas can settle late
screen.orientation?.addEventListener?.('change', layoutController);
$('btn-toggle-mirror').onclick = () => {
  mirrorEnabled = !mirrorEnabled;
  localStorage.setItem('tvgames_mirror', mirrorEnabled ? '1' : '0');
  renderControllerState();
  tellFrameRate();
};
$('btn-ctrl-primary').onclick = () => {
  const action = primaryAction();
  if (!action || !ws || ws.readyState !== 1) return;
  ws.send(JSON.stringify({ type: 'room:action', action }));
};

// The round button starts, pauses or goes on to the next round. It never restarts a match in progress.
function primaryAction() {
  const phase = currentSnapshot?.phase;
  if (phase === 'lobby' || phase === 'gameover') return 'start';
  if (phase === 'roundEnd') return 'pause'; // the rooms read this as "next round"
  if (['pong', 'kart'].includes(currentRoom?.gameId) && ['playing', 'paused'].includes(phase)) return 'pause';
  return null;
}

function raf(now) {
  const dt = Math.min(0.05, Math.max(0.004, (now - lastFrame) / 1000));
  lastFrame = now;
  if (currentRoom && renderer && currentSnapshot && mirrorShown()) renderer.draw(currentSnapshot, dt);
  requestAnimationFrame(raf);
}
requestAnimationFrame(raf);

function connect() {
  const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
  ws = new WebSocket(`${proto}//${location.host}${basePrefix}/ws`);

  let wasOpen = false;
  ws.onopen = () => {
    wasOpen = true;
    controlSeq = 0;
    $('conn-dot').classList.add('online');
    $('conn-label').textContent = 'Live';
    ws.send(JSON.stringify({ type: 'hello', role: 'phone' }));

    const urlRoom = new URLSearchParams(location.search).get('room');
    if (currentRoom) joinRoom(currentRoom.code);
    else if (urlRoom && localStorage.getItem('tvgames_name')) {
      $('room-code-input').value = urlRoom.toUpperCase();
      joinRoom(urlRoom);
    } else if (urlRoom) $('room-code-input').value = urlRoom.toUpperCase();
  };

  ws.onmessage = ev => {
    let msg;
    try { msg = JSON.parse(ev.data); } catch { return; }

    if (msg.type === 'hub:state') {
      games = msg.games || [];
      roomsList = msg.rooms || [];
      activeTvRoomCode = msg.activeTvRoomCode || null;
      if (!currentRoom) renderHome();
      return;
    }
    if (msg.type === 'phone:joined' || msg.type === 'room:state') {
      if (msg.playerId) myPlayerId = msg.playerId;
      if (msg.player) myPlayer = msg.player;
      currentRoom = msg.room;
      currentSnapshot = msg.snapshot;
      ensureMirrorRenderer(currentRoom.gameId);
      renderControllerState();
      if (msg.type === 'phone:joined') {
        keepAwake(true);
        tellFrameRate();
        // iPhones ask for permission, which needs a tap; others can switch tilting on again at once.
        if (wantsTilt() && !DeviceOrientationEvent.requestPermission) toggleTilt();
      }
      return;
    }
    if (msg.type === 'game:frame') {
      const prevPhase = currentSnapshot?.phase;
      currentSnapshot = msg.snapshot;
      if (renderer && currentSnapshot?.events?.length) renderer.ingestEvents(currentSnapshot.events, null, myPlayerId);
      if (currentRoom?.gameId === 'pong') $('ctrl-score').textContent = `${currentSnapshot.scores?.left ?? 0} — ${currentSnapshot.scores?.right ?? 0}`;
      else if (currentRoom?.gameId === 'kart') {
        const k = (currentSnapshot.karts || []).find(x => x.id === myPlayerId);
        if (k) {
          $('ctrl-score').textContent = `#${k.rank} · L${k.lap}/${currentSnapshot.settings?.laps || 3}`;
          $('btn-kart-item').textContent = k.item ? k.item.toUpperCase() : 'No Item';
          $('btn-kart-item').classList.toggle('ready', Boolean(k.item));
        }
      } else if (['wordle', 'impostor', 'globle'].includes(currentRoom?.gameId)) {
        $('ctrl-score').textContent = (currentRoom.gameId === 'wordle' || currentRoom.gameId === 'globle') ? `R${currentSnapshot.round || 1} · ${currentSnapshot.timeLeft || 0}s` : `${currentSnapshot.timeLeft || 0}s`;
      }
      if (prevPhase !== currentSnapshot?.phase) {
        setPeek(false);
        if (currentSnapshot.phase !== 'voting') votedFor = null;
        if (currentSnapshot.phase === 'playing') wordleDraft = '';
        renderControllerState();
      }
      return;
    }
    if (msg.type === 'error') toast(msg.message || 'Error');
  };

  ws.onclose = () => {
    $('conn-dot').classList.remove('online');
    $('conn-label').textContent = 'Offline';
    setTimeout(connect, wasOpen ? 250 : 1800);
  };
  ws.onerror = () => ws.close();
}

async function init() {
  $('player-name').value = localStorage.getItem('tvgames_name') || '';
  const urlRoom = new URLSearchParams(location.search).get('room');
  if (urlRoom) $('room-code-input').value = urlRoom.toUpperCase();
  bindPongTrack();
  bindSteering();
  layoutController();
  try {
    const [infoRes, catRes] = await Promise.all([fetch(api('/api/info')), fetch(api('/api/catalog'))]);
    if (infoRes.ok) serverInfo = await infoRes.json();
    if (catRes.ok) {
      const d = await catRes.json();
      games = d.games || [];
      roomsList = d.rooms || [];
      activeTvRoomCode = d.activeTvRoomCode || null;
      renderHome();
    }
  } catch {}
  connect();
}

init();
