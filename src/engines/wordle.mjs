// Authoritative Multiplayer Wordle Race Engine (1-6 players)
// TV sees spoiler-free colored tile patterns; each phone sees its own letters + keyboard states.

const WORDS = [
  'ABOUT','ABOVE','ACTOR','ACUTE','ADMIT','ADOPT','ADULT','AFTER','AGAIN','AGENT','AGREE','AHEAD','ALARM','ALBUM','ALERT',
  'ALIKE','ALIVE','ALLOW','ALONE','ALONG','ALTER','AMONG','ANGER','ANGLE','ANGRY','APART','APPLE','APPLY','ARENA','ARGUE',
  'ARISE','ARRAY','ASIDE','ASSET','AUDIO','AUDIT','AVOID','AWARD','AWARE','BADLY','BAKER','BASIC','BASIS','BEACH','BEGAN',
  'BEGIN','BEGUN','BEING','BELOW','BENCH','BIRTH','BLACK','BLAME','BLANK','BLAST','BLIND','BLOCK','BLOOD','BOARD','BOOST',
  'BOOTH','BOUND','BRAIN','BRAND','BREAD','BREAK','BREED','BRIEF','BRING','BROAD','BROKE','BROWN','BUILD','BUILT','BUYER',
  'CABLE','CALIF','CARRY','CATCH','CAUSE','CHAIN','CHAIR','CHART','CHASE','CHEAP','CHECK','CHEST','CHIEF','CHILD','CHINA',
  'CHOSE','CIVIL','CLAIM','CLASS','CLEAN','CLEAR','CLICK','CLOCK','CLOSE','COACH','COAST','COULD','COUNT','COURT','COVER',
  'CRAFT','CRASH','CREAM','CRIME','CROSS','CROWD','CROWN','CURVE','CYCLE','DAILY','DANCE','DATED','DEALT','DEATH','DEBUT',
  'DELAY','DEPTH','DOING','DOUBT','DOZEN','DRAFT','DRAMA','DRAWN','DREAM','DRESS','DRILL','DRINK','DRIVE','DROVE','DYING',
  'EAGER','EARLY','EARTH','EIGHT','ELITE','EMPTY','ENEMY','ENJOY','ENTER','ENTRY','EQUAL','ERROR','EVENT','EVERY','EXACT',
  'EXIST','EXTRA','FAITH','FALSE','FAULT','FIBER','FIELD','FIFTH','FIFTY','FIGHT','FINAL','FIRST','FIXED','FLASH','FLEET',
  'FLOOR','FLUID','FOCUS','FORCE','FORTH','FORTY','FORUM','FOUND','FRAME','FRANK','FRAUD','FRESH','FRONT','FRUIT','FULLY',
  'FUNNY','GIANT','GIVEN','GLASS','GLOBE','GOING','GRACE','GRADE','GRAND','GRANT','GRASS','GREAT','GREEN','GROSS','GROUP',
  'GROWN','GUARD','GUESS','GUEST','GUIDE','HAPPY','HEART','HEAVY','HENCE','HORSE','HOTEL','HOUSE','HUMAN','IDEAL','IMAGE',
  'INDEX','INNER','INPUT','ISSUE','JOINT','JUDGE','KNOWN','LABEL','LARGE','LASER','LATER','LAUGH','LAYER','LEARN','LEASE',
  'LEAST','LEAVE','LEGAL','LEVEL','LIGHT','LIMIT','LINKS','LIVES','LOCAL','LOGIC','LOOSE','LOWER','LUCKY','LUNCH','LYING',
  'MAGIC','MAJOR','MAKER','MARCH','MATCH','MAYBE','MAYOR','MEANT','MEDIA','METAL','MIGHT','MINOR','MINUS','MIXED','MODEL',
  'MONEY','MONTH','MORAL','MOTOR','MOUNT','MOUSE','MOUTH','MOVIE','MUSIC','NEEDS','NEVER','NEWLY','NIGHT','NOISE','NORTH',
  'NOTED','NOVEL','NURSE','OCCUR','OCEAN','OFFER','OFTEN','ORDER','OTHER','OUGHT','PAINT','PANEL','PAPER','PARTY','PEACE',
  'PHASE','PHONE','PHOTO','PIECE','PILOT','PITCH','PLACE','PLAIN','PLANE','PLANT','PLATE','POINT','POUND','POWER','PRESS',
  'PRICE','PRIDE','PRIME','PRINT','PRIOR','PRIZE','PROOF','PROUD','PROVE','QUEEN','QUICK','QUIET','QUITE','RADIO','RAISE',
  'RANGE','RAPID','RATIO','REACH','REACT','READY','REFER','RIGHT','RIVAL','RIVER','ROBIN','ROBOT','ROGER','ROMAN','ROUGH',
  'ROUND','ROUTE','ROYAL','RURAL','SCALE','SCENE','SCOPE','SCORE','SENSE','SERVE','SEVEN','SHALL','SHAPE','SHARE','SHARP',
  'SHEET','SHELF','SHELL','SHIFT','SHIRT','SHOCK','SHOOT','SHORT','SHOWN','SIGHT','SINCE','SIXTH','SIXTY','SIZED','SKILL',
  'SLEEP','SLIDE','SMALL','SMART','SMILE','SMITH','SMOKE','SOLID','SOLVE','SORRY','SOUND','SOUTH','SPACE','SPARE','SPEAK',
  'SPEED','SPEND','SPENT','SPLIT','SPOKE','SPORT','STAFF','STAGE','STAKE','STAND','START','STATE','STEAM','STEEL','STICK',
  'STILL','STOCK','STONE','STOOD','STORE','STORM','STORY','STRIP','STUCK','STUDY','STUFF','STYLE','SUGAR','SUITE','SUPER',
  'SWEET','TABLE','TAKEN','TASTE','TAXES','TEACH','TEETH','THANK','THEFT','THEIR','THEME','THERE','THESE','THICK','THING',
  'THINK','THIRD','THOSE','THREE','THREW','THROW','TIGHT','TIMES','TIRED','TITLE','TODAY','TOPIC','TOTAL','TOUCH','TOUGH',
  'TOWER','TRACK','TRADE','TRAIN','TREAT','TREND','TRIAL','TRIED','TRIES','TRUCK','TRULY','TRUST','TRUTH','TWICE','UNDER',
  'UNDUE','UNION','UNITY','UNTIL','UPPER','UPSET','URBAN','USAGE','USUAL','VALID','VALUE','VIDEO','VIRUS','VISIT','VITAL',
  'VOICE','WASTE','WATCH','WATER','WHEEL','WHERE','WHICH','WHILE','WHITE','WHOLE','WHOSE','WOMAN','WORLD','WORRY','WORSE',
  'WORST','WORTH','WOULD','WOUND','WRITE','WRONG','WROTE','YIELD','YOUNG','YOUTH','ZEBRA','PIZZA','TIGER','FLAME','SPARK'
];

