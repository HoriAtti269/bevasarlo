// Bevásárlólista beolvasása fájlból: Excel (.xlsx), Word (.docx) és CSV.
// Külső program nélkül: az .xlsx és a .docx valójában ZIP csomag, ezt a böngésző beépített
// kicsomagolójával (DecompressionStream) nyitjuk ki, az XML-t pedig a DOMParser olvassa.
// Szabály: nem találgatunk. Amit nem lehet egyértelműen beolvasni, az hibaként látszik az előnézetben.
import { kulcs, szamBe, biztonsagosLink } from './seged.js';

// A fejléc lehetséges feliratai mezőnként (kisbetűsítve, ékezettel és anélkül is)
const FEJLEC = {
  nev: ['név', 'nev', 'tétel', 'tetel', 'tétel neve', 'megnevezés', 'megnevezes', 'termék', 'termek'],
  mennyiseg: ['mennyiség', 'mennyiseg', 'menny.', 'menny'],
  egyseg: ['mértékegység', 'mertekegyseg', 'egység', 'egyseg', 'me', 'm.e.'],
  kategoria: ['kategória', 'kategoria'],
  aruhaz: ['áruház', 'aruhaz', 'bolt', 'üzlet', 'uzlet'],
  alkalom: ['alkalom'],
  megjegyzes: ['megjegyzés', 'megjegyzes', 'megj.', 'megj'],
  link: ['link', 'url', 'webcím', 'webcim'],
  ar: ['ár', 'ar', 'ár (ft)', 'ar (ft)', 'ár ft', 'ar ft', 'ár, ft']
};
// A mezők hossza a firestore.rules szerint
const HOSSZ = { nev: 200, egyseg: 30, kategoria: 60, aruhaz: 100, alkalom: 100, megjegyzes: 1000, link: 2000 };
export const MEZOK = Object.keys(FEJLEC);

function fejlecMezo(szoveg) {
  const k = kulcs(szoveg).replace(/[*:]+$/, '').trim();
  return MEZOK.find(m => FEJLEC[m].includes(k)) || null;
}

// ---- Fő belépési pont ----
// Visszaad: { forma, sorok: [{ sorszam, nev, mennyiseg, egyseg, kategoria, aruhaz, alkalom, megjegyzes, link, ar }], megjegyzesek: [] }
// A cellák itt még nyers szövegek, az ellenőrzés a sorokEllenoriz() dolga.
export async function fajlBeolvas(fajl) {
  const nev = (fajl.name || '').toLowerCase();
  const buf = await fajl.arrayBuffer();
  const zipE = buf.byteLength > 4 && new DataView(buf).getUint32(0, true) === 0x04034b50;
  if (nev.endsWith('.xlsx') || (zipE && !nev.endsWith('.docx') && await vanBenne(buf, 'xl/workbook.xml'))) return xlsxBeolvas(buf);
  if (nev.endsWith('.docx') || (zipE && await vanBenne(buf, 'word/document.xml'))) return docxBeolvas(buf);
  if (nev.endsWith('.xls') || nev.endsWith('.doc')) throw new Error('A régi .xls / .doc formátumot nem tudom olvasni. Mentsd el .xlsx vagy .docx formában (Fájl → Mentés másként).');
  if (nev.endsWith('.csv') || nev.endsWith('.txt') || !zipE) return csvBeolvas(buf);
  throw new Error('Ismeretlen fájltípus. Excel (.xlsx), Word (.docx) vagy CSV fájlt válassz.');
}

