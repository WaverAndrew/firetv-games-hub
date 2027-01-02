// Phone page that customises the TV menu. Photos go straight to the TV, not to a server.
import { Peer } from 'peerjs';
import { BACKGROUNDS } from '../menu/home-apps.mjs';
import { LANGUAGES, textFor } from '../menu/home-i18n.mjs';

const $ = id => document.getElementById(id);
const params = new URLSearchParams(location.search);
const tvId = params.get('tv');
let lang = params.get('lang');
const t = key => textFor(lang)[key];
const status = text => { $('status').textContent = text; };
let conn = null;
let state = null;

function applyLanguage() {
  document.documentElement.lang = lang === 'en' ? 'en' : 'it';
  document.title = t('title');
  document.querySelectorAll('[data-t]').forEach(el => { el.textContent = t(el.dataset.t); });
  $('name').ariaLabel = t('name');
  $('city').ariaLabel = t('city');
}

const send = msg => conn?.open && conn.send(JSON.stringify(msg));
const set = cfg => send({ type: 'set', cfg });

function connect() {
  if (!tvId) { status(t('openTv')); return; }
  const peer = new Peer();
  let over = false;
  const again = () => {
    if (over) return;
    over = true;
    $('form').disabled = true;
    status(t('lost'));
    peer.destroy();
    setTimeout(connect, 3000);
  };
  const timer = setTimeout(again, 15000);
  peer.on('error', again);
  peer.on('open', () => {
    conn = peer.connect(tvId, { serialization: 'raw', reliable: true });
    conn.on('open', () => { clearTimeout(timer); status(t('connected')); });
    conn.on('close', again);
    conn.on('data', raw => {
      const msg = JSON.parse(raw);
      if (msg.type === 'error') status(msg.message);
      if (msg.type === 'state') { const first = !state; state = msg; lang = msg.cfg.lang; applyLanguage(); $('form').disabled = false; status(t('connected')); render(first); }
    });
  });
}

// Shrinks the photo to what the TV needs before sending it in small pieces.
async function sendPicture(key, file, width, height) {
  if (!file) return;
  status(t('sending'));
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const scale = Math.max(width / img.naturalWidth, height / img.naturalHeight);
    const canvas = Object.assign(document.createElement('canvas'), { width, height });
    const w = img.naturalWidth * scale, h = img.naturalHeight * scale;
    canvas.getContext('2d').drawImage(img, (width - w) / 2, (height - h) / 2, w, h);
    const data = canvas.toDataURL('image/jpeg', 0.82);
    const size = 15000;
    for (let i = 0, part = 0; i < data.length; i += size, part++) {
      while (conn.dataChannel?.bufferedAmount > 500_000) await new Promise(r => setTimeout(r, 30));
      send({ type: 'picture', key, part, last: i + size >= data.length, data: data.slice(i, i + size) });
    }
  } catch { status(t('badPhoto')); }
  finally { URL.revokeObjectURL(url); }
}

const button = (text, onclick, cls = '') => Object.assign(document.createElement('button'), { type: 'button', textContent: text, onclick, className: cls });

function render(first) {
  const { cfg, items, pictures } = state;
  if (first) { $('name').value = cfg.name; $('city').value = cfg.city?.name || ''; }
  $('bgs').replaceChildren(...BACKGROUNDS.filter(k => k !== 'photo' || pictures.includes('bg'))
    .map(k => button(t(k), () => set({ bg: k }), cfg.bg === k ? 'on' : '')));
  $('langs').replaceChildren(...Object.entries(LANGUAGES).map(([k, name]) => button(name, () => set({ lang: k }), cfg.lang === k ? 'on' : '')));
  const list = items; // already in the order shown on the TV
  $('sorts').replaceChildren(button(t('byUse'), () => set({ sort: 'usage' }), cfg.sort === 'usage' ? 'on' : ''),
    button(t('manual'), () => set({ sort: 'manual', order: list.map(x => x.id) }), cfg.sort === 'manual' ? 'on' : ''));
  const move = (i, by) => { const ids = list.map(x => x.id); [ids[i], ids[i + by]] = [ids[i + by], ids[i]]; set({ sort: 'manual', order: ids }); };
  $('apps').replaceChildren(...list.map((item, i) => {
    const line = document.createElement('div');
    const hidden = cfg.hidden.includes(item.id);
    line.className = 'app' + (hidden ? ' off' : '');
    line.append(Object.assign(document.createElement('span'), { textContent: item.name }));
    const up = button('↑', () => move(i, -1)); up.disabled = i === 0; up.ariaLabel = `${t('up')}: ${item.name}`;
    const down = button('↓', () => move(i, 1)); down.disabled = i === list.length - 1; down.ariaLabel = `${t('down')}: ${item.name}`;
    line.append(up, down, button(hidden ? t('show') : t('hide'), () => set({ hidden: hidden ? cfg.hidden.filter(x => x !== item.id) : [...cfg.hidden, item.id] })));
    if (pictures.includes(item.id)) line.append(button(t('reset'), () => send({ type: 'remove-picture', key: item.id })));
    else {
      const label = Object.assign(document.createElement('label'), { className: 'btn', textContent: t('photoBtn') });
      const file = Object.assign(document.createElement('input'), { type: 'file', accept: 'image/*' });
      file.onchange = () => sendPicture(item.id, file.files[0], 720, 404);
      label.append(file);
      line.append(label);
    }
    return line;
  }));
}

$('bg-file').onchange = e => { sendPicture('bg', e.target.files[0], 1920, 1080); e.target.value = ''; };
$('save-name').onclick = () => set({ name: $('name').value });
$('find-city').onclick = async () => {
  try {
    const q = encodeURIComponent($('city').value.trim());
    const language = lang === 'en' ? 'en' : 'it';
    const { results = [] } = await (await fetch(`https://geocoding-api.open-meteo.com/v1/search?count=5&language=${language}&name=${q}`)).json();
    if (!results.length) status(t('noCity'));
    $('cities').replaceChildren(...results.map(r => button([r.name, r.admin1, r.country_code].filter(Boolean).join(', '), () => {
      set({ city: { name: r.name, lat: r.latitude, lon: r.longitude } });
      $('city').value = r.name;
      $('cities').replaceChildren();
    })));
  } catch { status(t('cityError')); }
};
applyLanguage();
status(t('connecting'));
connect();
