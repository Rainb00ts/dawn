"use strict";

/* Everything that talks to Firebase. Nothing here runs for a guest: Firebase is only loaded
   once someone signs in or opens the sign-in window.

   Each account has one document, calendars/<account id>:
     data       the whole calendar as text
     rev        goes up by one with every change, so older copies can be told from newer ones
     updatedAt  when that was
   firestore.rules only lets an account open its own. The values in CONFIG only say which
   Firebase project to use. They aren't secret. */
const cloud = (() => {
  const SDK = "https://www.gstatic.com/firebasejs/12.9.0/firebase-";
  const CONFIG = {
    projectId: "dawn-bfa3d",
    appId: "1:419928613715:web:6fe35d09097ae3adcc37a6",
    storageBucket: "dawn-bfa3d.firebasestorage.app",
    apiKey: "AIzaSyCOhFPcflPt8qvNxuHUZeIL2iWL3IEt0y8",
    authDomain: "dawn-bfa3d.firebaseapp.com",
    messagingSenderId: "419928613715",
  };

  let opening = null;
  const open = () => opening ||= (async () => {
    const [App, Auth, Store] = await Promise.all(["app", "auth", "firestore"].map((name) => import(`${SDK}${name}.js`)));
    const app = App.initializeApp(CONFIG);
    const auth = Auth.initializeAuth(app, { persistence: [Auth.indexedDBLocalPersistence, Auth.browserLocalPersistence] });
    return { Auth, Store, auth, db: Store.getFirestore(app) };
  })().catch((error) => { opening = null; throw error; });
  const page = (c, uid) => c.Store.doc(c.db, "calendars", uid);
  const read = (snap) => snap.exists() ? { rev: snap.data().rev, data: snap.data().data } : null;

  return {
    // Calls back with the account that's signed in, or null, now and whenever that changes
    async start(onUser) {
      const c = await open();
      c.Auth.onAuthStateChanged(c.auth, (u) => onUser(u && { uid: u.uid, email: u.email }));
    },
    async signUp(email, password) { const c = await open(); await c.Auth.createUserWithEmailAndPassword(c.auth, email, password); },
    async signIn(email, password) { const c = await open(); await c.Auth.signInWithEmailAndPassword(c.auth, email, password); },
    async reset(email) { const c = await open(); await c.Auth.sendPasswordResetEmail(c.auth, email); },
    async signOut() { const c = await open(); await c.Auth.signOut(c.auth); },
    async checkPassword(password) {
      const c = await open(), me = c.auth.currentUser;
      await c.Auth.reauthenticateWithCredential(me, c.Auth.EmailAuthProvider.credential(me.email, password));
    },
    async deleteAccount() {
      const c = await open(), me = c.auth.currentUser;
      await c.Store.deleteDoc(page(c, me.uid));
      await c.Auth.deleteUser(me);
    },
    // False once the account has been deleted, maybe from another device
    async stillThere() {
      const c = await open();
      if (!c.auth.currentUser) return false;
      try { await c.auth.currentUser.reload(); return true; }
      catch (error) {
        if (/user-not-found|token-expired|user-disabled|invalid-user-token/.test(error.code)) return false;
        throw error;
      }
    },
    async read(uid) {
      const c = await open();
      return read(await c.Store.getDocFromServer(page(c, uid)));
    },
    // Calls back with the newest copy, now and on every change. Returns a function that stops it.
    async watch(uid, onDoc, onError) {
      const c = await open();
      return c.Store.onSnapshot(page(c, uid), { includeMetadataChanges: true },
        (snap) => { if (!snap.metadata.fromCache) onDoc(read(snap)); }, onError);
    },
    // change() gets the newest copy (or null) and returns the text to save, or null to leave it.
    // If another device saves in between, it's asked again with that newer copy.
    async update(uid, change) {
      const c = await open();
      return c.Store.runTransaction(c.db, async (t) => {
        const doc = read(await t.get(page(c, uid)));
        const data = change(doc);
        if (data === null) return doc;
        const rev = (doc ? doc.rev : 0) + 1;
        t.set(page(c, uid), { data, rev, updatedAt: c.Store.serverTimestamp() });
        return { rev, data };
      });
    },
  };
})();
