// One shared Firebase connection for multiplayer and the leaderboards (loaded only when needed).
import { FIREBASE_CONFIG } from './config.js';

const FB = 'https://www.gstatic.com/firebasejs/10.12.2/';
let loading = null;

// resolves to { F, db } (F = the firebase-database functions), or null when there's no config
export function getDb() {
  if (!FIREBASE_CONFIG) return Promise.resolve(null);
  return loading ||= (async () => {
    const app = await import(FB + 'firebase-app.js');
    const F = await import(FB + 'firebase-database.js');
    return { F, db: F.getDatabase(app.initializeApp(FIREBASE_CONFIG)) };
  })().catch((e) => { loading = null; throw e; });
}
