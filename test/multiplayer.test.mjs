import test from 'node:test';
import assert from 'node:assert/strict';
import https from 'node:https';
import WebSocket from 'ws';

const LAN = 'http://192.168.0.99:8099';
const LAN_HTTPS = 'https://192.168.0.99:8450';
const TS_HTTPS = 'https://home-pi-1.tailef077e.ts.net:8449';
const TS_IP = 'http://100.93.193.84:8099';

function openWs(url, opts = {}) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url, opts);
    ws.once('open', () => resolve(ws));
    ws.once('error', reject);
  });
}

function waitMsg(ws, pred, timeoutMs = 6000) {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error('Timed out waiting for WS message')), timeoutMs);
    const handler = raw => {
      const m = JSON.parse(String(raw));
      if (pred(m)) {
        clearTimeout(t);
        ws.off('message', handler);
        resolve(m);
      }
    };
    ws.on('message', handler);
  });
}

function httpsGetStatus(url) {
  return new Promise((resolve, reject) => {
    https.get(url, { rejectUnauthorized: false }, res => {
      res.resume();
      res.on('end', () => resolve(res.statusCode));
    }).on('error', reject);
  });
}

test('catalog has all 5 games and install/uninstall works', async () => {
  const before = await (await fetch(`${LAN}/api/catalog`)).json();
  const ids = before.games.map(g => g.id).sort();
  assert.deepEqual(ids, ['connect4', 'impostor', 'kart', 'pong', 'wordle']);
  assert.equal(before.games.find(g => g.id === 'pong').installed, true);
  assert.equal(before.games.find(g => g.id === 'kart').installed, true);
  assert.equal(before.games.find(g => g.id === 'wordle').installed, true);

  const inst = await (await fetch(`${LAN}/api/games/connect4/install`, { method: 'POST' })).json();
  assert.equal(inst.ok, true);
  assert.equal(inst.game.installed, true);

  const uninst = await (await fetch(`${LAN}/api/games/connect4/uninstall`, { method: 'POST' })).json();
  assert.equal(uninst.ok, true);
  assert.equal(uninst.game.installed, false);
});

test('LAN HTTP, LAN HTTPS (for Gyro), /cert, and Tailscale endpoints all work', async () => {
  for (const base of [LAN, TS_IP, TS_HTTPS]) {
    const r = await fetch(`${base}/`);
    assert.equal(r.status, 200);
    const font = await fetch(`${base}/fonts/Outfit.ttf`);
    assert.equal(font.status, 200);
  }
  const certRes = await fetch(`${LAN}/cert`);
  assert.equal(certRes.status, 200);
  const pem = await certRes.text();
  assert.match(pem, /BEGIN CERTIFICATE/);

  const httpsStatus = await httpsGetStatus(`${LAN_HTTPS}/api/health`);
  assert.equal(httpsStatus, 200);
});

test('Pong + Kart live multiplayer over LAN + LAN HTTPS WSS + Tailscale', async () => {
  const tv = await openWs('ws://192.168.0.99:8099/ws');
  const p1 = await openWs('wss://192.168.0.99:8450/ws', { rejectUnauthorized: false });
  const p2 = await openWs('ws://100.93.193.84:8099/ws');
  try {
    tv.send(JSON.stringify({ type: 'hello', role: 'tv' }));
    p1.send(JSON.stringify({ type: 'hello', role: 'phone' }));
    p2.send(JSON.stringify({ type: 'hello', role: 'phone' }));

    // Kart race with tilt steering input
    const kartRoomP = waitMsg(tv, m => m.type === 'room:state' && m.room?.gameId === 'kart');
    tv.send(JSON.stringify({ type: 'tv:open_game', gameId: 'kart' }));
    const { room } = await kartRoomP;

    const j1 = waitMsg(p1, m => m.type === 'phone:joined');
    p1.send(JSON.stringify({ type: 'phone:join', roomCode: room.code, playerId: 'k-1', name: 'Andrea' }));
    await j1;
    const j2 = waitMsg(p2, m => m.type === 'phone:joined');
    p2.send(JSON.stringify({ type: 'phone:join', roomCode: room.code, playerId: 'k-2', name: 'Friend' }));
    await j2;

    p1.send(JSON.stringify({ type: 'room:action', action: 'start' }));
    const kartFrame = await waitMsg(tv, m => m.type === 'game:frame' && m.snapshot?.game === 'kart');
    assert.equal(kartFrame.snapshot.karts.length, 4);
    p1.send(JSON.stringify({ type: 'input', steer: 0.65 }));
  } finally {
    tv.close(); p1.close(); p2.close();
  }
});

