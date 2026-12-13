// Beépített táblázat – adatkezelő függvények próbája (böngésző nélkül)
// Indítás: npm run teszt:tablazat
import { writeFileSync } from 'node:fs';
import {
  ck, kiterjedes, betu, sorBeszur, sorTorol, oszlopBeszur, oszlopTorol, kulonbseg, tsvBont, tsvKeszit,
  sutiOsszesit, tablazatTetelek, felvettJelol, felvettFrissit, masolat, racsbolTablazat, xlsxKeszit, fnv
} from '../js/tablazat-adat.js';

let ok = 0, hibas = 0;
function t(nev, fn) {
  try { fn(); ok++; console.log('OK    ' + nev); }
  catch (e) { hibas++; console.log('HIBA  ' + nev + '\n      ' + e.message); }
}
const rend = (o) => o && typeof o === 'object' && !Array.isArray(o) ? Object.fromEntries(Object.keys(o).sort().map(k => [k, rend(o[k])])) : Array.isArray(o) ? o.map(rend) : o;
const elvar = (a, b, m) => { const x = JSON.stringify(rend(a)), y = JSON.stringify(rend(b)); if (x !== y) throw new Error(`${m}: várt ${y}, kapott ${x}`); };
const racsbol = (r) => { const m = {}; r.forEach((sor, i) => sor.forEach((v, j) => { if (v !== '' && v != null) m[ck(i, j)] = String(v); })); return m; };

t('betűjel', () => elvar([betu(0), betu(25), betu(26), betu(27), betu(701), betu(702)], ['A', 'Z', 'AA', 'AB', 'ZZ', 'AAA'], 'betu'));
t('kiterjedés üres cellák nélkül', () => elvar(kiterjedes({ '0_0': 'a', '3_2': 'b', '9_9': '  ' }), { sorok: 4, oszlopok: 3 }, 'méret'));
t('sor beszúrása / törlése', () => {
  const m = racsbol([['a'], ['b'], ['c']]);
  elvar(sorBeszur(m, 1), { '0_0': 'a', '2_0': 'b', '3_0': 'c' }, 'beszúr');
  elvar(sorTorol(m, 0, 1), { '0_0': 'c' }, 'töröl');
});
t('oszlop beszúrása / törlése', () => {
  const m = racsbol([['a', 'b', 'c']]);
  elvar(oszlopBeszur(m, 1, 2), { '0_0': 'a', '0_3': 'b', '0_4': 'c' }, 'beszúr');
  elvar(oszlopTorol(m, 1, 1), { '0_0': 'a', '0_1': 'c' }, 'töröl');
});
t('különbség', () => elvar(kulonbseg({ a: '1', b: '2' }, { b: '3', c: '4' }), { a: null, b: '3', c: '4' }, 'diff'));
t('TSV: Excel vágólap (idézőjel, sortörés a cellában, záró sortörés)', () => {
  elvar(tsvBont('a\tb\r\n"x\ny"\t"m ""q"""\r\n'), [['a', 'b'], ['x\ny', 'm "q"']], 'bont');
  elvar(tsvBont('egy'), [['egy']], 'egy cella');
  elvar(tsvBont('a\t\tc\n'), [['a', '', 'c']], 'üres középső');
  elvar(tsvBont(tsvKeszit([['a\tb', 'c"d'], ['e\nf', '']])), [['a\tb', 'c"d'], ['e\nf', '']], 'oda-vissza');
});

const SUTI = { tipus: 'suti', fo: racsbol([
  ['', 'liszt', 'tojás', 'tej', 'vanília'],
  ['', 'dkg', '', 'dl', ''],
  ['linzer', '50', '2', '', ''],
  ['zserbó', '25,5', '3', '1', 'kb'],
  ['mézes', '', '', '', ''],
]), egyeb: racsbol([['fahéj', '1 cs', 'Spar'], ['tejszín', '', 'Tesco', 'habnak'], ['élesztő', '2'], ['olaj', 'kevés']]) };

