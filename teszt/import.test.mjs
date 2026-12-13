// Importálás próbája valódi böngészőben (Playwright): Excel, Word, CSV fájlok beolvasása és ellenőrzése.
// Indítás: npm run teszt:import   (a projekt gyökeréből; emulátor nem kell)
// A teszt/import/ mappában lévő fájlok: openpyxl-lel, python-docx-szel és LibreOffice-szal készültek.
import { chromium } from 'playwright';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { join, extname } from 'node:path';

const GYOKER = new URL('..', import.meta.url).pathname;
const TIPUS = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript' };
const szerver = createServer(async (req, res) => {
  const ut = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  try { const f = await readFile(join(GYOKER, ut)); res.writeHead(200, { 'content-type': TIPUS[extname(ut)] || 'application/octet-stream' }); res.end(f); }
  catch { res.writeHead(404); res.end(); }
}).listen(5056);

const bongeszo = await chromium.launch({ executablePath: '/usr/bin/google-chrome' });
const p = await bongeszo.newPage();
await p.goto('http://localhost:5056/index.html'); // csak az origó kell, az app itt nem indul el teljesen
const beolvas = (fajl) => p.evaluate(async (fajl) => {
  const { fajlBeolvas, sorokEllenoriz } = await import('/js/import.js');
  const b = await (await fetch('/teszt/import/' + fajl)).arrayBuffer();
  try {
    const e = await fajlBeolvas(new File([b], fajl));
    return { forma: e.forma, megjegyzesek: e.megjegyzesek, sorok: sorokEllenoriz(e.sorok) };
  } catch (err) { return { hiba: err.message }; }
}, fajl);

let ok = 0, hibas = 0;
async function t(nev, fn) {
  try { await fn(); ok++; console.log('OK    ' + nev); }
  catch (e) { hibas++; console.log('HIBA  ' + nev + '\n      ' + e.message); }
}
const elvar = (a, b, m) => { const x = JSON.stringify(a), y = JSON.stringify(b); if (x !== y) throw new Error(`${m}: várt ${y}, kapott ${x}`); };
const rov = (s) => ({ nev: s.nev, mennyiseg: s.mennyiseg, egyseg: s.egyseg, kategoria: s.kategoria, aruhaz: s.aruhaz, alkalom: s.alkalom, megjegyzes: s.megjegyzes, link: s.link, ar: s.ar, hibak: s.hibak.length });

