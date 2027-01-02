// Home menu: clock, weather, apps, TV, HDMI inputs and games.
import { fitTo } from './fit.mjs';
import QRCode from 'qrcode';
import { APPS, BACKGROUNDS } from './home-apps.mjs';
import { leave, onHomeReturn } from './home-button.mjs';
import { onMenuKey } from './menu-key.mjs';
import { LANGUAGES, textFor } from './home-i18n.mjs';
import { getPicture, loadConfig, recordUse, saveConfig, usageScores } from './home-store.mjs';
import { openSetup, setupUrl } from '../phone/home-link.mjs';

const $ = id => document.getElementById(id);
const tv = window.tizen;
const cfg = loadConfig();
const t = key => textFor(cfg.lang)[key];
const svg = body => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${body}</svg>`;
const ICONS = {
  games: svg('<rect x="2.5" y="6.5" width="19" height="11" rx="5.2"/><path d="M8.2 9.8v4.4M6 12h4.4"/><circle cx="15.6" cy="10.8" r=".7" fill="currentColor"/><circle cx="17.9" cy="13.1" r=".7" fill="currentColor"/>'),
  inputs: svg('<path d="M3 9V6a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-3M3 12h11M10.5 8.5 14 12l-3.5 3.5"/>'),
  customize: svg('<path d="M4 20l1-4L16 5l3 3L8 19l-4 1zM14 7l3 3"/>'),
  settings: svg('<path fill="currentColor" stroke="none" fill-rule="evenodd" d="M19.14 12.94c.04-.3.06-.61.06-.94 0-.32-.02-.64-.07-.94l2.03-1.58a.49.49 0 0 0 .12-.61l-1.92-3.32a.488.488 0 0 0-.59-.22l-2.39.96c-.5-.38-1.03-.7-1.62-.94l-.36-2.54a.484.484 0 0 0-.48-.41h-3.84c-.24 0-.43.17-.47.41l-.36 2.54c-.59.24-1.13.57-1.62.94l-2.39-.96c-.22-.08-.47 0-.59.22L2.74 8.87c-.12.21-.08.47.12.61l2.03 1.58c-.05.3-.09.63-.09.94s.02.64.07.94l-2.03 1.58a.49.49 0 0 0-.12.61l1.92 3.32c.12.22.37.29.59.22l2.39-.96c.5.38 1.03.7 1.62.94l.36 2.54c.05.24.24.41.48.41h3.84c.24 0 .44-.17.47-.41l.36-2.54c.59-.24 1.13-.56 1.62-.94l2.39.96c.22.08.47 0 .59-.22l1.92-3.32c.12-.22.07-.47-.12-.61l-2.01-1.58zM12 15.6c-1.98 0-3.6-1.62-3.6-3.6s1.62-3.6 3.6-3.6 3.6 1.62 3.6 3.6-1.62 3.6-3.6 3.6z"/>'),
  exit: svg('<path d="M4 11 12 4l8 7v8a1 1 0 0 1-1 1h-4v-6H9v6H5a1 1 0 0 1-1-1z"/>'),
  television: svg('<rect x="2" y="4" width="20" height="13" rx="2"/><path d="M12 17v3M7.500 20.500h9"/>'),
  hdmi: svg('<path d="M3 8h18v5l-3 3H6l-3-3zM7 11.500h10"/>')
};

let items = [];
let sources = [];
let row = 'tiles';
let index = { pills: 0, tiles: 0, panel: 0 };
let closePanel = null;
let inInput = false;

function toast(text) {
  $('toast').textContent = text;
  $('toast').classList.add('show');
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => $('toast').classList.remove('show'), 2800);
}

/* ---------- Opening things ---------- */
function launchApp(id) {
  try { tv.application.launch(id, () => {}, () => toast(t('cantOpen'))); } catch { toast(t('cantOpen')); }
}
const setSource = source => new Promise((resolve, reject) => tv.tvwindow.setSource(source, resolve, reject));

async function openTv() {
  const source = sources.find(s => s.type === 'TV');
  try { if (source) await setSource(source); } catch {}
  launchApp('org.tizen.tv-viewer'); // Samsung's own TV screen, with channels and guide
}
async function openInput(source) {
  try {
    await setSource(source);
    await new Promise((resolve, reject) => tv.tvwindow.show(resolve, reject, ['0', '0', '1920', '1080'], 'MAIN', 'BEHIND'));
    if (document.hidden) { leaveInput(); return; } // Home was pressed meanwhile
    closePanel?.();
    inInput = true;
    document.body.classList.add('input');
  } catch { toast(t('cantInput')); }
}
// The TV powers on with the input it used last, and selecting the PlayStation's input can wake the
// console. So while the menu is showing, keep the TV on its tuner input instead.
async function parkInput() {
  const tuner = sources.find(s => s.type === 'TV');
  if (!tuner || inInput) return;
  try { if (tv.tvwindow.getSource().type !== 'TV') await setSource(tuner); } catch {}
}
function leaveInput() {
  inInput = false;
  document.body.classList.remove('input');
  try { tv.tvwindow.hide(() => {}, () => {}, 'MAIN'); } catch {}
  parkInput();
}

/* ---------- Content ---------- */
const sourceName = s => s.editName || (s.type === 'TV' ? t('tv') : `HDMI ${s.number}`);

async function loadSources() {
  try {
    const v = await new Promise((resolve, reject) => tv.systeminfo.getPropertyValue('VIDEOSOURCE', resolve, reject));
    sources = [...v.connected, ...v.disconnected].filter(s => ['TV', 'HDMI'].includes(s.type))
      .sort((a, b) => (a.type === b.type ? a.number - b.number : a.type === 'TV' ? -1 : 1));
  } catch { sources = []; }
}

function collectItems() {
  const all = [{ id: 'tv', name: t('tv'), color: '#2F7DF6', bg: '#123B7A', icon: 'television', open: openTv }];
  // HDMI devices that were given a name on the TV, such as a PlayStation.
  for (const s of sources.filter(x => x.type === 'HDMI' && x.editName)) {
    const ps = /playstation|ps\d/i.test(s.editName);
    all.push({ id: `hdmi${s.number}`, name: s.editName, color: '#0070D1', bg: ps ? '#00439C' : '#2A2A32', ...(ps ? { logo: 'ps5', white: true } : { icon: 'hdmi' }), open: () => openInput(s) });
  }
  all.push({ id: 'games', name: t('games'), color: '#FF4D1A', bg: '#FF4D1A', icon: 'games', open: openGames });
  for (const app of APPS) {
    try {
      const info = tv.application.getAppInfo(app.id);
      const name = app.label ? t(app.label) : app.name;
      all.push({ ...app, name, art: app.label ? name : app.art, img: app.art ? null : `file://${info.iconPath}`, open: () => launchApp(app.id) });
    } catch {}
  }
  const rank = id => { const i = cfg.order.indexOf(id); return i < 0 ? 1000 : i; };
  const scores = cfg.sort === 'usage' ? usageScores() : {};
  const used = id => scores[id] || 0;
  return all.map((item, i) => ({ item, i })).sort((a, b) => used(b.item.id) - used(a.item.id) || rank(a.item.id) - rank(b.item.id) || a.i - b.i).map(x => x.item);
}

