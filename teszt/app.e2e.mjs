// Teljes app-próba böngészőben, Firebase emulátorral (Playwright)
// Indítás: npm run teszt:app   (a projekt gyökeréből)
import { chromium } from 'playwright';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { join, extname } from 'node:path';
import { initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { doc, setDoc } from 'firebase/firestore';

const GYOKER = new URL('..', import.meta.url).pathname;
const FB_HELYI = join(GYOKER, 'node_modules/firebase');
const KEPEK = process.env.KEPEK || '/tmp/e2e';
const TIPUS = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };

// Egyszerű helyi webszerver
const szerver = createServer(async (req, res) => {
  const ut = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  try {
    const f = await readFile(join(GYOKER, ut.endsWith('/') ? ut + 'index.html' : ut));
    res.writeHead(200, { 'content-type': TIPUS[extname(ut)] || 'application/octet-stream' }); res.end(f);
  } catch { res.writeHead(404); res.end(); }
}).listen(5055);

// Fehérlista feltöltése (mint az admin első kézi lépése a konzolban)
const env = await initializeTestEnvironment({ projectId: 'csaladi-bevasarlo', firestore: { host: '127.0.0.1', port: 8080 } });
await env.withSecurityRulesDisabled(async (c) => {
  const d = c.firestore();
  await setDoc(doc(d, 'engedelyezett', 'admin@pelda.hu'), { nev: 'Admin', admin: true });
  await setDoc(doc(d, 'engedelyezett', 'anna@pelda.hu'), { nev: 'Anna', admin: false });
});
// Az emulátor itt a valódi firestore.rules szabályokkal fut
await env.cleanup();

// UTF-8 nyelvi beállítás nélkül a Chrome az ékezetes letöltési fájlnevet „download”-ra cseréli (a valódi gépeken van ilyen beállítás)
const bongeszo = await chromium.launch({ executablePath: '/usr/bin/google-chrome', env: { ...process.env, LANG: 'C.UTF-8', LC_ALL: 'C.UTF-8' } });
let ok = 0, hibas = 0;
const hibak = [];
const oldalak = [];
async function t(nev, fn) {
  try { await fn(); ok++; console.log('OK    ' + nev); }
  catch (e) { hibas++; console.log('HIBA  ' + nev + '\n      ' + e.message.split('\n')[0]);
    for (const p of oldalak) { const u = await p.locator('#uzenet').innerText().catch(() => ''); if (u) console.log('      üzenet: ' + u); }
    for (const [i, p] of oldalak.entries()) await p.screenshot({ path: `${KEPEK}/hiba-${hibas}-${i}.png` }).catch(() => {}); }
}
async function oldal(email, nev, meret = { width: 1280, height: 860 }) {
  const ctx = await bongeszo.newContext({ viewport: meret, acceptDownloads: true });
  // A Firebase könyvtárakat helyből szolgáljuk ki (a tesztgépről a gstatic nem érhető el)
  await ctx.route('https://www.gstatic.com/firebasejs/**', async (r) => {
    const fajl = r.request().url().split('/').pop();
    r.fulfill({ status: 200, contentType: 'text/javascript', headers: { 'access-control-allow-origin': '*' }, body: await readFile(join(FB_HELYI, fajl)) });
  });
  const p = await ctx.newPage();
  oldalak.push(p);
  p.on('pageerror', e => hibak.push(email + ': ' + e.message));
  p.on('console', m => { if (m.type() === 'warning' && m.text().includes('Írási hiba')) console.log('      [' + email + '] ' + m.text()); if (m.type() === 'error' && !/PERMISSION_DENIED|permission/i.test(m.text())) hibak.push(email + ' console: ' + m.text()); });
  p.on('dialog', d => d.accept(p.__valasz || undefined));
  await p.goto('http://localhost:5055/index.html?emu=1');
  if (email) { await p.waitForFunction(() => window.__tesztBelepes); await p.evaluate(([e, n]) => window.__tesztBelepes(e, n), [email, nev]); }
  return p;
}
const lathato = (p, s) => p.locator(s).first().waitFor({ state: 'visible', timeout: 8000 });
const szoveg = async (p, s) => (await p.locator(s).first().innerText()).replace(/\s+/g, ' ').trim();
function elvar(a, b, m) { if (a !== b) throw new Error(`${m}: várt „${b}”, kapott „${a}”`); }
function tartalmaz(a, b, m) { if (!String(a).includes(b)) throw new Error(`${m}: „${b}” nincs benne ebben: „${a}”`); }

// ---------------------------------------------------------------------------
const kulso = await oldal(null);
await t('belépő oldal látszik', () => lathato(kulso, 'text=Belépés Google fiókkal'));
await t('súgó a belépő oldalon (belépés + telepítés)', async () => {
  await kulso.click('[data-sugo="belepes,telepites"]');
  await lathato(kulso, 'dialog h2:has-text("Belépés")');
  await lathato(kulso, 'dialog h2:has-text("Telepítés a telefonra")');
  elvar(await kulso.locator('dialog [data-teljes-sugo]').count(), 0, 'belépés előtt nincs Teljes súgó gomb');
  await kulso.click('dialog [data-bezar]');
  elvar(await kulso.locator('dialog[open]').count(), 0, 'ablak bezárult');
});

const idegen = await oldal('idegen@pelda.hu', 'Idegen');
await t('idegen: "Nincs hozzáférésed"', () => lathato(idegen, 'text=Nincs hozzáférésed'));

