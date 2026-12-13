// A firestore.rules automatikus tesztjei (Firebase emulátorral)
import { readFileSync } from 'node:fs';
import { initializeTestEnvironment, assertSucceeds, assertFails } from '@firebase/rules-unit-testing';
import { doc, setDoc, getDoc, getDocs, updateDoc, deleteDoc, collection, query, where, serverTimestamp } from 'firebase/firestore';

const env = await initializeTestEnvironment({
  projectId: 'demo-bevasarlo',
  firestore: { rules: readFileSync(new URL('../firestore.rules', import.meta.url), 'utf8'), host: '127.0.0.1', port: 8080 }
});

const ADMIN = 'admin@pelda.hu', ANNA = 'anna@pelda.hu', BENCE = 'bence@pelda.hu', IDEGEN = 'idegen@pelda.hu';
const ki = (email) => env.authenticatedContext('u-' + email, {
  email, email_verified: true, firebase: { sign_in_provider: 'google.com' }
}).firestore();

let ok = 0, hibas = 0;
async function t(nev, fn) {
  try { await fn(); ok++; console.log('OK    ' + nev); }
  catch (e) { hibas++; console.log('HIBA  ' + nev + '\n      ' + e.message); }
}

const lista = (tulaj, tagok, extra = {}) => ({
  nev: 'Teszt lista', tulajdonos: tulaj, tulajdonosNev: 'X',
  tagok, tagEmailek: Object.keys(tagok), lezart: false, arKapcsolo: false, osszevonas: false,
  hasznaltKategoriak: [], sajatKategoriak: [], letrehozvaAt: serverTimestamp(), modositvaAt: serverTimestamp(), ...extra
});
const tetel = (email, extra = {}) => ({
  nev: 'Paradicsom', nevKulcs: 'paradicsom', mennyiseg: 1, egyseg: 'kg', kategoriaId: '', aruhaz: '', alkalom: '',
  link: '', megjegyzes: '', ar: null, belyegkep: '', vanKep: false, megveve: false,
  megvetteEmail: '', megvetteNev: '', megvetteAt: null,
  felvetteEmail: email, felvetteNev: 'X', felvetteAt: serverTimestamp(), modositvaAt: serverTimestamp(), ...extra
});

// Alapállapot: fehérlista (admin + Anna + Bence), Idegen nincs rajta
await env.withSecurityRulesDisabled(async (c) => {
  const d = c.firestore();
  await setDoc(doc(d, 'engedelyezett', ADMIN), { nev: 'Admin', admin: true });
  await setDoc(doc(d, 'engedelyezett', ANNA), { nev: 'Anna', admin: false });
  await setDoc(doc(d, 'engedelyezett', BENCE), { nev: 'Bence', admin: false });
});

// ---- Fehérlista ----
await t('idegen nem olvashat semmit (fehérlista)', () => assertFails(getDoc(doc(ki(IDEGEN), 'engedelyezett', ANNA))));
await t('idegen a saját (nem létező) sorát megnézheti', () => assertSucceeds(getDoc(doc(ki(IDEGEN), 'engedelyezett', IDEGEN))));
await t('idegen nem hozhat létre listát', () => assertFails(setDoc(doc(ki(IDEGEN), 'listak', 'x'), lista(IDEGEN, { [IDEGEN]: 'tulajdonos' }))));
await t('idegen nem veheti fel magát a fehérlistára', () => assertFails(setDoc(doc(ki(IDEGEN), 'engedelyezett', IDEGEN), { nev: 'I', admin: false })));
await t('Anna nem vehet fel senkit a fehérlistára', () => assertFails(setDoc(doc(ki(ANNA), 'engedelyezett', IDEGEN), { nev: 'I', admin: false })));
await t('Anna nem teheti magát adminná', () => assertFails(setDoc(doc(ki(ANNA), 'engedelyezett', ANNA), { nev: 'Anna', admin: true })));
await t('admin felvehet új tagot', () => assertSucceeds(setDoc(doc(ki(ADMIN), 'engedelyezett', 'uj@pelda.hu'), { nev: 'Új', admin: false })));
await t('admin törölhet tagot', () => assertSucceeds(deleteDoc(doc(ki(ADMIN), 'engedelyezett', 'uj@pelda.hu'))));
await t('admin nem törölheti saját magát', () => assertFails(deleteDoc(doc(ki(ADMIN), 'engedelyezett', ADMIN))));
await t('nem Google-belépés (pl. jelszavas) tiltva', () => assertFails(getDoc(doc(env.authenticatedContext('x', {
  email: ANNA, email_verified: true, firebase: { sign_in_provider: 'password' } }).firestore(), 'engedelyezett', ANNA))));