let renderTurn = 0;
async function renderTiles() {
  const turn = ++renderTurn;
  const next = collectItems();
  const pictures = {};
  await Promise.all(next.map(async item => { pictures[item.id] = await getPicture(item.id).catch(() => null); }));
  if (turn !== renderTurn) return; // a newer one is on its way
  // Read the selection only now: the remote may have moved it while the pictures were loading.
  const focusedId = visible()[index.tiles]?.id;
  items = next;
  const box = $('tiles');
  box.replaceChildren();
  for (const item of visible()) {
    const el = document.createElement('div');
    el.className = 'tile';
    el.style.background = `${item.bg} center / cover`;
    el.style.color = item.fg || '#fff';
    const label = () => { const s = document.createElement('span'); s.textContent = item.art || item.name; return s; };
    if (pictures[item.id]) el.style.backgroundImage = `url("${pictures[item.id]}")`;
    else if (item.logo) {
      const img = Object.assign(new Image(), { className: item.white ? 'logo white' : 'logo', src: `logos/${item.logo}.svg` });
      img.onerror = () => img.replaceWith(label());
      el.append(img);
    }
    else if (item.icon) { el.innerHTML = ICONS[item.icon]; }
    else if (item.img) {
      const img = new Image();
      img.onerror = () => img.replaceWith(label());
      img.src = item.img;
      el.append(img);
    } else el.append(label());
    box.append(el);
  }
  const again = visible().findIndex(i => i.id === focusedId);
  index.tiles = again >= 0 ? again : Math.min(index.tiles, Math.max(0, visible().length - 1));
  paint();
}
const visible = () => items.filter(i => !cfg.hidden.includes(i.id));