// ---- Táblázatból sorok: fejléc keresése, oszlopok a fejléc NEVE alapján ----
export function tablazatbolSorok(racs, forma) {
  const megjegyzesek = [];
  const nemUres = (sor) => sor.some(c => String(c ?? '').trim() !== '');
  // fejléc: az első 10 nem üres sor közül az első, amelyben van „Név” oszlop
  let fejIndex = -1, oszlopok = null;
  for (let i = 0, nezett = 0; i < racs.length && nezett < 10; i++) {
    if (!nemUres(racs[i])) continue;
    nezett++;
    const terkep = {};
    racs[i].forEach((c, j) => { const m = fejlecMezo(c); if (m && terkep[m] === undefined) terkep[m] = j; });
    if (terkep.nev !== undefined) { fejIndex = i; oszlopok = terkep; break; }
  }
  if (!oszlopok) {
    oszlopok = { nev: 0 };
    megjegyzesek.push('Nem találtam „Név” fejlécet, ezért az első oszlop minden sorát tételnévnek vettem.');
  } else {
    const ismeretlen = racs[fejIndex].map(c => String(c ?? '').trim()).filter(c => c && !fejlecMezo(c));
    if (ismeretlen.length) megjegyzesek.push('Ezeket az oszlopokat nem ismerem, kihagytam: ' + ismeretlen.join(', ') + '.');
  }
  const sorok = [];
  racs.forEach((sor, i) => {
    if (i <= fejIndex || !nemUres(sor)) return;
    const s = { sorszam: i + 1 };
    for (const m of MEZOK) s[m] = oszlopok[m] !== undefined ? String(sor[oszlopok[m]] ?? '').trim() : '';
    sorok.push(s);
  });
  return { forma, sorok, megjegyzesek };
}

// ---- Ellenőrzés: minden sor kap egy hibalistát; hibás sort nem lehet felvenni ----
export function sorokEllenoriz(sorok) {
  return sorok.map(s => {
    const hibak = [];
    const nev = s.nev.replace(/\s+/g, ' ');
    if (!nev) hibak.push('Hiányzik a név');
    const mennyiseg = s.mennyiseg === '' ? null : szamBe(s.mennyiseg);
    if (s.mennyiseg !== '' && mennyiseg === null) hibak.push(`A mennyiség nem szám: „${s.mennyiseg}”`);
    const arSzoveg = s.ar.replace(/\s*(ft|huf)\.?$/i, '');
    const ar = s.ar === '' ? null : szamBe(arSzoveg);
    if (s.ar !== '' && ar === null) hibak.push(`Az ár nem szám: „${s.ar}”`);
    if (s.link && !biztonsagosLink(s.link)) hibak.push('A link http:// vagy https:// kezdetű legyen');
    for (const [m, max] of Object.entries(HOSSZ)) if ((m === 'nev' ? nev : s[m]).length > max) hibak.push(`Túl hosszú: ${m} (legfeljebb ${max} karakter)`);
    return { ...s, nev, mennyiseg, ar, link: s.link ? biztonsagosLink(s.link) : '', hibak };
  });
}