const admin = await oldal('admin@pelda.hu', 'Admin');
await t('admin belép, üdvözlő oldal', () => lathato(admin, 'text=Szia, Admin!'));
await t('admin: új lista létrehozása', async () => {
  await admin.click('.oldalsav >> text=Új lista');
  await admin.fill('dialog [name=nev]', 'Heti nagybevásárlás');
  await admin.click('dialog >> text=Létrehozás');
  await lathato(admin, 'h1:has-text("Heti nagybevásárlás")');
});
await t('üres lista: nincs előre megírt javaslat', async () => {
  await admin.click('#gyors'); await admin.fill('#gyors', 'p');
  elvar(await admin.locator('.javaslat').count(), 0, 'javaslatok száma');
  await admin.fill('#gyors', '');
});
await t('gyors felvétel: Kenyér', async () => {
  await admin.fill('#gyors', 'Kenyér'); await admin.press('#gyors', 'Enter');
  await lathato(admin, '.tetel .nev:has-text("Kenyér")');
});
await t('új közös kategória a szerkesztőből + részletes tétel', async () => {
  await admin.click('[data-akcio=uj-tetel]');
  await admin.fill('dialog [name=nev]', 'Paradicsom');
  await admin.fill('dialog [name=mennyiseg]', '1');
  await admin.fill('dialog [name=egyseg]', 'kg');
  admin.__valasz = 'Zöldség, gyümölcs';
  await admin.selectOption('dialog [name=kategoriaId]', '__uj');
  await admin.waitForTimeout(300);
  await admin.fill('dialog [name=aruhaz]', 'Piac');
  await admin.fill('dialog [name=alkalom]', 'Karácsony');
  await admin.fill('dialog [name=megjegyzes]', 'a koktélból');
  await admin.click('dialog >> text=Mentés');
  await lathato(admin, 'h2.csoport-cim:has-text("Zöldség, gyümölcs")');
});
await t('második Paradicsom: korábbi adatok kitöltődnek (egység, kategória, áruház)', async () => {
  await admin.click('[data-akcio=uj-tetel]');
  await admin.fill('dialog [name=nev]', 'paradicsom ');
  await admin.locator('dialog [name=nev]').dispatchEvent('change');
  elvar(await admin.inputValue('dialog [name=egyseg]'), 'kg', 'egység');
  elvar(await admin.inputValue('dialog [name=aruhaz]'), 'Piac', 'áruház');
  await admin.fill('dialog [name=mennyiseg]', '2,5');
  await admin.click('dialog >> text=Mentés');
});
await t('harmadik Paradicsom db-ban, alkalom: Vasárnapi ebéd', async () => {
  await admin.click('[data-akcio=uj-tetel]');
  await admin.fill('dialog [name=nev]', 'PARADICSOM');
  await admin.fill('dialog [name=mennyiseg]', '3');
  await admin.fill('dialog [name=egyseg]', 'db');
  await admin.fill('dialog [name=alkalom]', 'Vasárnapi ebéd');
  await admin.click('dialog >> text=Mentés');
  await admin.waitForTimeout(300);
  elvar(await admin.locator('.tetel .nev:text-is("Paradicsom"), .tetel .nev:text-is("paradicsom"), .tetel .nev:text-is("PARADICSOM")').count(), 3, 'paradicsom sorok összevonás nélkül');
});
await t('"kifli krumpli" nem vonódik össze a "krumpli"-val', async () => {
  for (const n of ['krumpli', 'kifli krumpli']) { await admin.fill('#gyors', n); await admin.press('#gyors', 'Enter'); await admin.waitForTimeout(150); }
});
await t('beállítás: összevonás + ár bekapcsolása', async () => {
  await admin.click('[data-akcio=beallitasok]');
  await admin.check('dialog [name=osszevonas]');
  await admin.check('dialog [name=arKapcsolo]');
  await admin.click('dialog >> text=Mentés');
  await lathato(admin, '.tetel.csoport .nev:has-text("×3")');
});
await t('összevont sor: 3,5 kg + 3 db', async () => {
  tartalmaz(await szoveg(admin, '.tetel.csoport .reszlet'), '3,5 kg + 3 db', 'összeg');
  elvar(await admin.locator('.tetel.csoport').count(), 1, 'csak egy összevont csoport (krumpli külön)');
});
await t('összevont sor lenyitása: 3 altétel', async () => {
  await admin.click('.tetel.csoport [data-akcio=nyit]');
  await lathato(admin, '.csoport-tagok .tetel');
  elvar(await admin.locator('.csoport-tagok .tetel').count(), 3, 'altételek');
});
await t('szűrés alkalomra: Karácsony', async () => {
  await admin.selectOption('[data-szuro=alkalom]', 'karácsony');
  await admin.waitForTimeout(200);
  tartalmaz(await szoveg(admin, '.ful.aktiv'), '1', 'megveendő darab');
  await admin.click('text=Szűrők törlése');
});
await t('pipálás: Kenyér megvéve → Megvett fül', async () => {
  await admin.locator('.tetel:has(.nev:text-is("Kenyér")) .pipa').check();
  await admin.click('[data-ful=megvett]');
  await lathato(admin, '.tetel.megveve .nev:has-text("Kenyér")');
  tartalmaz(await szoveg(admin, '.tetel.megveve .reszlet'), 'Megvette: Admin', 'ki vette');
  await admin.click('[data-ful=megveendo]');
});
await t('ár megadása + összesítő', async () => {
  await admin.click('.tetel-test:has(.nev:text-is("krumpli"))');
  await admin.fill('dialog [name=ar]', '1290');
  await admin.click('dialog >> text=Mentés');
  await admin.waitForTimeout(300);
  tartalmaz((await szoveg(admin, '.osszesito')).replace(/\s/g, ' '), 'Megveendő: 1290 Ft', 'összesítő');
});
await t('kép feltöltése: tömörítés + bélyegkép + nagy kép', async () => {
  await admin.click('.tetel-test:has(.nev:text-is("Kenyér"))').catch(() => {});
  if (!await admin.locator('dialog').count()) { await admin.click('[data-ful=osszes]'); await admin.click('.tetel-test:has(.nev:text-is("Kenyér"))'); }
  await admin.setInputFiles('dialog [name=kep]', '/tmp/teszt-kep.jpg');
  await lathato(admin, 'dialog .kep-elonezet img');
  await admin.click('dialog >> text=Mentés');
  await lathato(admin, '.belyeg img');
  await admin.click('.belyeg');
  await admin.waitForFunction(() => { const i = document.querySelector('dialog .nagy-kep'); return i && i.naturalWidth === 800; }, null, { timeout: 8000 });
  await admin.click('dialog >> text=Bezárás');
  await admin.click('[data-ful=megveendo]');
});
await t('gyakori tétel: gépeléskor felajánlja, egy kattintással visszateszi', async () => {
  await admin.fill('#gyors', 'ken');
  await admin.locator('#gyors').dispatchEvent('input');
  await lathato(admin, '.javaslat:has-text("Kenyér")');
  await admin.click('.javaslat:has-text("Kenyér")');
  await admin.waitForTimeout(300);
  elvar(await admin.locator('.tetel:not(.megveve) .nev:text-is("Kenyér")').count(), 1, 'Kenyér újra megveendő');
});
await admin.screenshot({ path: KEPEK + '/asztali-lista.png', fullPage: true });

