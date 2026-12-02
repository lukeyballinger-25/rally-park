// How players talk to each other. Two versions with the same shape:
//   Firebase Realtime Database (the real thing)
//   BroadcastChannel (browser tabs on one computer, for testing: add ?net=local to the URL)
//
// transport.join(mapId, me)  -> { lobby, n } and starts events
// transport.send(stateString), transport.update(me), transport.leave()
// events: onPlayer(pid, info), onState(pid, string), onLeave(pid)

import { FIREBASE_CONFIG, MAX_PLAYERS } from './config.js';

const FB = 'https://www.gstatic.com/firebasejs/10.12.2/';
const newId = () => Math.random().toString(36).slice(2, 10);
const timeout = (p, ms, what) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error(`${what} timed out`)), ms))]);

export function pickTransport(params) {
  if (params.get('net') === 'local') return localTransport();
  if (FIREBASE_CONFIG) return firebaseTransport();
  return null;
}

function firebaseTransport() {
  let db, F, pid = newId(), base = null, unsubs = [], meRef, stateRef;
  const t = {
    kind: 'online', pid,
    onPlayer() {}, onState() {}, onLeave() {},
    async join(mapId, me) {
      if (!db) {
        const app = await import(FB + 'firebase-app.js');
        F = await import(FB + 'firebase-database.js');
        db = F.getDatabase(app.initializeApp(FIREBASE_CONFIG));
      }
      // first lobby for this map with room in it
      let n = 1;
      for (; n < 50; n++) {
        const snap = await timeout(F.get(F.ref(db, `v1/lobbies/${mapId}-${n}/players`)), 8000, 'Connecting');
        if (snap.size < MAX_PLAYERS) break;
      }
      base = `v1/lobbies/${mapId}-${n}`;
      meRef = F.ref(db, `${base}/players/${pid}`);
      stateRef = F.ref(db, `${base}/state/${pid}`);
      await F.onDisconnect(meRef).remove();
      await F.onDisconnect(stateRef).remove();
      await F.set(meRef, { name: me.name, car: me.car, t: F.serverTimestamp() });
      const players = F.ref(db, `${base}/players`), states = F.ref(db, `${base}/state`);
      const each = (fn) => (snap) => { if (snap.key !== pid) fn(snap.key, snap.val()); };
      unsubs = [
        F.onChildAdded(players, each((k, v) => t.onPlayer(k, v))),
        F.onChildChanged(players, each((k, v) => t.onPlayer(k, v))),
        F.onChildRemoved(players, each((k) => t.onLeave(k))),
        F.onChildAdded(states, each((k, v) => t.onState(k, v))),
        F.onChildChanged(states, each((k, v) => t.onState(k, v))),
      ];
      return { lobby: `${mapId}-${n}`, n };
    },
    send(s) { if (stateRef) F.set(stateRef, s).catch(() => {}); },
    update(me) { if (meRef) F.update(meRef, { name: me.name, car: me.car }).catch(() => {}); },
    leave() {
      unsubs.forEach((u) => u()); unsubs = [];
      if (meRef) { F.onDisconnect(meRef).cancel(); F.onDisconnect(stateRef).cancel(); F.remove(meRef); F.remove(stateRef); }
      meRef = stateRef = null;
    },
  };
  return t;
}

function localTransport() {
  let ch = null, me = null;
  const pid = newId();
  const t = {
    kind: 'local', pid,
    onPlayer() {}, onState() {}, onLeave() {},
    async join(mapId, info) {
      me = info;
      ch = new BroadcastChannel(`rp-${mapId}`);
      ch.onmessage = ({ data: m }) => {
        if (m.pid === pid) return;
        if (m.type === 'hello' || m.type === 'info') { t.onPlayer(m.pid, m.info); if (m.type === 'hello') ch.postMessage({ type: 'info', pid, info: me }); }
        else if (m.type === 'state') t.onState(m.pid, m.s);
        else if (m.type === 'bye') t.onLeave(m.pid);
      };
      addEventListener('pagehide', () => ch?.postMessage({ type: 'bye', pid }));
      ch.postMessage({ type: 'hello', pid, info: me });
      return { lobby: `${mapId}-1`, n: 1 };
    },
    send(s) { ch?.postMessage({ type: 'state', pid, s }); },
    update(info) { me = info; ch?.postMessage({ type: 'info', pid, info }); },
    leave() { ch?.postMessage({ type: 'bye', pid }); ch?.close(); ch = null; },
  };
  return t;
}