// ---- Excel ----
async function xlsxBeolvas(buf) {
  const zip = await zipMegnyit(buf);
  const xml = async (ut) => zip.has(ut) ? new DOMParser().parseFromString(await zip.szoveg(ut), 'application/xml') : null;
  const kozos = [];
  const ss = await xml('xl/sharedStrings.xml');
  if (ss) for (const si of elemek(ss, 'si')) kozos.push(elemek(si, 't').map(t => t.textContent).join(''));
  // munkalapok sorrendben, a hozzájuk tartozó fájllal
  const wb = await xml('xl/workbook.xml');
  const rels = await xml('xl/_rels/workbook.xml.rels');
  const celok = {};
  if (rels) for (const r of elemek(rels, 'Relationship')) celok[r.getAttribute('Id')] = r.getAttribute('Target');
  const lapok = wb ? elemek(wb, 'sheet').map(s => {
    const rid = s.getAttribute('r:id') || [...s.attributes].find(a => a.localName === 'id')?.value;
    let cel = celok[rid] || '';
    cel = cel.startsWith('/') ? cel.slice(1) : 'xl/' + cel.replace(/^\.\//, '');
    return { nev: s.getAttribute('name'), ut: cel };
  }) : [];
  if (!lapok.length) throw new Error('Az Excel fájlban nem találok munkalapot.');
  // az első olyan munkalap, amelyen van „Név” fejléc; ha egyiken sincs, az első
  let elso = null;
  for (const [i, lap] of lapok.entries()) {
    const doc = await xml(lap.ut);
    if (!doc) continue;
    const racs = lapRacs(doc, kozos);
    const ered = tablazatbolSorok(racs, 'Excel');
    if (!elso) elso = { ered, lap };
    if (!ered.megjegyzesek.some(m => m.startsWith('Nem találtam'))) {
      if (i > 0) ered.megjegyzesek.unshift(`A „${lap.nev}” munkalapot olvastam be.`); // ha nem az első lapon volt a lista
      return ered;
    }
  }
  if (!elso) throw new Error('Az Excel fájl munkalapja nem olvasható.');
  return elso.ered;
}
function lapRacs(doc, kozos) {
  const racs = [];
  for (const row of elemek(doc, 'row')) {
    const r = Number(row.getAttribute('r')) || racs.length + 1;
    const sor = [];
    let kov = 0;
    for (const c of elemek(row, 'c')) {
      const ref = c.getAttribute('r');
      const oszlop = ref ? oszlopSzam(ref) : kov;
      kov = oszlop + 1;
      const t = c.getAttribute('t');
      const v = elemek(c, 'v')[0];
      let ertek = '';
      if (t === 's') ertek = kozos[Number(v && v.textContent)] ?? '';
      else if (t === 'inlineStr') ertek = elemek(c, 't').map(x => x.textContent).join('');
      else if (t === 'b') ertek = v && v.textContent === '1' ? 'IGAZ' : 'HAMIS';
      else ertek = v ? v.textContent : '';
      if (t !== 's' && t !== 'inlineStr' && t !== 'str' && /^-?\d+\.\d{10,}$/.test(ertek)) ertek = String(Number(Number(ertek).toFixed(6))); // lebegőpontos maradék
      sor[oszlop] = ertek;
    }
    racs[r - 1] = Array.from(sor, x => x ?? '');
  }
  return Array.from(racs, x => x || []);
}
function oszlopSzam(ref) {
  const betuk = ref.match(/^[A-Z]+/i)[0].toUpperCase();
  let n = 0;
  for (const b of betuk) n = n * 26 + (b.charCodeAt(0) - 64);
  return n - 1;
}

// ---- Word: ha van „Név” fejlécű táblázat, azt; különben minden nem üres bekezdés egy tételnév ----
async function docxBeolvas(buf) {
  const zip = await zipMegnyit(buf);
  if (!zip.has('word/document.xml')) throw new Error('A Word fájl tartalma nem olvasható.');
  const doc = new DOMParser().parseFromString(await zip.szoveg('word/document.xml'), 'application/xml');
  const torzs = elemek(doc, 'body')[0];
  if (!torzs) throw new Error('A Word fájl üres.');
  const bekezdesSzoveg = (p) => {
    let s = '';
    for (const n of p.getElementsByTagName('*')) {
      if (n.localName === 't') s += n.textContent;
      else if (n.localName === 'tab') s += ' ';
      else if (n.localName === 'br') s += ' ';
    }
    return s.replace(/\s+/g, ' ').trim();
  };
  const tablak = [], bekezdesek = [];
  // a tartalomvezérlők (w:sdt) belsejét is bejárjuk
  const elemSor = [];
  const bejar = (szulo) => { for (const el of szulo.children) {
    if (el.localName === 'sdt') { const b = [...el.children].find(x => x.localName === 'sdtContent'); if (b) bejar(b); }
    else elemSor.push(el);
  } };
  bejar(torzs);
  for (const el of elemSor) {
    if (el.localName === 'tbl') {
      const racs = [...el.children].filter(x => x.localName === 'tr').map(tr =>
        [...tr.children].filter(x => x.localName === 'tc').map(tc =>
          [...tc.children].filter(x => x.localName === 'p').map(bekezdesSzoveg).filter(Boolean).join(' ')));
      tablak.push(racs);
    } else if (el.localName === 'p') {
      const s = bekezdesSzoveg(el);
      if (s) bekezdesek.push(s);
    }
  }
  for (const racs of tablak) {
    const ered = tablazatbolSorok(racs, 'Word táblázat');
    if (!ered.megjegyzesek.some(m => m.startsWith('Nem találtam'))) {
      if (bekezdesek.length) ered.megjegyzesek.push('A táblázaton kívüli szöveget nem olvastam be.');
      return ered;
    }
  }
  if (!bekezdesek.length && tablak.length) {
    const ered = tablazatbolSorok(tablak[0], 'Word táblázat');
    return ered;
  }
  if (!bekezdesek.length) throw new Error('A Word fájlban nem találok szöveget.');
  return {
    forma: 'Word sorok',
    sorok: bekezdesek.map((nev, i) => ({ sorszam: i + 1, nev, mennyiseg: '', egyseg: '', kategoria: '', aruhaz: '', alkalom: '', megjegyzes: '', link: '', ar: '' })),
    megjegyzesek: ['Minden sort egy tétel nevének vettem. Mennyiséget, boltot stb. a Word táblázatból tudok beolvasni.']
  };
}

// ---- CSV (vessző, pontosvessző vagy tabulátor; UTF-8 vagy a magyar Windows kódolása) ----
export function csvSzoveg(buf) {
  const b = new Uint8Array(buf);
  try { return new TextDecoder('utf-8', { fatal: true }).decode(b).replace(/^﻿/, ''); }
  catch (_) { return new TextDecoder('windows-1250').decode(b); }
}
export function csvRacs(szoveg) {
  const elsoSor = szoveg.split(/\r?\n/).find(s => s.trim()) || '';
  const jelolt = [';', '\t', ','].map(j => [j, elsoSor.split(j).length]).sort((a, b) => b[1] - a[1]);
  const elv = jelolt[0][1] > 1 ? jelolt[0][0] : ';';
  const racs = [];
  let sor = [], cella = '', idezet = false;
  for (let i = 0; i < szoveg.length; i++) {
    const ch = szoveg[i];
    if (idezet) {
      if (ch === '"') { if (szoveg[i + 1] === '"') { cella += '"'; i++; } else idezet = false; }
      else cella += ch;
    } else if (ch === '"' && cella === '') idezet = true;
    else if (ch === elv) { sor.push(cella); cella = ''; }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && szoveg[i + 1] === '\n') i++;
      sor.push(cella); racs.push(sor); sor = []; cella = '';
    } else cella += ch;
  }
  if (cella !== '' || sor.length) { sor.push(cella); racs.push(sor); }
  return racs;
}
function csvBeolvas(buf) {
  return tablazatbolSorok(csvRacs(csvSzoveg(buf)), 'CSV');
}

