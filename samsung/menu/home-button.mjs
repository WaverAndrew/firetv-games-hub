// Samsung reserves the Home button, so an app never sees it. Instead My Home stays awake behind
// other apps (background-support in config.xml), asks the TV which app is in front, and comes
// forward whenever that is Samsung's home screen.
// Idea from XanderView (MIT, github.com/xela19115/XanderView), which uses the same TV function.
//
// The only way to Samsung's screen is the Samsung button in the menu, which closes My Home.
// (Pressing Home twice used to work too, but Samsung's screen can also reappear by itself.)
const SAMSUNG_HOME = 'com.samsung.tv.csfs';
const LOOK_EVERY_MS = 100;
const RETRY_MS = 3000; // longer than a launch takes, or a second one could land on an app opened meanwhile
const KEY = 'home_back_at';
let whenBack = () => {};
let leaving = false;

// Call before closing My Home on purpose, so that it does not reopen itself.
export const leave = () => { leaving = true; };

// Runs when the Home button brought the app back, with true if My Home itself was in front before.
// The page is kept, not reloaded, so this is quick.
export const onHomeReturn = run => { whenBack = run; };

// The last changes of the app in front, kept on the TV only, to find out what happened afterwards.
function note(text) {
  try {
    const log = JSON.parse(localStorage.getItem('front_log') || '[]');
    log.push(`${Date.now()} ${text}`);
    localStorage.setItem('front_log', JSON.stringify(log.slice(-40)));
  } catch {}
}

// The TV slows a hidden page's own timers, by several seconds when it is busy. A worker's timer
// keeps its pace, so the return starts much sooner.
function every(ms, run) {
  try {
    const worker = new Worker(URL.createObjectURL(new Blob([`setInterval(() => postMessage(0), ${ms})`])));
    let fallback = 0;
    worker.onmessage = run;
    worker.onerror = () => { fallback ||= setInterval(run, ms); };
  } catch { setInterval(run, ms); }
}

function watch(app, self) {
  let previous = self;
  let launchedAt = 0;
  document.addEventListener('visibilitychange', () => note(document.hidden ? 'hidden' : 'visible'));
  let from = self;     // what was in front before Samsung's screen
  let returns = [];
  let restUntil = 0;
  every(LOOK_EVERY_MS, () => {
    let front;
    try { front = window.webapis.appcommon.getForegroundAppId(); } catch { return; }
    if (!front || leaving) return;
    const now = Date.now();
    if (front !== previous) note(front);
    if (front === SAMSUNG_HOME) {
      if (now > restUntil && (previous !== SAMSUNG_HOME || now - launchedAt > RETRY_MS)) {
        launchedAt = now;
        try { app.launch(self); } catch {}
      }
    } else if (front === self) {
      if (launchedAt && previous === SAMSUNG_HOME) {
        // Samsung's screen can reappear by itself just after a return: then leave the page as it is.
        const backAt = Number(sessionStorage.getItem(KEY)) || 0;
        const fromSelf = from === self;
        sessionStorage.setItem(KEY, now); // kept when moving between the menu and the games
        returns = [...returns.filter(t => now - t < 20_000), now];
        if (returns.length > 6) { restUntil = now + 10_000; returns = []; note('resting'); } // never fight the TV forever
        window.focus();
        if (!fromSelf || now - backAt > 6000) whenBack(fromSelf);
      }
      launchedAt = 0;
      from = self;
    } else from = front;
    previous = front;
  });
}

const app = window.tizen?.application;
if (app) {
  const script = document.createElement('script');
  script.src = '$WEBAPIS/webapis/webapis.js'; // provided by the TV
  script.onload = () => watch(app, app.getCurrentApplication().appInfo.id);
  document.head.append(script);
}
