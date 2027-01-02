// Shows the games in Italian without changing the shared game code: text is translated
// as it reaches the page or the canvas. Must be imported before tv.js / phone.js.
import countries from '../../public/data/world-countries.json';

const param = new URLSearchParams(location.search).get('lang');
if (param) localStorage.setItem('tvgames_lang', param);
const saved = () => { try { return JSON.parse(localStorage.getItem('home_cfg'))?.lang; } catch { return null; } };
export const lang = (localStorage.getItem('tvgames_lang') || saved() || 'it') === 'en' ? 'en' : 'it';

const IT = {
  Games: 'Giochi', Play: 'Gioca', Live: 'Connesso', Offline: 'Non connesso', Join: 'Entra', Code: 'Codice', Name: 'Nome', Player: 'Giocatore',
  Paused: 'In pausa', Resume: 'Riprendi', Lobby: 'Sala', Rematch: 'Rivincita', Victory: 'Vittoria', Winner: 'Vincitore', Done: 'Fine', Complete: 'Finito', Draw: 'Pareggio',
  Open: 'Libero', Solo: 'Da solo', Win: 'Punti', Power: 'Bonus', On: 'Sì', Off: 'No', AI: 'CPU', Chill: 'Facile', Classic: 'Classico', Pro: 'Difficile', Turbo: 'Turbo',
  Laps: 'Giri', Items: 'Oggetti', Track: 'Pista', Grand: 'Grande', Oval: 'Ovale', Rounds: 'Round', Time: 'Tempo', Timer: 'Tempo', Mode: 'Modalità',
  'TV Remote': 'Telecomando', 'AI (chill)': 'CPU (facile)', 'AI (classic)': 'CPU (classico)', 'AI (pro)': 'CPU (difficile)', 'Connect 4': 'Forza 4', Impostor: 'Impostore', IMPOSTOR: 'IMPOSTORE',
  Left: 'Sinistra', Right: 'Destra', 'No Item': 'Nessun oggetto', Drift: 'Derapa', TURBO: 'TURBO', MINE: 'MINA', SHIELD: 'SCUDO', 'Your Turn': 'Tocca a te', Waiting: 'Attendi', 'Tap Play': 'Premi Gioca',
  Category: 'Categoria', 'Tap to peek': 'Tocca per vedere', Ready: 'Pronto', Send: 'Invia', Go: 'Vai', Exit: 'Esci', Tilt: 'Inclina', Screen: 'Schermo', Share: 'Condividi', Vote: 'Vota', Clues: 'Indizi', Reveal: 'Soluzione', Crew: 'Gruppo',
  '1-word clue': 'Indizio di una parola', 'Country…': 'Paese…', 'Join on phone to type guesses': 'Entra con il telefono per giocare', 'Check your phone': 'Guarda il telefono', 'Submit a 1-word clue': 'Invia un indizio di una parola',
  Reconnecting: 'Riconnessione', 'Connecting…': 'Connessione…', Error: 'Errore', '5 letters': '5 lettere', '5 letters required': 'Servono 5 lettere', '4-letter code': 'Codice di 4 lettere', 'Clue sent': 'Indizio inviato', 'Country not found': 'Paese non trovato',
  'Hold the phone like a steering wheel': 'Tieni il telefono come un volante',
  Soft: 'Morbido', Normal: 'Normale', Quick: 'Rapido',
  'Tilt off': 'Inclinazione disattivata', 'Tilt steering on': 'Inclinazione attiva', 'Motion permission denied': 'Permesso di movimento negato', 'Gyro unavailable': 'Giroscopio non disponibile', 'Link copied': 'Link copiato',
  'Need at least 2 players': 'Servono almeno 2 giocatori', 'No active TV room': 'Nessuna partita aperta sulla TV', 'Scan the QR code on the TV': 'Inquadra il codice QR sulla TV', 'Impostor escaped': 'L’impostore è sfuggito',
  Food: 'Cibo', Place: 'Luogo', City: 'Città', Movie: 'Film', Object: 'Oggetto', Airport: 'Aeroporto', Library: 'Biblioteca', Subway: 'Metropolitana', Casino: 'Casinò', Stadium: 'Stadio', Museum: 'Museo', Beach: 'Spiaggia', Hospital: 'Ospedale',
  London: 'Londra', Rome: 'Roma', Paris: 'Parigi', Seoul: 'Seul', Jaws: 'Lo squalo', Surfing: 'Surf', Boxing: 'Pugilato', Chess: 'Scacchi', Skiing: 'Sci', Archery: 'Tiro con l’arco',
  Guitar: 'Chitarra', Compass: 'Bussola', Telescope: 'Telescopio', Umbrella: 'Ombrello', Camera: 'Fotocamera', Drone: 'Drone', Anchor: 'Ancora', Violin: 'Violino'
};
const PATTERNS = [
  [/^(\d+) Rd$/, '$1 round'], [/^(\d+) pts$/, '$1 punti'], [/^L(\d+\/\d+)$/, 'G$1'], [/^Word: (.+)$/, 'Parola: $1'], [/^Voted (.+)$/, 'Hai votato $1'],
  [/^Adjacent (.+)$/, 'Confina $1'], [/^Room full \((\d+) max\)$/, 'Partita piena (massimo $1)'], [/^Room (\S+) not found$/, 'Partita $1 non trovata'],
  [/^Scan the QR code: 1 phone needed$/, 'Inquadra il codice QR: serve 1 telefono'], [/^Scan the QR code: (\d+) phones needed$/, 'Inquadra il codice QR: servono $1 telefoni']
];
const words = new Map(Object.entries(IT));

