# Turning on multiplayer (Firebase, about 5 minutes)

1. Go to https://console.firebase.google.com and sign in with a Google account.
2. **Create a project** → name it `rally-park` → turn **off** Google Analytics → **Create project**.
3. In the left menu: **Build → Realtime Database → Create Database**.
   - Location: **Singapore (asia-southeast1)**, the closest to Perth.
   - Choose **Start in locked mode** → **Enable**.
4. Open the **Rules** tab, delete everything there, paste this, then click **Publish**:

```json
{
  "rules": {
    "v1": {
      "lobbies": {
        "$lobby": {
          ".read": true,
          "players": {
            "$pid": {
              ".write": true,
              ".validate": "newData.hasChildren(['name', 'car']) && newData.child('name').isString() && newData.child('name').val().length <= 16"
            }
          },
          "state": {
            "$pid": {
              ".write": true,
              ".validate": "newData.isString() && newData.val().length <= 200"
            }
          }
        }
      },
      "times": {
        ".read": true,
        "$map": {
          "$line": {
            "$uid": {
              ".write": true,
              ".validate": "newData.hasChildren(['n', 't', 'c']) && newData.child('n').isString() && newData.child('n').val().length <= 16 && newData.child('t').isNumber() && newData.child('t').val() > 3000 && newData.child('t').val() < 900000 && newData.child('c').isString() && newData.child('c').val().length <= 12 && (!data.exists() || newData.child('t').val() < data.child('t').val())"
            }
          }
        }
      }
    }
  }
}
```

(The `times` part is for the line leaderboards. It only lets a player save a time that beats their own best.)

5. Click the **gear icon → Project settings**. Under **Your apps**, click the **web icon `</>`**,
   give it a nickname (e.g. `rally-park-web`) and click **Register app** (skip Firebase Hosting).
6. Copy the `firebaseConfig = { ... }` block it shows you. Check it has a `databaseURL` line.
   If it doesn't, copy the URL shown at the top of the Realtime Database page and add it as
   `databaseURL: "https://...",`
7. On GitHub, open `src/net/config.js`, click the pencil to edit, and replace `null` in
   `export const FIREBASE_CONFIG = null;` with the `{ ... }` block. Commit.

Done. Open the game on two computers (or two browsers), press Play on the same map,
and you'll see each other. The pause menu shows "Lobby 1 · 2/10 online".

**Is the config secret?** No. Firebase web configs are meant to be public; the rules above
are what keep the database tidy.

**Free limits:** 100 players connected at once and 10 GB of data a month. A full
10-player lobby uses roughly 250 MB an hour, so a group of friends won't get near it.