for (const fajl of ['lista.xlsx', 'lista-lo.xlsx']) {
  await t(`Excel (${fajl}): fejléc név szerint, ismeretlen oszlop kihagyva, üres sor átugorva`, async () => {
    const e = await beolvas(fajl);
    if (e.hiba) throw new Error(e.hiba);
    elvar(e.forma, 'Excel', 'forma');
    elvar(e.megjegyzesek, ['Ezeket az oszlopokat nem ismerem, kihagytam: Kód.'], 'megjegyzések');
    elvar(e.sorok.length, 5, 'sorok száma');
    elvar(e.sorok.map(s => s.sorszam), [2, 3, 5, 6, 7], 'sorszámok');
    elvar(rov(e.sorok[0]), { nev: 'Alma', mennyiseg: 1.5, egyseg: 'kg', kategoria: 'Zöldség, gyümölcs', aruhaz: 'Piac', alkalom: '', megjegyzes: '', link: '', ar: null, hibak: 0 }, 'Alma');
    elvar(e.sorok[1].hibak, ['A mennyiség nem szám: „2 kg”'], 'Liszt hibája');
    elvar(rov(e.sorok[2]), { nev: 'Vaj', mennyiseg: 2, egyseg: 'db', kategoria: 'Tejtermék', aruhaz: 'Spar', alkalom: '', megjegyzes: '', link: 'https://pelda.hu/vaj', ar: 1290, hibak: 0 }, 'Vaj (ár „1 290 Ft”)');
    elvar(e.sorok[3].hibak, ['A link http:// vagy https:// kezdetű legyen'], 'Só hibája');
    elvar(e.sorok[4].ar, 350, 'Bors ára számként');
  });
}
for (const fajl of ['tabla.docx', 'tabla-lo.docx']) {
  await t(`Word táblázat (${fajl})`, async () => {
    const e = await beolvas(fajl);
    if (e.hiba) throw new Error(e.hiba);
    elvar(e.forma, 'Word táblázat', 'forma');
    elvar(e.sorok.map(rov), [
      { nev: 'Dió', mennyiseg: 0.5, egyseg: '', kategoria: '', aruhaz: '', alkalom: 'Karácsony', megjegyzes: '', link: '', ar: null, hibak: 0 },
      { nev: 'Mák', mennyiseg: null, egyseg: '', kategoria: '', aruhaz: '', alkalom: 'Karácsony', megjegyzes: '', link: '', ar: null, hibak: 0 }], 'sorok');
    elvar(e.megjegyzesek, ['A táblázaton kívüli szöveget nem olvastam be.'], 'megjegyzés');
  });
}
await t('Word sima sorok: minden nem üres sor egy név, semmit nem talál ki', async () => {
  const e = await beolvas('sorok.docx');
  if (e.hiba) throw new Error(e.hiba);
  elvar(e.forma, 'Word sorok', 'forma');
  elvar(e.sorok.map(s => [s.nev, s.mennyiseg, s.egyseg]), [['Kenyér', null, ''], ['Tej 2 liter', null, ''], ['Sajt', null, '']], 'sorok');
});
await t('CSV: pontosvessző, idézőjel, magyar Windows kódolás (ő, ű)', async () => {
  const e = await beolvas('lista.csv');
  if (e.hiba) throw new Error(e.hiba);
  elvar(e.forma, 'CSV', 'forma');
  elvar(e.sorok.map(s => [s.nev, s.mennyiseg, s.megjegyzes]), [['Őszibarack', 3, 'érett; puha'], ['Túró', null, '']], 'sorok');
});
await t('régi .xls: érthető hibaüzenet', async () => {
  const e = await beolvas('regi.xls');
  elvar(!!(e.hiba && e.hiba.includes('.xlsx vagy .docx')), true, 'hibaüzenet: ' + e.hiba);
});
await t('sablonok: üres Excel és Word sablon → 0 sor, fejléc felismerve', async () => {
  for (const f of ['bevasarlo-sablon.xlsx', 'bevasarlo-sablon.docx']) {
    const e = await p.evaluate(async (f) => {
      const { fajlBeolvas } = await import('/js/import.js');
      const b = await (await fetch('/sablon/' + f)).arrayBuffer();
      return fajlBeolvas(new File([b], f)).then(x => ({ sorok: x.sorok.length, megj: x.megjegyzesek }), err => ({ hiba: err.message }));
    }, f);
    elvar(e, { sorok: 0, megj: f.endsWith('.xlsx') ? ['A „Bevásárlólista” munkalapot olvastam be (ez volt kiválasztva mentéskor).'] : [] }, f);
  }
});