await t('bolt-mód: áruház szerint csoportosít', async () => {
  await admin.click('[data-akcio=bolt-mod]');
  await lathato(admin, 'h2.bolt-cim:has-text("Piac")');
  await lathato(admin, 'h2.bolt-cim:has-text("Áruház nélkül")');
  await admin.locator('.bolt-tetel:has-text("krumpli") .pipa').first().check();
  await admin.waitForTimeout(300);
  await lathato(admin, '.bolt-tetel.megveve:has-text("krumpli")'); // pipálva is látszik, áthúzva
  await admin.screenshot({ path: KEPEK + '/asztali-boltmod.png' });
  await admin.click('text=Kilépés');
});

await t('megosztás Annával szerkesztőként', async () => {
  await admin.click('[data-akcio=beallitasok]');
  await admin.selectOption('dialog [data-uj-tag]', 'anna@pelda.hu');
  await admin.click('dialog [data-tag-hozzaad]');
  await admin.click('dialog >> text=Mentés');
  await admin.waitForTimeout(400);
});

const anna = await oldal('anna@pelda.hu', 'Anna', { width: 390, height: 844 });
await t('Anna (mobil) látja a megosztott listát', async () => {
  await lathato(anna, '[data-akcio=menu]');
  await anna.click('.fejlec [data-akcio=menu]');
  await anna.click('.oldalsav >> text=Heti nagybevásárlás');
  await lathato(anna, 'h1:has-text("Heti nagybevásárlás")');
  tartalmaz(await szoveg(anna, '.lista-fej .halvany'), 'Szerkesztő', 'szerep');
});
await t('Anna felvesz egy tételt, az admin azonnal látja', async () => {
  await anna.fill('#gyors', 'Tej'); await anna.press('#gyors', 'Enter');
  await lathato(admin, '.tetel .nev:text-is("Tej")');
});
await t('Anna előzményei nem látszanak az adminnál ("Tej" javaslat nincs)', async () => {
  await admin.fill('#gyors', 'te'); await admin.locator('#gyors').dispatchEvent('input');
  elvar(await admin.locator('.javaslat:has-text("Tej")').count(), 0, 'Tej javaslat'); await admin.fill('#gyors', '');
});
await t('mobilon nincs vízszintes kilógás', async () => {
  const r = await anna.evaluate(() => { const r = []; document.querySelectorAll('body *').forEach(e => { const b = e.getBoundingClientRect(); if (b.right > innerWidth + 1) r.push(e.tagName + '.' + e.className + ' ' + Math.round(b.right)); }); return [document.documentElement.scrollWidth, document.querySelector('.tartalom').offsetWidth, document.querySelector('.szurok').scrollWidth, r.slice(0, 8)]; });
  if (r[0] > 391) throw new Error('szélesség ' + JSON.stringify(r));
});
await anna.screenshot({ path: KEPEK + '/mobil-lista.png', fullPage: true });
await t('Anna saját, meg nem osztott listája', async () => {
  await anna.click('.fejlec [data-akcio=menu]');
  await anna.click('.oldalsav >> text=Új lista');
  await anna.fill('dialog [name=nev]', 'Ajándékok');
  await anna.click('dialog >> text=Létrehozás');
  await lathato(anna, 'h1:has-text("Ajándékok")');
  await anna.fill('#gyors', 'Titkos ajándék'); await anna.press('#gyors', 'Enter');
  await anna.waitForTimeout(500);
});
await t('az admin NEM látja Anna ajándéklistáját', async () => {
  elvar(await admin.locator('.oldalsav >> text=Ajándékok').count(), 0, 'Ajándékok az admin oldalsávjában');
});
await t('mobil szerkesztő ablak', async () => {
  await anna.click('[data-akcio=uj-tetel]');
  await lathato(anna, 'dialog [name=nev]');
  await anna.screenshot({ path: KEPEK + '/mobil-szerkeszto.png' });
  await anna.click('dialog >> text=Mégse');
});

await t('admin oldal: fehérlista felvétel', async () => {
  await admin.click('.oldalsav >> text=Admin');
  await admin.fill('[name=nev]', 'Bence'); await admin.fill('[name=email]', 'Bence@Pelda.hu');
  await admin.click('form[data-akcio=feher-felvesz] button');
  await lathato(admin, 'td:text-is("bence@pelda.hu")');
});
await t('admin oldal: kategória lent/fent, export', async () => {
  await lathato(admin, '.kat-lista li:has-text("Zöldség, gyümölcs")');
  const [dl] = await Promise.all([admin.waitForEvent('download'), admin.click('text=Export JSON')]);
  const json = JSON.parse(await readFile(await dl.path(), 'utf8'));
  elvar(json.listak.length, 1, 'exportált listák (csak a látható)');
  elvar(json.listak[0].tetelek.length >= 7, true, 'exportált tételek');
});
await admin.screenshot({ path: KEPEK + '/asztali-admin.png', fullPage: true });

await t('lezárás: nagy kép törlődik, csak olvasható', async () => {
  await admin.click('.oldalsav >> text=Heti nagybevásárlás');
  await admin.click('[data-akcio=beallitasok]');
  await admin.click('dialog [data-lezar]');
  await lathato(admin, 'text=Lezárva · csak olvasható').catch(() => { throw new Error('nincs Lezárva felirat'); });
  elvar(await admin.locator('#gyors').count(), 0, 'gyors felvétel eltűnt');
  elvar(await admin.locator('.pipa:not([disabled])').count(), 0, 'pipák tiltva');
  await lathato(admin, '.oldalsav .cimke:has-text("Archív")').catch(() => { throw new Error('nincs Archív csoport'); });
  await admin.click('[data-ful=osszes]');
  await lathato(admin, '.belyeg img').catch(() => { throw new Error('nincs bélyegkép'); }); // bélyegkép megmaradt
  await admin.click('.belyeg');
  await lathato(admin, 'text=Lezárt lista: csak a kis kép maradt meg.');
  await admin.click('dialog >> text=Bezárás');
});
await t('Anna sem szerkesztheti a lezárt listát', async () => {
  await anna.click('.fejlec [data-akcio=menu]');
  await anna.click('.oldalsav >> text=Heti nagybevásárlás');
  await lathato(anna, 'text=Lezárva · csak olvasható');
  elvar(await anna.locator('#gyors').count(), 0, 'Annánál nincs gyors felvétel');
});
await t('újranyitás', async () => {
  await admin.click('[data-akcio=beallitasok]');
  await admin.click('dialog [data-ujranyit]');
  await lathato(admin, '#gyors');
});

