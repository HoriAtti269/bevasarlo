// Bevásárlólista beolvasása fájlból: Excel (.xlsx), Word (.docx) és CSV.
// Külső program nélkül: az .xlsx és a .docx valójában ZIP csomag, ezt a böngésző beépített
// kicsomagolójával (DecompressionStream) nyitjuk ki, az XML-t pedig a DOMParser olvassa.
// Szabály: nem találgatunk. Amit nem lehet egyértelműen beolvasni, az hibaként látszik az előnézetben.
import { kulcs, szam, szamBe, biztonsagosLink } from './seged.js';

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
// Az aktív munkalap rácsa (a beépített táblázat Excelből betöltése is ezt használja)
export async function xlsxRacs(buf) {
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
  // az aktív munkalap (amelyik mentéskor ki volt választva)
  const nezet = wb ? elemek(wb, 'workbookView')[0] : null;
  const aktiv = Math.min(Number(nezet && nezet.getAttribute('activeTab')) || 0, lapok.length - 1);
  const lap = lapok[aktiv];
  const doc = await xml(lap.ut);
  if (!doc) throw new Error('Az Excel fájl munkalapja nem olvasható.');
  const racs = lapRacs(doc, kozos);
  const lapMegj = lapok.length > 1 ? [`A „${lap.nev}” munkalapot olvastam be (ez volt kiválasztva mentéskor).`] : [];
  return { racs, lapMegj, lapNev: lap.nev };
}
async function xlsxBeolvas(buf) {
  const { racs, lapMegj } = await xlsxRacs(buf);
  // 1. sima lista „Név” fejléccel  2. sütemény-táblázat „Összesen” sorral  3. végső eset: első oszlop = nevek
  const sima = tablazatbolSorok(racs, 'Excel');
  if (!sima.megjegyzesek.some(m => m.startsWith('Nem találtam'))) { sima.megjegyzesek.unshift(...lapMegj); return sima; }
  const suti = sutiTablazat(racs);
  if (suti) { suti.megjegyzesek.unshift(...lapMegj); return suti; }
  sima.megjegyzesek.unshift(...lapMegj);
  return sima;
}

