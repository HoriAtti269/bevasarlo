// Beépített táblázat – adatkezelés (tiszta függvények, böngésző nélkül is tesztelhetők)
// A táblázat cellái egy térképben vannak: kulcs „sor_oszlop” (0-tól), érték a cella szövege. Üres cella nincs benne.
// Két fajta: 'lista' (kötött oszlopok, soronként egy tétel) és 'suti' (sütemény × hozzávaló + Egyéb lista).
import { kulcs, szam, szamBe } from './seged.js';
import { tablazatbolSorok, sutiSzerkezet } from './import.js';

export const LISTA_OSZLOPOK = [
  { m: 'nev', cim: 'Név' }, { m: 'mennyiseg', cim: 'Mennyiség' }, { m: 'egyseg', cim: 'Mértékegység' },
  { m: 'aruhaz', cim: 'Áruház' }, { m: 'kategoria', cim: 'Kategória' }, { m: 'alkalom', cim: 'Alkalom' }, { m: 'megjegyzes', cim: 'Megjegyzés' }
];
export const EGYEB_OSZLOPOK = [
  { m: 'nev', cim: 'Név' }, { m: 'mennyiseg', cim: 'Mennyiség' }, { m: 'aruhaz', cim: 'Hol' }, { m: 'megjegyzes', cim: 'Megjegyzés' }
];
// Sütis fő rész: 0. sor = hozzávalók, 1. sor = mértékegység, 2. sortól a sütemények; 0. oszlop = sütemény neve
export const SUTI_FEJ = 0, SUTI_EGYSEG = 1, SUTI_ELSO = 2;
// Korlátok (a firestore.rules is ezeket ellenőrzi)
export const HATAR = { fo: 6000, egyeb: 2000, felvett: 1000, cella: 1000 };
export const TIPUS_NEV = { lista: 'Lista-táblázat', suti: 'Sütis táblázat' };

export const ck = (r, c) => r + '_' + c;
export function cellaBont(k) { const i = k.indexOf('_'); return { r: Number(k.slice(0, i)), c: Number(k.slice(i + 1)) }; }
export const ertek = (map, r, c) => (map && map[ck(r, c)]) || '';
const tr = (s) => String(s ?? '').trim();

// A kitöltött rész mérete (utolsó nem üres sor/oszlop + 1)
export function kiterjedes(map) {
  let sorok = 0, oszlopok = 0;
  for (const k of Object.keys(map || {})) {
    if (!tr(map[k])) continue;
    const { r, c } = cellaBont(k);
    if (r + 1 > sorok) sorok = r + 1;
    if (c + 1 > oszlopok) oszlopok = c + 1;
  }
  return { sorok, oszlopok };
}

// Oszlop betűjele: 0 → A, 25 → Z, 26 → AA
export function betu(c) {
  let s = '';
  for (let n = c + 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + (n - 1) % 26) + s;
  return s;
}

// ---- Szerkezet: sor/oszlop beszúrása és törlése (új térképet ad) ----
function atrendez(map, fn) {
  const uj = {};
  for (const [k, v] of Object.entries(map || {})) {
    const { r, c } = cellaBont(k);
    const hova = fn(r, c);
    if (hova) uj[ck(hova[0], hova[1])] = v;
  }
  return uj;
}
export const sorBeszur = (map, r, db = 1) => atrendez(map, (y, x) => [y >= r ? y + db : y, x]);
export const sorTorol = (map, r0, r1) => atrendez(map, (y, x) => y < r0 ? [y, x] : y > r1 ? [y - (r1 - r0 + 1), x] : null);
export const oszlopBeszur = (map, c, db = 1) => atrendez(map, (y, x) => [y, x >= c ? x + db : x]);
export const oszlopTorol = (map, c0, c1) => atrendez(map, (y, x) => x < c0 ? [y, x] : x > c1 ? [y, x - (c1 - c0 + 1)] : null);

// Két térkép különbsége: { kulcs: új érték | null (törlendő) }
export function kulonbseg(regi, uj) {
  const d = {};
  for (const k of Object.keys(regi || {})) if (!(k in (uj || {}))) d[k] = null;
  for (const [k, v] of Object.entries(uj || {})) if ((regi || {})[k] !== v) d[k] = v;
  return d;
}