await t('nem ellenőrzött e-mail tiltva', () => assertFails(getDoc(doc(env.authenticatedContext('y', {
  email: ANNA, email_verified: false, firebase: { sign_in_provider: 'google.com' } }).firestore(), 'engedelyezett', BENCE))));

// ---- Kategóriák ----
const kat = (email) => ({ nev: 'Zöldség', sorrend: 1, letrehozta: email, letrehoztaNev: 'Anna', letrehozvaAt: serverTimestamp() });
await t('Anna felvehet kategóriát', () => assertSucceeds(setDoc(doc(ki(ANNA), 'kategoriak', 'k1'), kat(ANNA))));
await t('Anna nem vehet fel kategóriát más nevében', () => assertFails(setDoc(doc(ki(ANNA), 'kategoriak', 'k2'), kat(BENCE))));
await t('Anna nem törölhet kategóriát', () => assertFails(deleteDoc(doc(ki(ANNA), 'kategoriak', 'k1'))));
await t('Anna nem nevezhet át kategóriát', () => assertFails(updateDoc(doc(ki(ANNA), 'kategoriak', 'k1'), { nev: 'Más' })));
await t('admin átsorolhat kategóriát', () => assertSucceeds(updateDoc(doc(ki(ADMIN), 'kategoriak', 'k1'), { sorrend: 5 })));
await t('admin törölhet kategóriát', () => assertSucceeds(deleteDoc(doc(ki(ADMIN), 'kategoriak', 'k1'))));
await t('idegen nem olvashat kategóriát', () => assertFails(getDocs(collection(ki(IDEGEN), 'kategoriak'))));

// ---- Rejtett lista ----
await t('Anna létrehoz egy saját (meg nem osztott) listát', () => assertSucceeds(setDoc(doc(ki(ANNA), 'listak', 'ajandek'), lista(ANNA, { [ANNA]: 'tulajdonos' }))));
await t('admin NEM látja Anna meg nem osztott listáját', () => assertFails(getDoc(doc(ki(ADMIN), 'listak', 'ajandek'))));
await t('admin NEM látja a tételeit sem', () => assertFails(getDocs(collection(ki(ADMIN), 'listak', 'ajandek', 'tetelek'))));
await t('Bence sem látja', () => assertFails(getDoc(doc(ki(BENCE), 'listak', 'ajandek'))));
await t('listák lekérése csak a saját tagságra szűrve megy', () => assertSucceeds(getDocs(query(collection(ki(BENCE), 'listak'), where('tagEmailek', 'array-contains', BENCE)))));
await t('szűrés nélküli lekérés tiltva', () => assertFails(getDocs(collection(ki(BENCE), 'listak'))));
await t('nem lehet más nevére listát létrehozni', () => assertFails(setDoc(doc(ki(ANNA), 'listak', 'hamis'), lista(BENCE, { [BENCE]: 'tulajdonos' }))));
await t('tagEmailek és tagok nem térhet el', () => assertFails(setDoc(doc(ki(ANNA), 'listak', 'hamis2'), { ...lista(ANNA, { [ANNA]: 'tulajdonos' }), tagEmailek: [ANNA, BENCE] })));

// ---- Megosztott lista: Anna tulajdonos, Bence szerkesztő, Admin olvasó ----
await t('Anna megoszt egy listát', () => assertSucceeds(setDoc(doc(ki(ANNA), 'listak', 'heti'),
  lista(ANNA, { [ANNA]: 'tulajdonos', [BENCE]: 'szerkeszto', [ADMIN]: 'olvaso' }))));
await t('Bence (szerkesztő) felvesz tételt', () => assertSucceeds(setDoc(doc(ki(BENCE), 'listak', 'heti', 'tetelek', 't1'), tetel(BENCE))));
await t('Bence nem vehet fel tételt Anna nevében', () => assertFails(setDoc(doc(ki(BENCE), 'listak', 'heti', 'tetelek', 't2'), tetel(ANNA))));
await t('Bence megvettnek jelöli a saját nevén', () => assertSucceeds(updateDoc(doc(ki(BENCE), 'listak', 'heti', 'tetelek', 't1'),
  { megveve: true, megvetteEmail: BENCE, megvetteNev: 'Bence', megvetteAt: serverTimestamp() })));