async function renderBackground() {
  const photo = cfg.bg === 'photo' ? await getPicture('bg').catch(() => null) : null;
  $('bg').className = cfg.bg === 'photo' && !photo ? 'glow' : cfg.bg;
  $('bg').style.backgroundImage = photo ? `url("${photo}")` : '';
}

function renderClock() {
  const now = new Date();
  $('hello').textContent = cfg.name ? `${t('hello')} ${cfg.name}` : t('hello');
  $('time').textContent = now.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
  $('date').textContent = now.toLocaleDateString(t('locale'), { weekday: 'long', day: 'numeric', month: 'long' }).replace(/^./, c => c.toUpperCase());
}

const CLOUD = '<path d="M7 18a4 4 0 0 1-.5-8A5.500 5.500 0 0 1 17 9.500 4.300 4.300 0 0 1 17 18z"/>';
function weatherLook(code) {
  if (code === 0) return [t('clear'), '<circle cx="12" cy="12" r="4.500"/><path d="M12 2.500v2M12 19.500v2M2.500 12h2M19.500 12h2M5.300 5.300l1.400 1.400M17.300 17.300l1.400 1.400M18.700 5.300l-1.400 1.400M6.700 17.300l-1.400 1.400"/>'];
  if (code <= 2) return [t('partly'), CLOUD];
  if (code === 3) return [t('overcast'), CLOUD];
  if (code <= 48) return [t('fog'), '<path d="M4 8h16M4 12h16M4 16h16"/>'];
  const wet = '<path d="M7 15a4 4 0 0 1-.5-8A5.500 5.500 0 0 1 17 6.500 4.300 4.300 0 0 1 17 15z"/>';
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return [t('snow'), `${wet}<path d="M8 19h.01M12 20.500h.01M16 19h.01"/>`];
  if (code >= 95) return [t('storm'), `${wet}<path d="M12.500 15l-2 3.500h3l-2 3.500"/>`];
  return [code <= 57 ? t('drizzle') : t('rainy'), `${wet}<path d="M8.500 18l-1 3M12.500 18l-1 3M16.500 18l-1 3"/>`];
}
async function renderWeather() {
  if (!cfg.city) { $('weather').hidden = true; return; }
  try {
    const url = `https://api.open-meteo.com/v1/forecast?latitude=${cfg.city.lat}&longitude=${cfg.city.lon}&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max&timezone=auto&forecast_days=2`;
    const { daily } = await (await fetch(url)).json();
    const [text, icon] = weatherLook(daily.weather_code[1]);
    $('w-title').textContent = `${t('tomorrow')} · ${cfg.city.name}`;
    $('w-icon').innerHTML = svg(icon);
    $('w-temp').textContent = `${Math.round(daily.temperature_2m_max[1])}° / ${Math.round(daily.temperature_2m_min[1])}°`;
    $('w-text').textContent = text;
    $('w-foot').textContent = `${t('rain')} ${daily.precipitation_probability_max[1] ?? 0}% · ${t('highLow')} · Open-Meteo`;
    $('weather').hidden = false;
  } catch { $('weather').hidden = true; }
}