// ---- Vágólap: tabulátorral tagolt szöveg (Excel, Google Táblázatok) ----
export function tsvBont(szoveg) {
  const s = String(szoveg ?? '').replace(/\r\n?/g, '\n');
  const sorok = [];
  let sor = [], cella = '', i = 0, idezet = false, cellaEleje = true;
  while (i < s.length) {
    const ch = s[i];
    if (idezet) {
      if (ch === '"' && s[i + 1] === '"') { cella += '"'; i += 2; continue; }
      if (ch === '"') { idezet = false; i++; continue; }
      cella += ch; i++; continue;
    }
    if (ch === '"' && cellaEleje) { idezet = true; cellaEleje = false; i++; continue; }
    if (ch === '\t') { sor.push(cella); cella = ''; cellaEleje = true; i++; continue; }
    if (ch === '\n') { sor.push(cella); sorok.push(sor); sor = []; cella = ''; cellaEleje = true; i++; continue; }
    cella += ch; cellaEleje = false; i++;
  }
  if (cella !== '' || sor.length) { sor.push(cella); sorok.push(sor); }
  return sorok;
}
export function tsvKeszit(racs) {
  return racs.map(sor => sor.map(c => {
    const v = String(c ?? '');
    return /[\t\n"]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v;
  }).join('\t')).join('\n');
}

// ---- Sütis táblázat: hozzávalónkénti összesítés ----
const kerekit = (n) => Math.round(n * 1e6) / 1e6;
export function sutiOsszesit(fo) {
  const { sorok, oszlopok } = kiterjedes(fo);
  const eredmeny = [];
  for (let c = 1; c < oszlopok; c++) {
    let osszeg = 0;
    const bontas = [], nemSzam = [];
    for (let r = SUTI_ELSO; r < sorok; r++) {
      const v = tr(ertek(fo, r, c));
      if (!v) continue;
      const n = szamBe(v);
      if (n === null) { nemSzam.push({ r, v }); continue; }
      osszeg += n;
      bontas.push({ r, suti: tr(ertek(fo, r, 0)) || `${r + 1}. sor`, n });
    }
    eredmeny[c] = { c, nev: tr(ertek(fo, SUTI_FEJ, c)), egyseg: tr(ertek(fo, SUTI_EGYSEG, c)), osszeg: kerekit(osszeg), bontas, nemSzam };
  }
  return eredmeny;
}

// Mennyiség cella: „10” → 10 db (ha kell), „1 cs” → 1 + cs, „kevés” → megjegyzésbe
function mennyisegBont(m, egysegNelkulDb) {
  const v = tr(m);
  if (!v) return { mennyiseg: '', egyseg: '', szoveg: '' };
  if (szamBe(v) !== null) return { mennyiseg: v, egyseg: egysegNelkulDb ? 'db' : '', szoveg: '' };
  const mm = v.match(/^(\d+(?:[.,]\d+)?)\s*(\S.*)$/);
  if (mm) return { mennyiseg: mm[1], egyseg: mm[2].trim(), szoveg: '' };
  return { mennyiseg: '', egyseg: '', szoveg: v };
}

export function fnv(s) { // rövid, stabil azonosító szövegből
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return (h >>> 0).toString(36);
}

// ---- Táblázatból tételek az importáló előnézethez ----
// Minden sor kap egy azonosítót (azon) és egy aláírást (alairas): ebből tudjuk, mit vettünk már fel a listára.
export function tablazatTetelek(t) {
  const megjegyzesek = [], sorok = [];
  const hanyadik = new Map();
  const azonosito = (elo, nev) => {
    const k = elo + '|' + kulcs(nev);
    const n = (hanyadik.get(k) || 0) + 1;
    hanyadik.set(k, n);
    return k + '#' + n;
  };
  const alairas = (s) => [[s.mennyiseg, s.egyseg].filter(Boolean).join(' '), s.aruhaz, s.kategoria, s.alkalom, s.megjegyzes].filter(Boolean).join(' · ').slice(0, 300);
  const ures = { kategoria: '', aruhaz: '', alkalom: '', megjegyzes: '', link: '', ar: '' };

  if (t.tipus === 'lista') {
    const fo = t.fo || {};
    const { sorok: n } = kiterjedes(fo);
    for (let r = 0; r < n; r++) {
      const s = { ...ures, sorszam: r + 1, racsSor: r };
      LISTA_OSZLOPOK.forEach((o, c) => { s[o.m] = tr(ertek(fo, r, c)); });
      if (!LISTA_OSZLOPOK.some(o => s[o.m])) continue;
      if (s.mennyiseg && szamBe(s.mennyiseg) === null && !s.egyseg) {
        const b = mennyisegBont(s.mennyiseg, false);
        if (b.mennyiseg) { s.mennyiseg = b.mennyiseg; s.egyseg = b.egyseg; }
      }
      s.azon = azonosito('L', s.nev);
      s.alairas = alairas(s);
      sorok.push(s);
    }
    return { forma: TIPUS_NEV.lista, sorok, megjegyzesek };
  }

  // Sütis táblázat
  const fo = t.fo || {};
  const { sorok: n } = kiterjedes(fo);
  const osszes = sutiOsszesit(fo);
  const uresSutik = [];
  for (let r = SUTI_ELSO; r < n; r++) {
    const nev = tr(ertek(fo, r, 0));
    if (nev && !osszes.some(o => o && o.bontas.some(b => b.r === r))) uresSutik.push(nev);
  }
  if (uresSutik.length) megjegyzesek.push('Nincs hozzávaló megadva: ' + uresSutik.join(', ') + '.');
  const nincsMenny = [];
  for (const o of osszes) {
    if (!o) continue;
    for (const x of o.nemSzam) megjegyzesek.push(`⚠️ ${betu(o.c)}${x.r + 1}: „${x.v}” nem szám, nem számoltam bele${o.nev ? ` („${o.nev}”)` : ''}.`);
    if (!o.bontas.length) { if (o.nev) nincsMenny.push(o.nev); continue; }
    const s = { ...ures, sorszam: SUTI_FEJ + 1, racsOszlop: o.c, hely: betu(o.c) + ' oszlop', blokk: 'Sütemény-hozzávalók',
      nev: o.nev, mennyiseg: szam(o.osszeg).replace(/\s/g, ''), egyseg: o.egyseg || 'db' };
    const bontas = o.bontas.map(b => `${b.suti} ${szam(b.n)}`).join(' · ');
    s.megjegyzes = bontas.length > 1000 ? bontas.slice(0, 997) + '…' : bontas;
    s.azon = azonosito('S', s.nev);
    s.alairas = [s.mennyiseg, s.egyseg].join(' ');
    sorok.push(s);
  }
  if (nincsMenny.length) megjegyzesek.push('Nincs mennyiség megadva: ' + nincsMenny.join(', ') + '.');
  const egyeb = t.egyeb || {};
  const { sorok: ne } = kiterjedes(egyeb);
  for (let r = 0; r < ne; r++) {
    const nev = tr(ertek(egyeb, r, 0)), m = ertek(egyeb, r, 1), aruhaz = tr(ertek(egyeb, r, 2)), megj = tr(ertek(egyeb, r, 3));
    if (!nev && !tr(m) && !aruhaz && !megj) continue;
    const b = mennyisegBont(m, true);
    const s = { ...ures, sorszam: r + 1, racsSor: r, hely: `Egyéb ${r + 1}. sor`, blokk: 'Egyéb', nev, mennyiseg: b.mennyiseg, egyseg: b.egyseg, aruhaz,
      megjegyzes: [b.szoveg, megj].filter(Boolean).join(' · ') };
    s.azon = azonosito('E', s.nev);
    s.alairas = alairas(s);
    sorok.push(s);
  }
  return { forma: TIPUS_NEV.suti, sorok, megjegyzesek };
}

// A már felvett sorok jelölése: változatlan → nincs kijelölve; módosult → kijelölve, a korábbi értékkel
export function felvettJelol(sorok, felvett = {}) {
  return sorok.map(s => {
    const h = fnv(s.azon);
    if (!(h in felvett)) return s;
    if (felvett[h] === s.alairas) return { ...s, elore: false, jelzes: 'Már felvéve' };
    return { ...s, jelzes: `Módosult a legutóbbi felvétel óta (korábban: ${felvett[h] || 'üres'})` };
  });
}
// Felvétel után: a felvett sorok aláírása bekerül a térképbe (a legrégebbiek kiesnek, ha túl sok)
export function felvettFrissit(felvett = {}, sorok) {
  const uj = { ...felvett };
  for (const s of sorok) { const h = fnv(s.azon); delete uj[h]; uj[h] = s.alairas; }
  const kulcsok = Object.keys(uj);
  for (const k of kulcsok.slice(0, Math.max(0, kulcsok.length - HATAR.felvett))) delete uj[k];
  return uj;
}

// ---- Másolat (pl. a tavalyi sütis táblázatból): a szerkezet marad, a mennyiségek kiürülhetnek ----
export function masolat(t, mennyisegTorles) {
  const fo = { ...(t.fo || {}) }, egyeb = { ...(t.egyeb || {}) };
  if (mennyisegTorles) {
    for (const k of Object.keys(fo)) {
      const { r, c } = cellaBont(k);
      if (t.tipus === 'lista' ? c === 1 : (r >= SUTI_ELSO && c >= 1)) delete fo[k];
    }
    for (const k of Object.keys(egyeb)) if (cellaBont(k).c === 1) delete egyeb[k];
  }
  return { fo, egyeb };
}

// ---- Excelből (.xlsx) betöltés: a beolvasott rácsból táblázat ----
export function racsbolTablazat(racs) {
  const megjegyzesek = [];
  const cella = (i, j) => tr((racs[i] || [])[j]);
  const szerk = sutiSzerkezet(racs);
  if (szerk) {
    const { osszIndex, egysegIndex, fejIndex, egyebIndex } = szerk;
    const fo = {}, egyeb = {};
    const tesz = (map, r, c, v) => { if (v) map[ck(r, c)] = v.slice(0, HATAR.cella); };
    const szel = (racs[fejIndex] || []).length;
    for (let j = 1; j < szel; j++) {
      tesz(fo, SUTI_FEJ, j, cella(fejIndex, j));
      if (egysegIndex >= 0) tesz(fo, SUTI_EGYSEG, j, cella(egysegIndex, j));
    }
    let r = SUTI_ELSO;
    for (let i = fejIndex + 1; i < osszIndex; i++) {
      if (i === egysegIndex) continue;
      const sor = racs[i] || [];
      if (!sor.some(x => tr(x))) continue;
      for (let j = 0; j < Math.max(sor.length, szel); j++) tesz(fo, r, j, cella(i, j));
      r++;
    }
    if (egysegIndex < 0) {
      const felirat = cella(osszIndex, 0).replace(/^összesen\s*/i, '').replace(/[:.]+$/, '').trim();
      megjegyzesek.push('Nem volt mértékegység sor' + (felirat ? ` (az Összesen felirata: „${felirat}”)` : '') + '. Írd be a fejléc alatti mértékegység sorba!');
    }
    if (egyebIndex >= 0) {
      // az Egyéb fejlécsorban lehet „Mennyiség”, „Hol”/„Áruház”, „Megjegyzés” oszlop
      const fejSor = (racs[egyebIndex] || []).map(x => kulcs(x));
      const keres = (szavak, alap) => { const j = fejSor.findIndex((x, idx) => idx > 0 && szavak.includes(x.replace(/[:.]+$/, ''))); return j > 0 ? j : alap; };
      const jM = keres(['mennyiség', 'mennyiseg', 'menny'], 1);
      const jH = keres(['hol', 'áruház', 'aruhaz', 'bolt', 'üzlet', 'uzlet'], -1);
      const jMe = keres(['megjegyzés', 'megjegyzes', 'megj'], -1);
      let e = 0;
      for (let i = egyebIndex + 1; i < racs.length; i++) {
        const nev = cella(i, 0);
        if (!nev && !cella(i, jM)) continue;
        tesz(egyeb, e, 0, nev); tesz(egyeb, e, 1, cella(i, jM));
        if (jH > 0) tesz(egyeb, e, 2, cella(i, jH));
        if (jMe > 0) tesz(egyeb, e, 3, cella(i, jMe));
        e++;
      }
    }
    const kihagyott = [];
    for (let i = osszIndex + 1; i < (egyebIndex < 0 ? racs.length : egyebIndex); i++) if ((racs[i] || []).some(x => tr(x))) kihagyott.push(cella(i, 0) || `${i + 1}. sor`);
    if (kihagyott.length) megjegyzesek.push('Ezeket a sorokat nem töltöttem be: ' + kihagyott.join(', ') + '.');
    megjegyzesek.push('Az Összesen sort a táblázat maga számolja, ezért azt nem töltöttem be.');
    return { tipus: 'suti', fo, egyeb, megjegyzesek };
  }
  const sima = tablazatbolSorok(racs, 'Excel');
  megjegyzesek.push(...sima.megjegyzesek);
  const fo = {};
  sima.sorok.forEach((s, r) => LISTA_OSZLOPOK.forEach((o, c) => { const v = tr(s[o.m]); if (v) fo[ck(r, c)] = v.slice(0, HATAR.cella); }));
  if (sima.sorok.some(s => s.link || s.ar)) megjegyzesek.push('A Link és az Ár oszlop nem került át, ezek a táblázatban nincsenek.');
  return { tipus: 'lista', fo, egyeb: {}, megjegyzesek };
}

// ---- Letöltés Excelbe (.xlsx): saját, tömörítés nélküli ZIP ----
const xe = (s) => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '');
export function xlsxRacsKeszit(t) {
  // Visszaad: sorok [{ cellak: [{ v, szam?, keplet?, stilus }] }]
  const sorok = [];
  const szoveg = (v, stilus = 0) => ({ v: tr(v), stilus });
  const szamVagySzoveg = (v, stilus = 0) => { const x = tr(v); const n = szamBe(x); return n !== null && /^[\d\s.,]+$/.test(x) ? { v: n, szam: true, stilus } : { v: x, stilus }; };
  if (t.tipus === 'lista') {
    sorok.push(LISTA_OSZLOPOK.map(o => szoveg(o.cim, 1)));
    const { sorok: n } = kiterjedes(t.fo || {});
    for (let r = 0; r < n; r++) sorok.push(LISTA_OSZLOPOK.map((o, c) => c === 1 ? szamVagySzoveg(ertek(t.fo, r, c)) : szoveg(ertek(t.fo, r, c))));
    return sorok;
  }
  const fo = t.fo || {};
  const { sorok: n, oszlopok } = kiterjedes(fo);
  const szel = Math.max(oszlopok, 2);
  const fej = [szoveg('Sütemény', 1)], egys = [szoveg('mértékegység', 2)];
  for (let c = 1; c < szel; c++) { fej.push(szoveg(ertek(fo, SUTI_FEJ, c), 1)); egys.push(szoveg(ertek(fo, SUTI_EGYSEG, c), 2)); }
  sorok.push(fej, egys);
  const elsoExcelSor = 3;
  for (let r = SUTI_ELSO; r < n; r++) {
    const sor = [szoveg(ertek(fo, r, 0))];
    for (let c = 1; c < szel; c++) sor.push(szamVagySzoveg(ertek(fo, r, c)));
    sorok.push(sor);
  }
  const utolsoExcelSor = elsoExcelSor + Math.max(0, n - SUTI_ELSO) - 1;
  const osszes = sutiOsszesit(fo);
  const ossz = [szoveg('Összesen', 3)];
  for (let c = 1; c < szel; c++) {
    const o = osszes[c];
    ossz.push(utolsoExcelSor >= elsoExcelSor
      ? { v: o ? o.osszeg : 0, szam: true, keplet: `SUM(${betu(c)}${elsoExcelSor}:${betu(c)}${utolsoExcelSor})`, stilus: 3 }
      : { v: 0, szam: true, stilus: 3 });
  }
  sorok.push(ossz, []);
  sorok.push(EGYEB_OSZLOPOK.map((o, i) => szoveg(i === 0 ? 'Egyéb' : o.cim, 1)));
  const { sorok: ne } = kiterjedes(t.egyeb || {});
  for (let r = 0; r < ne; r++) sorok.push(EGYEB_OSZLOPOK.map((o, c) => szoveg(ertek(t.egyeb, r, c))));
  return sorok;
}

