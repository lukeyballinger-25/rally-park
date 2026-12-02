// Multiplayer settings.
//
// Paste your Firebase web config below (Firebase console → Project settings → Your apps → Config).
// Leave it as null and the game runs single-player.

export const FIREBASE_CONFIG = {
  apiKey: "AIzaSyA7Ux8kaDHqUl7lqWY_Rn7xkuBP9eEo7EA",
  authDomain: "rally-park.firebaseapp.com",
  databaseURL: "https://rally-park-default-rtdb.asia-southeast1.firebasedatabase.app",
  projectId: "rally-park",
  storageBucket: "rally-park.firebasestorage.app",
  messagingSenderId: "22215651805",
  appId: "1:22215651805:web:0cad73ad73ae64e20d0634",
};

/* It will look like this:
export const FIREBASE_CONFIG = {
  apiKey: "AIza...",
  authDomain: "rally-park-xxxx.firebaseapp.com",
  databaseURL: "https://rally-park-xxxx-default-rtdb.asia-southeast1.firebasedatabase.app",
  projectId: "rally-park-xxxx",
  storageBucket: "rally-park-xxxx.appspot.com",
  messagingSenderId: "123456789",
  appId: "1:123456789:web:abc123",
};
*/

export const MAX_PLAYERS = 10;      // per lobby, per map