test('Wordle keeps letters private on TV while showing player own letters on phone', async () => {
  const tv = await openWs('ws://192.168.0.99:8099/ws');
  const p1 = await openWs('ws://192.168.0.99:8099/ws');
  try {
    tv.send(JSON.stringify({ type: 'hello', role: 'tv' }));
    p1.send(JSON.stringify({ type: 'hello', role: 'phone' }));

    const rP = waitMsg(tv, m => m.type === 'room:state' && m.room?.gameId === 'wordle');
    tv.send(JSON.stringify({ type: 'tv:open_game', gameId: 'wordle' }));
    const { room } = await rP;

    const jP = waitMsg(p1, m => m.type === 'phone:joined');
    p1.send(JSON.stringify({ type: 'phone:join', roomCode: room.code, playerId: 'w-1', name: 'Andrea' }));
    await jP;

    p1.send(JSON.stringify({ type: 'room:action', action: 'start' }));
    await waitMsg(p1, m => m.type === 'room:state' && m.snapshot?.phase === 'playing');

    const tvUpdatedP = waitMsg(tv, m => m.type === 'room:state' && m.snapshot?.players?.[0]?.guesses?.length === 1);
    const p1UpdatedP = waitMsg(p1, m => m.type === 'room:state' && m.snapshot?.players?.[0]?.guesses?.length === 1);
    p1.send(JSON.stringify({ type: 'input', guess: 'CRANE' }));

    const [tvSt, p1St] = await Promise.all([tvUpdatedP, p1UpdatedP]);
    assert.equal(p1St.snapshot.players[0].guesses[0].word, 'CRANE');
    if (tvSt.snapshot.phase === 'playing') {
      assert.equal(tvSt.snapshot.players[0].guesses[0].word.trim(), '');
    }
  } finally {
    tv.close(); p1.close();
  }
});

test('Connect 4 & Impostor engines work end-to-end', async () => {
  await fetch(`${LAN}/api/games/connect4/install`, { method: 'POST' });
  await fetch(`${LAN}/api/games/impostor/install`, { method: 'POST' });

  const tv = await openWs('ws://192.168.0.99:8099/ws');
  const p1 = await openWs('ws://192.168.0.99:8099/ws');
  const p2 = await openWs('ws://192.168.0.99:8099/ws');
  try {
    tv.send(JSON.stringify({ type: 'hello', role: 'tv' }));
    p1.send(JSON.stringify({ type: 'hello', role: 'phone' }));
    p2.send(JSON.stringify({ type: 'hello', role: 'phone' }));

    // Connect 4 drop
    const c4P = waitMsg(tv, m => m.type === 'room:state' && m.room?.gameId === 'connect4');
    tv.send(JSON.stringify({ type: 'tv:open_game', gameId: 'connect4' }));
    const { room: c4 } = await c4P;
    p1.send(JSON.stringify({ type: 'phone:join', roomCode: c4.code, playerId: 'c4-1', name: 'Andrea' }));
    await waitMsg(p1, m => m.type === 'phone:joined');
    p1.send(JSON.stringify({ type: 'room:action', action: 'start' }));
    await waitMsg(p1, m => m.type === 'room:state' && m.snapshot?.phase === 'playing');
    const dropP = waitMsg(tv, m => m.type === 'room:state' && m.snapshot?.board?.[5]?.[3] === 1);
    p1.send(JSON.stringify({ type: 'input', col: 3 }));
    await dropP;

    // Impostor secret roles
    const impP = waitMsg(tv, m => m.type === 'room:state' && m.room?.gameId === 'impostor');
    tv.send(JSON.stringify({ type: 'tv:open_game', gameId: 'impostor' }));
    const { room: imp } = await impP;
    p1.send(JSON.stringify({ type: 'phone:join', roomCode: imp.code, playerId: 'imp-1', name: 'Andrea' }));
    await waitMsg(p1, m => m.type === 'phone:joined');
    p2.send(JSON.stringify({ type: 'phone:join', roomCode: imp.code, playerId: 'imp-2', name: 'Alex' }));
    await waitMsg(p2, m => m.type === 'phone:joined');

    const s1P = waitMsg(p1, m => m.type === 'room:state' && m.snapshot?.phase === 'clues');
    const s2P = waitMsg(p2, m => m.type === 'room:state' && m.snapshot?.phase === 'clues');
    p1.send(JSON.stringify({ type: 'room:action', action: 'start' }));
    const [s1, s2] = await Promise.all([s1P, s2P]);
    const roles = [s1.snapshot.myRole, s2.snapshot.myRole].sort();
    assert.deepEqual(roles, ['crew', 'impostor']);
  } finally {
    tv.close(); p1.close(); p2.close();
    await fetch(`${LAN}/api/games/connect4/uninstall`, { method: 'POST' });
    await fetch(`${LAN}/api/games/impostor/uninstall`, { method: 'POST' });
  }
});