const SPECIAL = { FRA: 'FR', NOR: 'NO', KOS: 'XK', 'CN-TW': 'TW' };
if (lang === 'it') {
  const names = new Intl.DisplayNames(['it'], { type: 'region', fallback: 'none' });
  for (const c of countries) {
    let it;
    try { it = names.of(SPECIAL[c.id] || c.id); } catch {}
    if (!it) continue;
    c.aliases = [...(c.aliases || []), it]; // guesses can be typed in Italian or English
    words.set(c.name, it);
    for (const n of [10, 11]) if (c.name.length > n) words.set(c.name.slice(0, n), it.slice(0, n)); // the canvas shortens long names
  }
}

function one(text) {
  if (words.has(text)) return words.get(text);
  for (const [re, to] of PATTERNS) if (re.test(text)) return text.replace(re, to);
  const caught = /^(.+) caught$/.exec(text);
  if (caught) return `${one(caught[1])} scoperto`;
  const guessed = /^Already guessed (.+)$/.exec(text);
  if (guessed) return `Già provato: ${one(guessed[1])}`;
  return text;
}
export function translate(text) {
  if (lang !== 'it' || !/[A-Za-z]{2}|L\d/.test(text)) return text;
  const [, before, core, after] = /^(\s*)([\s\S]*?)(\s*)$/.exec(text);
  const whole = one(core);
  if (whole !== core) return before + whole + after;
  return before + core.split(/(\s+·\s+|: )/).map(one).join('') + after;
}

if (lang === 'it') {
  document.documentElement.lang = 'it';
  const proto = CanvasRenderingContext2D.prototype;
  for (const fn of ['fillText', 'measureText']) {
    const original = proto[fn];
    proto[fn] = function (text, ...rest) { return original.call(this, translate(String(text)), ...rest); };
  }
  const fix = node => {
    if (node.nodeType === 3) {
      const t = translate(node.nodeValue);
      if (t !== node.nodeValue) node.nodeValue = t;
    } else if (node.nodeType === 1 && !['SCRIPT', 'STYLE'].includes(node.tagName)) {
      if (node.placeholder) { const t = translate(node.placeholder); if (t !== node.placeholder) node.placeholder = t; }
      node.childNodes.forEach(fix);
    }
  };
  fix(document.body);
  new MutationObserver(list => { for (const m of list) { if (m.type === 'characterData') fix(m.target); else m.addedNodes.forEach(fix); } })
    .observe(document.body, { childList: true, subtree: true, characterData: true });
}