// ---- Sütemény-táblázat: soronként sütemény, oszloponként hozzávaló, alul „Összesen” sor, alatta „Egyéb” lista ----
// Mértékegység: a fejléc alatti „mértékegység” sorból; ha nincs, a fejléc zárójeléből („tojás (db)”),
// végül az összesítő sor feliratából („Összesen dkg:”). Az Összesen sort olvassuk, de ellenőrizzük a sütemények összegével.
const EGYSEG_SOR = ['mértékegység', 'mertekegyseg', 'egység', 'egyseg', 'me', 'm.e.'];
const szamE = (x) => String(x ?? '').trim() !== '' && szamBe(x) !== null;
// A sütemény-táblázat részeinek helye (sorindexek); null, ha a rács nem ilyen táblázat.
// A beépített táblázat Excelből betöltése is ezt használja.
const elsoCella = (sor) => kulcs((sor || [])[0]);
export function sutiSzerkezet(racs) {
  const elso = elsoCella;
  const osszIndex = racs.findIndex(sor => elso(sor).startsWith('összesen'));
  if (osszIndex < 1) return null;
  // felfelé: sütemény-sorok (csak szám vagy üres), a mértékegység sor, majd a fejléc
  let egysegIndex = -1, fejIndex = -1;
  for (let i = osszIndex - 1; i >= 0; i--) {
    const sor = racs[i] || [];
    if (EGYSEG_SOR.includes(elso(sor).replace(/:$/, ''))) { egysegIndex = i; continue; }
    if (sor.slice(1).some(c => String(c ?? '').trim() !== '' && !szamE(c))) { fejIndex = i; break; }
  }
  if (fejIndex < 0) return null;
  const egyebIndex = racs.findIndex((sor, i) => i > osszIndex && ['egyéb', 'egyeb', 'egyéb:'].includes(elso(sor)));
  return { osszIndex, egysegIndex, fejIndex, egyebIndex };
}
export function sutiTablazat(racs) {
  const elso = elsoCella;
  const szerk = sutiSzerkezet(racs);
  if (!szerk) return null;
  const { osszIndex, egysegIndex, fejIndex, egyebIndex } = szerk;
  const fej = racs[fejIndex];
  const osszSor = racs[osszIndex];
  const osszFelirat = String(osszSor[0] ?? '').trim().replace(/^összesen\s*/i, '').replace(/[:.]+$/, '').trim();
  const sutiSorok = [];
  for (let i = fejIndex + 1; i < osszIndex; i++) if (i !== egysegIndex && String((racs[i] || [])[0] ?? '').trim()) sutiSorok.push(racs[i]);
  const megjegyzesek = [], sorok = [], osszegbol = [], feliratbol = [];
  const uresSutik = sutiSorok.filter(sor => !sor.slice(1).some(szamE)).map(sor => String(sor[0]).trim());
  if (uresSutik.length) megjegyzesek.push('Nincs hozzávaló megadva: ' + uresSutik.join(', ') + '.');
  for (let j = 1; j < fej.length; j++) {
    const nevNyers = String(fej[j] ?? '').trim();
    if (!nevNyers) continue;
    const zarojel = nevNyers.match(/^(.*?)\s*\(([^)]*)\)\s*$/);
    const nev = zarojel ? zarojel[1].trim() : nevNyers;
    const osszeg = sutiSorok.reduce((m, sor) => m + (szamE(sor[j]) ? szamBe(sor[j]) : 0), 0);
    // az összesítő cella: szám, vagy szöveg „551 dkg” formában
    const cella = String(osszSor[j] ?? '').trim();
    const szoveges = cella.match(/^(\d+(?:[.,]\d+)?)\s*(\D.*)?$/);
    let menny = szamE(cella) ? szamBe(cella) : (szoveges ? szamBe(szoveges[1]) : null);
    if (menny === null) {
      if (osszeg) osszegbol.push(nev);
      menny = osszeg;
    } else if (Math.abs(menny - osszeg) > 1e-9) {
      megjegyzesek.push(`⚠️ „${nev}”: az Összesen sorban ${szam(menny)}, de a sütemények összege ${szam(osszeg)}. Az Összesen sort vettem, ellenőrizd a képletet!`);
    }
    if (!menny) continue;
    const sajatEgyseg = String((egysegIndex >= 0 ? racs[egysegIndex][j] : '') ?? '').trim()
      || (zarojel ? zarojel[2].trim() : '') || (szoveges && szoveges[2] ? szoveges[2].trim() : '');
    if (!sajatEgyseg && osszFelirat) feliratbol.push(nev);
    const egyseg = sajatEgyseg || osszFelirat;
    const bontas = sutiSorok.filter(sor => szamE(sor[j])).map(sor => `${String(sor[0]).trim()} ${szam(szamBe(sor[j]))}`).join(' · ');
    sorok.push({ sorszam: osszIndex + 1, blokk: 'Sütemény-hozzávalók', nev, mennyiseg: String(menny), egyseg, kategoria: '', aruhaz: '', alkalom: '',
      megjegyzes: bontas.length > 1000 ? bontas.slice(0, 997) + '…' : bontas, link: '', ar: '' });
  }
  if (osszegbol.length) megjegyzesek.push('Az Összesen sorban nincs kiszámolt érték, ezért a sütemények összegét vettem ennél: ' + osszegbol.join(', ') + '. (Excelben megnyitva és újra mentve ez eltűnik.)');
  if (feliratbol.length) megjegyzesek.push(`⚠️ Nincs mértékegység sor, ezért az „Összesen ${osszFelirat}” feliratból mindenhez „${osszFelirat}” került: ${feliratbol.join(', ')}. Ellenőrizd, vagy írj a fejléc alá egy „mértékegység” sort!`);
  // „Egyéb” lista az összesítő alatt; a közte lévő sorokat (pl. „Másfélszeres adag”) nem olvassuk, de szólunk
  const kihagyott = [];
  for (let i = osszIndex + 1; i < (egyebIndex < 0 ? racs.length : egyebIndex); i++) {
    const sor = racs[i] || [];
    if (sor.some(c => String(c ?? '').trim())) kihagyott.push(String(sor[0] ?? '').trim() || `${i + 1}. sor`);
  }
  if (kihagyott.length) megjegyzesek.push('Ezeket a sorokat nem olvastam be: ' + kihagyott.join(', ') + '.');
  if (egyebIndex >= 0) {
    for (let i = egyebIndex + 1; i < racs.length; i++) {
      const sor = racs[i] || [];
      const nev = String(sor[0] ?? '').trim();
      const m = String(sor[1] ?? '').trim();
      if (!nev) continue;
      let mennyiseg = '', egyseg = '', megjegyzes = '';
      const mm = m.match(/^(\d+(?:[.,]\d+)?)\s*(.*)$/);
      if (m && szamE(m)) { mennyiseg = m; egyseg = 'db'; }            // csak szám → darab
      else if (mm) { mennyiseg = mm[1]; egyseg = mm[2].trim(); }    // „1 cs”, „30 dkg”
      else if (m) megjegyzes = m;                                     // nem szám (pl. „kevés”) → megjegyzés
      sorok.push({ sorszam: i + 1, blokk: 'Egyéb', nev, mennyiseg, egyseg, kategoria: '', aruhaz: '', alkalom: '', megjegyzes, link: '', ar: '' });
    }
  }
  return { forma: 'Excel sütemény-táblázat', sorok, megjegyzesek };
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
      bekezdesek.push(bekezdesSzoveg(el)); // az üres sor is kell: az választja el a blokkokat
    }
  }
  const vanSzoveg = bekezdesek.some(Boolean);
  for (const racs of tablak) {
    const ered = tablazatbolSorok(racs, 'Word táblázat');
    if (!ered.megjegyzesek.some(m => m.startsWith('Nem találtam'))) {
      if (vanSzoveg) ered.megjegyzesek.push('A táblázaton kívüli szöveget nem olvastam be.');
      return ered;
    }
  }
  if (!vanSzoveg && tablak.length) return tablazatbolSorok(tablak[0], 'Word táblázat');
  if (!vanSzoveg) throw new Error('A Word fájlban nem találok szöveget.');
  // sima szöveg: blokkok (üres sorral elválasztott részek) + soronkénti értelmezés
  const nyers = [];
  let blokk = 1, elozoUres = false;
  bekezdesek.forEach((szoveg, i) => {
    if (!szoveg) { elozoUres = nyers.length > 0; return; }
    if (elozoUres) { blokk++; elozoUres = false; }
    nyers.push({ sorszam: i + 1, blokk, szoveg });
  });
  return {
    forma: 'Word sorok',
    nyers,
    sorok: sorErtelmez(nyers, true),
    megjegyzesek: ['Az üres sorral elválasztott részek külön blokkok: egy pipával kiveheted az egész blokkot.']
  };
}

