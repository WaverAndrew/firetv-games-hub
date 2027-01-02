import { ArcadeAudio } from './sound.js';
import { PongRenderer, KartRenderer, WordleRenderer, Connect4Renderer, ImpostorRenderer, GlobleRenderer } from './renderers.js';

const $ = id => document.getElementById(id);
const audio = new ArcadeAudio();

let ws = null;
let serverInfo = {
  lanPhoneUrl: 'http://192.168.0.99:8099/',
  lanIp: '192.168.0.99',
  port: 8099,
  tailscaleUrl: 'https://home-pi-1.tailef077e.ts.net:8449/',
  tailscaleIpUrl: 'http://100.93.193.84:8099/',
  tailscaleHost: 'home-pi-1.tailef077e.ts.net',
  tailscaleIp: '100.93.193.84'
};
let games = [];
let activeTab = 'installed';
let viewMode = 'hub';
let selectedGameId = 'pong';
let currentRoom = null;
let currentSnapshot = null;
let renderer = null;
let focusIdx = 0;
let lastFrameTime = performance.now();
let localDirTimer = null;
let c4Cursor = 3;

function toast(msg) {
  const el = $('toast');
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(toast._t);
  toast._t = setTimeout(() => el.classList.remove('show'), 2600);
}

function escapeHtml(s) {
  return String(s || '').replace(/[&<>"']/g, m => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]));
}

function gameArtSvg(id) {
  if (id === 'pong') {
    if (id === 'globle') {
    return `<svg viewBox="0 0 320 200">
      <rect width="320" height="200" fill="#0A0A0C"/>
      <circle cx="160" cy="100" r="68" fill="#14141A" stroke="rgba(255,255,255,.16)" stroke-width="2"/>
      <ellipse cx="160" cy="100" rx="34" ry="68" fill="none" stroke="rgba(255,255,255,.08)" stroke-width="1.5"/>
      <line x1="92" y1="100" x2="228" y2="100" stroke="rgba(255,255,255,.08)" stroke-width="1.5"/>
      <path d="M126 68 Q144 58 158 72 L152 94 Q134 96 124 84 Z" fill="#FFFFFF"/>
      <path d="M158 84 Q178 78 192 92 L184 120 Q166 124 156 108 Z" fill="#FF4D1A"/>
      <path d="M124 112 Q138 106 146 120 L140 140 Q126 138 122 126 Z" fill="rgba(255,255,255,.35)"/>
      <circle cx="174" cy="100" r="5" fill="#FFFFFF"/>
    </svg>`;
  }
  return `<svg viewBox="0 0 320 200">
      <rect width="320" height="200" fill="#0A0A0C"/>
      <circle cx="160" cy="40" r="2.5" fill="rgba(255,255,255,.16)"/>
      <circle cx="160" cy="70" r="2.5" fill="rgba(255,255,255,.16)"/>
      <circle cx="160" cy="100" r="2.5" fill="rgba(255,255,255,.16)"/>
      <circle cx="160" cy="130" r="2.5" fill="rgba(255,255,255,.16)"/>
      <circle cx="160" cy="160" r="2.5" fill="rgba(255,255,255,.16)"/>
      <rect x="38" y="54" width="10" height="70" rx="5" fill="#FF4D1A"/>
      <rect x="272" y="76" width="10" height="70" rx="5" fill="#FFFFFF"/>
      <circle cx="144" cy="106" r="4" fill="rgba(255,77,26,.28)"/>
      <circle cx="164" cy="96" r="6" fill="rgba(255,77,26,.5)"/>
      <circle cx="188" cy="86" r="9" fill="#FFFFFF"/>
    </svg>`;
  }
  if (id === 'kart') {
    if (id === 'globle') {
    return `<svg viewBox="0 0 320 200">
      <rect width="320" height="200" fill="#0A0A0C"/>
      <circle cx="160" cy="100" r="68" fill="#14141A" stroke="rgba(255,255,255,.16)" stroke-width="2"/>
      <ellipse cx="160" cy="100" rx="34" ry="68" fill="none" stroke="rgba(255,255,255,.08)" stroke-width="1.5"/>
      <line x1="92" y1="100" x2="228" y2="100" stroke="rgba(255,255,255,.08)" stroke-width="1.5"/>
      <path d="M126 68 Q144 58 158 72 L152 94 Q134 96 124 84 Z" fill="#FFFFFF"/>
      <path d="M158 84 Q178 78 192 92 L184 120 Q166 124 156 108 Z" fill="#FF4D1A"/>
      <path d="M124 112 Q138 106 146 120 L140 140 Q126 138 122 126 Z" fill="rgba(255,255,255,.35)"/>
      <circle cx="174" cy="100" r="5" fill="#FFFFFF"/>
    </svg>`;
  }
  return `<svg viewBox="0 0 320 200">
      <rect width="320" height="200" fill="#0A0A0C"/>
      <rect x="44" y="34" width="232" height="132" rx="60" fill="none" stroke="#1E1E24" stroke-width="34"/>
      <rect x="44" y="34" width="232" height="132" rx="60" fill="none" stroke="rgba(255,255,255,.2)" stroke-width="2" stroke-dasharray="8 10"/>
      <rect x="148" y="149" width="22" height="34" rx="4" fill="#FFFFFF" opacity=".9"/>
      <rect x="148" y="149" width="11" height="17" fill="#FF4D1A"/>
      <rect x="159" y="166" width="11" height="17" fill="#FF4D1A"/>
      <rect x="82" y="24" width="28" height="18" rx="8" fill="#FF4D1A"/>
      <circle cx="101" cy="33" r="4" fill="#FFFFFF"/>
      <rect x="206" y="156" width="28" height="18" rx="8" fill="#FFFFFF"/>
      <circle cx="215" cy="165" r="4" fill="#0A0A0C"/>
    </svg>`;
  }
  if (id === 'wordle') {
    if (id === 'globle') {
    return `<svg viewBox="0 0 320 200">
      <rect width="320" height="200" fill="#0A0A0C"/>
      <circle cx="160" cy="100" r="68" fill="#14141A" stroke="rgba(255,255,255,.16)" stroke-width="2"/>
      <ellipse cx="160" cy="100" rx="34" ry="68" fill="none" stroke="rgba(255,255,255,.08)" stroke-width="1.5"/>
      <line x1="92" y1="100" x2="228" y2="100" stroke="rgba(255,255,255,.08)" stroke-width="1.5"/>
      <path d="M126 68 Q144 58 158 72 L152 94 Q134 96 124 84 Z" fill="#FFFFFF"/>
      <path d="M158 84 Q178 78 192 92 L184 120 Q166 124 156 108 Z" fill="#FF4D1A"/>
      <path d="M124 112 Q138 106 146 120 L140 140 Q126 138 122 126 Z" fill="rgba(255,255,255,.35)"/>
      <circle cx="174" cy="100" r="5" fill="#FFFFFF"/>
    </svg>`;
  }
  return `<svg viewBox="0 0 320 200">
      <rect width="320" height="200" fill="#0A0A0C"/>
      <g transform="translate(52,32)">
        <rect x="0" y="0" width="38" height="38" rx="12" fill="#1E1E24"/>
        <rect x="44" y="0" width="38" height="38" rx="12" fill="#FFFFFF"/>
        <rect x="88" y="0" width="38" height="38" rx="12" fill="#1E1E24"/>
        <rect x="132" y="0" width="38" height="38" rx="12" fill="#FF4D1A"/>
        <rect x="176" y="0" width="38" height="38" rx="12" fill="#1E1E24"/>
        <rect x="0" y="46" width="38" height="38" rx="12" fill="#FF4D1A"/>
        <rect x="44" y="46" width="38" height="38" rx="12" fill="#FF4D1A"/>
        <rect x="88" y="46" width="38" height="38" rx="12" fill="#FFFFFF"/>
        <rect x="132" y="46" width="38" height="38" rx="12" fill="#FF4D1A"/>
        <rect x="176" y="46" width="38" height="38" rx="12" fill="#1E1E24"/>
        <rect x="0" y="92" width="38" height="38" rx="12" fill="#FF4D1A"/>
        <rect x="44" y="92" width="38" height="38" rx="12" fill="#FF4D1A"/>
        <rect x="88" y="92" width="38" height="38" rx="12" fill="#FF4D1A"/>
        <rect x="132" y="92" width="38" height="38" rx="12" fill="#FF4D1A"/>
        <rect x="176" y="92" width="38" height="38" rx="12" fill="#FF4D1A"/>
      </g>
    </svg>`;
  }
  if (id === 'connect4') {
    if (id === 'globle') {
    return `<svg viewBox="0 0 320 200">
      <rect width="320" height="200" fill="#0A0A0C"/>
      <circle cx="160" cy="100" r="68" fill="#14141A" stroke="rgba(255,255,255,.16)" stroke-width="2"/>
      <ellipse cx="160" cy="100" rx="34" ry="68" fill="none" stroke="rgba(255,255,255,.08)" stroke-width="1.5"/>
      <line x1="92" y1="100" x2="228" y2="100" stroke="rgba(255,255,255,.08)" stroke-width="1.5"/>
      <path d="M126 68 Q144 58 158 72 L152 94 Q134 96 124 84 Z" fill="#FFFFFF"/>
      <path d="M158 84 Q178 78 192 92 L184 120 Q166 124 156 108 Z" fill="#FF4D1A"/>
      <path d="M124 112 Q138 106 146 120 L140 140 Q126 138 122 126 Z" fill="rgba(255,255,255,.35)"/>
      <circle cx="174" cy="100" r="5" fill="#FFFFFF"/>
    </svg>`;
  }
  return `<svg viewBox="0 0 320 200">
      <rect width="320" height="200" fill="#0A0A0C"/>
      <rect x="64" y="24" width="192" height="152" rx="24" fill="#18181E"/>
      <circle cx="96" cy="144" r="14" fill="#FF4D1A"/>
      <circle cx="138" cy="144" r="14" fill="#FFFFFF"/>
      <circle cx="180" cy="144" r="14" fill="#FFFFFF"/>
      <circle cx="222" cy="144" r="14" fill="#0A0A0C"/>
      <circle cx="96" cy="102" r="14" fill="#FFFFFF"/>
      <circle cx="138" cy="102" r="14" fill="#FF4D1A"/>
      <circle cx="180" cy="102" r="14" fill="#0A0A0C"/>
      <circle cx="222" cy="102" r="14" fill="#0A0A0C"/>
      <circle cx="180" cy="60" r="14" fill="#FF4D1A"/>
      <circle cx="96" cy="60" r="14" fill="#0A0A0C"/>
      <circle cx="138" cy="60" r="14" fill="#0A0A0C"/>
      <circle cx="222" cy="60" r="14" fill="#0A0A0C"/>
    </svg>`;
  }
  if (id === 'globle') {
    return `<svg viewBox="0 0 320 200">
      <rect width="320" height="200" fill="#0A0A0C"/>
      <circle cx="160" cy="100" r="68" fill="#14141A" stroke="rgba(255,255,255,.16)" stroke-width="2"/>
      <ellipse cx="160" cy="100" rx="34" ry="68" fill="none" stroke="rgba(255,255,255,.08)" stroke-width="1.5"/>
      <line x1="92" y1="100" x2="228" y2="100" stroke="rgba(255,255,255,.08)" stroke-width="1.5"/>
      <path d="M126 68 Q144 58 158 72 L152 94 Q134 96 124 84 Z" fill="#FFFFFF"/>
      <path d="M158 84 Q178 78 192 92 L184 120 Q166 124 156 108 Z" fill="#FF4D1A"/>
      <path d="M124 112 Q138 106 146 120 L140 140 Q126 138 122 126 Z" fill="rgba(255,255,255,.35)"/>
      <circle cx="174" cy="100" r="5" fill="#FFFFFF"/>
    </svg>`;
  }
  return `<svg viewBox="0 0 320 200">
    <rect width="320" height="200" fill="#0A0A0C"/>
    <circle cx="104" cy="100" r="24" fill="#FFFFFF"/>
    <circle cx="160" cy="100" r="30" fill="#FF4D1A"/>
    <circle cx="216" cy="100" r="24" fill="#FFFFFF"/>
    <text x="160" y="109" text-anchor="middle" fill="#FFFFFF" font-family="Outfit,sans-serif" font-weight="700" font-size="28">?</text>
  </svg>`;
}

function getFocusableElements() {
  if (viewMode === 'hub') {
    return Array.from(document.querySelectorAll('#hub-view [data-focus]')).filter(el => !el.hidden && el.offsetParent !== null);
  }
  const phase = currentSnapshot?.phase || 'lobby';
  if (phase === 'lobby') return Array.from(document.querySelectorAll('#lobby-overlay [data-focus]'));
  if (phase === 'paused') return Array.from(document.querySelectorAll('#pause-overlay [data-focus]'));
  if (phase === 'gameover') return Array.from(document.querySelectorAll('#gameover-overlay [data-focus]'));
  return [];
}

function applyFocus(nextIdx = focusIdx) {
  document.querySelectorAll('.focused').forEach(el => el.classList.remove('focused'));
  const els = getFocusableElements();
  if (!els.length) return;
  focusIdx = Math.max(0, Math.min(els.length - 1, nextIdx));
  const cur = els[focusIdx];
  cur.classList.add('focused');
  if (cur.dataset.game) selectedGameId = cur.dataset.game;
}

function renderHub() {
  $('dock-games').classList.toggle('active', activeTab === 'installed');
  $('dock-install').classList.toggle('active', activeTab === 'store');

  const list = activeTab === 'installed' ? games.filter(g => g.installed) : games;
  const stage = $('hub-stage');
  stage.replaceChildren();

  if (!list.length) {
    const empty = document.createElement('div');
    empty.className = 'empty-pill';
    empty.textContent = 'No games installed';
    stage.appendChild(empty);
    const els = getFocusableElements();
    applyFocus(Math.max(0, els.indexOf($('dock-install'))));
    return;
  }

  const row = document.createElement('div');
  row.className = 'games-row' + (list.length > 4 ? ' grid6' : list.length === 4 ? ' four' : '');
  for (const g of list) {
    const card = document.createElement('div');
    card.className = 'game-card';
    card.innerHTML = `
      <div class="game-preview">${gameArtSvg(g.id)}</div>
      <div class="hero-row">
        <div class="hero-left">
          <h2 class="hero-name">${escapeHtml(g.name)}</h2>
          <div class="hero-chips">
            <span class="pill-chip">${escapeHtml(g.players)}</span>
            ${g.installed && activeTab === 'store' ? `<span class="pill-chip primary-tint">On</span>` : ''}
          </div>
        </div>
        ${activeTab === 'store'
          ? (g.installed
            ? `<button class="pill-btn" data-focus="hub" data-game="${g.id}" data-action="uninstall">Remove</button>`
            : `<button class="pill-btn primary" data-focus="hub" data-game="${g.id}" data-action="install">Install</button>`)
          : `<button class="pill-btn primary" data-focus="hub" data-game="${g.id}" data-action="open">Play</button>`
        }
      </div>
    `;
    row.appendChild(card);
  }
  stage.appendChild(row);
  row.querySelectorAll('button[data-action]').forEach(b => {
    b.onclick = () => handleElementActivate(b);
  });

  const els = getFocusableElements();
  const preferred = els.findIndex(e => e.dataset.game === selectedGameId) >= 0
    ? els.findIndex(e => e.dataset.game === selectedGameId)
    : 0;
  applyFocus(preferred);
}

async function installOrUninstall(gameId, op) {
  try {
    const r = await fetch(`/api/games/${encodeURIComponent(gameId)}/${op}`, { method: 'POST' });
    const data = await r.json();
    if (!r.ok) throw new Error(data.error || 'Failed');
    games = data.games || games;
    toast(op === 'install' ? `${data.game.name} installed` : `${data.game.name} removed`);
    audio.powerup();
    renderHub();
  } catch (e) {
    toast(e.message);
  }
}

function openGame(gameId) {
  const target = games.find(g => g.id === gameId && g.installed) || games.find(g => g.installed);
  if (!target) {
    activeTab = 'store';
    renderHub();
    toast('Install a game first');
    return;
  }
  if (!ws || ws.readyState !== 1) { toast('Reconnecting'); return; }
  audio.unlock();
  ws.send(JSON.stringify({ type: 'tv:open_game', gameId: target.id }));
}

function leaveStageToHub() {
  if (ws && ws.readyState === 1) ws.send(JSON.stringify({ type: 'tv:leave_game' }));
  currentRoom = null;
  currentSnapshot = null;
  renderer = null;
  viewMode = 'hub';
  $('stage-view').hidden = true;
  $('hub-view').hidden = false;
  renderHub();
}

function ensureRenderer(gameId) {
  const canvas = $('game-canvas');
  if (gameId === 'pong' && !(renderer instanceof PongRenderer)) renderer = new PongRenderer(canvas);
  else if (gameId === 'kart' && !(renderer instanceof KartRenderer)) renderer = new KartRenderer(canvas);
  else if (gameId === 'wordle' && !(renderer instanceof WordleRenderer)) renderer = new WordleRenderer(canvas);
  else if (gameId === 'connect4' && !(renderer instanceof Connect4Renderer)) renderer = new Connect4Renderer(canvas);
  else if (gameId === 'impostor' && !(renderer instanceof ImpostorRenderer)) renderer = new ImpostorRenderer(canvas);
  else if (gameId === 'globle' && !(renderer instanceof GlobleRenderer)) renderer = new GlobleRenderer(canvas);
}

async function loadQr(roomCode) {
  const lanBase = (serverInfo.lanPhoneUrl || `http://${location.host}/`).replace(/\/$/, '');
  const joinUrl = `${lanBase}/play?room=${encodeURIComponent(roomCode)}`;
  $('join-url-ts').textContent = `Wi-Fi · ${serverInfo.lanIp || location.hostname}:${serverInfo.port || 8099}`;
  $('join-url-ip').textContent = `VPN · ${serverInfo.tailscaleIp}:8099`;
  try {
    const res = await fetch(`/api/qr?text=${encodeURIComponent(joinUrl)}`);
    if (res.ok) $('qr-container').innerHTML = await res.text();
  } catch {}
}

function cap(s) { return s ? s[0].toUpperCase() + s.slice(1) : ''; }

function renderRoomOverlay() {
  if (!currentRoom || !currentSnapshot) return;
  const g = games.find(x => x.id === currentRoom.gameId);
  const phase = currentSnapshot.phase;

  $('hud-game-name').textContent = g?.name || cap(currentRoom.gameId);
  $('lobby-title').textContent = g?.name || cap(currentRoom.gameId);
  $('hud-room-code').textContent = currentRoom.code;
  $('lobby-room-code').textContent = currentRoom.code;

  const players = currentRoom.players || [];
  const hudPlayers = $('hud-players');
  hudPlayers.replaceChildren();
  if (players.length === 0) {
    const chip = document.createElement('span');
    chip.className = 'hud-chip';
    chip.innerHTML = `<span class="dot-mini" style="background:#FF4D1A"></span>Solo`;
    hudPlayers.appendChild(chip);
  } else {
    for (const p of players.slice(0, 4)) {
      const chip = document.createElement('span');
      chip.className = 'hud-chip';
      chip.innerHTML = `<span class="dot-mini" style="background:${p.slot === 0 ? '#FF4D1A' : '#FFFFFF'}"></span>${escapeHtml(p.name)}`;
      hudPlayers.appendChild(chip);
    }
  }

  $('lobby-overlay').hidden = phase !== 'lobby';
  $('pause-overlay').hidden = phase !== 'paused';
  $('gameover-overlay').hidden = phase !== 'gameover';

  if (phase === 'lobby') {
    const maxP = currentRoom.maxPlayers || 4;
    $('player-count-badge').textContent = `${players.length} / ${maxP}`;
    const slotsEl = $('lobby-players');
    slotsEl.replaceChildren();
    const showSlots = Math.min(4, maxP);
    for (let i = 0; i < showSlots; i++) {
      const p = players[i];
      const div = document.createElement('div');
      div.className = 'player-pill' + (p ? '' : ' empty');
      if (p) {
        div.innerHTML = `<span class="dot-mini" style="background:${i === 0 ? '#FF4D1A' : '#FFFFFF'}"></span><span>${escapeHtml(p.name)}</span><span class="slot-tag">P${i + 1}</span>`;
      } else if (i === 1 && players.length <= 1 && ['pong', 'connect4', 'kart'].includes(currentRoom.gameId)) {
        div.innerHTML = `<span class="dot-mini" style="background:#FFFFFF"></span><span>AI</span><span class="slot-tag">Bot</span>`;
      } else {
        div.innerHTML = `<span>Open</span><span class="slot-tag">P${i + 1}</span>`;
      }
      slotsEl.appendChild(div);
    }

    const s = currentSnapshot.settings || {};
    const setEl = $('lobby-settings');
    setEl.replaceChildren();
    if (currentRoom.gameId === 'pong') {
      $('dock-speed-label').textContent = cap(s.speed || 'classic');
      addSetting(setEl, 'Win', String(s.winScore), false, () => sendAction('settings', { winScore: s.winScore === 5 ? 7 : s.winScore === 7 ? 11 : 5 }));
      addSetting(setEl, 'Power', s.powerups ? 'On' : 'Off', Boolean(s.powerups), () => sendAction('settings', { powerups: !s.powerups }));
      addSetting(setEl, 'AI', cap(s.aiLevel || 'classic'), false, () => { const o = ['chill', 'classic', 'pro']; sendAction('settings', { aiLevel: o[(o.indexOf(s.aiLevel) + 1) % 3] }); });
    } else if (currentRoom.gameId === 'kart') {
      $('dock-speed-label').textContent = cap(s.track || 'grand');
      addSetting(setEl, 'Laps', String(s.laps || 3), false, () => sendAction('settings', { laps: s.laps === 2 ? 3 : s.laps === 3 ? 5 : 2 }));
      addSetting(setEl, 'Items', s.items ? 'On' : 'Off', Boolean(s.items), () => sendAction('settings', { items: !s.items }));
      addSetting(setEl, 'Track', cap(s.track || 'grand'), false, () => sendAction('settings', { track: s.track === 'grand' ? 'oval' : 'grand' }));
    } else if (currentRoom.gameId === 'wordle') {
      $('dock-speed-label').textContent = `${s.rounds || 3} Rd`;
      addSetting(setEl, 'Rounds', String(s.rounds || 3), false, () => sendAction('settings', { rounds: s.rounds === 1 ? 3 : s.rounds === 3 ? 5 : 1 }));
      addSetting(setEl, 'Time', `${s.timeLimit || 120}s`, false, () => sendAction('settings', { timeLimit: s.timeLimit === 90 ? 120 : s.timeLimit === 120 ? 180 : 90 }));
    } else if (currentRoom.gameId === 'connect4') {
      $('dock-speed-label').textContent = cap(s.aiLevel || 'classic');
      addSetting(setEl, 'AI', cap(s.aiLevel || 'classic'), false, () => { const o = ['chill', 'classic', 'pro']; sendAction('settings', { aiLevel: o[(o.indexOf(s.aiLevel) + 1) % 3] }); });
    } else if (currentRoom.gameId === 'impostor') {
      $('dock-speed-label').textContent = `${s.clueTime || 90}s`;
      addSetting(setEl, 'Timer', `${s.clueTime || 90}s`, false, () => sendAction('settings', { clueTime: s.clueTime === 60 ? 90 : s.clueTime === 90 ? 120 : 60 }));
    } else if (currentRoom.gameId === 'globle') {
      $('dock-speed-label').textContent = s.mode === 'shape' ? 'Worldle' : 'Globle';
      addSetting(setEl, 'Mode', s.mode === 'shape' ? 'Worldle' : 'Globle', s.mode === 'shape', () => sendAction('settings', { mode: s.mode === 'shape' ? 'globe' : 'shape' }));
      addSetting(setEl, 'Rounds', String(s.rounds || 3), false, () => sendAction('settings', { rounds: s.rounds === 1 ? 3 : s.rounds === 3 ? 5 : 1 }));
      addSetting(setEl, 'Time', `${s.timeLimit || 120}s`, false, () => sendAction('settings', { timeLimit: s.timeLimit === 90 ? 120 : s.timeLimit === 120 ? 180 : 90 }));
    }

    const els = getFocusableElements();
    const startIdx = els.indexOf($('btn-start-game'));
    applyFocus(startIdx >= 0 ? startIdx : 0);
  } else if (phase === 'paused') {
    applyFocus(0);
  } else if (phase === 'gameover') {
    if (currentRoom.gameId === 'pong') {
      const side = currentSnapshot.winner;
      const winners = (currentSnapshot.paddles || []).filter(p => p.side === side).map(p => p.name).join(' & ');
      $('winner-heading').textContent = winners || cap(side);
      $('winner-detail').textContent = `${currentSnapshot.scores.left} — ${currentSnapshot.scores.right}`;
    } else if (currentRoom.gameId === 'impostor') {
      $('winner-heading').textContent = currentSnapshot.winner || 'Done';
      $('winner-detail').textContent = currentSnapshot.resultDetail || currentSnapshot.secretWord || '';
    } else if (currentRoom.gameId === 'wordle') {
      $('winner-heading').textContent = currentSnapshot.winner || 'Done';
      $('winner-detail').textContent = currentSnapshot.secret ? `Word: ${currentSnapshot.secret}` : '';
    } else if (currentRoom.gameId === 'globle') {
      $('winner-heading').textContent = currentSnapshot.winner || 'Done';
      $('winner-detail').textContent = currentSnapshot.secretName || '';
    } else {
      $('winner-heading').textContent = currentSnapshot.winner || 'Winner';
      $('winner-detail').textContent = '';
    }
    applyFocus(0);
  }
}

function addSetting(container, label, value, highlight, onClick) {
  const b = document.createElement('button');
  b.className = 'setting-pill' + (highlight ? ' on' : '');
  b.dataset.focus = 'lobby';
  b.innerHTML = `${label}<strong>${escapeHtml(value)}</strong>`;
  b._handler = onClick;
  b.onclick = onClick;
  container.appendChild(b);
}

function sendAction(action, payload = {}) {
  if (ws && ws.readyState === 1) ws.send(JSON.stringify({ type: 'room:action', action, payload }));
}

function handleElementActivate(el) {
  if (!el) return;
  audio.unlock();
  if (el._handler) { el._handler(); return; }
  const tab = el.dataset.tab;
  if (tab) { activeTab = tab; renderHub(); return; }
  const action = el.dataset.action;
  const gameId = el.dataset.game || selectedGameId;
  if (action === 'primary' || action === 'open') openGame(gameId);
  else if (action === 'install') installOrUninstall(gameId, 'install');
  else if (action === 'uninstall') installOrUninstall(gameId, 'uninstall');
  else if (action === 'start' || action === 'rematch') sendAction('start');
  else if (action === 'resume') sendAction('pause');
  else if (action === 'lobby') sendAction('lobby');
  else if (action === 'hub') leaveStageToHub();
  else if (action === 'cycle-speed') {
    const gid = currentRoom?.gameId;
    const s = currentSnapshot?.settings || {};
    if (gid === 'pong') { const o = ['chill', 'classic', 'turbo']; sendAction('settings', { speed: o[(o.indexOf(s.speed) + 1) % 3] }); }
    else if (gid === 'kart') sendAction('settings', { track: s.track === 'grand' ? 'oval' : 'grand' });
    else if (gid === 'wordle') sendAction('settings', { rounds: s.rounds === 1 ? 3 : s.rounds === 3 ? 5 : 1 });
    else if (gid === 'connect4') { const o = ['chill', 'classic', 'pro']; sendAction('settings', { aiLevel: o[(o.indexOf(s.aiLevel) + 1) % 3] }); }
    else if (gid === 'impostor') sendAction('settings', { clueTime: s.clueTime === 60 ? 90 : s.clueTime === 90 ? 120 : 60 });
    else if (gid === 'globle') sendAction('settings', { mode: s.mode === 'shape' ? 'globe' : 'shape' });
  }
}

document.querySelectorAll('button[data-action], button[data-tab]').forEach(btn => {
  btn.onclick = () => handleElementActivate(btn);
});

function handleTvKey(key) {
  audio.unlock();
  const phase = currentSnapshot?.phase;
  const inLivePlay = viewMode === 'stage' && ['playing', 'countdown', 'clues', 'voting', 'roundEnd'].includes(phase);

  if (key === 'BACK' || key === 'Escape' || key === 'Backspace') {
    if (viewMode === 'stage') {
      if (phase === 'playing' && ['pong', 'kart'].includes(currentRoom?.gameId)) sendAction('pause');
      else if (phase === 'paused') sendAction('pause');
      else leaveStageToHub();
    } else if (window.TvBridge?.exitApp) window.TvBridge.exitApp();
    return;
  }

  if (inLivePlay) {
    const gid = currentRoom?.gameId;
    if (gid === 'pong') {
      if (key === 'UP' || key === 'ArrowUp') sendLocalInput({ dir: -1 }, { dir: 0 });
      else if (key === 'DOWN' || key === 'ArrowDown') sendLocalInput({ dir: 1 }, { dir: 0 });
      else if (['OK', 'Enter', 'MEDIA_PLAY_PAUSE'].includes(key)) sendAction('pause');
    } else if (gid === 'kart') {
      if (key === 'LEFT' || key === 'ArrowLeft') sendLocalInput({ steer: -1 }, { steer: 0 });
      else if (key === 'RIGHT' || key === 'ArrowRight') sendLocalInput({ steer: 1 }, { steer: 0 });
      else if (key === 'OK' || key === 'Enter') ws?.send(JSON.stringify({ type: 'input', useItem: true }));
    } else if (gid === 'connect4') {
      if (key === 'LEFT' || key === 'ArrowLeft') c4Cursor = (c4Cursor + 6) % 7;
      else if (key === 'RIGHT' || key === 'ArrowRight') c4Cursor = (c4Cursor + 1) % 7;
      else if (key === 'OK' || key === 'Enter') ws?.send(JSON.stringify({ type: 'input', col: c4Cursor }));
    } else if (gid === 'globle') {
      if (key === 'LEFT' || key === 'ArrowLeft') ws?.send(JSON.stringify({ type: 'input', spinLon: -18 }));
      else if (key === 'RIGHT' || key === 'ArrowRight') ws?.send(JSON.stringify({ type: 'input', spinLon: 18 }));
      else if (key === 'UP' || key === 'ArrowUp') ws?.send(JSON.stringify({ type: 'input', spinLat: 14 }));
      else if (key === 'DOWN' || key === 'ArrowDown') ws?.send(JSON.stringify({ type: 'input', spinLat: -14 }));
    }
    return;
  }

  const els = getFocusableElements();
  if (!els.length) return;
  if (['OK', 'Enter', ' '].includes(key)) { handleElementActivate(els[focusIdx]); return; }
  const dir = key.replace('Arrow', '').toUpperCase();
  if (['LEFT', 'RIGHT', 'UP', 'DOWN'].includes(dir)) applyFocus(nextFocus(els, focusIdx, dir));
}

// Moves the way the screen looks: left/right along the row, up/down to the closest item of the next row.
function nextFocus(els, from, dir) {
  const spots = els.map(el => {
    const r = el.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2, h: r.height };
  });
  const here = spots[from];
  if (!here) return 0;
  const sameRow = (a, b) => Math.abs(a.y - b.y) < (a.h + b.h) / 4;
  const sign = dir === 'RIGHT' || dir === 'DOWN' ? 1 : -1;
  const closest = (list, distance) => list.reduce((best, i) => (best < 0 || distance(spots[i]) < distance(spots[best]) ? i : best), -1);
  const others = spots.map((_, i) => i).filter(i => i !== from);
  let found;
  if (dir === 'LEFT' || dir === 'RIGHT') {
    found = closest(others.filter(i => sameRow(spots[i], here) && (spots[i].x - here.x) * sign > 0), p => Math.abs(p.x - here.x));
  } else {
    const ahead = others.filter(i => !sameRow(spots[i], here) && (spots[i].y - here.y) * sign > 0);
    const row = closest(ahead, p => Math.abs(p.y - here.y));
    const inRow = row < 0 ? [] : ahead.filter(i => sameRow(spots[i], spots[row]));
    const play = inRow.find(i => els[i].classList.contains('dock-primary')); // the bottom bar starts at Play
    found = play ?? closest(inRow, p => Math.abs(p.x - here.x));
  }
  return found < 0 ? from : found;
}

function sendLocalInput(activePayload, resetPayload) {
  if (ws?.readyState === 1) ws.send(JSON.stringify({ type: 'input', ...activePayload }));
  clearTimeout(localDirTimer);
  localDirTimer = setTimeout(() => {
    if (ws?.readyState === 1) ws.send(JSON.stringify({ type: 'input', ...resetPayload }));
  }, 240);
}

window.onTvKey = handleTvKey;
window.addEventListener('keydown', e => {
  const map = { ArrowUp: 'UP', ArrowDown: 'DOWN', ArrowLeft: 'LEFT', ArrowRight: 'RIGHT', Enter: 'OK', ' ': 'OK', Escape: 'BACK', Backspace: 'BACK' };
  if (map[e.key]) { e.preventDefault(); handleTvKey(map[e.key]); }
});

function raf(now) {
  const dt = Math.min(0.05, Math.max(0.004, (now - lastFrameTime) / 1000));
  lastFrameTime = now;
  if (renderer instanceof Connect4Renderer) renderer.cursorCol = c4Cursor;
  if (viewMode === 'stage' && renderer && currentSnapshot) renderer.draw(currentSnapshot, dt);
  requestAnimationFrame(raf);
}
requestAnimationFrame(raf);

function connect() {
  const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
  const basePath = location.pathname.startsWith('/games') ? '/games/ws' : '/ws';
  ws = new WebSocket(`${proto}//${location.host}${basePath}`);

  ws.onopen = () => {
    $('conn-dot').classList.add('online');
    $('conn-text').textContent = 'Live';
    ws.send(JSON.stringify({ type: 'hello', role: 'tv' }));
  };

  ws.onmessage = ev => {
    let msg;
    try { msg = JSON.parse(ev.data); } catch { return; }

    if (msg.type === 'hub:state') {
      games = msg.games || [];
      if (viewMode === 'hub') renderHub();
      return;
    }
    if (msg.type === 'tv:open_room') {
      viewMode = 'stage';
      $('hub-view').hidden = true;
      $('stage-view').hidden = false;
      ensureRenderer(msg.gameId);
      loadQr(msg.roomCode);
      return;
    }
    if (msg.type === 'room:state') {
      const prevCode = currentRoom?.code;
      currentRoom = msg.room;
      currentSnapshot = msg.snapshot;
      viewMode = 'stage';
      $('hub-view').hidden = true;
      $('stage-view').hidden = false;
      ensureRenderer(currentRoom.gameId);
      if (prevCode !== currentRoom.code) loadQr(currentRoom.code);
      renderRoomOverlay();
      return;
    }
    if (msg.type === 'game:frame') {
      const prevPhase = currentSnapshot?.phase;
      currentSnapshot = msg.snapshot;
      if (renderer && currentSnapshot?.events?.length) renderer.ingestEvents(currentSnapshot.events, audio);
      if (prevPhase !== currentSnapshot?.phase) renderRoomOverlay();
      return;
    }
    if (msg.type === 'error') toast(msg.message || 'Error');
  };

  ws.onclose = () => {
    $('conn-dot').classList.remove('online');
    $('conn-text').textContent = 'Offline';
    setTimeout(connect, 1800);
  };
  ws.onerror = () => ws.close();
}

async function init() {
  try {
    const [infoRes, catRes] = await Promise.all([fetch('/api/info'), fetch('/api/catalog')]);
    if (infoRes.ok) serverInfo = await infoRes.json();
    if (catRes.ok) {
      const data = await catRes.json();
      games = data.games || [];
      renderHub();
    }
  } catch {}
  connect();
}

init();
