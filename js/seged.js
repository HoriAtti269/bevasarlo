// Segédfüggvények – tiszta függvények, böngésző nélkül is tesztelhetők

// HTML-be írt szöveg biztonságossá tétele
export function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, c => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[c]));
}

// Név-kulcs az összevonáshoz: kis/nagybetű, szélső és dupla szóköz nem számít
export function kulcs(s) {
  return String(s ?? '').trim().replace(/\s+/g, ' ').toLocaleLowerCase('hu');
}

// E-mail egységesítése (dokumentum-azonosítóként is ezt használjuk)
export function emailKulcs(s) {
  return String(s ?? '').trim().toLowerCase();
}

// Szám kiírása magyarosan: 1,5 / 12 500
export function szam(n) {
  if (n === null || n === undefined || n === '' || isNaN(n)) return '';
  return Number(n).toLocaleString('hu-HU', { maximumFractionDigits: 3 });
}

// Beírt mennyiség értelmezése: "1,5" -> 1.5 ; üres -> null
export function szamBe(s) {
  if (s === null || s === undefined) return null;
  const t = String(s).trim().replace(/\s/g, '').replace(',', '.');
  if (t === '') return null;
  const n = Number(t);
  return isFinite(n) && n >= 0 ? n : null;
}

// Egy tétel mennyisége szövegként: "1,5 kg", "2", "kg", ""
export function mennyisegSzoveg(t) {
  const m = szam(t.mennyiseg);
  const e = (t.egyseg || '').trim();
  return [m, e].filter(Boolean).join(' ');
}

// Azonos nevű tételek mennyiségének összesítése (6. ötlet, teljes változat)
// Azonos mértékegységet összead, eltérőt felsorol. Átváltás NINCS (kg ≠ dkg).
// Visszaad: "3 kg + 2 db" ; mennyiség nélküli tételeknél "+ 1 tétel mennyiség nélkül"
export function mennyisegOsszeg(tetelek) {
  const sorrend = [];
  const osszeg = new Map();
  let ures = 0;
  for (const t of tetelek) {
    const n = (typeof t.mennyiseg === 'number' && isFinite(t.mennyiseg)) ? t.mennyiseg : null;
    const e = kulcs(t.egyseg);
    if (n === null) {
      if (e) { // egység szám nélkül, pl. "csokor" -> 1-nek számít nem, külön felsoroljuk
        const k = '__' + e;
        if (!osszeg.has(k)) { sorrend.push(k); osszeg.set(k, { n: null, e: (t.egyseg || '').trim(), db: 0 }); }
        osszeg.get(k).db++;
      } else ures++;
      continue;
    }
    if (!osszeg.has(e)) { sorrend.push(e); osszeg.set(e, { n: 0, e: (t.egyseg || '').trim(), db: 0 }); }
    const o = osszeg.get(e);
    o.n = Math.round((o.n + n) * 1000) / 1000;
    o.db++;
  }
  const reszek = sorrend.map(k => {
    const o = osszeg.get(k);
    if (o.n === null) return (o.db > 1 ? o.db + '× ' : '') + o.e;
    return [szam(o.n), o.e].filter(Boolean).join(' ');
  });
  if (ures) reszek.push(ures + ' tétel mennyiség nélkül');
  return reszek.join(' + ');
}

// Tételek csoportosítása név-kulcs szerint, a sorrend megtartásával
export function osszevon(tetelek) {
  const csoportok = new Map();
  for (const t of tetelek) {
    const k = kulcs(t.nev);
    if (!csoportok.has(k)) csoportok.set(k, []);
    csoportok.get(k).push(t);
  }
  return [...csoportok.values()];
}

// Dátum kiírása: "dec. 11. 14:20"
export function datum(ms) {
  if (!ms) return '';
  const d = new Date(ms);
  const ho = ['jan.', 'febr.', 'márc.', 'ápr.', 'máj.', 'jún.', 'júl.', 'aug.', 'szept.', 'okt.', 'nov.', 'dec.'][d.getMonth()];
  const p = n => String(n).padStart(2, '0');
  return `${ho} ${d.getDate()}. ${p(d.getHours())}:${p(d.getMinutes())}`;
}

// Forint kiírása: "12 500 Ft"
export function forint(n) {
  if (n === null || n === undefined || isNaN(n)) return '';
  return Math.round(n).toLocaleString('hu-HU') + ' Ft';
}

// Magyar ábécé szerinti összehasonlítás
export function hasonlit(a, b) {
  return String(a ?? '').localeCompare(String(b ?? ''), 'hu', { sensitivity: 'base' });
}

// Link biztonságos-e (csak http/https)
export function biztonsagosLink(s) {
  const t = String(s ?? '').trim();
  return /^https?:\/\/\S+$/i.test(t) ? t : '';
}