// ---- Minimális ZIP olvasó (csak olvasás; tárolt vagy deflate tömörítés) ----
async function vanBenne(buf, ut) {
  try { return (await zipMegnyit(buf)).has(ut); } catch (_) { return false; }
}
async function zipMegnyit(buf) {
  const dv = new DataView(buf);
  let eocd = -1;
  for (let i = buf.byteLength - 22; i >= Math.max(0, buf.byteLength - 65557); i--) {
    if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new Error('A fájl sérült, vagy nem Excel / Word formátumú.');
  const db = dv.getUint16(eocd + 10, true);
  let p = dv.getUint32(eocd + 16, true);
  const bejegyzesek = new Map();
  const dec = new TextDecoder();
  for (let i = 0; i < db; i++) {
    if (dv.getUint32(p, true) !== 0x02014b50) throw new Error('A fájl sérült (ZIP tartalomjegyzék).');
    const modszer = dv.getUint16(p + 10, true);
    const tomoritett = dv.getUint32(p + 20, true);
    const nevHossz = dv.getUint16(p + 28, true), extraHossz = dv.getUint16(p + 30, true), megjHossz = dv.getUint16(p + 32, true);
    const helyi = dv.getUint32(p + 42, true);
    const nev = dec.decode(new Uint8Array(buf, p + 46, nevHossz));
    bejegyzesek.set(nev, { modszer, tomoritett, helyi });
    p += 46 + nevHossz + extraHossz + megjHossz;
  }
  const bajtok = async (nev) => {
    const b = bejegyzesek.get(nev);
    if (!b) return null;
    const kezdet = b.helyi + 30 + dv.getUint16(b.helyi + 26, true) + dv.getUint16(b.helyi + 28, true);
    const adat = new Uint8Array(buf, kezdet, b.tomoritett);
    if (b.modszer === 0) return adat;
    if (b.modszer !== 8) throw new Error('Nem támogatott tömörítés a fájlban.');
    if (typeof DecompressionStream === 'undefined') throw new Error('Ez a böngésző túl régi a fájl kicsomagolásához. Frissítsd, vagy használj CSV fájlt.');
    const folyam = new Blob([adat]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
    return new Uint8Array(await new Response(folyam).arrayBuffer());
  };
  return {
    has: (nev) => bejegyzesek.has(nev),
    szoveg: async (nev) => dec.decode(await bajtok(nev))
  };
}

// XML elemek névtértől függetlenül (a „w:t”, „t” stb. mind „t”)
function elemek(gyoker, nev) {
  return [...gyoker.getElementsByTagName('*')].filter(e => e.localName === nev);
}
