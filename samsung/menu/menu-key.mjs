// Takes the remote's menu/settings button, so it opens My Home's menu instead of Samsung's settings.
// The Home button is reserved by Samsung and cannot be taken.
const codes = new Set();
const device = window.tizen?.tvinputdevice;
for (const name of ['Menu', 'Tools', 'Extra']) {
  try { device.registerKey(name); codes.add(device.getKey(name).code); } catch {}
}
export function onMenuKey(run) {
  window.addEventListener('keydown', e => {
    if (!codes.has(e.keyCode)) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    if (!e.repeat) run();
  }, true);
}
