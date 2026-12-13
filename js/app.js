// Családi bevásárló – fő program
import {
  auth, db, belepes, kilepes, atiranyitasEredmeny, EMU, onAuthStateChanged, collection, doc, getDoc, getDocs, setDoc, updateDoc,
  deleteDoc, onSnapshot, query, where, writeBatch, serverTimestamp, increment, deleteField, FieldPath
} from './fb.js';
import {
  esc, kulcs, emailKulcs, szam, szamBe, mennyisegSzoveg, mennyisegOsszeg, osszevon, datum, forint,
  hasonlit, biztonsagosLink
} from './seged.js';
import { tomorit } from './kepek.js';
import { SUGO, FEJEZETEK } from './sugo.js';
import { fajlBeolvas, sorokEllenoriz, sorErtelmez, xlsxRacs } from './import.js';
import { TablazatOldal } from './tablazat.js';
import { TIPUS_NEV, HATAR, tablazatTetelek, felvettJelol, felvettFrissit, masolat, racsbolTablazat, xlsxKeszit } from './tablazat-adat.js';

// ---------------------------------------------------------------------------
// Állapot
// ---------------------------------------------------------------------------
const A = {
  user: null, email: '', nev: '',
  engedely: undefined,          // undefined = még ellenőrzés alatt, null = nincs a fehérlistán
  admin: false,
  listak: [], kategoriak: [], feherlista: [], javaslatok: [],
  listaId: null, lista: null, tetelek: [],
  tablazatok: [], tablazatId: null, tablazatOldal: null, // a lista beépített táblázatai, a megnyitott táblázat
  oldal: 'lista',               // 'lista' | 'admin' | 'sugo' | 'tablazat'
  ful: 'megveendo',             // 'megveendo' | 'megvett' | 'osszes'
  szuro: { kat: '', aruhaz: '', alkalom: '' },
  rendezes: 'kategoria',        // 'kategoria' | 'nev' | 'aruhaz' | 'datum'
  boltMod: false, boltPipalt: new Set(),
  nyitott: new Set(),           // lenyitott összevont csoportok
  menuNyitva: false,
  gyorsSzoveg: '',
  leiratkozok: {}, listaLeiratkozok: [],
};

const SZEREP_NEV = { tulajdonos: 'Tulajdonos', szerkeszto: 'Szerkesztő', olvaso: 'Olvasó' };
const appEl = document.getElementById('app');

// ---------------------------------------------------------------------------
// Apró segédek
// ---------------------------------------------------------------------------
let uzenetIdo;
function uzenet(szoveg) {
  const el = document.getElementById('uzenet');
  el.textContent = szoveg;
  el.classList.add('lathato');
  clearTimeout(uzenetIdo);
  uzenetIdo = setTimeout(() => el.classList.remove('lathato'), 3500);
}
function hibaSzoveg(e) {
  const k = e && e.code || '';
  if (k.includes('permission-denied')) return 'Nincs jogosultságod ehhez.';
  if (k.includes('popup-closed-by-user') || k.includes('cancelled-popup-request')) return 'A belépés megszakadt.';
  if (k.includes('popup-blocked')) return 'A böngésző letiltotta a felugró ablakot. Engedélyezd, és próbáld újra.';
  if (k.includes('unavailable') || k.includes('network')) return 'Nincs kapcsolat. A változás szinkronizálódik, amint lesz térerő.';
  return (e && e.message) || 'Ismeretlen hiba.';
}
// Írás: nem várunk rá (offline is azonnal látszik), csak a hibát jelezzük
function ir(p, mi = '') { p.catch(e => { console.warn('Írási hiba', mi, e && e.code); uzenet('Hiba: ' + hibaSzoveg(e)); }); return p; }
const ms = (ts) => ts && typeof ts.toMillis === 'function' ? ts.toMillis() : (typeof ts === 'number' ? ts : 0);

function fnv(s) { // rövid, stabil azonosító szövegből
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return (h >>> 0).toString(36);
}

const szerepem = (l = A.lista) => l ? (l.tagok || {})[A.email] || null : null;
const tulajdonosVagyok = (l = A.lista) => !!l && l.tulajdonos === A.email;
const irhatok = (l = A.lista) => !!l && !l.lezart && ['tulajdonos', 'szerkeszto'].includes(szerepem(l));

// ---------------------------------------------------------------------------
// Kategóriák (közös családi + a lista saját kategóriái)
// ---------------------------------------------------------------------------
function kategoriakListahoz(l = A.lista) {
  const hasznalt = (l && l.hasznaltKategoriak) || [];
  const kozos = A.kategoriak
    .filter(k => !hasznalt.length || hasznalt.includes(k.id))
    .map(k => ({ id: k.id, nev: k.nev, sorrend: k.sorrend || 0, sajat: false }));
  const sajat = ((l && l.sajatKategoriak) || []).map((k, i) => ({ id: k.id, nev: k.nev, sorrend: 100000 + i, sajat: true }));
  return [...kozos, ...sajat];
}
function kategoriaNev(id) {
  if (!id) return '';
  const s = ((A.lista && A.lista.sajatKategoriak) || []).find(k => k.id === id);
  if (s) return s.nev;
  const k = A.kategoriak.find(k => k.id === id);
  return k ? k.nev : '';
}
function kategoriaSorrend(id) {
  if (!id) return 1e9;
  const sl = ((A.lista && A.lista.sajatKategoriak) || []).findIndex(k => k.id === id);
  if (sl >= 0) return 100000 + sl;
  const k = A.kategoriak.find(k => k.id === id);
  return k ? (k.sorrend || 0) : 1e9 - 1; // törölt kategória a "nélkül" elé
}

// ---------------------------------------------------------------------------
// Saját előzmények (gyakori tételek, áruházak, alkalmak, egységek)
// ---------------------------------------------------------------------------
function javaslatok(tipus) {
  return A.javaslatok.filter(j => j.tipus === tipus).sort((a, b) => (b.db || 0) - (a.db || 0) || ms(b.utoljaraAt) - ms(a.utoljaraAt));
}
function javaslatMent(tipus, ertek, extra = {}) {
  const e = String(ertek || '').trim();
  if (!e) return;
  const id = tipus + '_' + fnv(kulcs(e));
  ir(setDoc(doc(db, 'felhasznalok', A.email, 'javaslatok', id),
    { tipus, ertek: e, db: increment(1), utoljaraAt: serverTimestamp(), ...extra }, { merge: true }), 'javaslat');
}
function elozmenyMent(t) {
  javaslatMent('tetel', t.nev, { egyseg: t.egyseg || '', kategoriaId: t.kategoriaId || '', aruhaz: t.aruhaz || '' });
  if (t.aruhaz) javaslatMent('aruhaz', t.aruhaz);
  if (t.alkalom) javaslatMent('alkalom', t.alkalom);
  if (t.egyseg) javaslatMent('egyseg', t.egyseg);
}

// ---------------------------------------------------------------------------
// Belépés és feliratkozások
// ---------------------------------------------------------------------------
function mindLeiratkozik() {
  Object.values(A.leiratkozok).forEach(f => f && f());
  A.leiratkozok = {};
  listaLeiratkozik();
}
function listaLeiratkozik() {
  A.listaLeiratkozok.forEach(f => f && f());
  A.listaLeiratkozok = [];
  A.megnyitottId = null;
}

// Telepített appban átirányítással lépünk be: visszatéréskor itt derül ki, sikerült-e
const belepesVolt = sessionStorage.getItem('belepesFolyamatban');
sessionStorage.removeItem('belepesFolyamatban');
atiranyitasEredmeny().then(r => {
  if (belepesVolt && !r && !auth.currentUser) uzenet('A belépés nem fejeződött be. Próbáld újra.');
}).catch(err => uzenet(hibaSzoveg(err)));

onAuthStateChanged(auth, (user) => {
  mindLeiratkozik();
  Object.assign(A, { user, engedely: undefined, admin: false, listak: [], kategoriak: [], feherlista: [], javaslatok: [], lista: null, tetelek: [], tablazatok: [] });
  if (!user) { rajzol(); return; }
  A.email = emailKulcs(user.email);
  A.nev = user.displayName || A.email;
  rajzol();
  A.leiratkozok.engedely = onSnapshot(doc(db, 'engedelyezett', A.email), (s) => {
    if (!s.exists()) {
      // Első indításkor offline a gyorsítótár üres lehet – ilyenkor még nem mondjuk, hogy nincs jog
      A.engedely = s.metadata.fromCache ? undefined : null;
      A.admin = false;
      rajzol();
      return;
    }
    const elso = !A.engedely;
    A.engedely = s.data();
    A.admin = A.engedely.admin === true;
    if (elso) adatokFeliratkozas();
    rajzol();
  }, (e) => { A.engedely = null; rajzol(); console.warn(e); });
});

function adatokFeliratkozas() {
  A.leiratkozok.listak = onSnapshot(query(collection(db, 'listak'), where('tagEmailek', 'array-contains', A.email)), (s) => {
    A.listak = s.docs.map(d => ({ id: d.id, ...d.data() }));
    if (A.listaId && !A.listak.find(l => l.id === A.listaId) && !s.metadata.fromCache) {
      // A listát törölték, vagy kivettek belőle
      A.listaId = null; A.lista = null; A.tetelek = []; listaLeiratkozik();
      location.hash = '#/';
    }
    utvonal();
  }, hibaJelzo);
  A.leiratkozok.kategoriak = onSnapshot(collection(db, 'kategoriak'), (s) => {
    A.kategoriak = s.docs.map(d => ({ id: d.id, ...d.data() })).sort((a, b) => (a.sorrend || 0) - (b.sorrend || 0) || hasonlit(a.nev, b.nev));
    rajzol();
  }, hibaJelzo);
  A.leiratkozok.feherlista = onSnapshot(collection(db, 'engedelyezett'), (s) => {
    A.feherlista = s.docs.map(d => ({ email: d.id, ...d.data() })).sort((a, b) => hasonlit(a.nev, b.nev));
    rajzol();
  }, hibaJelzo);
  A.leiratkozok.javaslatok = onSnapshot(collection(db, 'felhasznalok', A.email, 'javaslatok'), (s) => {
    A.javaslatok = s.docs.map(d => ({ id: d.id, ...d.data() }));
  }, hibaJelzo);
}
function hibaJelzo(e) { console.warn(e); uzenet('Hiba: ' + hibaSzoveg(e)); }

function listaMegnyit(id) {
  if (A.megnyitottId === id && A.listaLeiratkozok.length) return;
  listaLeiratkozik();
  A.megnyitottId = id;
  if (!A.lista || A.lista.id !== id) {
    A.lista = A.listak.find(l => l.id === id) || null; A.tetelek = []; A.tablazatok = [];
    A.szuro = { kat: '', aruhaz: '', alkalom: '' }; A.nyitott.clear();
    boltModKi(); A.ujraprobak = 0;
  }
  A.listaId = id;
  try { localStorage.setItem('utolsoLista', id); } catch (_) {}
  // Frissen létrehozott listánál a szerver még nem ismerheti a listát (elutasítja a figyelést):
  // ilyenkor kicsit később újrapróbáljuk, legfeljebb néhányszor.
  const ujra = (e) => {
    if (e && String(e.code).includes('permission-denied') && A.megnyitottId === id && (A.ujraprobak = (A.ujraprobak || 0) + 1) <= 5) {
      listaLeiratkozik();
      setTimeout(() => { if (A.listaId === id && !A.megnyitottId) listaMegnyit(id); }, 800 * A.ujraprobak);
      return;
    }
    hibaJelzo(e);
  };
  A.listaLeiratkozok.push(onSnapshot(doc(db, 'listak', id), (s) => {
    A.lista = s.exists() ? { id: s.id, ...s.data() } : null;
    rajzol();
  }, ujra));
  A.listaLeiratkozok.push(onSnapshot(collection(db, 'listak', id, 'tetelek'), (s) => {
    A.tetelek = s.docs.map(d => ({ id: d.id, ...d.data() }));
    if (!s.metadata.fromCache) A.ujraprobak = 0;
    rajzol();
  }, ujra));
  A.listaLeiratkozok.push(onSnapshot(collection(db, 'listak', id, 'tablazatok'), (s) => {
    A.tablazatok = s.docs.map(d => ({ id: d.id, ...d.data() })).sort((a, b) => ms(b.modositvaAt) - ms(a.modositvaAt));
    rajzol();
  }, ujra));
}