// ---- Szöveges sor értelmezése: mennyiség a sor elején, konyhai mérték, recept-párok ----
// Óvatos: ha a sor többi részében is van szám, vagy tól-ig érték áll az elején, nem bontjuk szét.
const BOLTI = ['kg', 'kiló', 'kilo', 'dkg', 'deka', 'dag', 'g', 'gr', 'gramm', 'l', 'liter', 'dl', 'cl', 'ml', 'db', 'darab',
  'cs', 'csomag', 'üveg', 'doboz', 'tábla', 'szál', 'csokor', 'fej', 'adag', 'tasak', 'zacskó', 'rúd', 'pohár', 'karton'];
const KONYHAI = ['ek', 'kk', 'mk', 'tk', 'evőkanál', 'evokanal', 'kávéskanál', 'kaveskanal', 'teáskanál', 'teaskanal',
  'mokkáskanál', 'mokkaskanal', 'csipet', 'csipetnyi', 'gerezd', 'marék', 'marek', 'késhegynyi'];
const egysegKulcs = (e) => kulcs(e).replace(/\.$/, '');
// „400 g”, „4 ek”, „0.5 db”, „2 l” – csak mennyiség, név nélkül
function csakMennyiseg(t) {
  const m = t.match(/^(\d+(?:[.,]\d+)?)\s*([^\d\s]+)?$/);
  if (!m) return null;
  const e = m[2] ? egysegKulcs(m[2]) : '';
  if (e && !BOLTI.includes(e) && !KONYHAI.includes(e)) return null;
  return { szam: m[1], egyseg: m[2] || '', konyhai: KONYHAI.includes(e) };
}
function mennyisegSor(szam, egyseg, konyhai, nev, sorszam, blokk, felismeres) {
  const s = { sorszam, blokk, nev, mennyiseg: '', egyseg: '', kategoria: '', aruhaz: '', alkalom: '', megjegyzes: '', link: '', ar: '' };
  if (konyhai) s.megjegyzes = `receptben: ${szam} ${egyseg}`;
  else { s.mennyiseg = szam; s.egyseg = egyseg || 'db'; }
  return s;
}
export function sorErtelmez(nyers, felismeres = true) {
  const ki = [];
  for (let i = 0; i < nyers.length; i++) {
    const { sorszam, blokk, szoveg } = nyers[i];
    const t = szoveg.trim();
    const alap = { sorszam, blokk, nev: t, mennyiseg: '', egyseg: '', kategoria: '', aruhaz: '', alkalom: '', megjegyzes: '', link: '', ar: '' };
    if (!felismeres) { ki.push(alap); continue; }
    // zárójeles megjegyzés-sor („(130 g/szál)”) az előző tételhez tartozik
    if (/^\(.*\)$/.test(t) && ki.length && ki[ki.length - 1].blokk === blokk) {
      const e = ki[ki.length - 1];
      e.megjegyzes = [e.megjegyzes, t].filter(Boolean).join(' · ');
      continue;
    }
    // recept-pár: „400 g” + következő sor „lazac”
    const cs = csakMennyiseg(t);
    if (cs) {
      const kov = nyers[i + 1];
      if (kov && kov.blokk === blokk && !csakMennyiseg(kov.szoveg.trim())) {
        ki.push(mennyisegSor(cs.szam, cs.egyseg, cs.konyhai, kov.szoveg.trim(), sorszam, blokk));
        i++;
        continue;
      }
      ki.push(alap);
      continue;
    }
    // mennyiség a sor elején: „5 kg savanyú káposzta”, „20 tojás”
    const m = t.match(/^(\d+(?:[.,]\d+)?)\s*(\S+)?\s+(.+)$/);
    if (m && !/^\d+\s*[-–+\/]/.test(t)) {
      const e = m[2] ? egysegKulcs(m[2]) : '';
      const egysegE = BOLTI.includes(e) || KONYHAI.includes(e);
      const nev = egysegE ? m[3] : [m[2], m[3]].filter(Boolean).join(' ');
      if (!/\d/.test(nev)) {
        ki.push(mennyisegSor(m[1], egysegE ? m[2] : '', KONYHAI.includes(e), nev.trim(), sorszam, blokk));
        continue;
      }
    }
    if (t.length > 100) alap.figyelmeztetes = 'Hosszú szöveg, valószínűleg nem tétel (alapból kivéve).';
    ki.push(alap);
  }
  return ki;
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
