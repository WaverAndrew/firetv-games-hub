// Lets a phone customise the menu. Only reachable while the Customize panel is open.
import { Peer } from 'peerjs';
import { BACKGROUNDS } from '../menu/home-apps.mjs';
import { LANGUAGES, textFor } from '../menu/home-i18n.mjs';
import { deletePicture, listPictures, saveConfig, setPicture } from '../menu/home-store.mjs';

const MAX_PICTURE = 4_000_000;
let id = localStorage.getItem('home_setup_id');
if (!id) {
  id = 'tvhome-' + Array.from(crypto.getRandomValues(new Uint8Array(12)), b => b.toString(16).padStart(2, '0')).join('');
  localStorage.setItem('home_setup_id', id);
}
export const setupUrl = lang => `${PHONE_URL}setup.html?lang=${lang}&tv=${id}`;

// Accept only known settings with the expected shape.
function applyPatch(cfg, patch, ids) {
  const list = v => Array.isArray(v) ? [...new Set(v)].filter(x => ids.includes(x)) : null;
  if (typeof patch.name === 'string') cfg.name = patch.name.trim().slice(0, 24);
  if (BACKGROUNDS.includes(patch.bg)) cfg.bg = patch.bg;
  if (Object.keys(LANGUAGES).includes(patch.lang)) cfg.lang = patch.lang;
  if (['usage', 'manual'].includes(patch.sort)) cfg.sort = patch.sort;
  if (list(patch.order)) cfg.order = list(patch.order);
  if (list(patch.hidden)) cfg.hidden = list(patch.hidden);
  if (patch.city === null) cfg.city = null;
  else if (patch.city && Number.isFinite(patch.city.lat) && Number.isFinite(patch.city.lon)) {
    cfg.city = { name: String(patch.city.name).slice(0, 40), lat: patch.city.lat, lon: patch.city.lon };
  }
}

export function openSetup({ cfg, getItems, onChange, onStatus }) {
  let closed = false;
  let peer = null;
  let retry = null;
  const ids = getItems().map(i => i.id);
  const t = key => textFor(cfg.lang)[key];
  const sendState = async conn => conn.send(JSON.stringify({
    type: 'state', cfg, items: getItems().map(({ id: itemId, name }) => ({ id: itemId, name })), pictures: await listPictures()
  }));

  const serve = conn => {
    const incoming = {};
    conn.on('open', () => { onStatus(t('phoneConnected')); sendState(conn); });
    conn.on('data', async raw => {
      try {
        const msg = JSON.parse(raw);
        if (msg.type === 'set') { applyPatch(cfg, msg.cfg || {}, ids); saveConfig(cfg); }
        else if (msg.type === 'picture' && (msg.key === 'bg' || ids.includes(msg.key))) {
          const data = (msg.part === 0 ? '' : incoming[msg.key] || '') + msg.data;
          if (data.length > MAX_PICTURE) { delete incoming[msg.key]; return; }
          incoming[msg.key] = data;
          if (!msg.last) return;
          delete incoming[msg.key];
          if (!/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(data)) return;
          await setPicture(msg.key, data);
          if (msg.key === 'bg') { cfg.bg = 'photo'; saveConfig(cfg); }
        } else if (msg.type === 'remove-picture') {
          await deletePicture(msg.key);
          if (msg.key === 'bg' && cfg.bg === 'photo') { cfg.bg = 'glow'; saveConfig(cfg); }
        } else return;
        await onChange();
        sendState(conn);
      } catch (err) {
        conn.send(JSON.stringify({ type: 'error', message: err.message || 'Could not save' }));
      }
    });
  };
  const open = () => {
    if (closed) return;
    peer = new Peer(id);
    peer.on('open', () => onStatus(t('ready')));
    peer.on('connection', serve);
    peer.on('error', err => {
      if (closed || ['peer-unavailable', 'webrtc'].includes(err.type)) return;
      onStatus(t('connecting'));
      peer.destroy();
      clearTimeout(retry);
      retry = setTimeout(open, 3000);
    });
  };
  open();
  return () => { closed = true; clearTimeout(retry); peer?.destroy(); };
}