// ---------------------------------------------------------------------------
// Útvonal (#/ , #/l/<id> , #/admin)
// ---------------------------------------------------------------------------
function utvonal() {
  if (!A.engedely) { rajzol(); return; }
  const h = location.hash.replace(/^#\/?/, '');
  const [r, id, al, tid] = h.split('/');
  if (r === 'admin' && A.admin) {
    A.oldal = 'admin';
  } else if (r === 'sugo') {
    A.oldal = 'sugo';
  } else if (r === 'l' && id) {
    A.oldal = al === 't' && tid ? 'tablazat' : 'lista';
    A.tablazatId = A.oldal === 'tablazat' ? tid : null;
    if (A.listak.find(l => l.id === id)) listaMegnyit(id);
    else { A.listaId = id; if (A.lista && A.lista.id !== id) { listaLeiratkozik(); A.lista = null; A.tetelek = []; } } // még tölt
  } else {
    A.oldal = 'lista';
    let utolso = null;
    try { utolso = localStorage.getItem('utolsoLista'); } catch (_) {}
    if (utolso && A.listak.find(l => l.id === utolso && !l.lezart)) { location.replace('#/l/' + utolso); return; }
    if (A.listaId) { listaLeiratkozik(); A.listaId = null; A.lista = null; A.tetelek = []; }
  }
  rajzol();
}
window.addEventListener('hashchange', () => { A.menuNyitva = false; utvonal(); });

// ---------------------------------------------------------------------------
// Rajzolás
// ---------------------------------------------------------------------------
let rajzKeres = false;
function rajzol() {
  if (rajzKeres) return;
  rajzKeres = true;
  requestAnimationFrame(() => { rajzKeres = false; rajzolMost(); });
}
function rajzolMost() {
  // fókusz és kurzor megőrzése (pl. gépelés közben érkező frissítésnél)
  const akt = document.activeElement;
  const aktId = akt && akt.id && appEl.contains(akt) ? akt.id : null;
  const sel = aktId && 'selectionStart' in akt ? [akt.selectionStart, akt.selectionEnd] : null;

  if (!A.user) appEl.innerHTML = belepesOldal();
  else if (A.engedely === undefined) appEl.innerHTML = `<div class="kozep"><div class="toltes">Jogosultság ellenőrzése…</div></div>`;
  else if (A.engedely === null) appEl.innerHTML = nincsJogOldal();
  else appEl.innerHTML = keret();
  tablazatCsatol(); // a megnyitott táblázat a saját elemeit tartja meg, csak visszakerül a helyére

  if (aktId) {
    const el = document.getElementById(aktId);
    if (el) { el.focus(); if (sel) try { el.setSelectionRange(sel[0], sel[1]); } catch (_) {} }
  }
}

function belepesOldal() {
  return `<div class="kozep"><div class="belepes-doboz">
    ${logo(56)}
    <h1>Bevásárló</h1>
    <p>Családi bevásárlólista</p>
    <button class="gomb fo nagy" data-akcio="belepes">${ikon('google')} Belépés Google fiókkal</button>
    <button class="gomb kicsi" data-sugo="belepes,telepites">? Súgó</button>
  </div></div>`;
}
function nincsJogOldal() {
  return `<div class="kozep"><div class="belepes-doboz">
    ${logo(56)}
    <h1>Nincs hozzáférésed</h1>
    <p>A <b>${esc(A.email)}</b> fiók nincs rajta a család engedélyezett listáján. Kérd meg az admint, hogy vegyen fel.</p>
    <button class="gomb" data-akcio="kilepes">Kijelentkezés / másik fiók</button>
    <button class="gomb kicsi" data-sugo="nincsjog">? Súgó</button>
  </div></div>`;
}

function keret() {
  const offline = !navigator.onLine;
  return `
  <header class="fejlec">
    <button class="ikon-gomb csak-mobil" data-akcio="menu" aria-label="Listák">${ikon('menu')}</button>
    <a class="marka" href="#/">${logo(26)}<span>Bevásárló</span></a>
    ${offline ? `<span class="offline">Offline</span>${sugoGomb('offline', 'vilagos')}` : ''}
    <span class="ter"></span>
    <span class="fej-nev csak-asztal">${esc(A.nev)}</span>
    <a class="ikon-gomb sugo-fej" href="#/sugo" aria-label="Súgó" title="Súgó">?</a>
  </header>
  <div class="test">
    <aside class="oldalsav ${A.menuNyitva ? 'nyitva' : ''}">${oldalsav()}</aside>
    ${A.menuNyitva ? '<div class="takaro csak-mobil" data-akcio="menu"></div>' : ''}
    <main class="tartalom${A.oldal === 'tablazat' ? ' szeles' : ''}">${A.oldal === 'admin' ? adminOldal() : A.oldal === 'sugo' ? sugoOldal()
      : A.oldal === 'tablazat' && A.listaId ? '<div id="tablazat-hely"></div>' : (A.listaId ? listaOldal() : udvozlo())}</main>
  </div>`;
}

function oldalsav() {
  const sajat = A.listak.filter(l => !l.lezart && l.tulajdonos === A.email).sort((a, b) => hasonlit(a.nev, b.nev));
  const megosztott = A.listak.filter(l => !l.lezart && l.tulajdonos !== A.email).sort((a, b) => hasonlit(a.nev, b.nev));
  const archiv = A.listak.filter(l => l.lezart).sort((a, b) => ms(b.modositvaAt) - ms(a.modositvaAt));
  const sor = (l) => `<a href="#/l/${esc(l.id)}" class="lista-link ${l.id === A.listaId && A.oldal === 'lista' ? 'aktiv' : ''}">
      <span>${esc(l.nev)}</span>${Object.keys(l.tagok || {}).length > 1 ? `<span class="kicsi" title="Megosztva">${ikon('emberek')}</span>` : ''}</a>`;
  return `
    <div class="sor-sugo"><button class="gomb fo teljes" data-akcio="uj-lista">${ikon('plusz')} Új lista</button>${sugoGomb('uj-lista')}</div>
    <div class="cimke">Saját listák ${sugoGomb('listak')}</div>
    ${sajat.map(sor).join('') || '<div class="halvany">Még nincs saját listád.</div>'}
    ${megosztott.length ? `<div class="cimke">Megosztva velem</div>${megosztott.map(sor).join('')}` : ''}
    ${archiv.length ? `<div class="cimke">Archív</div>${archiv.map(sor).join('')}` : ''}
    <div class="oldalsav-lab">
      <a href="#/sugo" class="lista-link ${A.oldal === 'sugo' ? 'aktiv' : ''}"><span class="sugo-ikon">?</span> <span>Súgó</span></a>
      ${A.admin ? `<a href="#/admin" class="lista-link ${A.oldal === 'admin' ? 'aktiv' : ''}">${ikon('beallit')} <span>Admin</span></a>` : ''}
      <button class="lista-link" data-akcio="kilepes">${ikon('ki')} <span>Kijelentkezés</span></button>
      <div class="halvany kicsi-szoveg">${esc(A.email)}</div>
    </div>`;
}

function udvozlo() {
  return `<div class="ures-allapot">
    <h2>Szia, ${esc((A.engedely && A.engedely.nev) || A.nev)}!</h2>
    <p>Válassz egy listát${'' } a bal oldalon, vagy hozz létre újat.</p>
    <button class="gomb fo" data-akcio="uj-lista">${ikon('plusz')} Új lista</button>
    <button class="gomb csak-mobil" data-akcio="menu">Listáim</button>
  </div>`;
}

// ---- Lista nézet ----
function szurtTetelek() {
  const { kat, aruhaz, alkalom } = A.szuro;
  return A.tetelek.filter(t =>
    (!kat || (kat === '-' ? !kategoriaNev(t.kategoriaId) : t.kategoriaId === kat)) &&
    (!aruhaz || (aruhaz === '-' ? !t.aruhaz : kulcs(t.aruhaz) === aruhaz)) &&
    (!alkalom || (alkalom === '-' ? !t.alkalom : kulcs(t.alkalom) === alkalom)));
}

function csoportositas(tetelek) {
  // Visszaad: [{ cim, tetelek }]
  const r = A.rendezes;
  const nevSzerint = (a, b) => hasonlit(a.nev, b.nev);
  if (r === 'nev') return [{ cim: '', tetelek: [...tetelek].sort(nevSzerint) }];
  if (r === 'datum') return [{ cim: '', tetelek: [...tetelek].sort((a, b) => ms(b.felvetteAt) - ms(a.felvetteAt)) }];
  // Összevonásnál az azonos nevű tételek egy helyre kerülnek: a csoport az első kitöltött kategóriát/áruházat kapja
  const kozos = new Map();
  if (A.lista && A.lista.osszevonas) {
    const elsoFelvett = [...tetelek].sort((a, b) => ms(a.felvetteAt) - ms(b.felvetteAt));
    for (const t of elsoFelvett) {
      const nk = kulcs(t.nev);
      const o = kozos.get(nk) || { kat: '', aru: '' };
      if (!o.kat && kategoriaNev(t.kategoriaId)) o.kat = t.kategoriaId;
      if (!o.aru && (t.aruhaz || '').trim()) o.aru = t.aruhaz.trim();
      kozos.set(nk, o);
    }
  }
  const katId = t => kozos.has(kulcs(t.nev)) ? kozos.get(kulcs(t.nev)).kat : (kategoriaNev(t.kategoriaId) ? t.kategoriaId : '');
  const aru = t => kozos.has(kulcs(t.nev)) ? kozos.get(kulcs(t.nev)).aru : (t.aruhaz || '').trim();
  const m = new Map();
  for (const t of tetelek) {
    const k = r === 'aruhaz' ? kulcs(aru(t)) : katId(t);
    if (!m.has(k)) m.set(k, { k, cim: r === 'aruhaz' ? (aru(t) || 'Áruház nélkül') : (kategoriaNev(k) || 'Kategória nélkül'), tetelek: [] });
    m.get(k).tetelek.push(t);
  }
  const csop = [...m.values()];
  csop.forEach(c => c.tetelek.sort(nevSzerint));
  if (r === 'aruhaz') csop.sort((a, b) => (a.k === '') - (b.k === '') || hasonlit(a.cim, b.cim));
  else csop.sort((a, b) => kategoriaSorrend(a.k) - kategoriaSorrend(b.k) || hasonlit(a.cim, b.cim));
  return csop;
}

function listaOldal() {
  const l = A.lista;
  if (!l) return `<div class="ures-allapot"><p>Lista betöltése…</p></div>`;
  if (A.boltMod) return boltModOldal();
  const szerep = szerepem();
  const irhat = irhatok();
  const szurt = szurtTetelek();
  const db = { megveendo: szurt.filter(t => !t.megveve).length, megvett: szurt.filter(t => t.megveve).length, osszes: szurt.length };
  const lathato = szurt.filter(t => A.ful === 'osszes' || (A.ful === 'megvett' ? t.megveve : !t.megveve));
  const csoportok = csoportositas(lathato);
  const tagSzam = Object.keys(l.tagok || {}).length;

  // Szűrő-lehetőségek (a listán lévő értékekből)
  const katOpc = new Map(), aruOpc = new Map(), alkOpc = new Map();
  let vanKatNelkul = false, vanAruNelkul = false, vanAlkNelkul = false;
  for (const t of A.tetelek) {
    const kn = kategoriaNev(t.kategoriaId);
    if (kn) katOpc.set(t.kategoriaId, kn); else vanKatNelkul = true;
    if (t.aruhaz) aruOpc.set(kulcs(t.aruhaz), t.aruhaz.trim()); else vanAruNelkul = true;
    if (t.alkalom) alkOpc.set(kulcs(t.alkalom), t.alkalom.trim()); else vanAlkNelkul = true;
  }
  const opciok = (m, nelkul, akt, nelkulSzoveg) => [...m.entries()].sort((a, b) => hasonlit(a[1], b[1]))
    .map(([k, v]) => `<option value="${esc(k)}" ${akt === k ? 'selected' : ''}>${esc(v)}</option>`).join('')
    + (nelkul && m.size ? `<option value="-" ${akt === '-' ? 'selected' : ''}>${nelkulSzoveg}</option>` : '');

  const osszegMegveendo = szurt.filter(t => !t.megveve).reduce((s, t) => s + (t.ar || 0), 0);
  const osszegMind = szurt.reduce((s, t) => s + (t.ar || 0), 0);
  const gyakori = irhat ? gyorsJavaslatok() : '';

  return `
  <div class="lista-fej">
    <div>
      <h1>${esc(l.nev)}</h1>
      <div class="halvany">${l.lezart ? '<span class="jelveny">Lezárva · csak olvasható</span> ' : ''}${esc(SZEREP_NEV[szerep] || '')}${tagSzam > 1 ? ` · ${tagSzam} tag` : ' · csak te látod'}</div>
    </div>
    <div class="fej-gombok">
      <button class="gomb" data-akcio="tablazatok" title="Táblázatok">${ikon('tabla')} <span class="csak-asztal">Táblázatok</span>${A.tablazatok.length ? ` <span class="szamlalo">${A.tablazatok.length}</span>` : ''}</button>${sugoGomb('tablazatok')}
      ${irhat ? `<button class="gomb" data-akcio="import" title="Importálás fájlból">${ikon('feltolt')} <span class="csak-asztal">Importálás</span></button>${sugoGomb('import')}` : ''}
      <button class="gomb" data-akcio="bolt-mod">${ikon('kosar')} Bolt-mód</button>${sugoGomb('boltmod')}
      <button class="gomb" data-akcio="beallitasok">${ikon('beallit')} <span class="csak-asztal">Beállítások</span></button>
    </div>
  </div>
  <nav class="fulek" role="tablist">
    ${[['megveendo', 'Megveendő'], ['megvett', 'Megvett'], ['osszes', 'Összes']].map(([k, n]) =>
      `<button role="tab" aria-selected="${A.ful === k}" class="ful ${A.ful === k ? 'aktiv' : ''}" data-akcio="ful" data-ful="${k}">${n} <span class="szamlalo">${db[k]}</span></button>`).join('')}
    ${sugoGomb('fulek')}
  </nav>
  <div class="szurok">
    <label class="szuro ${A.szuro.kat ? 'aktiv' : ''}"><span class="lathatatlan">Kategória</span>
      <select data-akcio="szuro" data-szuro="kat"><option value="">Kategória: mind</option>${opciok(katOpc, vanKatNelkul, A.szuro.kat, 'Kategória nélkül')}</select></label>
    <label class="szuro ${A.szuro.aruhaz ? 'aktiv' : ''}"><span class="lathatatlan">Áruház</span>
      <select data-akcio="szuro" data-szuro="aruhaz"><option value="">Áruház: mind</option>${opciok(aruOpc, vanAruNelkul, A.szuro.aruhaz, 'Áruház nélkül')}</select></label>
    <label class="szuro ${A.szuro.alkalom ? 'aktiv' : ''}"><span class="lathatatlan">Alkalom</span>
      <select data-akcio="szuro" data-szuro="alkalom"><option value="">Alkalom: mind</option>${opciok(alkOpc, vanAlkNelkul, A.szuro.alkalom, 'Alkalom nélkül')}</select></label>
    ${sugoGomb('szures')}
    <label class="szuro"><span class="lathatatlan">Rendezés</span>
      <select data-akcio="rendezes">
        ${[['kategoria', 'Rendezés: kategória'], ['nev', 'Rendezés: név'], ['aruhaz', 'Rendezés: áruház'], ['datum', 'Rendezés: dátum']].map(([k, n]) =>
          `<option value="${k}" ${A.rendezes === k ? 'selected' : ''}>${n}</option>`).join('')}
      </select></label>
    ${sugoGomb('rendezes')}
    ${(A.szuro.kat || A.szuro.aruhaz || A.szuro.alkalom) ? `<button class="gomb kicsi" data-akcio="szuro-torles">Szűrők törlése</button>` : ''}
  </div>
  <div class="tetelek">
    ${csoportok.map(c => `
      ${c.cim ? `<h2 class="csoport-cim">${esc(c.cim)}</h2>` : ''}
      <div class="kartya">${tetelSorok(c.tetelek)}</div>`).join('')
      || `<div class="ures-allapot kicsi"><p>${A.tetelek.length ? 'Ebben a nézetben nincs tétel.' : (irhat ? 'A lista üres. Írd be lent az első tételt.' : 'A lista üres.')}</p></div>`}
  </div>
  ${l.arKapcsolo ? `<div class="osszesito"><span>Megveendő: <b>${forint(osszegMegveendo)}</b></span><span>Összesen: <b>${forint(osszegMind)}</b> ${sugoGomb('arak')}</span></div>` : ''}
  ${irhat ? `
  <div class="gyors-hely"></div>
  <form class="gyors" data-akcio="gyors">
    <div class="gyors-javaslat" id="gyors-javaslat">${gyakori}</div>
    <div class="gyors-sor">
      <label class="lathatatlan" for="gyors">Új tétel</label>
      <input id="gyors" autocomplete="off" placeholder="Új tétel gyors felvétele…" value="${esc(A.gyorsSzoveg)}" data-akcio="gyors-gepel" maxlength="200">
      <button type="button" class="kerek-gomb" data-akcio="uj-tetel" aria-label="Új tétel részletesen">${ikon('plusz')}</button>
      ${sugoGomb('gyors')}
    </div>
  </form>` : ''}`;
}

function gyorsJavaslatok() {
  const sz = kulcs(A.gyorsSzoveg);
  if (!sz) return '';
  const listan = new Set(A.tetelek.filter(t => !t.megveve).map(t => kulcs(t.nev)));
  const lista = javaslatok('tetel').filter(j => kulcs(j.ertek).includes(sz) && !listan.has(kulcs(j.ertek))).slice(0, 6);
  if (!lista.length) return '';
  return `<div class="javaslat-cim">Korábban felvetted:</div>` + lista.map(j =>
    `<button type="button" class="javaslat" data-akcio="javaslat-felvesz" data-id="${esc(j.id)}">${esc(j.ertek)}${j.egyseg ? ` <span class="halvany">${esc(j.egyseg)}</span>` : ''}</button>`).join('');
}

function tetelSor(t, beagyazott = false) {
  const irhat = irhatok();
  const reszlet = [mennyisegSzoveg(t), t.aruhaz, t.megjegyzes].filter(Boolean).map(esc).join(' · ');
  const megvette = t.megveve ? `Megvette: ${esc(t.megvetteNev || t.megvetteEmail || '')}${t.megvetteAt ? ' · ' + datum(ms(t.megvetteAt)) : ''}` : '';
  return `<div class="tetel ${t.megveve ? 'megveve' : ''} ${beagyazott ? 'beagyazott' : ''}">
    <input type="checkbox" class="pipa" data-akcio="pipa" data-id="${esc(t.id)}" ${t.megveve ? 'checked' : ''} ${irhat ? '' : 'disabled'} aria-label="${esc(t.nev)} megvéve">
    <button class="tetel-test" data-akcio="szerkeszt" data-id="${esc(t.id)}">
      <span class="nev">${beagyazott ? esc(mennyisegSzoveg(t) || t.nev) : esc(t.nev)}</span>
      ${(beagyazott ? [t.aruhaz, t.megjegyzes].filter(Boolean).map(esc).join(' · ') : reszlet) ? `<span class="reszlet">${beagyazott ? [t.aruhaz, t.megjegyzes].filter(Boolean).map(esc).join(' · ') : reszlet}</span>` : ''}
      ${megvette ? `<span class="reszlet">${megvette}</span>` : ''}
    </button>
    ${t.alkalom ? `<span class="alkalom">${esc(t.alkalom)}</span>` : ''}
    ${A.lista && A.lista.arKapcsolo && t.ar ? `<span class="ar">${forint(t.ar)}</span>` : ''}
    ${t.belyegkep ? `<button class="belyeg" data-akcio="kep" data-id="${esc(t.id)}" aria-label="Kép megnyitása"><img src="${esc(t.belyegkep)}" alt=""></button>` : ''}
  </div>`;
}

function tetelSorok(tetelek) {
  if (!A.lista.osszevonas) return tetelek.map(t => tetelSor(t)).join('');
  return osszevon(tetelek).map(cs => {
    if (cs.length === 1) return tetelSor(cs[0]);
    const k = kulcs(cs[0].nev);
    const nev = [...cs].sort((a, b) => ms(a.felvetteAt) - ms(b.felvetteAt))[0].nev; // a legelőször felvett írásmód
    const nyitva = A.nyitott.has(k);
    const mind = cs.every(t => t.megveve);
    const aruhazak = [...new Set(cs.map(t => (t.aruhaz || '').trim()).filter(Boolean))].map(esc).join(', ');
    const alkalmak = [...new Set(cs.map(t => (t.alkalom || '').trim()).filter(Boolean))];
    return `<div class="tetel csoport ${mind ? 'megveve' : ''}">
      <input type="checkbox" class="pipa" data-akcio="pipa-csoport" data-ids="${esc(cs.map(t => t.id).join(','))}" ${mind ? 'checked' : ''} ${irhatok() ? '' : 'disabled'} aria-label="${esc(nev)} mind megvéve">
      <button class="tetel-test" data-akcio="nyit" data-kulcs="${esc(k)}" aria-expanded="${nyitva}">
        <span class="nev">${esc(nev)} <span class="darab">×${cs.length}</span></span>
        <span class="reszlet">${esc(mennyisegOsszeg(cs))}${aruhazak ? ' · ' + aruhazak : ''}</span>
      </button>
      ${alkalmak.map(a => `<span class="alkalom">${esc(a)}</span>`).join('')}
      ${(() => { const k = cs.find(t => t.belyegkep); return k ? `<button class="belyeg" data-akcio="kep" data-id="${esc(k.id)}" aria-label="Kép megnyitása"><img src="${esc(k.belyegkep)}" alt=""></button>` : ''; })()}
      <span class="nyil ${nyitva ? 'nyitva' : ''}" aria-hidden="true">${ikon('le')}</span>
    </div>
    ${nyitva ? `<div class="csoport-tagok">${cs.map(t => tetelSor(t, true)).join('')}</div>` : ''}`;
  }).join('');
}

// ---- Bolt-mód ----
let wakeLock = null;
async function ebrenTart() {
  try { if ('wakeLock' in navigator && document.visibilityState === 'visible') wakeLock = await navigator.wakeLock.request('screen'); }
  catch (_) { /* nem támogatott vagy elutasítva – nem baj */ }
}
document.addEventListener('visibilitychange', () => { if (A.boltMod && document.visibilityState === 'visible') ebrenTart(); });
function boltModBe() { A.boltMod = true; A.boltPipalt.clear(); ebrenTart(); window.scrollTo(0, 0); rajzol(); }
function boltModKi() { A.boltMod = false; A.boltPipalt.clear(); if (wakeLock) { wakeLock.release().catch(() => {}); wakeLock = null; } }

function boltModOldal() {
  const irhat = irhatok();
  const lathato = szurtTetelek().filter(t => !t.megveve || A.boltPipalt.has(t.id));
  const m = new Map();
  for (const t of lathato) {
    const k = kulcs(t.aruhaz);
    if (!m.has(k)) m.set(k, { cim: (t.aruhaz || '').trim() || 'Áruház nélkül', k, tetelek: [] });
    m.get(k).tetelek.push(t);
  }
  const csop = [...m.values()].sort((a, b) => (a.k === '') - (b.k === '') || hasonlit(a.cim, b.cim));
  csop.forEach(c => c.tetelek.sort((a, b) => kategoriaSorrend(a.kategoriaId) - kategoriaSorrend(b.kategoriaId) || hasonlit(a.nev, b.nev)));
  const maradt = lathato.filter(t => !t.megveve).length;
  return `
  <div class="bolt-fej">
    <div><h1>Bolt-mód ${sugoGomb('boltmod', 'vilagos')}</h1><div>${esc(A.lista.nev)} · ${maradt} maradt${'wakeLock' in navigator ? ' · kijelző ébren' : ''}</div></div>
    <button class="gomb vilagos" data-akcio="bolt-ki">Kilépés</button>
  </div>
  ${csop.map(c => `<h2 class="bolt-cim">${esc(c.cim)}</h2>${c.tetelek.map(t => `
    <label class="bolt-tetel ${t.megveve ? 'megveve' : ''}">
      <input type="checkbox" class="pipa nagy" data-akcio="pipa" data-id="${esc(t.id)}" ${t.megveve ? 'checked' : ''} ${irhat ? '' : 'disabled'}>
      <span><span class="nev">${esc(t.nev)}</span>
      <span class="reszlet">${[mennyisegSzoveg(t), t.megjegyzes].filter(Boolean).map(esc).join(' · ')}</span></span>
    </label>`).join('')}`).join('') || `<div class="ures-allapot"><p>Minden megvan. 🎉</p></div>`}`;
}

// ---- Súgó ----
// „?” gomb egy súgóponthoz; a szövegek a js/sugo.js fájlban vannak
function sugoGomb(kulcs, osztaly = '') {
  const s = SUGO[kulcs];
  return s ? `<button type="button" class="sugo-gomb ${osztaly}" data-sugo="${esc(kulcs)}" aria-label="Súgó: ${esc(s.cim)}" title="Súgó: ${esc(s.cim)}">?</button>` : '';
}
function sugoAblak(kulcsok) {
  const lista = kulcsok.split(',').map(k => SUGO[k]).filter(Boolean);
  if (!lista.length) return;
  const teljes = A.user && A.engedely; // a teljes Súgó oldal csak belépve érhető el
  const d = ablak(`<div class="ablak-test sugo-ablak">
    ${lista.map(s => `<h2>${esc(s.cim)}</h2><div class="sugo-szoveg">${s.szoveg}</div>`).join('')}
    <div class="ablak-lab">${teljes ? '<button type="button" class="gomb" data-teljes-sugo>Teljes súgó</button>' : ''}<span class="ter"></span>
      <button type="button" class="gomb fo" data-bezar>Bezárás</button></div>
  </div>`);
  d.querySelector('[data-bezar]').addEventListener('click', () => d.close());
  const t = d.querySelector('[data-teljes-sugo]');
  if (t) t.addEventListener('click', () => {
    document.querySelectorAll('dialog[open]').forEach(x => x.close());
    location.hash = '#/sugo';
  });
}
function sugoOldal() {
  return `
  <div class="lista-fej"><div><h1>Súgó</h1><div class="halvany">A „?” gombok az adott részhez tartozó súgót nyitják meg.</div></div></div>
  ${FEJEZETEK.filter(f => !f.admin || A.admin).map(f => `
    <section class="kartya doboz sugo-fejezet">
      <h2>${esc(f.cim)}</h2>
      ${f.kulcsok.filter(k => SUGO[k]).map(k => `<div class="sugo-pont" id="sugo-${esc(k)}"><h3>${esc(SUGO[k].cim)}</h3><div class="sugo-szoveg">${SUGO[k].szoveg}</div></div>`).join('')}
    </section>`).join('')}`;
}
// Minden „?” gomb (az ablakokban is): elkapjuk, mielőtt a címke vagy a lista kattintáskezelője reagálna
document.addEventListener('click', (e) => {
  const g = e.target.closest && e.target.closest('[data-sugo]');
  if (!g) return;
  e.preventDefault();
  e.stopPropagation();
  sugoAblak(g.dataset.sugo);
}, true);

// ---- Admin oldal ----
function adminOldal() {
  if (!A.admin) return '<div class="ures-allapot"><p>Ez az oldal csak az adminnak érhető el.</p></div>';
  return `
  <div class="lista-fej"><div><h1>Admin</h1><div class="halvany">A listák tartalmát innen sem látod, csak azt, amiben tag vagy.</div></div></div>
  <div class="admin-racs">
    <section class="kartya doboz">
      <h2>Fehérlista ${sugoGomb('feherlista')}</h2>
      <p class="halvany">Csak ezek a Google fiókok léphetnek be.</p>
      <form class="sor-urlap" data-akcio="feher-felvesz">
        <label><span class="lathatatlan">Név</span><input name="nev" placeholder="Név" required maxlength="80"></label>
        <label><span class="lathatatlan">E-mail</span><input name="email" type="email" placeholder="Gmail cím" required></label>
        <button class="gomb fo">Felvétel</button>
      </form>
      <table class="tablazat"><thead><tr><th>Név</th><th>E-mail</th><th>Szerep</th><th></th></tr></thead><tbody>
      ${A.feherlista.map(f => `<tr><td>${esc(f.nev)}</td><td class="tores">${esc(f.email)}</td><td>${f.admin ? 'Admin' : 'Tag'}</td>
        <td>${f.email !== A.email ? `<button class="gomb kicsi veszely" data-akcio="feher-torol" data-email="${esc(f.email)}">Eltávolítás</button>` : ''}</td></tr>`).join('')}
      </tbody></table>
      <div class="elvalaszto"></div>
      <div class="sor-ter"><div><b>Mentés</b> ${sugoGomb('export')}<div class="halvany">Az általad látható adatok letöltése egy fájlba (a nagy képek nélkül).</div></div>
        <button class="gomb" data-akcio="export">Export JSON</button></div>
    </section>
    <section class="kartya doboz">
      <h2>Kategóriák ${sugoGomb('admin-kat')}</h2>
      <p class="halvany">Felvenni bárki tud (a tétel szerkesztésénél). Sorrendezni és törölni csak te.</p>
      ${A.kategoriak.length ? `<ol class="kat-lista">${A.kategoriak.map((k, i) => `<li>
        <span class="kat-nev">${esc(k.nev)}${k.letrehoztaNev ? ` <span class="halvany kicsi-szoveg">· ${esc(k.letrehoztaNev)}</span>` : ''}</span>
        <button class="ikon-gomb" data-akcio="kat-fel" data-id="${esc(k.id)}" ${i === 0 ? 'disabled' : ''} aria-label="Feljebb">${ikon('fel')}</button>
        <button class="ikon-gomb" data-akcio="kat-le" data-id="${esc(k.id)}" ${i === A.kategoriak.length - 1 ? 'disabled' : ''} aria-label="Lejjebb">${ikon('le')}</button>
        <button class="gomb kicsi veszely" data-akcio="kat-torol" data-id="${esc(k.id)}">Törlés</button></li>`).join('')}</ol>`
        : '<p class="halvany">Még nincs kategória.</p>'}
    </section>
  </div>`;
}

// ---------------------------------------------------------------------------
// Párbeszédablakok
// ---------------------------------------------------------------------------
function ablak(html, { szeles = false } = {}) {
  const d = document.createElement('dialog');
  d.className = 'ablak' + (szeles ? ' szeles' : '');
  d.innerHTML = html;
  document.body.appendChild(d);
  d.addEventListener('close', () => d.remove());
  d.addEventListener('click', (e) => { if (e.target === d) d.close(); }); // háttérre kattintás
  d.showModal();
  return d;
}

// ---- Új lista ----
function ujListaAblak() {
  const d = ablak(`<form method="dialog" class="ablak-test">
    <h2>Új lista ${sugoGomb('uj-lista')}</h2>
    <label class="mezo"><span>Lista neve</span><input name="nev" required maxlength="100" autofocus></label>
    <div class="ablak-lab"><button value="megse" class="gomb" formnovalidate>Mégse</button><button value="ok" class="gomb fo">Létrehozás</button></div>
  </form>`);
  d.querySelector('form').addEventListener('submit', (e) => {
    if (e.submitter && e.submitter.value !== 'ok') return;
    const nev = d.querySelector('[name=nev]').value.trim();
    if (!nev) { e.preventDefault(); return; }
    const ref = doc(collection(db, 'listak'));
    ir(setDoc(ref, {
      nev, tulajdonos: A.email, tulajdonosNev: A.nev, tagok: { [A.email]: 'tulajdonos' }, tagEmailek: [A.email],
      lezart: false, arKapcsolo: false, osszevonas: false, hasznaltKategoriak: [], sajatKategoriak: [],
      letrehozvaAt: serverTimestamp(), modositvaAt: serverTimestamp()
    }));
    location.hash = '#/l/' + ref.id;
  });
}

// ---- Tétel szerkesztése / felvétele ----
function datalist(id, tipus) {
  return `<datalist id="${id}">${javaslatok(tipus).slice(0, 50).map(j => `<option value="${esc(j.ertek)}"></option>`).join('')}</datalist>`;
}

function tetelAblak(tetelId, elotoltNev = '') {
  const l = A.lista;
  const t = tetelId ? A.tetelek.find(x => x.id === tetelId) : null;
  if (tetelId && !t) return;
  const irhat = irhatok();
  const ro = irhat ? '' : 'disabled';
  const kategoriak = kategoriakListahoz();
  const aktKat = t ? t.kategoriaId : '';
  const aktKatHianyzik = aktKat && !kategoriak.find(k => k.id === aktKat) && kategoriaNev(aktKat);
  let ujKep = null;           // { nagy, belyeg } ha új képet választott
  let kepTorles = false;

  const d = ablak(`<form method="dialog" class="ablak-test">
    <h2>${t ? (irhat ? 'Tétel szerkesztése' : 'Tétel') : 'Új tétel'} ${sugoGomb('tetel')}</h2>
    <label class="mezo"><span>Név ${sugoGomb('nev')}</span><input name="nev" required maxlength="200" list="dl-tetel" value="${esc(t ? t.nev : elotoltNev)}" ${ro}></label>
    <div class="mezo-sor">
      <label class="mezo"><span>Mennyiség ${sugoGomb('mennyiseg')}</span><input name="mennyiseg" inputmode="decimal" value="${esc(t && t.mennyiseg != null ? szam(t.mennyiseg) : '')}" ${ro}></label>
      <label class="mezo"><span>Mértékegység</span><input name="egyseg" maxlength="30" list="dl-egyseg" value="${esc(t ? t.egyseg : '')}" ${ro}></label>
    </div>
    <label class="mezo"><span>Kategória ${sugoGomb('kategoria')}</span><select name="kategoriaId" ${ro}>
      <option value="">— nincs —</option>
      ${kategoriak.filter(k => !k.sajat).map(k => `<option value="${esc(k.id)}" ${aktKat === k.id ? 'selected' : ''}>${esc(k.nev)}</option>`).join('')}
      ${kategoriak.some(k => k.sajat) ? `<optgroup label="Csak ezen a listán">${kategoriak.filter(k => k.sajat).map(k => `<option value="${esc(k.id)}" ${aktKat === k.id ? 'selected' : ''}>${esc(k.nev)}</option>`).join('')}</optgroup>` : ''}
      ${aktKatHianyzik ? `<option value="${esc(aktKat)}" selected>${esc(kategoriaNev(aktKat))}</option>` : ''}
      ${irhat ? '<option value="__uj">+ Új közös kategória…</option>' : ''}
    </select></label>
    <div class="mezo-sor">
      <label class="mezo"><span>Áruház ${sugoGomb('aruhaz')}</span><input name="aruhaz" maxlength="100" list="dl-aruhaz" value="${esc(t ? t.aruhaz : '')}" ${ro}></label>
      <label class="mezo"><span>Alkalom ${sugoGomb('alkalom')}</span><input name="alkalom" maxlength="100" list="dl-alkalom" value="${esc(t ? t.alkalom : '')}" ${ro}></label>
    </div>
    ${l.arKapcsolo ? `<label class="mezo"><span>Ár (Ft) ${sugoGomb('ar')}</span><input name="ar" inputmode="decimal" value="${esc(t && t.ar != null ? t.ar : '')}" ${ro}></label>` : ''}
    <label class="mezo"><span>Megjegyzés ${sugoGomb('megjegyzes')}</span><input name="megjegyzes" maxlength="1000" value="${esc(t ? t.megjegyzes : '')}" ${ro}></label>
    <label class="mezo"><span>Link ${sugoGomb('link')}</span><input name="link" type="url" maxlength="2000" placeholder="https://" value="${esc(t ? t.link : '')}" ${ro}></label>
    ${t && biztonsagosLink(t.link) ? `<a class="kicsi-szoveg" href="${esc(biztonsagosLink(t.link))}" target="_blank" rel="noopener noreferrer">Link megnyitása ↗</a>` : ''}
    <div class="kep-sor">
      <div class="kep-elonezet">${t && t.belyegkep ? `<img src="${esc(t.belyegkep)}" alt="">` : ikon('kep')}</div>
      ${irhat ? `<div class="kep-gombok">
        <label class="gomb">Fotó / kép<input type="file" accept="image/*" name="kep" hidden></label>
        <button type="button" class="gomb kicsi" data-kep-torol ${t && t.belyegkep ? '' : 'hidden'}>Kép törlése</button>
        <span class="halvany kicsi-szoveg">Tömörítve kb. 800 px</span>${sugoGomb('kep')}</div>` : ''}
    </div>
    ${t ? `<label class="jelolo"><input type="checkbox" name="megveve" ${t.megveve ? 'checked' : ''} ${ro}> Megvéve ${sugoGomb('megveve')}</label>
    <div class="meta">Felvette: ${esc(t.felvetteNev || t.felvetteEmail)} · ${datum(ms(t.felvetteAt))}<br>
      ${t.megveve ? `Megvette: ${esc(t.megvetteNev || t.megvetteEmail)} · ${datum(ms(t.megvetteAt))}` : 'Megvéve: még nincs'}</div>` : ''}
    <div class="ablak-lab">
      ${t && irhat ? '<button type="button" class="gomb veszely" data-torol>Törlés</button>' : ''}
      <span class="ter"></span>
      <button value="megse" class="gomb" formnovalidate>${irhat ? 'Mégse' : 'Bezárás'}</button>
      ${irhat ? '<button value="ok" class="gomb fo">Mentés</button>' : ''}
    </div>
    ${datalist('dl-tetel', 'tetel')}${datalist('dl-egyseg', 'egyseg')}${datalist('dl-aruhaz', 'aruhaz')}${datalist('dl-alkalom', 'alkalom')}
  </form>`);

  const f = d.querySelector('form');
  const mezo = (n) => f.querySelector(`[name=${n}]`);

  // Új tételnél: ha a név egy korábbi saját tétel, kitölti az egységet, kategóriát, áruházat (ha üresek)
  if (!t && irhat) mezo('nev').addEventListener('change', () => {
    const j = javaslatok('tetel').find(j => kulcs(j.ertek) === kulcs(mezo('nev').value));
    if (!j) return;
    if (!mezo('egyseg').value && j.egyseg) mezo('egyseg').value = j.egyseg;
    if (!mezo('aruhaz').value && j.aruhaz) mezo('aruhaz').value = j.aruhaz;
    if (!mezo('kategoriaId').value && j.kategoriaId && kategoriak.find(k => k.id === j.kategoriaId)) mezo('kategoriaId').value = j.kategoriaId;
  });

  if (irhat) {
    mezo('kategoriaId').addEventListener('change', async (e) => {
      if (e.target.value !== '__uj') return;
      const nev = (prompt('Az új közös kategória neve:') || '').trim();
      if (!nev) { e.target.value = aktKat || ''; return; }
      const letezo = A.kategoriak.find(k => kulcs(k.nev) === kulcs(nev));
      if (letezo) { e.target.value = letezo.id; return; }
      const ref = doc(collection(db, 'kategoriak'));
      const sorrend = A.kategoriak.reduce((m, k) => Math.max(m, k.sorrend || 0), 0) + 1;
      ir(setDoc(ref, { nev: nev.slice(0, 60), sorrend, letrehozta: A.email, letrehoztaNev: A.nev, letrehozvaAt: serverTimestamp() }));
      const opt = document.createElement('option');
      opt.value = ref.id; opt.textContent = nev; opt.selected = true;
      e.target.insertBefore(opt, e.target.querySelector('option[value="__uj"]'));
      // ha a listán csak kiválasztott kategóriák látszanak, az újat is felvesszük oda
      if (tulajdonosVagyok() && (l.hasznaltKategoriak || []).length)
        ir(updateDoc(doc(db, 'listak', l.id), { hasznaltKategoriak: [...l.hasznaltKategoriak, ref.id], modositvaAt: serverTimestamp() }));
    });
    mezo('kep').addEventListener('change', async (e) => {
      const fajl = e.target.files && e.target.files[0];
      if (!fajl) return;
      try {
        uzenet('Kép tömörítése…');
        ujKep = await tomorit(fajl);
        kepTorles = false;
        d.querySelector('.kep-elonezet').innerHTML = `<img src="${ujKep.belyeg}" alt="">`;
        d.querySelector('[data-kep-torol]').hidden = false;
      } catch (err) { uzenet(err.message); }
    });
    d.querySelector('[data-kep-torol]').addEventListener('click', () => {
      ujKep = null; kepTorles = true;
      d.querySelector('.kep-elonezet').innerHTML = ikon('kep');
      d.querySelector('[data-kep-torol]').hidden = true;
    });
    const torolGomb = d.querySelector('[data-torol]');
    if (torolGomb) torolGomb.addEventListener('click', () => {
      if (!confirm(`Biztosan törlöd: ${t.nev}?`)) return;
      tetelTorol(t);
      d.close();
    });
  }

  f.addEventListener('submit', (e) => {
    if (!e.submitter || e.submitter.value !== 'ok' || !irhat) return;
    const nev = mezo('nev').value.trim();
    if (!nev) { e.preventDefault(); return; }
    const kat = mezo('kategoriaId').value === '__uj' ? '' : mezo('kategoriaId').value;
    const adat = {
      nev, nevKulcs: kulcs(nev),
      mennyiseg: szamBe(mezo('mennyiseg').value),
      egyseg: mezo('egyseg').value.trim(),
      kategoriaId: kat,
      aruhaz: mezo('aruhaz').value.trim(),
      alkalom: mezo('alkalom').value.trim(),
      link: mezo('link').value.trim(),
      megjegyzes: mezo('megjegyzes').value.trim(),
      ar: l.arKapcsolo ? szamBe(mezo('ar').value) : (t ? (t.ar ?? null) : null),
      modositvaAt: serverTimestamp(),
    };
    if (ujKep) { adat.belyegkep = ujKep.belyeg; adat.vanKep = true; }
    else if (kepTorles) { adat.belyegkep = ''; adat.vanKep = false; }
    const ref = t ? doc(db, 'listak', l.id, 'tetelek', t.id) : doc(collection(db, 'listak', l.id, 'tetelek'));
    if (t) {
      const megveve = mezo('megveve').checked;
      if (megveve !== !!t.megveve) Object.assign(adat, megvetteMezok(megveve));
      ir(updateDoc(ref, adat));
    } else {
      ir(setDoc(ref, ujTetelAlap(adat)));
    }
    const kepRef = doc(db, 'listak', l.id, 'kepek', ref.id);
    if (ujKep) ir(setDoc(kepRef, { adat: ujKep.nagy }));
    else if (kepTorles && t && t.vanKep) ir(deleteDoc(kepRef));
    elozmenyMent(adat);
  });
}

function megvetteMezok(megveve) {
  return megveve
    ? { megveve: true, megvetteEmail: A.email, megvetteNev: A.nev, megvetteAt: serverTimestamp() }
    : { megveve: false, megvetteEmail: '', megvetteNev: '', megvetteAt: null };
}
function ujTetelAlap(adat) {
  return {
    nev: '', nevKulcs: '', mennyiseg: null, egyseg: '', kategoriaId: '', aruhaz: '', alkalom: '', link: '', megjegyzes: '',
    ar: null, belyegkep: '', vanKep: false, megveve: false, megvetteEmail: '', megvetteNev: '', megvetteAt: null,
    felvetteEmail: A.email, felvetteNev: A.nev, felvetteAt: serverTimestamp(), modositvaAt: serverTimestamp(),
    ...adat
  };
}

function gyorsFelvesz(nev, javaslat = null) {
  nev = String(nev || '').trim();
  if (!nev || !irhatok()) return;
  const j = javaslat || javaslatok('tetel').find(j => kulcs(j.ertek) === kulcs(nev));
  const kats = kategoriakListahoz();
  const adat = {
    nev, nevKulcs: kulcs(nev),
    egyseg: j && j.egyseg || '',
    aruhaz: j && j.aruhaz || '',
    kategoriaId: j && j.kategoriaId && kats.find(k => k.id === j.kategoriaId) ? j.kategoriaId : '',
  };
  ir(setDoc(doc(collection(db, 'listak', A.lista.id, 'tetelek')), ujTetelAlap(adat)), 'gyors tétel');
  elozmenyMent(adat);
  A.gyorsSzoveg = '';
  if (A.ful === 'megvett') A.ful = 'megveendo';
  rajzol();
}

function tetelTorol(t) {
  const b = writeBatch(db);
  b.delete(doc(db, 'listak', A.lista.id, 'tetelek', t.id));
  if (t.vanKep) b.delete(doc(db, 'listak', A.lista.id, 'kepek', t.id));
  ir(b.commit());
}

function pipal(ids, megveve) {
  if (!irhatok()) return;
  const b = writeBatch(db);
  for (const id of ids) {
    b.update(doc(db, 'listak', A.lista.id, 'tetelek', id), { ...megvetteMezok(megveve), modositvaAt: serverTimestamp() });
    if (A.boltMod && megveve) A.boltPipalt.add(id);
  }
  ir(b.commit());
}

// ---- Importálás fájlból (Excel / Word / CSV) ----
// kesz: a beépített táblázatból jövő, már kész sorok ({ cim, info, sorok, utana }); ilyenkor nincs fájlválasztás
function importAblak(kesz = null) {
  const l = A.lista;
  if (!l || !irhatok()) return;
  let sorok = [];             // ellenőrzött sorok + kivalasztva + kategoriaId / ujKat
  let ujKatok = new Map();    // ismeretlen kategória kulcsa -> { nev, valasztas: 'uj' | 'ures' }
  let info = null;            // { forma, megjegyzesek, nyers? }
  let felismeres = true;      // Word sorok: mennyiség felismerése a sor elején
  let kozosAlkalom = '';      // „Alkalom mindegyikhez”
  const d = ablak(`<form method="dialog" class="ablak-test import-ablak">
    ${kesz ? `<h2>${esc(kesz.cim)} ${sugoGomb('tablazat-felvetel')}</h2>` : `<h2>Importálás ${sugoGomb('import')}</h2>
    <p class="halvany kicsi-szoveg">Excel (.xlsx), Word (.docx) vagy CSV fájlból.
      Sablon: <a href="sablon/bevasarlo-sablon.xlsx" download>Excel</a> · <a href="sablon/bevasarlo-sablon.docx" download>Word</a> ${sugoGomb('import-sablon')}</p>
    <label class="gomb">Fájl kiválasztása<input type="file" accept=".xlsx,.docx,.csv,.txt" data-import-fajl hidden></label>`}
    <div data-import-elonezet></div>
    <div class="ablak-lab"><span class="ter"></span>
      <button value="megse" class="gomb" formnovalidate>Mégse</button>
      <button value="ok" class="gomb fo" data-import-ok disabled>Felvétel</button></div>
  </form>`, { szeles: true });
  const elonezet = d.querySelector('[data-import-elonezet]');
  const okGomb = d.querySelector('[data-import-ok]');

  // A fájlban lévő kategórianevek: meglévő (közös vagy a lista saját) kategóriához kötjük, a többi „ismeretlen”
  const kategoriaKeres = (nev) => {
    const k = kulcs(nev);
    const sajat = (l.sajatKategoriak || []).find(x => kulcs(x.nev) === k);
    if (sajat) return sajat.id;
    const kozos = A.kategoriak.find(x => kulcs(x.nev) === k);
    return kozos ? kozos.id : null;
  };
  const rajzolElonezet = () => {
    const felveheto = sorok.filter(s => !s.hibak.length).length;
    const kivalasztott = sorok.filter(s => s.kivalasztva).length;
    elonezet.innerHTML = `
      <div class="import-osszegzo">Forrás: <b>${esc(info.forma)}</b> · ${sorok.length} sor · ${felveheto} felvehető${sorok.length - felveheto ? ` · <span class="hiba-szoveg">${sorok.length - felveheto} hibás</span>` : ''}</div>
      ${info.megjegyzesek.map(m => `<p class="jelveny">${esc(m)}</p>`).join('')}
      ${ujKatok.size ? `<h3>Új kategóriák ${sugoGomb('import-kategoria')}</h3>${[...ujKatok].map(([k, u]) => `
        <div class="sor-ter import-kat"><span>„${esc(u.nev)}” még nincs a kategóriák között</span>
          <select data-ujkat="${esc(k)}" aria-label="${esc(u.nev)}">
            <option value="uj" ${u.valasztas === 'uj' ? 'selected' : ''}>Új közös kategória</option>
            <option value="ures" ${u.valasztas === 'ures' ? 'selected' : ''}>Kategória nélkül</option></select></div>`).join('')}` : ''}
      ${info.nyers ? `<label class="jelolo"><input type="checkbox" data-import-felismeres ${felismeres ? 'checked' : ''}> Mennyiség felismerése a sor elején ${sugoGomb('import-word')}</label>` : ''}
      ${sorok.length ? `<label class="mezo import-alkalom"><span>Alkalom mindegyikhez (nem kötelező) ${sugoGomb('import-alkalom')}</span>
        <input data-import-alkalom maxlength="100" list="dl-import-alkalom" value="${esc(kozosAlkalom)}"></label>${datalist('dl-import-alkalom', 'alkalom')}` : ''}
      ${sorok.length ? `<label class="jelolo"><input type="checkbox" data-import-mind ${kivalasztott && kivalasztott === felveheto ? 'checked' : ''} ${felveheto ? '' : 'disabled'}> Mind kijelölése</label>` : ''}
      <div class="import-sorok">${sorok.map((s, i) => {
        const blokkFej = s.blokk !== undefined && (i === 0 || sorok[i - 1].blokk !== s.blokk) ? (() => {
          const tagok = sorok.filter(x => x.blokk === s.blokk && !x.hibak.length);
          const mind = tagok.length && tagok.every(x => x.kivalasztva);
          const cim = typeof s.blokk === 'number' ? `${s.blokk}. blokk` : s.blokk;
          return `<label class="import-blokk"><input type="checkbox" data-import-blokk="${esc(s.blokk)}" ${mind ? 'checked' : ''} ${tagok.length ? '' : 'disabled'}>
            <span>${esc(cim)} · ${sorok.filter(x => x.blokk === s.blokk).length} sor</span></label>`;
        })() : '';
        const reszlet = [
          s.mennyiseg != null || s.egyseg ? [s.mennyiseg != null ? szam(s.mennyiseg) : '', s.egyseg].filter(Boolean).join(' ') : '',
          s.kategoria, s.aruhaz, s.alkalom, s.megjegyzes, s.ar != null ? forint(s.ar) : '', s.link ? 'link' : ''
        ].filter(Boolean).map(esc).join(' · ');
        return blokkFej + `<label class="import-sor ${s.hibak.length ? 'hibas' : ''}">
          <input type="checkbox" data-import-sor="${i}" ${s.kivalasztva ? 'checked' : ''} ${s.hibak.length ? 'disabled' : ''}>
          <span><span class="nev">${esc(s.nev) || '<i>(nincs név)</i>'}</span> <span class="halvany kicsi-szoveg">${esc(s.hely || s.sorszam + '. sor')}</span>
          ${s.jelzes ? `<span class="jelveny import-jelzes ${s.elore === false ? '' : 'modosult'}">${esc(s.jelzes)}</span>` : ''}
          ${reszlet ? `<span class="reszlet">${reszlet}</span>` : ''}
          ${s.hibak.length ? `<span class="hiba-szoveg">${s.hibak.map(esc).join(' · ')}</span>` : ''}
          ${s.figyelmeztetes ? `<span class="figyelmeztetes-szoveg">${esc(s.figyelmeztetes)}</span>` : ''}</span></label>`;
      }).join('') || '<p class="halvany">A fájlban nem találtam tételt.</p>'}</div>`;
    okGomb.disabled = !kivalasztott;
    okGomb.textContent = kivalasztott ? `${kivalasztott} tétel felvétele` : 'Felvétel';
  };

  if (!kesz) d.querySelector('[data-import-fajl]').addEventListener('change', async (e) => {
    const fajl = e.target.files && e.target.files[0];
    if (!fajl) return;
    elonezet.innerHTML = '<p class="halvany">Beolvasás…</p>';
    okGomb.disabled = true;
    try {
      const ered = await fajlBeolvas(fajl);
      info = { forma: ered.forma, megjegyzesek: ered.megjegyzesek, nyers: ered.nyers || null };
      felismeres = true;
      sorokKeszit(ered.sorok);
      rajzolElonezet();
    } catch (err) {
      console.warn('Importálási hiba', err);
      sorok = []; info = null;
      elonezet.innerHTML = `<p class="hiba-szoveg">${esc(err && err.message || 'A fájl nem olvasható.')}</p>`;
    }
    e.target.value = '';
  });
  function sorokKeszit(nyersSorok) {
      ujKatok = new Map();
      sorok = sorokEllenoriz(nyersSorok).map(s => {
        let kategoriaId = '', ujKat = '';
        if (s.kategoria) {
          kategoriaId = kategoriaKeres(s.kategoria) || '';
          if (!kategoriaId) {
            ujKat = kulcs(s.kategoria);
            if (!ujKatok.has(ujKat)) ujKatok.set(ujKat, { nev: s.kategoria.replace(/\s+/g, ' '), valasztas: 'uj' });
          }
        }
        return { ...s, kategoriaId, ujKat, kivalasztva: !s.hibak.length && !s.figyelmeztetes && s.elore !== false };
      });
  }
  elonezet.addEventListener('change', (e) => {
    const t = e.target;
    if (t.dataset.importSor !== undefined) sorok[Number(t.dataset.importSor)].kivalasztva = t.checked;
    else if (t.dataset.importMind !== undefined) sorok.forEach(s => { if (!s.hibak.length) s.kivalasztva = t.checked; });
    else if (t.dataset.ujkat !== undefined) ujKatok.get(t.dataset.ujkat).valasztas = t.value;
    else if (t.dataset.importBlokk !== undefined) sorok.forEach(s => { if (String(s.blokk) === t.dataset.importBlokk && !s.hibak.length) s.kivalasztva = t.checked; });
    else if (t.dataset.importFelismeres !== undefined) { felismeres = t.checked; sorokKeszit(sorErtelmez(info.nyers, felismeres)); }
    else if (t.dataset.importAlkalom !== undefined) { kozosAlkalom = t.value; return; }
    rajzolElonezet();
  });
  elonezet.addEventListener('input', (e) => { if (e.target.dataset.importAlkalom !== undefined) kozosAlkalom = e.target.value; });

  d.querySelector('form').addEventListener('submit', (e) => {
    if (!e.submitter || e.submitter.value !== 'ok') return;
    const valasztott = sorok.filter(s => s.kivalasztva && !s.hibak.length);
    if (!valasztott.length) { e.preventDefault(); return; }
    const alk = kozosAlkalom.trim().slice(0, 100);
    importFelvesz(l, alk ? valasztott.map(s => (s.alkalom ? s : { ...s, alkalom: alk })) : valasztott, ujKatok)
      .then(sikerult => { if (sikerult && kesz && kesz.utana) kesz.utana(valasztott); });
  });
  if (kesz) {
    info = { forma: kesz.info.forma, megjegyzesek: kesz.info.megjegyzesek, nyers: null };
    sorokKeszit(kesz.sorok);
    rajzolElonezet();
  }
}

async function importFelvesz(l, sorok, ujKatok) {
  try {
    // 1. Az új közös kategóriák létrehozása (csak amelyikre „Új közös kategória” a választás és van kijelölt sora)
    const ujId = new Map();
    let sorrend = A.kategoriak.reduce((m, k) => Math.max(m, k.sorrend || 0), 0);
    const b0 = writeBatch(db);
    for (const [k, u] of ujKatok) {
      if (u.valasztas !== 'uj' || !sorok.some(s => s.ujKat === k)) continue;
      const letezo = A.kategoriak.find(x => kulcs(x.nev) === k);
      if (letezo) { ujId.set(k, letezo.id); continue; }
      const ref = doc(collection(db, 'kategoriak'));
      b0.set(ref, { nev: u.nev.slice(0, 60), sorrend: ++sorrend, letrehozta: A.email, letrehoztaNev: A.nev, letrehozvaAt: serverTimestamp() });
      ujId.set(k, ref.id);
    }
    if (ujId.size) await b0.commit();
    if (ujId.size && tulajdonosVagyok(l) && (l.hasznaltKategoriak || []).length)
      ir(updateDoc(doc(db, 'listak', l.id), { hasznaltKategoriak: [...new Set([...l.hasznaltKategoriak, ...ujId.values()])], modositvaAt: serverTimestamp() }));
    // 2. A tételek (egy írási csomagban legfeljebb 400)
    const adatok = sorok.map(s => ({
      nev: s.nev, nevKulcs: kulcs(s.nev), mennyiseg: s.mennyiseg, egyseg: s.egyseg,
      kategoriaId: s.kategoriaId || (s.ujKat && ujId.get(s.ujKat)) || '',
      aruhaz: s.aruhaz, alkalom: s.alkalom, megjegyzes: s.megjegyzes, link: s.link, ar: s.ar
    }));
    for (let i = 0; i < adatok.length; i += 400) {
      const b = writeBatch(db);
      adatok.slice(i, i + 400).forEach(a => b.set(doc(collection(db, 'listak', l.id, 'tetelek')), ujTetelAlap(a)));
      await b.commit();
    }
    adatok.forEach(elozmenyMent);
    if (A.ful === 'megvett') A.ful = 'megveendo';
    uzenet(`${adatok.length} tétel felvéve.`);
    rajzol();
    return true;
  } catch (err) {
    console.warn('Importálás: írási hiba', err && err.code);
    uzenet('Hiba: ' + hibaSzoveg(err));
    return false;
  }
}

// ---------------------------------------------------------------------------
// Beépített táblázatok (lista-táblázat és sütis táblázat)
// ---------------------------------------------------------------------------
const tablazatRef = (lid, tid) => doc(db, 'listak', lid, 'tablazatok', tid);
function tablazatAlap(nev, tipus, fo = {}, egyeb = {}) {
  return { nev: nev.slice(0, 100), tipus, fo, egyeb, felvett: {}, letrehozta: A.email, letrehoztaNev: A.nev,
    letrehozvaAt: serverTimestamp(), modositvaAt: serverTimestamp(), modositottaNev: A.nev };
}
function tulNagy(fo, egyeb) {
  if (Object.keys(fo).length > HATAR.fo || Object.keys(egyeb).length > HATAR.egyeb) {
    uzenet(`Túl nagy táblázat: legfeljebb ${HATAR.fo} kitöltött cella fér bele.`);
    return true;
  }
  return false;
}
// Új táblázat létrehozása és megnyitása
function tablazatLetrehoz(lid, adat) {
  const ref = doc(collection(db, 'listak', lid, 'tablazatok'));
  ir(setDoc(ref, adat), 'táblázat');
  location.hash = `#/l/${lid}/t/${ref.id}`;
}

// A megnyitott táblázat oldala: a rajzoláskor visszakerül a helyére (nem épül újra, így a szerkesztés nem szakad meg)
function tablazatCsatol() {
  const hely = document.getElementById('tablazat-hely');
  const kell = A.oldal === 'tablazat' && hely && A.lista && A.lista.id === A.listaId;
  if (A.tablazatOldal && (!kell || A.tablazatOldal.lid !== A.listaId || A.tablazatOldal.tid !== A.tablazatId)) {
    A.tablazatOldal.bezar(); A.tablazatOldal = null;
  }
  if (!kell) {
    if (hely) hely.innerHTML = '<div class="ures-allapot"><p>Betöltés…</p></div>';
    return;
  }
  if (!A.tablazatOldal) {
    A.tablazatOldal = new TablazatOldal({
      fb: { db, doc, onSnapshot, updateDoc, deleteField, serverTimestamp, FieldPath },
      lid: A.listaId, tid: A.tablazatId, nev: A.nev,
      sugoGomb, ikon, uzenet, hibaSzoveg,
      felvetel: tablazatFelvetel, letoltes: tablazatLetoltes, masolat: tablazatMasolatAblak,
      torles: tablazatTorles, atnevezes: tablazatAtnevezes
    });
  }
  A.tablazatOldal.csatol(hely, { irhato: irhatok() });
}

function tablazatokAblak() {
  const l = A.lista;
  if (!l) return;
  const irhat = irhatok();
  const sorok = () => A.tablazatok.map(t => `<div class="tabla-sor">
      <a href="#/l/${esc(l.id)}/t/${esc(t.id)}" data-bezar-ablak>${ikon('tabla')} <b>${esc(t.nev)}</b></a>
      <span class="halvany kicsi-szoveg">${esc(TIPUS_NEV[t.tipus] || '')}${t.modositottaNev ? ' · utoljára: ' + esc(t.modositottaNev) : ''}${ms(t.modositvaAt) ? ' · ' + esc(datum(ms(t.modositvaAt))) : ''}</span>
      <button type="button" class="gomb kicsi" data-tabla-masol="${esc(t.id)}">Másolat</button></div>`).join('')
    || `<p class="halvany">Ehhez a listához még nincs táblázat.</p>`;
  const d = ablak(`<form method="dialog" class="ablak-test">
    <h2>Táblázatok ${sugoGomb('tablazatok')}</h2>
    <div class="tabla-lista">${sorok()}</div>
    ${irhat ? `<h3>Új táblázat</h3>
    <label class="mezo"><span>Neve</span><input name="nev" maxlength="100" data-uj-tabla-nev></label>
    <div class="radio-sor">
      <label class="jelolo"><input type="radio" name="tipus" value="lista" checked> Lista-táblázat</label>
      <label class="jelolo"><input type="radio" name="tipus" value="suti"> Sütis táblázat</label>
      ${sugoGomb('tablazat-suti')}
    </div>
    <div class="sor-ter">
      <button type="button" class="gomb fo" data-uj-tabla>Létrehozás</button>
      <label class="gomb">Betöltés Excelből (.xlsx)<input type="file" accept=".xlsx" data-tabla-betolt hidden></label>
      ${sugoGomb('tablazat-excel')}
    </div>` : ''}
    <div class="ablak-lab"><button value="megse" class="gomb" formnovalidate>Bezárás</button></div>
  </form>`, { szeles: true });
  d.addEventListener('click', (e) => {
    if (e.target.closest('[data-bezar-ablak]')) { d.close(); return; }
    const m = e.target.closest('[data-tabla-masol]');
    if (m) { const t = A.tablazatok.find(x => x.id === m.dataset.tablaMasol); if (t) { d.close(); tablazatMasolatAblak(t); } return; }
    if (e.target.closest('[data-uj-tabla]')) {
      const nev = d.querySelector('[data-uj-tabla-nev]').value.trim();
      if (!nev) { uzenet('Adj nevet a táblázatnak.'); d.querySelector('[data-uj-tabla-nev]').focus(); return; }
      const tipus = d.querySelector('[name=tipus]:checked').value;
      d.close();
      tablazatLetrehoz(l.id, tablazatAlap(nev, tipus));
    }
  });
  const fajl = d.querySelector('[data-tabla-betolt]');
  if (fajl) fajl.addEventListener('change', async (e) => {
    const f = e.target.files && e.target.files[0];
    if (!f) return;
    try {
      if (!/\.xlsx$/i.test(f.name)) throw new Error('Csak .xlsx fájlt lehet betölteni. A régi .xls fájlt előbb mentsd el .xlsx formában.');
      const { racs, lapMegj, lapNev } = await xlsxRacs(await f.arrayBuffer());
      const t = racsbolTablazat(racs);
      if (tulNagy(t.fo, t.egyeb)) return;
      const alapNev = f.name.replace(/\.xlsx$/i, '').trim() || 'Táblázat';
      const nev = lapMegj.length ? `${alapNev} – ${lapNev}` : alapNev;
      d.close();
      tablazatLetrehoz(l.id, tablazatAlap(nev, t.tipus, t.fo, t.egyeb));
      const megj = [...lapMegj, ...t.megjegyzesek];
      if (megj.length) setTimeout(() => tajekoztato(`Betöltve: ${TIPUS_NEV[t.tipus]}`, megj), 300);
    } catch (err) {
      console.warn('Táblázat betöltés', err);
      uzenet('Hiba: ' + (err && err.message || 'A fájl nem olvasható.'));
    }
    e.target.value = '';
  });
}

function tajekoztato(cim, sorok) {
  ablak(`<form method="dialog" class="ablak-test"><h2>${esc(cim)}</h2>
    ${sorok.map(m => `<p class="jelveny">${esc(m)}</p>`).join('')}
    <div class="ablak-lab"><button value="ok" class="gomb fo">Rendben</button></div></form>`);
}

function tablazatFelvetel(t, friss) {
  if (!irhatok()) return;
  const e = tablazatTetelek(t);
  const lid = A.listaId;
  importAblak({
    cim: 'Felvétel a listára',
    info: { forma: `${e.forma} · ${t.nev}`, megjegyzesek: e.megjegyzesek },
    sorok: felvettJelol(e.sorok, t.felvett || {}),
    utana: (valasztott) => {
      const most = (friss && friss()) || t;
      ir(updateDoc(tablazatRef(lid, t.id), { felvett: felvettFrissit(most.felvett || {}, valasztott), modositvaAt: serverTimestamp(), modositottaNev: A.nev }), 'felvett');
    }
  });
}

function tablazatLetoltes(t) {
  const adat = xlsxKeszit(t);
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([adat], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
  a.download = (t.nev || 'tablazat').replace(/[\\/:*?"<>|]/g, ' ').trim() + '.xlsx';
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}

function tablazatMasolatAblak(t) {
  const celok = A.listak.filter(l => irhatok(l));
  if (!celok.length) { uzenet('Nincs olyan nyitott lista, ahová másolni tudnál.'); return; }
  const alap = celok.find(l => l.id === A.listaId) ? A.listaId : celok[0].id;
  const d = ablak(`<form method="dialog" class="ablak-test">
    <h2>Táblázat másolása ${sugoGomb('tablazat-masolat')}</h2>
    <label class="mezo"><span>Az új táblázat neve</span><input name="nev" maxlength="100" required value="${esc((t.nev + ' – másolat').slice(0, 100))}"></label>
    <label class="mezo"><span>Melyik listához</span><select name="lista">${celok.map(l => `<option value="${esc(l.id)}" ${l.id === alap ? 'selected' : ''}>${esc(l.nev)}</option>`).join('')}</select></label>
    <label class="jelolo"><input type="checkbox" name="urit" checked> Mennyiségek nélkül (${t.tipus === 'suti' ? 'a sütemények, a hozzávalók, a mértékegységek és az Egyéb nevek maradnak' : 'a nevek és a többi oszlop marad'})</label>
    <div class="ablak-lab"><button value="megse" class="gomb" formnovalidate>Mégse</button><button value="ok" class="gomb fo">Másolat készítése</button></div>
  </form>`);
  d.querySelector('form').addEventListener('submit', (e) => {
    if (!e.submitter || e.submitter.value !== 'ok') return;
    const nev = d.querySelector('[name=nev]').value.trim();
    if (!nev) { e.preventDefault(); return; }
    const m = masolat(t, d.querySelector('[name=urit]').checked);
    tablazatLetrehoz(d.querySelector('[name=lista]').value, tablazatAlap(nev, t.tipus, m.fo, m.egyeb));
    uzenet('Másolat elkészült.');
  });
}

function tablazatTorles(t) {
  if (!confirm(`Törlöd a(z) „${t.nev}” táblázatot? Ez nem vonható vissza. A listára már felvett tételek megmaradnak.`)) return;
  const lid = A.listaId;
  location.hash = '#/l/' + lid;
  ir(deleteDoc(tablazatRef(lid, t.id)), 'táblázat törlés');
}

function tablazatAtnevezes(t) {
  const lid = A.listaId;
  const d = ablak(`<form method="dialog" class="ablak-test">
    <h2>Táblázat átnevezése</h2>
    <label class="mezo"><span>Név</span><input name="nev" maxlength="100" required value="${esc(t.nev)}" autofocus></label>
    <div class="ablak-lab"><button value="megse" class="gomb" formnovalidate>Mégse</button><button value="ok" class="gomb fo">Mentés</button></div>
  </form>`);
  d.querySelector('form').addEventListener('submit', (e) => {
    if (!e.submitter || e.submitter.value !== 'ok') return;
    const nev = d.querySelector('[name=nev]').value.trim();
    if (!nev) { e.preventDefault(); return; }
    ir(updateDoc(tablazatRef(lid, t.id), { nev, modositvaAt: serverTimestamp(), modositottaNev: A.nev }), 'átnevezés');
  });
}

// ---- Kép megtekintése ----
async function kepAblak(tetelId) {
  const t = A.tetelek.find(x => x.id === tetelId);
  if (!t) return;
  const d = ablak(`<div class="ablak-test kep-ablak">
    <img src="${esc(t.belyegkep)}" alt="${esc(t.nev)}" class="nagy-kep">
    <div class="halvany kicsi-szoveg" data-allapot>${t.vanKep ? 'Nagy kép betöltése…' : (A.lista.lezart ? 'Lezárt lista: csak a kis kép maradt meg.' : '')}</div>
    <div class="ablak-lab"><span class="ter"></span><button class="gomb" data-bezar>Bezárás</button></div></div>`);
  d.querySelector('[data-bezar]').addEventListener('click', () => d.close());
  if (!t.vanKep) return;
  try {
    const s = await getDoc(doc(db, 'listak', A.lista.id, 'kepek', t.id));
    if (s.exists()) { d.querySelector('img').src = s.data().adat; d.querySelector('[data-allapot]').textContent = ''; }
    else d.querySelector('[data-allapot]').textContent = 'A nagy kép nem érhető el.';
  } catch (e) { d.querySelector('[data-allapot]').textContent = hibaSzoveg(e); }
}

// ---- Lista beállításai ----
function beallitasAblak() {
  const l = A.lista;
  const tulaj = tulajdonosVagyok();
  const ro = tulaj && !l.lezart ? '' : 'disabled';
  let tagok = { ...(l.tagok || {}) };
  let sajat = [...(l.sajatKategoriak || [])];
  const tagSor = (em) => {
    const ember = A.feherlista.find(f => f.email === em);
    const nev = ember ? ember.nev : em;
    const sz = tagok[em];
    return `<div class="tag-sor"><span><b>${esc(nev)}</b>${em === A.email ? ' (te)' : ''}<br><span class="halvany kicsi-szoveg">${esc(em)}</span></span>
      ${sz === 'tulajdonos' || ro ? `<span>${esc(SZEREP_NEV[sz] || sz)}</span>` : `
      <select data-tag-szerep="${esc(em)}" aria-label="Szerep">
        <option value="szerkeszto" ${sz === 'szerkeszto' ? 'selected' : ''}>Szerkesztő</option>
        <option value="olvaso" ${sz === 'olvaso' ? 'selected' : ''}>Olvasó</option></select>
      <button type="button" class="ikon-gomb" data-tag-torol="${esc(em)}" aria-label="Eltávolítás">${ikon('x')}</button>`}</div>`;
  };
  const d = ablak(`<form method="dialog" class="ablak-test">
    <h2>Lista beállításai</h2>
    ${l.lezart ? '<p class="jelveny">Lezárt lista – csak olvasható. Újranyitás után szerkeszthető.</p>' : ''}
    <label class="mezo"><span>Lista neve ${sugoGomb('lista-nev')}</span><input name="nev" required maxlength="100" value="${esc(l.nev)}" ${ro}></label>
    <h3>Tagok ${sugoGomb('tagok')}</h3>
    <div data-tagok></div>
    ${!ro ? `<div class="sor-urlap">
      <label><span class="lathatatlan">Tag</span><select data-uj-tag></select></label>
      <label><span class="lathatatlan">Szerep</span><select data-uj-szerep><option value="szerkeszto">Szerkesztő</option><option value="olvaso">Olvasó</option></select></label>
      <button type="button" class="gomb" data-tag-hozzaad>Hozzáadás</button></div>` : ''}
    <h3>Kapcsolók</h3>
    <label class="jelolo"><input type="checkbox" name="arKapcsolo" ${l.arKapcsolo ? 'checked' : ''} ${ro}> Ár + összesítő ${sugoGomb('arak')}</label>
    <label class="jelolo"><input type="checkbox" name="osszevonas" ${l.osszevonas ? 'checked' : ''} ${ro}> Azonos nevű tételek összevonása ${sugoGomb('osszevonas')}</label>
    <h3>Közös kategóriák ezen a listán ${sugoGomb('hasznalt-kat')}</h3>
    <p class="halvany kicsi-szoveg">Ha egy sincs bejelölve, mind látszik.</p>
    <div class="kat-racs">${A.kategoriak.map(k => `<label class="jelolo"><input type="checkbox" name="hasznalt" value="${esc(k.id)}" ${(l.hasznaltKategoriak || []).includes(k.id) ? 'checked' : ''} ${ro}> ${esc(k.nev)}</label>`).join('') || '<span class="halvany">Még nincs közös kategória.</span>'}</div>
    <h3>Saját kategóriák (csak ezen a listán) ${sugoGomb('sajat-kat')}</h3>
    <div data-sajat></div>
    ${!ro ? `<div class="sor-urlap"><label><span class="lathatatlan">Új saját kategória</span><input data-uj-sajat maxlength="60" placeholder="Új saját kategória neve"></label>
      <button type="button" class="gomb" data-sajat-hozzaad>Hozzáadás</button></div>` : ''}
    ${tulaj ? `<h3>Lista kezelése</h3><div class="gomb-sor">
      ${l.lezart ? '<button type="button" class="gomb" data-ujranyit>Újranyitás</button>' : '<button type="button" class="gomb" data-lezar>Lista lezárása (archív, csak olvasható)</button>'}${sugoGomb('lezaras')}
      <button type="button" class="gomb veszely" data-lista-torol>Lista törlése</button>${sugoGomb('torles')}</div>` : `
      <div class="gomb-sor"><button type="button" class="gomb" data-kilep-listabol>Kilépés ebből a listából</button>${sugoGomb('kilepes-lista')}</div>`}
    <div class="ablak-lab"><span class="ter"></span>
      <button value="megse" class="gomb" formnovalidate>${ro ? 'Bezárás' : 'Mégse'}</button>
      ${!ro ? '<button value="ok" class="gomb fo">Mentés</button>' : ''}</div>
  </form>`, { szeles: true });

  const tagRajz = () => {
    d.querySelector('[data-tagok]').innerHTML = Object.keys(tagok)
      .sort((a, b) => (tagok[b] === 'tulajdonos') - (tagok[a] === 'tulajdonos') || hasonlit(a, b)).map(tagSor).join('');
    const sel = d.querySelector('[data-uj-tag]');
    if (sel) {
      const jeloltek = A.feherlista.filter(f => !tagok[f.email]);
      sel.innerHTML = jeloltek.length ? jeloltek.map(f => `<option value="${esc(f.email)}">${esc(f.nev)} (${esc(f.email)})</option>`).join('') : '<option value="">Mindenki tag már</option>';
    }
  };
  const sajatRajz = () => {
    d.querySelector('[data-sajat]').innerHTML = sajat.map((k, i) => `<div class="tag-sor"><span>${esc(k.nev)}</span>
      ${!ro ? `<button type="button" class="ikon-gomb" data-sajat-torol="${i}" aria-label="Törlés">${ikon('x')}</button>` : ''}</div>`).join('')
      || '<span class="halvany kicsi-szoveg">Nincs saját kategória.</span>';
  };
  tagRajz(); sajatRajz();

  d.addEventListener('change', (e) => { const em = e.target.dataset.tagSzerep; if (em) tagok[em] = e.target.value; });
  d.addEventListener('click', (e) => {
    const g = e.target.closest('button');
    if (!g) return;
    if (g.dataset.tagTorol) { delete tagok[g.dataset.tagTorol]; tagRajz(); }
    else if ('tagHozzaad' in g.dataset) {
      const em = d.querySelector('[data-uj-tag]').value;
      if (em) { tagok[em] = d.querySelector('[data-uj-szerep]').value; tagRajz(); }
    } else if ('sajatHozzaad' in g.dataset) {
      const inp = d.querySelector('[data-uj-sajat]');
      const nev = inp.value.trim();
      if (nev && !sajat.find(k => kulcs(k.nev) === kulcs(nev))) { sajat.push({ id: 'L_' + Date.now().toString(36), nev }); inp.value = ''; sajatRajz(); }
    } else if (g.dataset.sajatTorol !== undefined) {
      sajat.splice(Number(g.dataset.sajatTorol), 1); sajatRajz();
    } else if ('lezar' in g.dataset) { d.close(); listaLezar(); }
    else if ('ujranyit' in g.dataset) { ir(updateDoc(doc(db, 'listak', l.id), { lezart: false, modositvaAt: serverTimestamp() })); d.close(); }
    else if ('listaTorol' in g.dataset) { d.close(); listaTorol(); }
    else if ('kilepListabol' in g.dataset) { uzenet('Kilépni csak a tulajdonos tud kivenni. Szólj neki.'); }
  });
  d.querySelector('form').addEventListener('submit', (e) => {
    if (!e.submitter || e.submitter.value !== 'ok' || ro) return;
    const f = e.target;
    const nev = f.nev.value.trim();
    if (!nev) { e.preventDefault(); return; }
    tagok[A.email] = 'tulajdonos';
    ir(updateDoc(doc(db, 'listak', l.id), {
      nev, tagok, tagEmailek: Object.keys(tagok),
      arKapcsolo: f.arKapcsolo.checked, osszevonas: f.osszevonas.checked,
      hasznaltKategoriak: [...f.querySelectorAll('[name=hasznalt]:checked')].map(x => x.value),
      sajatKategoriak: sajat, modositvaAt: serverTimestamp()
    }));
  });
}

async function listaLezar() {
  const l = A.lista;
  if (!confirm(`Lezárod a(z) „${l.nev}” listát?\n\nA lista archív és csak olvasható lesz. A nagy képek törlődnek, csak a kis képek maradnak meg. Később újranyitható.`)) return;
  try {
    const kepek = await getDocs(collection(db, 'listak', l.id, 'kepek'));
    const muveletek = [];
    kepek.forEach(k => muveletek.push(b => b.delete(k.ref)));
    A.tetelek.filter(t => t.vanKep).forEach(t => muveletek.push(b => b.update(doc(db, 'listak', l.id, 'tetelek', t.id), { vanKep: false })));
    for (let i = 0; i < muveletek.length; i += 400) {
      const b = writeBatch(db);
      muveletek.slice(i, i + 400).forEach(m => m(b));
      ir(b.commit());
    }
    ir(updateDoc(doc(db, 'listak', l.id), { lezart: true, modositvaAt: serverTimestamp() }));
    uzenet('A lista lezárva.');
  } catch (e) { uzenet('Hiba: ' + hibaSzoveg(e)); }
}

async function listaTorol() {
  const l = A.lista;
  if (!confirm(`Véglegesen törlöd a(z) „${l.nev}” listát az összes tételével együtt? Ez nem vonható vissza.`)) return;
  try {
    const [kepek, tetelek] = await Promise.all([getDocs(collection(db, 'listak', l.id, 'kepek')), getDocs(collection(db, 'listak', l.id, 'tetelek'))]);
    const refs = [...kepek.docs, ...tetelek.docs].map(d => d.ref);
    for (let i = 0; i < refs.length; i += 400) {
      const b = writeBatch(db);
      refs.slice(i, i + 400).forEach(r => b.delete(r));
      await b.commit();
    }
    await deleteDoc(doc(db, 'listak', l.id));
    try { localStorage.removeItem('utolsoLista'); } catch (_) {}
    listaLeiratkozik(); A.listaId = null; A.lista = null; A.tetelek = [];
    location.hash = '#/';
    uzenet('A lista törölve.');
  } catch (e) { uzenet('Hiba: ' + hibaSzoveg(e)); }
}

// ---- Export ----
async function exportJson() {
  try {
    uzenet('Mentés készítése…');
    const listak = [];
    for (const l of A.listak) {
      const s = await getDocs(collection(db, 'listak', l.id, 'tetelek'));
      listak.push({ ...l, tetelek: s.docs.map(d => ({ id: d.id, ...d.data() })) });
    }
    const adat = {
      keszult: new Date().toISOString(), keszitette: A.email,
      feherlista: A.feherlista, kategoriak: A.kategoriak, listak
    };
    const json = JSON.stringify(adat, (k, v) => (v && typeof v.toDate === 'function') ? v.toDate().toISOString() : v, 2);
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
    a.download = `bevasarlo-mentes-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    uzenet('A mentés letöltve.');
  } catch (e) { uzenet('Hiba: ' + hibaSzoveg(e)); }
}

// ---------------------------------------------------------------------------
// Események (egy helyen, delegálással)
// ---------------------------------------------------------------------------
appEl.addEventListener('click', (e) => {
  const el = e.target.closest('[data-akcio]');
  if (!el || el.tagName === 'SELECT' || el.tagName === 'FORM' || (el.tagName === 'INPUT' && el.type !== 'checkbox')) return;
  const a = el.dataset.akcio;
  switch (a) {
    case 'belepes': belepes().catch(err => uzenet(hibaSzoveg(err))); break;
    case 'kilepes': kilepes(); break;
    case 'menu': A.menuNyitva = !A.menuNyitva; rajzol(); break;
    case 'uj-lista': A.menuNyitva = false; ujListaAblak(); break;
    case 'ful': A.ful = el.dataset.ful; rajzol(); break;
    case 'szuro-torles': A.szuro = { kat: '', aruhaz: '', alkalom: '' }; rajzol(); break;
    case 'bolt-mod': boltModBe(); break;
    case 'import': importAblak(); break;
    case 'tablazatok': tablazatokAblak(); break;
    case 'bolt-ki': boltModKi(); rajzol(); break;
    case 'beallitasok': beallitasAblak(); break;
    case 'szerkeszt': tetelAblak(el.dataset.id); break;
    case 'uj-tetel': tetelAblak(null, A.gyorsSzoveg); A.gyorsSzoveg = ''; break;
    case 'kep': kepAblak(el.dataset.id); break;
    case 'nyit': { const k = el.dataset.kulcs; A.nyitott.has(k) ? A.nyitott.delete(k) : A.nyitott.add(k); rajzol(); break; }
    case 'pipa': pipal([el.dataset.id], el.checked); break;
    case 'pipa-csoport': pipal(el.dataset.ids.split(','), el.checked); break;
    case 'javaslat-felvesz': { const j = A.javaslatok.find(x => x.id === el.dataset.id); if (j) gyorsFelvesz(j.ertek, j); break; }
    case 'feher-torol': {
      const em = el.dataset.email;
      if (confirm(`Eltávolítod a fehérlistáról: ${em}?\nUtána nem tud belépni. A listái megmaradnak.`)) ir(deleteDoc(doc(db, 'engedelyezett', em)));
      break;
    }
    case 'kat-fel': case 'kat-le': {
      const i = A.kategoriak.findIndex(k => k.id === el.dataset.id);
      const j = a === 'kat-fel' ? i - 1 : i + 1;
      if (i < 0 || j < 0 || j >= A.kategoriak.length) break;
      const uj = [...A.kategoriak];
      [uj[i], uj[j]] = [uj[j], uj[i]];
      const b = writeBatch(db);
      uj.forEach((k, idx) => { if (k.sorrend !== idx + 1) b.update(doc(db, 'kategoriak', k.id), { sorrend: idx + 1 }); });
      ir(b.commit());
      break;
    }
    case 'kat-torol': {
      const k = A.kategoriak.find(k => k.id === el.dataset.id);
      if (k && confirm(`Törlöd a(z) „${k.nev}” kategóriát? A tételek megmaradnak, „Kategória nélkül” alá kerülnek.`)) ir(deleteDoc(doc(db, 'kategoriak', k.id)));
      break;
    }
    case 'export': exportJson(); break;
  }
});

appEl.addEventListener('change', (e) => {
  const el = e.target;
  if (el.dataset.akcio === 'szuro') { A.szuro[el.dataset.szuro] = el.value; rajzol(); }
  else if (el.dataset.akcio === 'rendezes') { A.rendezes = el.value; try { localStorage.setItem('rendezes', el.value); } catch (_) {} rajzol(); }
});

appEl.addEventListener('input', (e) => {
  const el = e.target;
  if (el.dataset.akcio === 'gyors-gepel') {
    A.gyorsSzoveg = el.value;
    const j = document.getElementById('gyors-javaslat');
    if (j) j.innerHTML = gyorsJavaslatok();
  }
});

appEl.addEventListener('submit', (e) => {
  const f = e.target;
  e.preventDefault();
  if (f.dataset.akcio === 'gyors') gyorsFelvesz(document.getElementById('gyors').value);
  else if (f.dataset.akcio === 'feher-felvesz') {
    const nev = f.nev.value.trim(), em = emailKulcs(f.email.value);
    if (!nev || !em.includes('@')) return;
    ir(setDoc(doc(db, 'engedelyezett', em), { nev, admin: false, felvetteAt: serverTimestamp() }));
    f.reset();
    uzenet(`${nev} felvéve.`);
  }
});

window.addEventListener('online', rajzol);
window.addEventListener('offline', rajzol);
try { const r = localStorage.getItem('rendezes'); if (r) A.rendezes = r; } catch (_) {}

// ---------------------------------------------------------------------------
// Ikonok (egyszerű vonalas SVG-k)
// ---------------------------------------------------------------------------
function ikon(n) {
  const p = {
    menu: '<path d="M4 6h16M4 12h16M4 18h16"/>',
    plusz: '<path d="M12 5v14M5 12h14"/>',
    beallit: '<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M4.9 19.1L7 17M17 7l2.1-2.1"/>',
    feltolt: '<path d="M12 16V4M7 9l5-5 5 5M5 20h14"/>',
    tabla: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 10h18M3 15h18M9 4v16M15 4v16"/>',
    kosar: '<path d="M3 4h2l2.5 11h11L21 7H7"/><circle cx="9" cy="19" r="1.5"/><circle cx="18" cy="19" r="1.5"/>',
    emberek: '<circle cx="9" cy="8" r="3"/><path d="M3 20c0-3.3 2.7-6 6-6s6 2.7 6 6"/><circle cx="17" cy="9" r="2.5"/><path d="M17 14c2.5 0 4 2 4 5"/>',
    ki: '<path d="M15 4h4v16h-4M10 8l-4 4 4 4M6 12h10"/>',
    kep: '<rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="9" cy="11" r="2"/><path d="M21 17l-5-5-8 7"/>',
    le: '<path d="M6 9l6 6 6-6"/>', fel: '<path d="M6 15l6-6 6 6"/>', x: '<path d="M6 6l12 12M18 6L6 18"/>',
    google: '<path d="M21 12.2c0-.7-.1-1.3-.2-1.9H12v3.6h5.1a4.4 4.4 0 0 1-1.9 2.9v2.4h3.1c1.8-1.7 2.7-4.1 2.7-7z"/><path d="M12 21c2.6 0 4.7-.9 6.3-2.3l-3.1-2.4c-.9.6-2 .9-3.2.9-2.5 0-4.6-1.7-5.3-3.9H3.5v2.5A9.5 9.5 0 0 0 12 21z"/><path d="M6.7 13.3a5.7 5.7 0 0 1 0-3.6V7.2H3.5a9.5 9.5 0 0 0 0 8.6l3.2-2.5z"/><path d="M12 5.8c1.4 0 2.6.5 3.6 1.4l2.7-2.7A9.5 9.5 0 0 0 3.5 7.2l3.2 2.5C7.4 7.5 9.5 5.8 12 5.8z"/>',
  }[n] || '';
  return `<svg class="ikon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${p}</svg>`;
}
function logo(meret) {
  return `<svg width="${meret}" height="${meret}" viewBox="0 0 48 48" aria-hidden="true"><rect width="48" height="48" rx="12" fill="#1F6B43"/>
    <path d="M11 15h4l4 16h15l3.5-11H17" fill="none" stroke="#fff" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"/>
    <circle cx="21" cy="36.5" r="2.4" fill="#fff"/><circle cx="32" cy="36.5" r="2.4" fill="#fff"/></svg>`;
}

// ---------------------------------------------------------------------------
// Offline működés és telepíthetőség (service worker)
// ---------------------------------------------------------------------------
if ('serviceWorker' in navigator && !EMU) {
  window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(e => console.warn('SW', e)));
}