// ---- v5: sütemény-táblázat (a feleség valódi fájlja) és szabad szöveges Word ----
// A valódi családi fájlok a teszt/import/privat/ mappában vannak, ez NINCS a (nyilvános) repóban.
// Ha hiányoznak, ezek a próbák kimaradnak.
const PRIVAT = existsSync(join(GYOKER, 'teszt/import/privat/suti.xlsx'));
if (!PRIVAT) console.log('MEGJEGYZÉS: teszt/import/privat/ hiányzik – a valódi fájlos próbák kimaradnak');
const tp = (nev, fn) => PRIVAT ? t(nev, fn) : Promise.resolve();
const sutiSor = (s) => [s.blokk, s.nev, s.mennyiseg, s.egyseg];
await tp('sütis Excel (eredeti): aktív munkalap 2026, Összesen sor, felirat-mértékegység figyelmeztetéssel, Egyéb lista', async () => {
  const e = await beolvas('privat/suti.xlsx');
  if (e.hiba) throw new Error(e.hiba);
  elvar(e.forma, 'Excel sütemény-táblázat', 'forma');
  elvar(e.megjegyzesek[0], 'A „2026” munkalapot olvastam be (ez volt kiválasztva mentéskor).', 'munkalap');
  elvar(e.megjegyzesek[1], 'Nincs hozzávaló megadva: mézes pogácsa.', 'üres sütemény');
  elvar(e.megjegyzesek[2].startsWith('⚠️ Nincs mértékegység sor'), true, 'mértékegység figyelmeztetés');
  elvar(e.megjegyzesek.length, 3, 'nincs több megjegyzés (2026-ban jók a képletek)');
  elvar(sutiSor(e.sorok[0]), ['Sütemény-hozzávalók', 'liszt', 551, 'dkg'], 'liszt');
  elvar(e.sorok[0].megjegyzes.startsWith('citromos 30 · linzer 148'), true, 'liszt bontása');
  elvar(e.sorok.filter(s => s.blokk === 'Sütemény-hozzávalók').length, 11, 'hozzávalók száma');
  const egyeb = Object.fromEntries(e.sorok.filter(s => s.blokk === 'Egyéb').map(s => [s.nev, [s.mennyiseg, s.egyseg]]));
  elvar(egyeb['vaníliás cuki'], [10, 'db'], 'Egyéb: csak szám → db');
  elvar(egyeb['fahéj'], [1, 'cs'], 'Egyéb: „1 cs”');
  elvar(egyeb['tejszín'], [null, ''], 'Egyéb: üres → csak név');
  elvar(e.sorok.every(s => !s.hibak.length), true, 'nincs hibás sor');
});
await tp('sütis Excel (javított): mértékegység sor, képlet érték nélkül → összeg, egy összevont megjegyzés', async () => {
  const e = await beolvas('privat/suti-javitott.xlsx');
  if (e.hiba) throw new Error(e.hiba);
  const h = Object.fromEntries(e.sorok.filter(s => s.blokk === 'Sütemény-hozzávalók').map(s => [s.nev, [s.mennyiseg, s.egyseg]]));
  elvar([h.liszt, h['tojás'], h.citrom, h.tej], [[551, 'dkg'], [42, 'db'], [6, 'db'], [19, 'dl']], 'mennyiség + egység a sorból');
  elvar(e.megjegyzesek.filter(m => m.includes('nincs kiszámolt érték')).length, 1, 'egy összevont megjegyzés');
  elvar(e.megjegyzesek.some(m => m.includes('Nincs mértékegység sor')), false, 'nincs felirat-figyelmeztetés');
});
await t('sütis Excel: hibás SZUM → figyelmeztetés, az Összesen értéket veszi', async () => {
  const e = await p.evaluate(async () => {
    const { sutiTablazat } = await import('/js/import.js');
    return sutiTablazat([['', 'tej', 'dió'], ['mértékegység', 'dl', ''], ['A', '2', '3'], ['B', '4', ''], ['Összesen', '5', '3'], [], ['Egyéb'], ['fahéj', '1 cs'], ['olaj', 'kevés']]);
  });
  elvar(e.sorok.map(s => [s.nev, s.mennyiseg, s.egyseg, s.megjegyzes]), [['tej', '5', 'dl', 'A 2 · B 4'], ['dió', '3', '', 'A 3'], ['fahéj', '1', 'cs', ''], ['olaj', '', '', 'kevés']], 'sorok');
  elvar(e.megjegyzesek, ['⚠️ „tej”: az Összesen sorban 5, de a sütemények összege 6. Az Összesen sort vettem, ellenőrizd a képletet!'], 'figyelmeztetés');
});
await tp('szabad szöveges Word (decemberi lista): blokkok, mennyiség, konyhai mérték, összevonás, óvatosság', async () => {
  const e = await beolvas('privat/december.docx');
  if (e.hiba) throw new Error(e.hiba);
  elvar(e.forma, 'Word sorok', 'forma');
  const n = (nev, blokk) => { const s = e.sorok.find(x => x.nev === nev && (blokk === undefined || x.blokk === blokk)); if (!s) throw new Error('nincs ilyen sor: ' + nev); return [s.mennyiseg, s.egyseg, s.megjegyzes]; };
  elvar(n('savanyú káposzta'), [5, 'kg', ''], 'sor eleji mennyiség');
  elvar(n('1+2 kg lapocka/comb'), [null, '', ''], 'összeadás → nem bont');
  elvar(n('1-2 egész csirke'), [null, '', ''], 'tól–ig → nem bont');
  elvar(n('5 paprika, 5 paradicsom'), [null, '', ''], 'több szám → nem bont');
  elvar(n('lazac'), [400, 'g', ''], '„400 g” + „lazac” összevonva');
  elvar(n('vaj', 3), [null, '', 'receptben: 4 ek'], 'konyhai mérték → megjegyzés');
  elvar(n('sárgarépa', 3), [1, 'szál', '(130 g/szál)'], 'zárójeles sor → előző megjegyzése');
  elvar(n('ecet?'), [null, '', ''], 'a kérdőjel a névben marad');
  elvar([...new Set(e.sorok.map(s => s.blokk))], [1, 2, 3, 4, 5, 6, 7], 'blokkok');
  const hosszu = e.sorok.filter(s => s.figyelmeztetes);
  elvar(hosszu.length >= 3 && hosszu.every(s => s.nev.length > 100), true, 'hosszú bekezdések jelölve');
});
await tp('szabad szöveges Word: felismerés kikapcsolva → minden sor szó szerint név', async () => {
  const e = await p.evaluate(async () => {
    const { fajlBeolvas, sorErtelmez } = await import('/js/import.js');
    const b = await (await fetch('/teszt/import/privat/december.docx')).arrayBuffer();
    const x = await fajlBeolvas(new File([b], 'december.docx'));
    return sorErtelmez(x.nyers, false).filter(s => s.blokk === 3).slice(0, 3).map(s => [s.nev, s.mennyiseg, s.egyseg]);
  });
  elvar(e, [['400 g', '', ''], ['lazac', '', ''], ['1 csokor', '', '']], 'szó szerint');
});