await t('Bence nem jelölheti Anna nevén', () => assertFails(updateDoc(doc(ki(BENCE), 'listak', 'heti', 'tetelek', 't1'),
  { megveve: false }).then(() => updateDoc(doc(ki(BENCE), 'listak', 'heti', 'tetelek', 't1'), { megveve: true, megvetteEmail: ANNA }))));
await t('a "felvette" mező nem írható át', () => assertFails(updateDoc(doc(ki(BENCE), 'listak', 'heti', 'tetelek', 't1'), { felvetteEmail: ANNA })));
await t('ismeretlen mező nem írható', () => assertFails(updateDoc(doc(ki(BENCE), 'listak', 'heti', 'tetelek', 't1'), { titkos: 1 })));
await t('admin (olvasó) látja a tételeket', () => assertSucceeds(getDocs(collection(ki(ADMIN), 'listak', 'heti', 'tetelek'))));
await t('admin (olvasó) nem vehet fel tételt', () => assertFails(setDoc(doc(ki(ADMIN), 'listak', 'heti', 'tetelek', 't3'), tetel(ADMIN))));
await t('admin (olvasó) nem pipálhat', () => assertFails(updateDoc(doc(ki(ADMIN), 'listak', 'heti', 'tetelek', 't1'), { megveve: false })));
await t('Bence (szerkesztő) nem kezelheti a tagokat', () => assertFails(updateDoc(doc(ki(BENCE), 'listak', 'heti'),
  { tagok: { [ANNA]: 'tulajdonos', [BENCE]: 'szerkeszto', [ADMIN]: 'szerkeszto' } })));
await t('Bence nem zárhatja le a listát', () => assertFails(updateDoc(doc(ki(BENCE), 'listak', 'heti'), { lezart: true })));
await t('Bence nem törölheti a listát', () => assertFails(deleteDoc(doc(ki(BENCE), 'listak', 'heti'))));
await t('Anna (tulajdonos) átállíthatja a szerepet', () => assertSucceeds(updateDoc(doc(ki(ANNA), 'listak', 'heti'),
  { tagok: { [ANNA]: 'tulajdonos', [BENCE]: 'szerkeszto', [ADMIN]: 'szerkeszto' } })));
await t('a tulajdonos nem adhatja át a tulajdont', () => assertFails(updateDoc(doc(ki(ANNA), 'listak', 'heti'), { tulajdonos: BENCE })));
await t('Bence feltölt egy nagy képet', () => assertSucceeds(setDoc(doc(ki(BENCE), 'listak', 'heti', 'kepek', 't1'), { adat: 'data:image/jpeg;base64,AAAA' })));
await t('túl nagy kép tiltva', () => assertFails(setDoc(doc(ki(BENCE), 'listak', 'heti', 'kepek', 't1'), { adat: 'x'.repeat(900001) })));

// ---- Beépített táblázatok ----
const tabla = (email, extra = {}) => ({ nev: 'Karácsonyi sütik', tipus: 'suti', fo: { '0_1': 'liszt', '2_0': 'linzer', '2_1': '50' }, egyeb: {}, felvett: {},
  letrehozta: email, letrehoztaNev: 'X', letrehozvaAt: serverTimestamp(), modositvaAt: serverTimestamp(), modositottaNev: 'X', ...extra });
await t('Bence (szerkesztő) táblázatot hoz létre', () => assertSucceeds(setDoc(doc(ki(BENCE), 'listak', 'heti', 'tablazatok', 'tb1'), tabla(BENCE))));
await t('táblázat más nevében tiltva', () => assertFails(setDoc(doc(ki(BENCE), 'listak', 'heti', 'tablazatok', 'tb2'), tabla(ANNA))));
await t('ismeretlen táblázat-típus tiltva', () => assertFails(setDoc(doc(ki(BENCE), 'listak', 'heti', 'tablazatok', 'tb3'), tabla(BENCE, { tipus: 'mas' }))));
await t('Anna egy cellát módosít (mezőnként)', () => assertSucceeds(updateDoc(doc(ki(ANNA), 'listak', 'heti', 'tablazatok', 'tb1'), { 'fo.2_1': '60', modositottaNev: 'Anna' })));
await t('a táblázat típusa nem változtatható', () => assertFails(updateDoc(doc(ki(ANNA), 'listak', 'heti', 'tablazatok', 'tb1'), { tipus: 'lista' })));
await t('a létrehozó nem írható át', () => assertFails(updateDoc(doc(ki(ANNA), 'listak', 'heti', 'tablazatok', 'tb1'), { letrehozta: ANNA })));
await t('ismeretlen mező a táblázatban tiltva', () => assertFails(updateDoc(doc(ki(ANNA), 'listak', 'heti', 'tablazatok', 'tb1'), { titkos: 1 })));
await t('túl sok felvett-jelölés tiltva', () => assertFails(updateDoc(doc(ki(ANNA), 'listak', 'heti', 'tablazatok', 'tb1'),
  { felvett: Object.fromEntries(Array.from({ length: 1001 }, (_, i) => ['k' + i, 'x'])) })));