const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
function crc32(b) { let c = 0xffffffff; for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }
export function zipKeszit(fajlok) { // [{ nev, adat: Uint8Array }] → Uint8Array (tömörítés nélkül)
  const enc = new TextEncoder();
  const reszek = [], kozpont = [];
  let hely = 0;
  for (const f of fajlok) {
    const nev = enc.encode(f.nev), crc = crc32(f.adat), n = f.adat.length;
    const fej = new DataView(new ArrayBuffer(30));
    fej.setUint32(0, 0x04034b50, true); fej.setUint16(4, 20, true); fej.setUint16(6, 0x0800, true); fej.setUint16(8, 0, true);
    fej.setUint16(10, 0, true); fej.setUint16(12, 0x21, true); fej.setUint32(14, crc, true); fej.setUint32(18, n, true); fej.setUint32(22, n, true);
    fej.setUint16(26, nev.length, true); fej.setUint16(28, 0, true);
    reszek.push(new Uint8Array(fej.buffer), nev, f.adat);
    const k = new DataView(new ArrayBuffer(46));
    k.setUint32(0, 0x02014b50, true); k.setUint16(4, 20, true); k.setUint16(6, 20, true); k.setUint16(8, 0x0800, true); k.setUint16(10, 0, true);
    k.setUint16(12, 0, true); k.setUint16(14, 0x21, true); k.setUint32(16, crc, true); k.setUint32(20, n, true); k.setUint32(24, n, true);
    k.setUint16(28, nev.length, true); k.setUint32(42, hely, true);
    kozpont.push(new Uint8Array(k.buffer), nev);
    hely += 30 + nev.length + n;
  }
  const kozpontMeret = kozpont.reduce((s, x) => s + x.length, 0);
  const veg = new DataView(new ArrayBuffer(22));
  veg.setUint32(0, 0x06054b50, true); veg.setUint16(8, fajlok.length, true); veg.setUint16(10, fajlok.length, true);
  veg.setUint32(12, kozpontMeret, true); veg.setUint32(16, hely, true);
  const mind = [...reszek, ...kozpont, new Uint8Array(veg.buffer)];
  const ki = new Uint8Array(mind.reduce((s, x) => s + x.length, 0));
  let p = 0;
  for (const x of mind) { ki.set(x, p); p += x.length; }
  return ki;
}