// ---- Súgó ----
await t('súgó: minden „?” gombhoz van szöveg (lista, tétel, beállítások)', async () => {
  const ellenoriz = async (hol) => {
    const kulcsok = await admin.locator('[data-sugo]').evaluateAll(g => g.map(x => x.dataset.sugo));
    if (!kulcsok.length) throw new Error(hol + ': nincs súgó gomb');
    const ures = await admin.evaluate((k) => k.filter(x => !document.querySelector(`[data-sugo="${x}"]`).getAttribute('aria-label').startsWith('Súgó: ')), kulcsok);
    elvar(ures.length, 0, hol + ': cím nélküli súgó gomb');
    return kulcsok;
  };
  const lista = await ellenoriz('lista');
  for (const k of ['uj-lista', 'listak', 'boltmod', 'fulek', 'szures', 'rendezes', 'gyors']) if (!lista.includes(k)) throw new Error('lista nézetben hiányzik: ' + k);
  await admin.click('.tetel-test:has-text("Tej")');
  await lathato(admin, 'dialog [name=nev]');
  const tetel = await ellenoriz('tétel');
  await admin.screenshot({ path: KEPEK + '/sugo-tetel.png' });
  for (const k of ['tetel', 'nev', 'mennyiseg', 'kategoria', 'aruhaz', 'alkalom', 'megjegyzes', 'link', 'kep', 'megveve']) if (!tetel.includes(k)) throw new Error('tétel ablakban hiányzik: ' + k);
  await admin.click('dialog >> text=Mégse');
  await admin.click('[data-akcio=beallitasok]');
  await lathato(admin, 'dialog h2:has-text("Lista beállításai")');
  const beall = await ellenoriz('beállítások');
  await admin.screenshot({ path: KEPEK + '/sugo-beallitasok.png' });
  for (const k of ['lista-nev', 'tagok', 'arak', 'osszevonas', 'hasznalt-kat', 'sajat-kat', 'lezaras', 'torles']) if (!beall.includes(k)) throw new Error('beállításokban hiányzik: ' + k);
});
await t('súgó: a „?” nem kapcsolja át a jelölőnégyzetet, a beállítás ablak nyitva marad', async () => {
  const elotte = await admin.locator('dialog [name=osszevonas]').isChecked();
  await admin.click('dialog [data-sugo=osszevonas]');
  await lathato(admin, 'dialog h2:has-text("Azonos nevű tételek összevonása")');
  await admin.screenshot({ path: KEPEK + '/sugo-ablak.png' });
  await admin.click('dialog[open] >> nth=-1 >> [data-bezar]');
  elvar(await admin.locator('dialog [name=osszevonas]').isChecked(), elotte, 'összevonás kapcsoló változatlan');
  await lathato(admin, 'dialog h2:has-text("Lista beállításai")');
  await admin.click('dialog >> text=Mégse');
});
await t('súgó: a tétel ablakban a „?” nem nyitja le a kategóriát, és megjelenik a szöveg', async () => {
  await admin.click('.tetel-test:has-text("Tej")');
  await admin.click('dialog [data-sugo=kategoria]');
  await lathato(admin, 'dialog h2:has-text("Kategória")');
  tartalmaz(await admin.locator('dialog[open] >> nth=-1').innerText(), 'Új közös kategória', 'kategória súgó szövege');
  await admin.click('dialog[open] >> nth=-1 >> [data-bezar]');
  await lathato(admin, 'dialog [name=nev]');
  await admin.click('dialog >> text=Mégse');
});
await t('súgó oldal: fejléc gomb, fejezetek, admin fejezet csak adminnak', async () => {
  await admin.click('.fejlec .sugo-fej');
  await lathato(admin, 'h1:has-text("Súgó")');
  const fej = await admin.locator('.sugo-fejezet h2').allInnerTexts();
  elvar(fej.join('|'), 'Első lépések|Listák|Tételek|Táblázatok|Nézet és vásárlás|Lista beállításai|Admin|Ha valami nem megy', 'fejezetek');
  elvar(await admin.locator('.sugo-pont').count(), 47, 'súgópontok száma');
  await anna.click('.fejlec .sugo-fej');
  await lathato(anna, 'h1:has-text("Súgó")');
  elvar((await anna.locator('.sugo-fejezet h2').allInnerTexts()).includes('Admin'), false, 'Anna nem látja az Admin fejezetet');
  await anna.screenshot({ path: KEPEK + '/sugo-mobil.png' });
  const szeles = await anna.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  elvar(szeles <= 0, true, 'mobilon a súgó oldal nem lóg ki');
  await anna.goBack();
});
await t('súgó: „Teljes súgó” gomb az ablakból a súgó oldalra visz', async () => {
  await admin.goBack();
  await lathato(admin, '[data-sugo=rendezes]');
  await admin.click('[data-sugo=rendezes]');
  await admin.click('dialog [data-teljes-sugo]');
  await lathato(admin, 'h1:has-text("Súgó")');
  elvar(await admin.locator('dialog[open]').count(), 0, 'ablak bezárult');
  await admin.screenshot({ path: KEPEK + '/sugo-oldal.png' });
  await admin.goBack();
});