function evaluateGuess(guess, secret) {
  const res = ['miss', 'miss', 'miss', 'miss', 'miss'];
  const counts = {};
  for (let i = 0; i < 5; i++) {
    if (guess[i] === secret[i]) {
      res[i] = 'exact';
    } else {
      counts[secret[i]] = (counts[secret[i]] || 0) + 1;
    }
  }
  for (let i = 0; i < 5; i++) {
    if (res[i] === 'exact') continue;
    const ch = guess[i];
    if (counts[ch] > 0) {
      res[i] = 'present';
      counts[ch] -= 1;
    }
  }
  return res;
}

export class WordleEngine {
  constructor(room) {
    this.room = room;
    this.tickRate = 4;
    this.maxPlayers = 6;
    this.settings = { rounds: 3, timeLimit: 120 };
    this.phase = 'lobby'; // lobby | playing | roundEnd | gameover
    this.round = 0;
    this.secret = '';
    this.timeLeft = 120;
    this.players = new Map();
    this.winner = null;
    this.events = [];
    this.syncPlayers();
  }

  updateSettings(patch = {}) {
    if ([1, 3, 5].includes(Number(patch.rounds))) this.settings.rounds = Number(patch.rounds);
    if ([90, 120, 180].includes(Number(patch.timeLimit))) this.settings.timeLimit = Number(patch.timeLimit);
  }

  syncPlayers() {
    const humans = this.room.getActivePlayers().slice(0, this.maxPlayers);
    const keep = new Set();
    humans.forEach((p, idx) => {
      keep.add(p.id);
      p.slot = idx;
      p.color = idx === 0 ? '#FF4D1A' : '#FFFFFF';
      if (!this.players.has(p.id)) {
        this.players.set(p.id, {
          id: p.id,
          name: p.name,
          score: 0,
          guesses: [], // { word, states }
          solved: false,
          failed: false,
          solvedAt: null,
          keyStates: {}
        });
      } else {
        this.players.get(p.id).name = p.name;
      }
    });
    for (const id of Array.from(this.players.keys())) {
      if (!keep.has(id)) this.players.delete(id);
    }
  }