export function xlsxKeszit(t) {
  const sorok = xlsxRacsKeszit(t);
  const lapNev = (tr(t.nev) || 'Táblázat').replace(/[[\]:*?/\\]/g, ' ').slice(0, 31);
  const szel = sorok.reduce((m, s) => Math.max(m, s.length), 1);
  const sorXml = sorok.map((s, i) => `<row r="${i + 1}">` + s.map((c, j) => {
    const ref = betu(j) + (i + 1);
    const st = c.stilus ? ` s="${c.stilus}"` : '';
    if (c.szam) return `<c r="${ref}"${st}>${c.keplet ? `<f>${c.keplet}</f>` : ''}<v>${c.v}</v></c>`;
    if (c.v === '') return c.stilus ? `<c r="${ref}"${st}/>` : '';
    return `<c r="${ref}"${st} t="inlineStr"><is><t xml:space="preserve">${xe(c.v)}</t></is></c>`;
  }).join('') + '</row>').join('');
  const oszlopXml = `<cols><col min="1" max="1" width="26" customWidth="1"/>${szel > 1 ? `<col min="2" max="${szel}" width="14" customWidth="1"/>` : ''}</cols>`;
  const enc = new TextEncoder();
  const f = (nev, s) => ({ nev, adat: enc.encode('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n' + s) });
  return zipKeszit([
    f('[Content_Types].xml', '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>'),
    f('_rels/.rels', '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>'),
    f('xl/workbook.xml', `<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><bookViews><workbookView activeTab="0"/></bookViews><sheets><sheet name="${xe(lapNev)}" sheetId="1" r:id="rId1"/></sheets><calcPr fullCalcOnLoad="1"/></workbook>`),
    f('xl/_rels/workbook.xml.rels', '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>'),
    f('xl/styles.xml', '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="4"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFE3F1E8"/></patternFill></fill><fill><patternFill patternType="solid"><fgColor rgb="FFFFF4E0"/></patternFill></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="4"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/><xf numFmtId="0" fontId="0" fillId="3" borderId="0" xfId="0" applyFill="1"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>'),
    f('xl/worksheets/sheet1.xml', `<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0" tabSelected="1"/></sheetViews>${oszlopXml}<sheetData>${sorXml}</sheetData></worksheet>`)
  ]);
}