// ---- Importálás fájlból ----
const IMPORT = join(GYOKER, 'teszt/import');
await t('import Excelből: előnézet, hibás sorok, ismeretlen kategória, kijelölés', async () => {
  await lathato(admin, '[data-akcio=import]');
  await admin.click('[data-akcio=import]');
  await lathato(admin, 'dialog h2:has-text("Importálás")');
  await admin.setInputFiles('dialog [data-import-fajl]', join(IMPORT, 'lista.xlsx'));
  await lathato(admin, '.import-osszegzo');
  tartalmaz(await szoveg(admin, '.import-osszegzo'), 'Excel · 5 sor · 3 felvehető · 2 hibás', 'összegzés');
  elvar(await admin.locator('.import-kat').count(), 1, 'egy ismeretlen kategória (Tejtermék = tejtermék)');
  elvar(await admin.locator('.import-sor.hibas input:checked').count(), 0, 'hibás sor nincs kijelölve');
  elvar(await admin.locator('dialog [data-import-ok]').innerText(), '3 tétel felvétele', 'gomb felirat');
  await admin.click('.import-sor:has-text("Bors") input');
  elvar(await admin.locator('dialog [data-import-ok]').innerText(), '2 tétel felvétele', 'gomb felirat kivétel után');
  await admin.screenshot({ path: KEPEK + '/import-elonezet.png' });
  await admin.click('dialog [data-import-ok]');
  await lathato(admin, '#uzenet:has-text("2 tétel felvéve.")');
  await admin.click('[data-ful=osszes]');
  await lathato(admin, '.tetel-test:has-text("Alma")');
  await lathato(admin, '.csoport-cim:has-text("Tejtermék")'); // az új közös kategória létrejött, a Vaj alatta van
  tartalmaz(await szoveg(admin, '.kartya:below(.csoport-cim:has-text("Tejtermék"))'), 'Vaj', 'Vaj a Tejtermék alatt');
  elvar(await admin.locator('.tetel-test:has-text("Bors")').count(), 0, 'Bors nem került fel');
  elvar(await admin.locator('.tetel-test:has-text("Liszt")').count(), 0, 'hibás Liszt nem került fel');
});
await t('import Wordből (sima sorok) „Kategória nélkül” nélkül is: Anna szerkesztőként', async () => {
  if (!(await anna.locator('h1:has-text("Heti nagybevásárlás")').isVisible())) {
    await anna.click('.fejlec [data-akcio=menu]');
    await anna.click('.oldalsav >> text=Heti nagybevásárlás');
  }
  await lathato(anna, '[data-akcio=import]');
  await anna.click('[data-akcio=import]');
  await anna.setInputFiles('dialog [data-import-fajl]', join(IMPORT, 'sorok.docx'));
  await lathato(anna, '.import-osszegzo');
  tartalmaz(await szoveg(anna, '.import-osszegzo'), 'Word sorok · 3 sor · 3 felvehető', 'összegzés');
  await anna.screenshot({ path: KEPEK + '/import-mobil.png' });
  await anna.click('dialog [data-import-ok]');
  await lathato(anna, '#uzenet:has-text("3 tétel felvéve.")');
  await lathato(admin, '.tetel-test:has-text("Tej 2 liter")'); // az adminnál is azonnal megjelenik
});
await t('import: ismeretlen kategória „Kategória nélkül” választással nem hoz létre kategóriát', async () => {
  await admin.click('[data-akcio=import]');
  await admin.setInputFiles('dialog [data-import-fajl]', join(IMPORT, 'tabla.docx'));
  await lathato(admin, '.import-osszegzo');
  elvar(await admin.locator('.import-kat').count(), 0, 'nincs ismeretlen kategória a táblázatban');
  await admin.click('dialog [data-import-ok]');
  await lathato(admin, '#uzenet:has-text("2 tétel felvéve.")');
  await lathato(admin, '.tetel-test:has-text("Dió")');
  await admin.click('[data-akcio=import]');
  await admin.setInputFiles('dialog [data-import-fajl]', join(IMPORT, 'kategoria.csv'));
  await lathato(admin, '.import-kat:has-text("Háztartás")');
  await admin.selectOption('dialog [data-ujkat]', 'ures');
  await admin.click('dialog [data-import-ok]');
  await lathato(admin, '#uzenet:has-text("1 tétel felvéve.")');
  await lathato(admin, '.tetel-test:has-text("Szivacs")');
  elvar(await admin.locator('.csoport-cim:has-text("Háztartás")').count(), 0, 'nem jött létre Háztartás kategória');
});
if (existsSync(join(IMPORT, 'privat'))) await t('import sütis Excelből: hozzávalók + Egyéb blokk, figyelmeztetés, közös alkalom', async () => {
  await admin.click('[data-akcio=import]');
  await admin.setInputFiles('dialog [data-import-fajl]', join(IMPORT, 'privat/suti.xlsx'));
  await lathato(admin, '.import-osszegzo');
  tartalmaz(await szoveg(admin, '.import-osszegzo'), 'Excel sütemény-táblázat · 27 sor · 27 felvehető', 'összegzés');
  tartalmaz(await szoveg(admin, 'dialog'), 'Nincs mértékegység sor', 'mértékegység figyelmeztetés látszik');
  elvar(await admin.locator('.import-blokk').count(), 2, 'két blokk');
  elvar(await admin.locator('[data-import-felismeres]').count(), 0, 'Excelnél nincs felismerés kapcsoló');
  await admin.click('.import-blokk:has-text("Egyéb") input');
  elvar(await admin.locator('dialog [data-import-ok]').innerText(), '11 tétel felvétele', 'Egyéb blokk kivéve');
  await admin.fill('dialog [data-import-alkalom]', 'Sütés');
  await admin.screenshot({ path: KEPEK + '/import-suti.png' });
  await admin.click('dialog [data-import-ok]');
  await lathato(admin, '#uzenet:has-text("11 tétel felvéve.")');
  await lathato(admin, '.tetel-test:has-text("liszt")');
  tartalmaz(await szoveg(admin, '.kartya:has(.tetel-test:has-text("liszt"))'), '551', 'liszt mennyisége');
  tartalmaz(await szoveg(admin, '.kartya:has(.tetel-test:has-text("liszt"))'), 'Sütés', 'közös alkalom');
  elvar(await admin.locator('.tetel-test:has-text("fahéj")').count(), 0, 'Egyéb nem került fel');
});
if (existsSync(join(IMPORT, 'privat'))) await t('import szabad szöveges Wordből: blokkok, hosszú sor kivéve, felismerés ki-be', async () => {
  await admin.click('[data-akcio=import]');
  await admin.setInputFiles('dialog [data-import-fajl]', join(IMPORT, 'privat/december.docx'));
  await lathato(admin, '.import-osszegzo');
  tartalmaz(await szoveg(admin, '.import-osszegzo'), 'Word sorok', 'összegzés');
  elvar(await admin.locator('.import-blokk').count(), 7, 'hét blokk');
  elvar(await admin.locator('.import-sor:has(.figyelmeztetes-szoveg) input:checked').count(), 0, 'hosszú sorok nincsenek kijelölve');
  tartalmaz(await szoveg(admin, '.import-sor:has-text("savanyú káposzta")'), '5 kg', 'sor eleji mennyiség');
  tartalmaz(await szoveg(admin, '.import-sor:has-text("receptben: 4 ek")'), 'vaj', 'konyhai mérték megjegyzésben');
  await admin.screenshot({ path: KEPEK + '/import-word-blokkok.png' });
  await admin.click('[data-import-felismeres]');
  await lathato(admin, '.import-sor:has-text("5 kg savanyú káposzta")');
  await admin.click('[data-import-felismeres]');
  await lathato(admin, '.import-sor .nev:text-is("savanyú káposzta")');
  for (const b of [1, 3, 4, 5, 6, 7]) await admin.click(`.import-blokk:has-text("${b}. blokk") input`);
  const gomb = await admin.locator('dialog [data-import-ok]').innerText();
  elvar(/^\d+ tétel felvétele$/.test(gomb), true, 'csak a 2. blokk marad: ' + gomb);
  await admin.click('dialog [data-import-ok]');
  await lathato(admin, '#uzenet:has-text("tétel felvéve.")');
  await lathato(admin, '.tetel-test:has-text("savanyú káposzta")');
  elvar(await admin.locator('.tetel-test:has-text("tarotkártya")').count(), 0, 'a 7. blokk nem került fel');
});
await t('import: régi .xls fájlnál érthető hibaüzenet, nincs felvétel', async () => {
  await admin.click('[data-akcio=import]');
  await admin.setInputFiles('dialog [data-import-fajl]', join(IMPORT, 'regi.xls'));
  await lathato(admin, 'dialog .hiba-szoveg:has-text(".xlsx vagy .docx")');
  elvar(await admin.locator('dialog [data-import-ok]').isDisabled(), true, 'felvétel gomb tiltva');
  await admin.click('dialog >> text=Mégse');
});