/* ---------- Pills and panels ---------- */
function openGames() { location.href = 'games.html'; }
const PILLS = [
  { icon: 'inputs', label: 'inputs', open: inputsPanel },
  { icon: 'customize', label: 'customize', open: customizePanel },
  { icon: 'settings', label: 'settings', open: () => launchApp('org.tizen.menu') },
  { icon: 'exit', label: 'samsung', open: () => { leave(); tv.application.getCurrentApplication().exit(); } }
];
function pill({ icon, label }) {
  const el = document.createElement('div');
  el.className = 'pill';
  if (icon) el.innerHTML = ICONS[icon];
  el.append(Object.assign(document.createElement('span'), { textContent: label }));
  return el;
}

const renderPills = () => $('pills').replaceChildren(...PILLS.map(p => pill({ ...p, label: t(p.label) })));

let panelActions = [];
function showPanel(title, options, before, onClose) {
  $('panel-title').textContent = title;
  const opts = document.createElement('div');
  opts.className = 'opts';
  opts.append(...options.map(pill));
  $('panel-body').replaceChildren(...(before || []), ...(options.length ? [opts] : []));
  panelActions = options;
  index.panel = 0;
  const previous = row;
  row = 'panel';
  $('panel').hidden = false;
  closePanel = () => { onClose?.(); $('panel').hidden = true; row = previous; closePanel = null; paint(); };
  paint();
}
function inputsPanel() {
  showPanel(t('inputs'), sources.map(s => ({
    icon: s.type === 'TV' ? 'television' : 'hdmi',
    label: s.editName ? `${s.editName} (HDMI ${s.number})` : sourceName(s),
    open: s.type === 'TV' ? openTv : () => openInput(s)
  })));
}
async function customizePanel() {
  const el = (className, text = '') => Object.assign(document.createElement('div'), { className, textContent: text });
  const code = el('qr-box');
  const status = el('label', t('connecting'));
  const intro = el('');
  const body = el('');
  const qr = el('qr');
  const text = el('');
  text.append(intro, status);
  qr.append(code, text);
  let actions = [];

  const groups = () => [
    ['background', BACKGROUNDS.map(key => ({ label: t(key), on: cfg.bg === key, open: async () => {
      if (key === 'photo' && !(await getPicture('bg').catch(() => null))) { toast(t('photoFirst')); return; }
      cfg.bg = key;
      await refresh();
    } }))],
    ['order', [['usage', 'byUse'], ['manual', 'manual']].map(([key, label]) => ({ label: t(label), on: cfg.sort === key, open: async () => {
      if (key === 'manual' && cfg.sort !== 'manual') cfg.order = items.map(i => i.id); // start from what is on screen
      cfg.sort = key;
      await refresh();
    } }))],
    ['language', Object.entries(LANGUAGES).map(([key, label]) => ({ label, on: cfg.lang === key, open: async () => { cfg.lang = key; await refresh(); } }))]
  ];
  const draw = async () => {
    $('panel-title').textContent = t('customize');
    intro.textContent = t('scan');
    code.innerHTML = await QRCode.toString(setupUrl(cfg.lang), { type: 'svg', margin: 0 });
    actions = groups();
    body.replaceChildren(...actions.flatMap(([title, options]) => {
      const opts = el('opts');
      opts.append(...options.map(o => { const p = pill(o); p.classList.toggle('on', o.on); return p; }));
      return [el('label', t(title)), opts];
    }));
    panelActions = actions.flatMap(([, options]) => options);
  };
  const refresh = async () => {
    saveConfig(cfg);
    renderPills();
    renderClock();
    renderWeather();
    await renderBackground();
    await renderTiles();
    await draw();
    paint();
  };
  const stop = openSetup({ cfg, getItems: () => items, onStatus: s => { status.textContent = s; }, onChange: refresh });
  showPanel(t('customize'), [], [qr, body], stop);
  await draw();
  paint();
}

