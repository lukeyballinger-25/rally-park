// One shared Firebase connection for multiplayer and the leaderboards (loaded only when needed).
// Every player signs in anonymously (no account, nothing to type): Firebase gives this browser
// a private id, and the database rules only let you write your own entries under that id.
import { FIREBASE_CONFIG } from './config.js';

const FB = 'https://www.gstatic.com/firebasejs/10.12.2/';
let loading = null;

// resolves to { F, db, uid } (F = the firebase-database functions), or null when there's no config
export function getDb() {
  if (!FIREBASE_CONFIG) return Promise.resolve(null);
  return loading ||= (async () => {
    const { initializeApp } = await import(FB + 'firebase-app.js');
    const F = await import(FB + 'firebase-database.js');
    const A = await import(FB + 'firebase-auth.js');
    const app = initializeApp(FIREBASE_CONFIG);
    const auth = A.getAuth(app);
    await auth.authStateReady();                       // the id saved in this browser, if any
    let user = auth.currentUser;
    if (!user) {
      try { user = (await A.signInAnonymously(auth)).user; }
      catch (e) { console.warn('Turn on Anonymous sign-in: Firebase console → Authentication → Sign-in method'); throw e; }
    }
    return { F, db: F.getDatabase(app), uid: user.uid };
  })().catch((e) => { loading = null; throw e; });
}