// ---- Beépített táblázatok ----
const fo = (r, c) => `[data-hely=fo] td[data-r="${r}"][data-c="${c}"]`;
const egy = (r, c) => `[data-hely=egyeb] td[data-r="${r}"][data-c="${c}"]`;
const cella = async (p, sel) => (await p.locator(sel).innerText()).trim();
const beilleszt = (p, szoveg) => p.evaluate((sz) => { const dt = new DataTransfer(); dt.setData('text/plain', sz);
  document.activeElement.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true })); }, szoveg);
const osszesen = async (p, c) => (await p.locator(`[data-hely=fo] tfoot td:nth-of-type(${c + 1})`).innerText()).replace(/\s+/g, ' ').trim();
let tablaUrl = '';
await t('táblázat: új sütis táblázat a Táblázatok ablakból', async () => {
  if (!(await admin.locator('h1:has-text("Heti nagybevásárlás")').isVisible())) await admin.click('.oldalsav >> text=Heti nagybevásárlás');
  await admin.click('[data-akcio=tablazatok]');
  await lathato(admin, 'dialog h2:has-text("Táblázatok")');
  tartalmaz(await szoveg(admin, 'dialog .tabla-lista'), 'még nincs táblázat', 'üres lista');
  await admin.click('dialog [data-uj-tabla]'); // név nélkül nem engedi
  await lathato(admin, '#uzenet:has-text("Adj nevet")');
  await admin.fill('dialog [data-uj-tabla-nev]', 'Karácsonyi sütik');
  await admin.check('dialog [name=tipus][value=suti]');
  await admin.click('dialog [data-uj-tabla]');
  await lathato(admin, 'h1:has-text("Karácsonyi sütik")');
  await lathato(admin, '[data-hely=fo] table.racs');
  await lathato(admin, '[data-hely=egyeb] table.racs');
  tablaUrl = admin.url();
  tartalmaz(await cella(admin, fo(0, 0)), 'Hozzávaló', 'fix felirat');
});
await t('táblázat: gépelés, Tab, Enter, mértékegység sor, automatikus Összesen', async () => {
  await admin.click(fo(0, 1)); await admin.keyboard.type('liszt'); await admin.keyboard.press('Tab');
  await admin.keyboard.type('tojás'); await admin.keyboard.press('Enter');
  await admin.click(fo(1, 1)); await admin.keyboard.type('dkg'); await admin.keyboard.press('Enter');
  await admin.click(fo(2, 0));
  for (const [x, utana] of [['linzer', 'Tab'], ['50', 'Tab'], ['2', 'Enter']]) { await admin.keyboard.type(x); await admin.keyboard.press(utana); }
  await admin.click(fo(3, 0));
  for (const [x, utana] of [['zserbó', 'Tab'], ['25,5', 'Tab'], ['3', 'Enter']]) { await admin.keyboard.type(x); await admin.keyboard.press(utana); }
  elvar(await cella(admin, fo(0, 2)), 'tojás', 'Tab után jobbra írt');
  elvar(await cella(admin, fo(3, 1)), '25,5', 'zserbó liszt');
  elvar(await osszesen(admin, 1), '75,5 dkg', 'liszt összesen');
  elvar(await osszesen(admin, 2), '5', 'tojás összesen');
  await lathato(admin, '[data-mentes]:has-text("Mentve")');
});
await t('táblázat: nyilak, F2 javítás, Esc elvetés, nem szám cella jelzése', async () => {
  await admin.click(fo(2, 1));
  await admin.keyboard.press('ArrowRight'); await admin.keyboard.press('ArrowLeft');
  await admin.keyboard.press('F2'); await admin.keyboard.type('0'); await admin.keyboard.press('Escape');
  elvar(await cella(admin, fo(2, 1)), '50', 'Esc után változatlan');
  await admin.keyboard.press('F2'); await admin.keyboard.press('Backspace'); await admin.keyboard.press('Backspace');
  await admin.keyboard.type('48'); await admin.keyboard.press('Enter');
  elvar(await cella(admin, fo(2, 1)), '48', 'F2 javítás');
  elvar(await osszesen(admin, 1), '73,5 dkg', 'új összesen');
  await admin.click(fo(2, 3)); await admin.keyboard.type('kb'); await admin.keyboard.press('Enter');
  await lathato(admin, fo(2, 3) + '.nem-szam');
  await admin.click(fo(2, 3)); await admin.keyboard.press('Delete');
  elvar(await admin.locator(fo(2, 3) + '.nem-szam').count(), 0, 'törlés után nincs jelzés');
});
await t('táblázat: Ctrl+C a vágólapra, beillesztés Excel-formában az Egyéb részbe', async () => {
  await admin.context().grantPermissions(['clipboard-read', 'clipboard-write'], { origin: 'http://localhost:5055' });
  await admin.click(fo(2, 0)); await admin.keyboard.press('Shift+ArrowRight'); await admin.keyboard.press('Shift+ArrowDown');
  await admin.keyboard.press('Control+c');
  elvar(await admin.evaluate(() => navigator.clipboard.readText()), 'linzer\t48\nzserbó\t25,5', 'vágólap');
  await admin.click(egy(0, 0));
  await beilleszt(admin, 'fahéj\t1 cs\tSpar\r\nvaníliás cukor\t10\tTesco\r\n');
  elvar(await cella(admin, egy(1, 0)), 'vaníliás cukor', 'beillesztett név');
  elvar(await cella(admin, egy(1, 2)), 'Tesco', 'beillesztett Hol');
  // Ctrl+V a saját másolásból (valódi vágólap)
  await admin.click(egy(3, 0)); await admin.keyboard.press('Control+v');
  elvar(await cella(admin, egy(4, 0)), 'zserbó', 'Ctrl+V');
  await admin.keyboard.press('Control+z');
  elvar(await cella(admin, egy(4, 0)), '', 'Ctrl+Z visszavonta');
  await admin.keyboard.press('Control+y');
  elvar(await cella(admin, egy(4, 0)), 'zserbó', 'Ctrl+Y újra');
  await admin.keyboard.press('Control+z');
});
await t('táblázat: sor beszúrása és törlése, visszavonás gombbal', async () => {
  await admin.click(fo(2, 0));
  await admin.click('[data-tabla=sor-be]');
  elvar(await cella(admin, fo(3, 0)), 'linzer', 'linzer lejjebb került');
  elvar(await cella(admin, fo(2, 0)), '', 'üres sor');
  await admin.click('[data-tabla=vissza]');
  elvar(await cella(admin, fo(2, 0)), 'linzer', 'visszavonva');
  await admin.click(fo(1, 0)); await admin.click('[data-tabla=sor-ki]');
  await lathato(admin, '#uzenet:has-text("nem törölhető")');
});
await t('táblázat: Anna (mobil) élőben látja, és ő is szerkeszthet', async () => {
  await anna.goto(tablaUrl);
  await lathato(anna, fo(2, 0) + ':has-text("linzer")');
  await anna.click(egy(2, 0)); await anna.click(egy(2, 0)); // második koppintás: javítás
  await anna.keyboard.type('mák'); await anna.keyboard.press('Enter');
  await lathato(admin, egy(2, 0) + ':has-text("mák")');
  await anna.screenshot({ path: KEPEK + '/tabla-mobil.png' });
  const kilog = await anna.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  elvar(kilog <= 1, true, 'mobilon nincs vízszintes kilógás: ' + kilog);
});
await t('táblázat: Felvétel a listára → ✓ jelek, második felvételnél csak a módosult', async () => {
  await admin.screenshot({ path: KEPEK + '/tabla-suti.png' });
  await admin.click('[data-tabla=felvetel]');
  await lathato(admin, 'dialog h2:has-text("Felvétel a listára")');
  tartalmaz(await szoveg(admin, '.import-osszegzo'), 'Sütis táblázat · Karácsonyi sütik · 5 sor · 5 felvehető', 'összegzés');
  tartalmaz(await szoveg(admin, '.import-sor:has-text("liszt")'), '73,5 dkg', 'liszt');
  tartalmaz(await szoveg(admin, '.import-sor:has-text("tojás")'), '5 db', 'tojás db');
  tartalmaz(await szoveg(admin, '.import-sor:has-text("fahéj")'), 'Spar', 'Hol → áruház');
  await admin.screenshot({ path: KEPEK + '/tabla-felvetel.png' });
  await admin.click('dialog [data-import-ok]');
  await lathato(admin, '#uzenet:has-text("5 tétel felvéve.")');
  await lathato(admin, '[data-hely=fo] tfoot .felvett-jel');
  elvar(await admin.locator('.felvett-jel:not(.modosult)').count(), 5, '5 ✓ jel');
  await admin.click(fo(2, 1)); await admin.keyboard.type('50'); await admin.keyboard.press('Enter');
  await lathato(admin, '[data-hely=fo] tfoot .felvett-jel.modosult');
  await admin.click('[data-tabla=felvetel]');
  await lathato(admin, '.import-osszegzo');
  elvar(await admin.locator('dialog [data-import-ok]').innerText(), '1 tétel felvétele', 'csak a módosult van kijelölve');
  tartalmaz(await szoveg(admin, '.import-sor:has-text("liszt")'), 'korábban: 73,5 dkg', 'korábbi érték');
  tartalmaz(await szoveg(admin, '.import-sor:has-text("tojás")'), 'Már felvéve', 'változatlan jelzés');
  await admin.click('dialog >> text=Mégse');
  await admin.goto(tablaUrl.replace(/\/t\/.*$/, ''));
  await lathato(admin, '.tetel-test:has-text("liszt")');
  await lathato(admin, '[data-akcio=tablazatok] .szamlalo:has-text("1")');
});
let letoltott = '';
await t('táblázat: letöltés .xlsx, majd betöltés Excelből új táblázatba', async () => {
  await admin.goto(tablaUrl);
  await lathato(admin, '[data-tabla=letoltes]');
  const [dl] = await Promise.all([admin.waitForEvent('download'), admin.click('[data-tabla=letoltes]')]);
  elvar(dl.suggestedFilename(), 'Karácsonyi sütik.xlsx', 'fájlnév');
  letoltott = KEPEK + '/karacsonyi-sutik.xlsx';
  await dl.saveAs(letoltott);
  await admin.click('a.vissza-link');
  await admin.click('[data-akcio=tablazatok]');
  await admin.setInputFiles('dialog [data-tabla-betolt]', letoltott);
  await lathato(admin, 'h1:has-text("karacsonyi-sutik")');
  await lathato(admin, 'dialog h2:has-text("Betöltve: Sütis táblázat")');
  await admin.click('dialog >> text=Rendben');
  await lathato(admin, fo(3, 0) + ':has-text("zserbó")');
  elvar(await osszesen(admin, 1), '75,5 dkg', 'betöltött összesen');
  elvar(await cella(admin, egy(0, 2)), 'Spar', 'Egyéb Hol');
});
await t('táblázat: másolat mennyiségek nélkül, majd törlés', async () => {
  await admin.click('[data-tabla=masolat]');
  await admin.fill('dialog [name=nev]', 'Sütik 2027');
  await admin.click('dialog >> text=Másolat készítése');
  await lathato(admin, 'h1:has-text("Sütik 2027")');
  elvar(await cella(admin, fo(2, 0)), 'linzer', 'sütemény maradt');
  elvar(await cella(admin, fo(1, 1)), 'dkg', 'mértékegység maradt');
  elvar(await cella(admin, fo(2, 1)), '', 'mennyiség üres');
  elvar(await cella(admin, egy(0, 0)), 'fahéj', 'Egyéb név maradt');
  elvar(await cella(admin, egy(0, 1)), '', 'Egyéb mennyiség üres');
  await admin.click('[data-tabla=torles]');
  await lathato(admin, 'h1:has-text("Heti nagybevásárlás")');
  await lathato(admin, '[data-akcio=tablazatok] .szamlalo:has-text("2")');
});
await t('táblázat: lista-táblázat és felvétel („2 kg” szétválik)', async () => {
  await admin.click('[data-akcio=tablazatok]');
  await admin.fill('dialog [data-uj-tabla-nev]', 'Hétvége');
  await admin.click('dialog [data-uj-tabla]');
  await lathato(admin, '[data-hely=fo] th:has-text("Mértékegység")');
  await admin.click(fo(0, 0));
  for (const [x, utana] of [['Körte', 'Tab'], ['2 kg', 'Tab'], ['', 'Tab'], ['Piac', 'Enter']]) { if (x) await admin.keyboard.type(x); await admin.keyboard.press(utana); }
  await admin.click('[data-tabla=felvetel]');
  tartalmaz(await szoveg(admin, '.import-sor:has-text("Körte")'), '2 kg · Piac', 'körte');
  await admin.click('dialog [data-import-ok]');
  await lathato(admin, '#uzenet:has-text("1 tétel felvéve.")');
  await lathato(admin, '[data-hely=fo] th.sorfej .felvett-jel');
});