/* ---------- Focus and keys ---------- */
const count = () => (row === 'pills' ? PILLS.length : row === 'panel' ? panelActions.length : visible().length);
const TILE = 360; // tile width in home.css
function paint() {
  document.querySelectorAll('.focused').forEach(el => el.classList.remove('focused'));
  const options = row === 'panel' ? $('panel-body').querySelectorAll('.pill') : $(row).children;
  options[index[row]]?.classList.add('focused');
  const item = visible()[index.tiles];
  $('focus-name').textContent = item?.name || '';
  $('bg').style.setProperty('--glow', item?.color || '#FF4D1A');
  layoutDock();
}
// The selected tile is slightly bigger, all the others are equal. Only transforms change, which the
// TV can animate smoothly. Four tiles always fit.
function layoutDock() {
  const tiles = [...$('tiles').children];
  const active = row === 'tiles';
  const first = Math.max(0, Math.min(index.tiles - 2, tiles.length - 4));
  let x = 0;
  const places = tiles.map((_, i) => {
    const width = !active ? TILE : i === index.tiles ? 400 : 345;
    const place = { x, width };
    x += width + 50;
    return place;
  });
  tiles.forEach((el, i) => {
    const { x: left, width } = places[i];
    const scale = width / TILE;
    const y = (202 * scale - 202) / 2 - 35; // keeps every tile centred in the dock
    el.style.transform = `translate3d(${left - places[first].x - i * TILE}px, ${y}px, 0) scale(${scale})`;
  });
}
function activate() {
  if (row === 'panel') panelActions[index.panel]?.open();
  else if (row === 'pills') PILLS[index.pills].open();
  else {
    const item = visible()[index.tiles];
    if (item) { recordUse(item.id); item.open(); }
  }
}
// The selection stays where it was: on the app just used, or on a button such as Settings.
onHomeReturn(() => {
  if (inInput) leaveInput();
  closePanel?.();
  paint();
});
onMenuKey(() => {
  if (inInput) leaveInput();
  closePanel?.();
  row = 'pills';
  paint();
});
window.addEventListener('keydown', e => {
  const key = e.keyCode;
  if (![37, 38, 39, 40, 13, 10009, 27].includes(key)) return;
  e.preventDefault();
  const back = key === 10009 || key === 27;
  if (inInput) { if (back) leaveInput(); return; }
  if (back) { closePanel?.(); return; }
  if (key === 13) { if (!e.repeat) activate(); return; }
  if (key === 37) index[row] = Math.max(0, index[row] - 1);
  if (key === 39) index[row] = Math.min(Math.max(0, count() - 1), index[row] + 1);
  if (row === 'panel' && (key === 38 || key === 40)) {
    const pills = [...$('panel-body').querySelectorAll('.pill')];
    const here = pills[index.panel]?.getBoundingClientRect();
    const others = pills.map((p, i) => ({ i, r: p.getBoundingClientRect() })).filter(({ r }) => here && (key === 40 ? r.top > here.top + 40 : r.top < here.top - 40));
    others.sort((a, b) => Math.abs(a.r.top - here.top) - Math.abs(b.r.top - here.top) || Math.abs(a.r.left - here.left) - Math.abs(b.r.left - here.left));
    if (others[0]) index.panel = others[0].i;
  }
  if (key === 38 && row === 'tiles') row = 'pills';
  if (key === 40 && row === 'pills') row = 'tiles';
  paint();
});
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { if (inInput) leaveInput(); } else { renderClock(); renderWeather(); renderTiles(); parkInput(); }
});

fitTo(1920, 1080);
(async () => {
  renderPills();
  renderClock();
  renderBackground();
  setInterval(renderClock, 5000);
  setInterval(renderWeather, 30 * 60_000);
  renderWeather();
  await loadSources();
  parkInput();
  await renderTiles();
})();