await tp('sütis Excel → beépített sütis táblázat (betöltés), majd felvétel ugyanazt adja', async () => {
  const e = await p.evaluate(async () => {
    const { xlsxRacs } = await import('/js/import.js');
    const { racsbolTablazat, tablazatTetelek } = await import('/js/tablazat-adat.js');
    const b = await (await fetch('/teszt/import/privat/suti.xlsx')).arrayBuffer();
    const { racs, lapNev } = await xlsxRacs(b);
    const t = racsbolTablazat(racs);
    const tt = tablazatTetelek(t);
    return { lapNev, tipus: t.tipus, b1: t.fo['0_1'], egyeb0: t.egyeb['0_0'], megj: t.megjegyzesek,
      liszt: tt.sorok.find(s => s.nev === 'liszt'), egyebDb: tt.sorok.filter(s => s.blokk === 'Egyéb').length };
  });
  elvar([e.lapNev, e.tipus, e.b1, e.egyeb0], ['2026', 'suti', 'liszt', 'fahéj'], 'alap');
  elvar([e.liszt.mennyiseg, e.liszt.egyseg], ['551', 'db'], 'liszt (mértékegység sor nélkül db – figyelmeztetés van róla)');
  elvar(e.megj.some(m => m.startsWith('Nem volt mértékegység sor')), true, 'mértékegység megjegyzés');
  elvar(e.egyebDb, 16, 'Egyéb tételek');
});

console.log(`\n${ok} sikeres, ${hibas} hibás`);
await bongeszo.close(); szerver.close();
process.exit(hibas ? 1 : 0);
