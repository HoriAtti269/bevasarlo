// Firebase indítása: belépés (Auth) + adatbázis (Firestore, offline gyorsítótárral)
import { initializeApp } from 'https://www.gstatic.com/firebasejs/13.5.0/firebase-app.js';
import {
  getAuth, GoogleAuthProvider, signInWithPopup, signInWithRedirect, getRedirectResult, signOut, onAuthStateChanged,
  connectAuthEmulator, signInWithCredential
} from 'https://www.gstatic.com/firebasejs/13.5.0/firebase-auth.js';
import {
  initializeFirestore, persistentLocalCache, persistentMultipleTabManager, connectFirestoreEmulator,
  collection, doc, getDoc, getDocs, setDoc, updateDoc, deleteDoc, onSnapshot, query, where,
  writeBatch, serverTimestamp, deleteField, increment, FieldPath
} from 'https://www.gstatic.com/firebasejs/13.5.0/firebase-firestore.js';
import { firebaseConfig } from './config.js';

const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const db = initializeFirestore(app, {
  // Térerő nélkül is működik: az adatok a telefonon is megmaradnak, és később szinkronizál
  localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() })
});

// Csak helyi teszthez (localhost + ?emu=1): a Firebase emulátorhoz csatlakozik. Élesben nem fut.
export const EMU = ['localhost', '127.0.0.1'].includes(location.hostname) && new URLSearchParams(location.search).has('emu');
if (EMU) {
  connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
  connectFirestoreEmulator(db, '127.0.0.1', 8080);
  window.__tesztBelepes = (email, nev) => signInWithCredential(auth, GoogleAuthProvider.credential(
    JSON.stringify({ sub: 'teszt-' + email, email, email_verified: true, name: nev })));
}

// Főképernyőhöz adott (telepített) appként fut? iPhone-on itt a felugró ablak nem működik.
export const TELEPITETT = window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;

export function belepes() {
  const p = new GoogleAuthProvider();
  p.setCustomParameters({ prompt: 'select_account' });
  if (TELEPITETT) {
    // Telepített app: átirányításos belépés (a segédoldal a saját domainünkön van: horiatti269.github.io/__/auth/)
    sessionStorage.setItem('belepesFolyamatban', '1');
    return signInWithRedirect(auth, p);
  }
  return signInWithPopup(auth, p);
}
// Átirányításos belépés után visszatérve: eredmény (null, ha nem átirányításból jöttünk)
export const atiranyitasEredmeny = () => getRedirectResult(auth);
export const kilepes = () => signOut(auth);

export {
  onAuthStateChanged, collection, doc, getDoc, getDocs, setDoc, updateDoc, deleteDoc,
  onSnapshot, query, where, writeBatch, serverTimestamp, deleteField, increment, FieldPath
};