await t('idegen nem olvashatja a táblázatot', () => assertFails(getDoc(doc(ki(IDEGEN), 'listak', 'heti', 'tablazatok', 'tb1'))));
await t('Anna listaszerepe: admin vissza olvasóra', () => assertSucceeds(updateDoc(doc(ki(ANNA), 'listak', 'heti'),
  { tagok: { [ANNA]: 'tulajdonos', [BENCE]: 'szerkeszto', [ADMIN]: 'olvaso' } })));
await t('olvasó látja a táblázatot', () => assertSucceeds(getDoc(doc(ki(ADMIN), 'listak', 'heti', 'tablazatok', 'tb1'))));
await t('olvasó nem szerkesztheti a táblázatot', () => assertFails(updateDoc(doc(ki(ADMIN), 'listak', 'heti', 'tablazatok', 'tb1'), { 'fo.3_0': 'x' })));
await t('olvasó nem törölheti a táblázatot', () => assertFails(deleteDoc(doc(ki(ADMIN), 'listak', 'heti', 'tablazatok', 'tb1'))));

// ---- Lezárás ----
await t('Anna lezárja a listát', () => assertSucceeds(updateDoc(doc(ki(ANNA), 'listak', 'heti'), { lezart: true, modositvaAt: serverTimestamp() })));
await t('lezárt listán Bence nem szerkeszthet', () => assertFails(updateDoc(doc(ki(BENCE), 'listak', 'heti', 'tetelek', 't1'), { nev: 'Más' })));
await t('lezárt listán Anna sem vehet fel tételt', () => assertFails(setDoc(doc(ki(ANNA), 'listak', 'heti', 'tetelek', 't9'), tetel(ANNA))));
await t('lezárt listán a beállítás nem módosítható', () => assertFails(updateDoc(doc(ki(ANNA), 'listak', 'heti'), { nev: 'Új név' })));
await t('lezárt listán a táblázat sem szerkeszthető', () => assertFails(updateDoc(doc(ki(BENCE), 'listak', 'heti', 'tablazatok', 'tb1'), { 'fo.3_0': 'x' })));
await t('lezárt lista olvasható marad', () => assertSucceeds(getDocs(collection(ki(BENCE), 'listak', 'heti', 'tetelek'))));
await t('Anna újranyithatja', () => assertSucceeds(updateDoc(doc(ki(ANNA), 'listak', 'heti'), { lezart: false })));

// ---- Saját előzmények ----
const jav = { tipus: 'tetel', ertek: 'Paradicsom', db: 1, utoljaraAt: serverTimestamp() };
await t('Anna írhatja a saját előzményeit', () => assertSucceeds(setDoc(doc(ki(ANNA), 'felhasznalok', ANNA, 'javaslatok', 'x'), jav)));
await t('Bence nem olvashatja Anna előzményeit', () => assertFails(getDocs(collection(ki(BENCE), 'felhasznalok', ANNA, 'javaslatok'))));
await t('admin sem olvashatja Anna előzményeit', () => assertFails(getDocs(collection(ki(ADMIN), 'felhasznalok', ANNA, 'javaslatok'))));

// ---- Törlés ----
await t('Anna törli a tételeket és a listát', async () => {
  const d = ki(ANNA);
  await assertSucceeds(deleteDoc(doc(d, 'listak', 'heti', 'kepek', 't1')));
  await assertSucceeds(deleteDoc(doc(d, 'listak', 'heti', 'tablazatok', 'tb1')));
  await assertSucceeds(deleteDoc(doc(d, 'listak', 'heti', 'tetelek', 't1')));
  await assertSucceeds(deleteDoc(doc(d, 'listak', 'heti')));
});

await env.cleanup();
console.log(`\n${ok} sikeres, ${hibas} hibás`);
process.exit(hibas ? 1 : 0);