t('sütis összesítés: tizedes vessző, nem szám cella kimarad', () => {
  const o = sutiOsszesit(SUTI.fo);
  elvar(o.slice(1).map(x => [x.nev, x.egyseg, x.osszeg, x.nemSzam.length]), [['liszt', 'dkg', 75.5, 0], ['tojás', '', 5, 0], ['tej', 'dl', 1, 0], ['vanília', '', 0, 1]], 'összesítés');
});
t('sütis tételek: hozzávalók + Egyéb (Hol = áruház), megjegyzések', () => {
  const e = tablazatTetelek(SUTI);
  elvar(e.forma, 'Sütis táblázat', 'forma');
  elvar(e.sorok.map(s => [s.blokk, s.nev, s.mennyiseg, s.egyseg, s.aruhaz, s.megjegyzes]), [
    ['Sütemény-hozzávalók', 'liszt', '75,5', 'dkg', '', 'linzer 50 · zserbó 25,5'],
    ['Sütemény-hozzávalók', 'tojás', '5', 'db', '', 'linzer 2 · zserbó 3'],
    ['Sütemény-hozzávalók', 'tej', '1', 'dl', '', 'zserbó 1'],
    ['Egyéb', 'fahéj', '1', 'cs', 'Spar', ''],
    ['Egyéb', 'tejszín', '', '', 'Tesco', 'habnak'],
    ['Egyéb', 'élesztő', '2', 'db', '', ''],
    ['Egyéb', 'olaj', '', '', '', 'kevés']], 'sorok');
  elvar(e.megjegyzesek, ['Nincs hozzávaló megadva: mézes.', '⚠️ E4: „kb” nem szám, nem számoltam bele („vanília”).', 'Nincs mennyiség megadva: vanília.'], 'megjegyzések');
});
const LISTA = { tipus: 'lista', fo: racsbol([
  ['Alma', '2 kg', '', 'Piac'], ['', '', '', '', '', '', ''], ['Tej', '3', 'l', 'Spar', 'Tejtermék', 'Karácsony', 'zsírszegény'], ['Tej', '1'], ['', '5'],
]) };
t('lista-táblázat tételei: üres sor kimarad, „2 kg” szétválik, név nélküli sor is látszik', () => {
  const e = tablazatTetelek(LISTA);
  elvar(e.sorok.map(s => [s.sorszam, s.nev, s.mennyiseg, s.egyseg, s.aruhaz, s.kategoria, s.alkalom, s.megjegyzes]), [
    [1, 'Alma', '2', 'kg', 'Piac', '', '', ''], [3, 'Tej', '3', 'l', 'Spar', 'Tejtermék', 'Karácsony', 'zsírszegény'], [4, 'Tej', '1', '', '', '', '', ''], [5, '', '5', '', '', '', '', '']], 'sorok');
  elvar(e.sorok.map(s => s.azon), ['L|alma#1', 'L|tej#1', 'L|tej#2', 'L|#1'], 'azonosítók (azonos név sorszámmal)');
});
t('felvett jelölés: változatlan nincs kijelölve, módosult kijelölve a korábbi értékkel', () => {
  const e = tablazatTetelek(SUTI);
  const felvett = felvettFrissit({}, e.sorok.slice(0, 2));
  const SUTI2 = { ...SUTI, fo: { ...SUTI.fo, '2_1': '60' } }; // liszt 75,5 → 85,5
  const j = felvettJelol(tablazatTetelek(SUTI2).sorok, felvett);
  elvar(j.slice(0, 3).map(s => [s.nev, s.elore, s.jelzes]), [
    ['liszt', undefined, 'Módosult a legutóbbi felvétel óta (korábban: 75,5 dkg)'], ['tojás', false, 'Már felvéve'], ['tej', undefined, undefined]], 'jelölés');
});
t('felvett térkép legfeljebb 1000 elem, a legrégebbi esik ki', () => {
  let f = {};
  for (let i = 0; i < 1005; i++) f = felvettFrissit(f, [{ azon: 'L|x#' + i, alairas: 'a' }]);
  elvar(Object.keys(f).length, 1000, 'méret');
  elvar(fnv('L|x#0') in f, false, 'legrégebbi kiesett');
  elvar(fnv('L|x#1004') in f, true, 'legújabb megvan');
});
t('másolat üres mennyiségekkel: sütemények, hozzávalók, mértékegység, Egyéb nevek és Hol maradnak', () => {
  const m = masolat(SUTI, true);
  elvar(m.fo, racsbol([['', 'liszt', 'tojás', 'tej', 'vanília'], ['', 'dkg', '', 'dl', ''], ['linzer'], ['zserbó'], ['mézes']]), 'fő rész');
  elvar(m.egyeb, racsbol([['fahéj', '', 'Spar'], ['tejszín', '', 'Tesco', 'habnak'], ['élesztő'], ['olaj']]), 'Egyéb');
  elvar(masolat(SUTI, false).fo, SUTI.fo, 'teljes másolat');
  elvar(masolat(LISTA, true).fo['2_1'], undefined, 'lista: mennyiség törölve');
});
t('Excel-rácsból sütis táblázat (mértékegység sor, Egyéb Hol oszloppal)', () => {
  const r = racsbolTablazat([
    ['', 'liszt', 'tej'], ['mértékegység', 'dkg', 'dl'], ['linzer', '50', ''], ['zserbó', '25', '1'], ['Összesen', '75', '1'], [],
    ['Másfélszeres adag'], ['Egyéb', 'Mennyiség', 'Hol'], ['fahéj', '1 cs', 'Spar'], ['olaj']]);
  elvar(r.tipus, 'suti', 'típus');
  elvar(r.fo, racsbol([['', 'liszt', 'tej'], ['', 'dkg', 'dl'], ['linzer', '50'], ['zserbó', '25', '1']]), 'fő rész');
  elvar(r.egyeb, racsbol([['fahéj', '1 cs', 'Spar'], ['olaj']]), 'Egyéb');
  elvar(r.megjegyzesek, ['Ezeket a sorokat nem töltöttem be: Másfélszeres adag.', 'Az Összesen sort a táblázat maga számolja, ezért azt nem töltöttem be.'], 'megjegyzések');
});
t('Excel-rácsból lista-táblázat (fejléc név szerint)', () => {
  const r = racsbolTablazat([['Mennyiség', 'Név', 'Áruház', 'Ár'], ['2', 'Alma', 'Piac', '300'], [], ['', 'Tej']]);
  elvar(r.tipus, 'lista', 'típus');
  elvar(r.fo, racsbol([['Alma', '2', '', 'Piac'], ['Tej']]), 'cellák');
  elvar(r.megjegyzesek.includes('A Link és az Ár oszlop nem került át, ezek a táblázatban nincsenek.'), true, 'ár megjegyzés');
});
t('xlsx készítés (sütis + lista) – fájl a további ellenőrzéshez', () => {
  const a = xlsxKeszit({ ...SUTI, nev: 'Karácsony 2026' });
  const b = xlsxKeszit({ ...LISTA, nev: 'Heti: lista?' });
  elvar([a[0], a[1], a[2], a[3]], [0x50, 0x4b, 3, 4], 'ZIP fejléc');
  writeFileSync('/tmp/tt/suti.xlsx', a); writeFileSync('/tmp/tt/lista.xlsx', b);
});

console.log(`\n${ok} sikeres, ${hibas} hibás`);
process.exit(hibas ? 1 : 0);
