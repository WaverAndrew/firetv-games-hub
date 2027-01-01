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
let lastSentVal = -99;
let lastSendAt = 0;

// Wordle draft & Impostor peek state
let wordleDraft = '';
let impostorPeek = false;

// Gyroscope Tilt Control (works on LAN HTTPS :8450 & Tailscale HTTPS :8449!)
let tiltEnabled = false;
let tiltZero = null;
let tiltBound = false;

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

  $('pad-pong').hidden = gid !== 'pong';
  $('pad-kart').hidden = gid !== 'kart';
  $('pad-wordle').hidden = gid !== 'wordle';
  $('pad-connect4').hidden = gid !== 'connect4';
  $('pad-impostor').hidden = gid !== 'impostor';
  $('pad-globle').hidden = gid !== 'globle';

  const active = ['playing', 'countdown', 'clues', 'voting'].includes(currentSnapshot.phase);
  $('ctrl-primary-icon').innerHTML = active ? PAUSE_SVG : PLAY_SVG;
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
      b.className = 'vote-btn';
      b.textContent = p.name;
      b.onclick = () => {
        if (ws?.readyState === 1) ws.send(JSON.stringify({ type: 'input', voteFor: p.id }));
        toast(`Voted ${p.name}`);
      };
      vWrap.appendChild(b);
    }
  }
}

$('imp-role-pill').onclick = () => { impostorPeek = !impostorPeek; renderImpostorUi(); };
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
function onDeviceOrientation(ev) {
  if (!tiltEnabled || !currentRoom || ws?.readyState !== 1) return;
  const now = performance.now();
  if (now - lastSendAt < 18) return;

  // Detect portrait vs landscape so holding phone like a steering wheel works naturally!
  const ang = (screen.orientation?.angle ?? window.orientation ?? 0);
  let raw = 0;
  if (Math.abs(ang) === 90) {
    // Landscape steering wheel: beta tilts left/right!
    raw = (ev.beta || 0) * (ang === 90 ? 1 : -1);
  } else {
    // Portrait: gamma tilts left/right for Kart; beta tilts up/down for Pong
    raw = currentRoom.gameId === 'pong' ? (ev.beta || 0) : (ev.gamma || 0);
  }

  if (tiltZero === null) tiltZero = raw;
  const delta = raw - tiltZero;

  if (currentRoom.gameId === 'kart') {
    const dead = 4;
    const maxDeg = 28;
    let steer = 0;
    if (Math.abs(delta) > dead) {
      steer = Math.max(-1, Math.min(1, (delta - Math.sign(delta) * dead) / (maxDeg - dead)));
    }
    const gauge = $('wheel-indicator');
    if (gauge) gauge.style.left = `calc(${50 + steer * 42}% - 22px)`;
    if (Math.abs(steer - lastSentVal) > 0.03) {
      lastSentVal = steer;
      lastSendAt = now;
      ws.send(JSON.stringify({ type: 'input', steer: Number(steer.toFixed(3)) }));
    }
  } else if (currentRoom.gameId === 'pong') {
    const norm = Math.max(0, Math.min(1, 0.5 + delta / 36));
    if (Math.abs(norm - lastSentVal) > 0.008) {
      lastSentVal = norm;
      lastSendAt = now;
      ws.send(JSON.stringify({ type: 'input', y: Number(norm.toFixed(4)) }));
    }
  }
}

async function toggleTilt() {
  if (tiltEnabled) {
    stopTilt();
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
    tiltEnabled = true;
    tiltZero = null;
    $('tilt-https-bar').hidden = true;
    if (!tiltBound) {
      window.addEventListener('deviceorientation', onDeviceOrientation);
      tiltBound = true;
    }
    toast('Tilt steering on');
    renderControllerState();
  } catch {
    toast('Gyro unavailable');
  }
}

function stopTilt() {
  tiltEnabled = false;
  tiltZero = null;
  if (ws?.readyState === 1 && currentRoom?.gameId === 'kart') {
    ws.send(JSON.stringify({ type: 'input', steer: 0 }));
  }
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
    const now = performance.now();
    if (Math.abs(norm - lastSentVal) > 0.004 && now - lastSendAt >= 14) {
      lastSentVal = norm; lastSendAt = now;
      if (ws?.readyState === 1) ws.send(JSON.stringify({ type: 'input', y: Number(norm.toFixed(4)) }));
    }
  };
  track.addEventListener('pointerdown', e => { e.preventDefault(); activePointer = e.pointerId; track.setPointerCapture?.(e.pointerId); updateFromClientY(e.clientY); });
  track.addEventListener('pointermove', e => { if (activePointer !== e.pointerId) return; e.preventDefault(); updateFromClientY(e.clientY); });
  const end = e => { if (activePointer === e.pointerId) activePointer = null; };
  track.addEventListener('pointerup', end); track.addEventListener('pointercancel', end);

  const bindHold = (id, payloadOn, payloadOff) => {
    const btn = $(id);
    const start = e => { e.preventDefault(); btn.classList.add('pressed'); if (ws?.readyState === 1) ws.send(JSON.stringify({ type: 'input', ...payloadOn })); };
    const stop = e => { e.preventDefault(); btn.classList.remove('pressed'); if (ws?.readyState === 1) ws.send(JSON.stringify({ type: 'input', ...payloadOff })); };
    btn.addEventListener('pointerdown', start); btn.addEventListener('pointerup', stop); btn.addEventListener('pointercancel', stop); btn.addEventListener('pointerleave', stop);
  };
  bindHold('btn-pong-up', { dir: -1 }, { dir: 0 });
  bindHold('btn-pong-down', { dir: 1 }, { dir: 0 });
  bindHold('btn-kart-left', { steer: -1 }, { steer: 0 });
  bindHold('btn-kart-right', { steer: 1 }, { steer: 0 });
  bindHold('btn-kart-brake', { brake: true }, { brake: false });
}

$('btn-kart-item').onclick = () => {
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
$('btn-toggle-mirror').onclick = () => {
  mirrorEnabled = !mirrorEnabled;
  localStorage.setItem('tvgames_mirror', mirrorEnabled ? '1' : '0');
  renderControllerState();
};
$('btn-ctrl-primary').onclick = () => {
  if (!ws || ws.readyState !== 1) return;
  const phase = currentSnapshot?.phase;
  const action = (phase === 'playing' || phase === 'paused') ? 'pause' : 'start';
  ws.send(JSON.stringify({ type: 'room:action', action }));
};

function raf(now) {
  const dt = Math.min(0.05, Math.max(0.004, (now - lastFrame) / 1000));
  lastFrame = now;
  if (currentRoom && mirrorEnabled && renderer && currentSnapshot) renderer.draw(currentSnapshot, dt);
  requestAnimationFrame(raf);
}
requestAnimationFrame(raf);

function connect() {
  const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
  ws = new WebSocket(`${proto}//${location.host}${basePrefix}/ws`);

  ws.onopen = () => {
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
      if (prevPhase !== currentSnapshot?.phase) renderControllerState();
      return;
    }
    if (msg.type === 'error') toast(msg.message || 'Error');
  };

  ws.onclose = () => {
    $('conn-dot').classList.remove('online');
    $('conn-label').textContent = 'Offline';
    setTimeout(connect, 1800);
  };
  ws.onerror = () => ws.close();
}

async function init() {
  $('player-name').value = localStorage.getItem('tvgames_name') || '';
  const urlRoom = new URLSearchParams(location.search).get('room');
  if (urlRoom) $('room-code-input').value = urlRoom.toUpperCase();
  bindPongTrack();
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
