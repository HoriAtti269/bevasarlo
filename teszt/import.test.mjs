// Importálás próbája valódi böngészőben (Playwright): Excel, Word, CSV fájlok beolvasása és ellenőrzése.
// Indítás: npm run teszt:import   (a projekt gyökeréből; emulátor nem kell)
// A teszt/import/ mappában lévő fájlok: openpyxl-lel, python-docx-szel és LibreOffice-szal készültek.
import { chromium } from 'playwright';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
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
    elvar(e, { sorok: 0, megj: [] }, f);
  }
});

console.log(`\n${ok} sikeres, ${hibas} hibás`);
await bongeszo.close(); szerver.close();
process.exit(hibas ? 1 : 0);