// Telepített (főképernyős) app: felugró ablak helyett átirányítással lép be
await t('telepített app: átirányításos Google-belépés', async () => {
  const ctx = await bongeszo.newContext({ viewport: { width: 390, height: 844 } });
  await ctx.route('https://www.gstatic.com/firebasejs/**', async (r) => {
    const fajl = r.request().url().split('/').pop();
    r.fulfill({ status: 200, contentType: 'text/javascript', headers: { 'access-control-allow-origin': '*' }, body: await readFile(join(FB_HELYI, fajl)) });
  });
  await ctx.addInitScript(() => Object.defineProperty(navigator, 'standalone', { get: () => true }));
  const p = await ctx.newPage();
  let felugro = false, gapiTiltva = false;
  p.on('requestfailed', r => { if (r.url().includes('apis.google.com')) gapiTiltva = true; });
  ctx.on('page', () => { felugro = true; });
  p.on('pageerror', e => hibak.push('telepitett: ' + e.message));
  await p.goto('http://localhost:5055/index.html?emu=1');
  await p.click('[data-akcio=belepes]');
  await p.waitForURL(/127\.0\.0\.1:9099\/emulator\/auth\/handler/, { timeout: 8000 });
  elvar(felugro, false, 'nem nyílt felugró ablak');
  await p.click('text=Add new account');
  await p.fill('#email-input', 'anna@pelda.hu');
  await p.fill('#display-name-input', 'Anna');
  await p.click('#sign-in');
  await p.waitForURL(/localhost:5055\/index\.html/, { timeout: 8000 });
  await p.screenshot({ path: KEPEK + '/telepitett-visszaterve.png' });
  // A belépés utolsó lépéséhez a Firebase az apis.google.com-ról tölt segédkódot. Ha a tesztgép ezt nem éri el,
  // a végső ellenőrzés itt nem futtatható (valódi telefonon elérhető) – ezt kiírjuk, nem hallgatjuk el.
  await p.waitForFunction(() => !document.body.innerText.includes('Betöltés…') || document.body.innerText.includes('auth/'), null, { timeout: 10000 }).catch(() => {});
  await p.waitForTimeout(1500);
  const torzs = await p.locator('body').innerText();
  if (gapiTiltva && torzs.includes('auth/internal-error')) {
    console.log('      MEGJEGYZÉS: apis.google.com nem érhető el a tesztgépről – a végső belépés itt nem ellenőrizhető');
  } else {
    // Anna fehérlistás: a belépés után a főoldal jön, nem a „Nincs hozzáférésed” oldal
    await lathato(p, '[data-akcio=menu]');
    elvar(torzs.includes('Nincs hozzáférésed'), false, 'van hozzáférése');
    await p.click('.fejlec [data-akcio=menu]');
    await lathato(p, '.oldalsav >> text=Heti nagybevásárlás'); // Annával megosztott lista látszik
  }
  await p.screenshot({ path: KEPEK + '/telepitett-belepes.png' });
  await ctx.close();
});

console.log('\nOldalhibák: ' + (hibak.length ? '\n  ' + hibak.join('\n  ') : 'nincs'));
console.log(`\n${ok} sikeres, ${hibas} hibás`);
await bongeszo.close(); szerver.close();
process.exit(hibas || hibak.length ? 1 : 0);