  startMatch() {
    this.syncPlayers();
    this.round = 0;
    this.winner = null;
    for (const p of this.players.values()) p.score = 0;
    this.startRound();
  }

  startRound() {
    this.round += 1;
    this.secret = WORDS[Math.floor(Math.random() * WORDS.length)];
    this.timeLeft = this.settings.timeLimit;
    this.phase = 'playing';
    for (const p of this.players.values()) {
      p.guesses = [];
      p.solved = false;
      p.failed = false;
      p.solvedAt = null;
      p.keyStates = {};
    }
    this.events.push({ type: 'roundStart', round: this.round });
  }

  togglePause() {
    if (this.phase === 'roundEnd') {
      if (this.round >= this.settings.rounds) this.finishMatch();
      else this.startRound();
    }
  }

  returnToLobby() {
    this.phase = 'lobby';
  }

  handleInput(playerId, input) {
    if (this.phase !== 'playing') return;
    const p = this.players.get(playerId);
    if (!p || p.solved || p.failed) return;

    const word = String(input.guess || '').trim().toUpperCase();
    if (!/^[A-Z]{5}$/.test(word)) {
      this.room.sendToPlayer(playerId, { type: 'error', message: '5 letters required' });
      return;
    }

    const states = evaluateGuess(word, this.secret);
    p.guesses.push({ word, states });

    const rank = { miss: 1, present: 2, exact: 3 };
    for (let i = 0; i < 5; i++) {
      const ch = word[i];
      if (!p.keyStates[ch] || rank[states[i]] > rank[p.keyStates[ch]]) {
        p.keyStates[ch] = states[i];
      }
    }

    if (word === this.secret) {
      p.solved = true;
      p.solvedAt = Date.now();
      const firstBonus = Array.from(this.players.values()).filter(x => x.solved).length === 1 ? 2 : 0;
      const attemptBonus = Math.max(1, 7 - p.guesses.length);
      p.score += attemptBonus + firstBonus;
      this.events.push({ type: 'solved', playerId: p.id, name: p.name, attempts: p.guesses.length });
    } else if (p.guesses.length >= 6) {
      p.failed = true;
    }

    // Check if everyone finished
    const allDone = this.players.size > 0 && Array.from(this.players.values()).every(x => x.solved || x.failed);
    if (allDone) {
      this.endRound();
    } else {
      this.room.broadcastRoomState();
    }
  }

  endRound() {
    if (this.round >= this.settings.rounds) {
      this.finishMatch();
    } else {
      this.phase = 'roundEnd';
      this.timeLeft = 6;
      this.room.broadcastRoomState();
    }
  }

  finishMatch() {
    this.phase = 'gameover';
    const sorted = Array.from(this.players.values()).sort((a, b) => b.score - a.score);
    this.winner = sorted[0]?.name || 'Complete';
    this.events.push({ type: 'win', winner: this.winner });
    this.room.onMatchFinished({ winners: [this.winner], secret: this.secret });
    this.room.broadcastRoomState();
  }

  step(dt) {
    this.events = [];
    if (this.phase === 'playing') {
      this.timeLeft = Math.max(0, this.timeLeft - dt);
      if (this.timeLeft <= 0) this.endRound();
    } else if (this.phase === 'roundEnd') {
      this.timeLeft = Math.max(0, this.timeLeft - dt);
      if (this.timeLeft <= 0) {
        this.startRound();
        this.room.broadcastRoomState();
      }
    }
  }

  getSnapshot(viewerPlayerId = null) {
    const revealAll = this.phase === 'roundEnd' || this.phase === 'gameover';
    return {
      game: 'wordle',
      phase: this.phase,
      round: this.round,
      totalRounds: this.settings.rounds,
      timeLeft: Math.ceil(this.timeLeft),
      settings: this.settings,
      secret: revealAll ? this.secret : null,
      winner: this.winner,
      players: Array.from(this.players.values()).map(p => ({
        id: p.id,
        name: p.name,
        score: p.score,
        solved: p.solved,
        failed: p.failed,
        guesses: p.guesses.map(g => ({
          word: (revealAll || viewerPlayerId === p.id) ? g.word : '     ',
          states: g.states
        })),
        keyStates: viewerPlayerId === p.id ? p.keyStates : undefined
      })),
      events: this.events
    };
  }
}
