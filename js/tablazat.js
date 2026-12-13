// Beépített táblázat – szerkesztő felület: Excel-szerű rács és a táblázat oldala
// Cellára kattintás, gépelés, Enter/Tab/nyilak, F2 vagy dupla kattintás = javítás, Delete = törlés,
// Shift+nyíl vagy egérhúzás = kijelölés, Ctrl+C/X/V (Excel és Google Táblázatok felől is), Ctrl+Z/Y.
import { esc, szam, szamBe } from './seged.js';
import {
  ck, ertek, kiterjedes, betu, tsvBont, tsvKeszit, HATAR, TIPUS_NEV, LISTA_OSZLOPOK, EGYEB_OSZLOPOK,
  SUTI_FEJ, SUTI_EGYSEG, SUTI_ELSO, sutiOsszesit, sorBeszur, sorTorol, oszlopBeszur, oszlopTorol, kulonbseg,
  tablazatTetelek, felvettJelol
} from './tablazat-adat.js';

const MAX_SOR = 2000, MAX_OSZLOP = 200;

// ---------------------------------------------------------------------------
// Rács: egy szerkeszthető cellatartomány (a sütis táblázatban kettő van: fő rész + Egyéb)
// ---------------------------------------------------------------------------
export class Racs {
  // o: { nev, cimke, osztaly, oszlopFej(c), fixOszlop, minSor, minOszlop, cellaIrhato(r,c), felirat(r,c),
  //      cellaOsztaly(r,c), sorJel(r), lablec(oszlopok), ir(valtozasok), aktival(racs), visszavon(), ujra() }
  constructor(o) {
    this.o = o;
    this.adat = {};
    this.irhato = false;
    this.ar = 0; this.ac = 0; this.r = 0; this.c = 0; // horgony és aktív cella
    this.mod = 'nav';                                  // 'nav' | 'gepel' (gépeléssel kezdve) | 'szerk' (F2 / dupla kattintás)
    this.el = document.createElement('div');
    this.el.className = 'racs-doboz';
    this.el.innerHTML = `<table class="racs ${o.osztaly || ''}"></table>
      <input class="racs-bevitel" id="racs-bevitel-${o.nev}" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" aria-label="${esc(o.cimke || 'Cella')}">`;
    this.tabla = this.el.querySelector('table');
    this.bev = this.el.querySelector('input');
    this.esemenyek();
  }

  // ---- méret és cellák ----
  meret() {
    const k = kiterjedes(this.adat);
    const sorok = Math.min(MAX_SOR, Math.max(this.o.minSor || 1, k.sorok + 1, this.r + 1, this.ar + 1));
    const oszlopok = this.o.fixOszlop || Math.min(MAX_OSZLOP, Math.max(this.o.minOszlop || 1, k.oszlopok + 1, this.c + 1, this.ac + 1));
    return { sorok, oszlopok };
  }
  ertek(r, c) { return ertek(this.adat, r, c); }
  cellaIrhato(r = this.r, c = this.c) { return this.irhato && (!this.o.cellaIrhato || this.o.cellaIrhato(r, c)); }
  td(r, c) { return this.tabla.querySelector(`td[data-r="${r}"][data-c="${c}"]`); }
  tartomany() {
    return { r0: Math.min(this.ar, this.r), r1: Math.max(this.ar, this.r), c0: Math.min(this.ac, this.c), c1: Math.max(this.ac, this.c) };
  }

  // ---- rajzolás ----
  rajzol() {
    const { sorok, oszlopok } = this.meret();
    this.lathato = { sorok, oszlopok };
    const fej = Array.from({ length: oszlopok }, (_, c) => `<th data-oszlop="${c}" scope="col">${esc(this.o.oszlopFej ? this.o.oszlopFej(c) : betu(c))}</th>`).join('');
    let test = '';
    for (let r = 0; r < sorok; r++) {
      let sor = `<tr><th class="sorfej" data-sor="${r}" scope="row">${r + 1}${this.o.sorJel ? this.o.sorJel(r) : ''}</th>`;
      for (let c = 0; c < oszlopok; c++) {
        const v = this.ertek(r, c);
        const felirat = !v && this.o.felirat ? this.o.felirat(r, c) : '';
        const oszt = [this.o.cellaOsztaly ? this.o.cellaOsztaly(r, c, v) : '', v && szamBe(v) !== null ? 'szam' : '', felirat ? 'felirat' : '',
          this.cellaIrhato(r, c) ? '' : 'zart'].filter(Boolean).join(' ');
        sor += `<td data-r="${r}" data-c="${c}"${oszt ? ` class="${oszt}"` : ''}>${esc(v || felirat)}</td>`;
      }
      test += sor + '</tr>';
    }
    const lab = this.o.lablec ? this.o.lablec(oszlopok) : '';
    this.tabla.innerHTML = `<thead><tr><th class="sarok"></th>${fej}</tr></thead><tbody>${test}</tbody>${lab ? `<tfoot>${lab}</tfoot>` : ''}`;
    this.jelol();
  }
  jelol() {
    const { r0, r1, c0, c1 } = this.tartomany();
    const aktiv = this.el.classList.contains('aktiv-racs');
    for (const td of this.tabla.querySelectorAll('td[data-r]')) {
      const r = +td.dataset.r, c = +td.dataset.c;
      td.classList.toggle('kijelolt', aktiv && r >= r0 && r <= r1 && c >= c0 && c <= c1 && (r0 !== r1 || c0 !== c1));
      td.classList.toggle('aktiv', aktiv && r === this.r && c === this.c);
    }
    for (const th of this.tabla.querySelectorAll('th[data-sor]')) { const r = +th.dataset.sor; th.classList.toggle('jelolt', aktiv && r >= r0 && r <= r1); }
    for (const th of this.tabla.querySelectorAll('th[data-oszlop]')) { const c = +th.dataset.oszlop; th.classList.toggle('jelolt', aktiv && c >= c0 && c <= c1); }
    this.helyez();
  }
  helyez() {
    const td = this.td(this.r, this.c);
    if (!td) return;
    const d = this.el.getBoundingClientRect(), t = td.getBoundingClientRect();
    const s = this.bev.style;
    s.left = (t.left - d.left + this.el.scrollLeft) + 'px';
    s.top = (t.top - d.top + this.el.scrollTop) + 'px';
    s.width = (this.mod === 'nav' ? t.width : Math.max(t.width, 180)) + 'px';
    s.height = t.height + 'px';
  }
  lathatova(r = this.r, c = this.c) {
    const td = this.td(r, c);
    if (td && td.scrollIntoView) td.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }

  // ---- kijelölés és mozgás ----
  valaszt(r, c, kiterjeszt = false) {
    const fix = this.o.fixOszlop;
    r = Math.max(0, Math.min(MAX_SOR - 1, r));
    c = Math.max(0, Math.min((fix || MAX_OSZLOP) - 1, c));
    this.r = r; this.c = c;
    if (!kiterjeszt) { this.ar = r; this.ac = c; }
    const { sorok, oszlopok } = this.lathato || {};
    if (!this.lathato || r >= sorok || c >= oszlopok || this.ar >= sorok || this.ac >= oszlopok) this.rajzol(); else this.jelol();
    this.lathatova();
    this.helyez();
  }
  mozgat(dr, dc, kiterjeszt = false, ugras = false) {
    let r = this.r, c = this.c;
    if (ugras) [r, c] = this.adatSzele(dr, dc);
    else { r += dr; c += dc; }
    this.valaszt(r, c, kiterjeszt);
  }
  // Ctrl+nyíl: az adatblokk széléig ugrik, mint az Excelben
  adatSzele(dr, dc) {
    const { sorok, oszlopok } = kiterjedes(this.adat);
    const maxR = Math.max(sorok - 1, 0), maxC = this.o.fixOszlop ? this.o.fixOszlop - 1 : Math.max(oszlopok - 1, 0);
    const tele = (r, c) => !!String(this.ertek(r, c)).trim();
    let r = this.r, c = this.c;
    const bent = (y, x) => y >= 0 && x >= 0 && y <= maxR && x <= maxC;
    if (!bent(r + dr, c + dc)) return [dr ? (dr < 0 ? 0 : Math.max(r, maxR)) : r, dc ? (dc < 0 ? 0 : Math.max(c, maxC)) : c];
    if (tele(r, c) && tele(r + dr, c + dc)) {
      while (bent(r + dr, c + dc) && tele(r + dr, c + dc)) { r += dr; c += dc; }
    } else {
      r += dr; c += dc;
      while (bent(r + dr, c + dc) && !tele(r, c)) { r += dr; c += dc; }
    }
    return [r, c];
  }
  mindKijelol() {
    const { sorok, oszlopok } = kiterjedes(this.adat);
    this.ar = 0; this.ac = 0;
    this.valaszt(Math.max(sorok - 1, 0), Math.max((this.o.fixOszlop || oszlopok) - 1, 0), true);
  }

  // ---- szerkesztés ----
  szerkKezd(mod, kezdo) {
    if (!this.cellaIrhato()) return false;
    this.mod = mod;
    this.el.classList.add('szerkesztes');
    this.bev.classList.add('szerkeszt');
    if (kezdo === undefined) this.bev.value = this.ertek(this.r, this.c);
    else if (kezdo !== null) this.bev.value = kezdo;
    this.helyez();
    this.fokusz();
    const n = this.bev.value.length;
    try { this.bev.setSelectionRange(n, n); } catch (_) {}
    return true;
  }
  szerkVege() {
    this.mod = 'nav';
    this.bev.value = '';
    this.el.classList.remove('szerkesztes');
    this.bev.classList.remove('szerkeszt');
    this.helyez();
  }
  jovahagy() {
    if (this.mod === 'nav') return;
    const uj = this.bev.value.replace(/[\r\n]+/g, ' ').trim().slice(0, HATAR.cella);
    const r = this.r, c = this.c;
    this.szerkVege();
    if (uj !== this.ertek(r, c)) this.o.ir({ [ck(r, c)]: uj || null });
  }
  megse() { if (this.mod !== 'nav') this.szerkVege(); }
  torol() {
    const { r0, r1, c0, c1 } = this.tartomany();
    const v = {};
    for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) if (this.ertek(r, c) && this.cellaIrhato(r, c)) v[ck(r, c)] = null;
    if (Object.keys(v).length) this.o.ir(v);
  }
  masolSzoveg() {
    const { r0, r1, c0, c1 } = this.tartomany();
    const racs = [];
    for (let r = r0; r <= r1; r++) { const sor = []; for (let c = c0; c <= c1; c++) sor.push(this.ertek(r, c)); racs.push(sor); }
    return tsvKeszit(racs);
  }
  beilleszt(szoveg) {
    if (!this.irhato) return;
    const racs = tsvBont(szoveg);
    if (!racs.length) return;
    const { r0, r1, c0, c1 } = this.tartomany();
    const v = {};
    let levagva = false, zart = 0;
    const tesz = (r, c, x) => {
      if (r >= MAX_SOR || c >= (this.o.fixOszlop || MAX_OSZLOP)) { if (String(x).trim()) levagva = true; return; }
      if (!this.cellaIrhato(r, c)) { if (String(x).trim()) zart++; return; }
      const uj = String(x).replace(/[\r\n]+/g, ' ').trim().slice(0, HATAR.cella);
      if (uj !== this.ertek(r, c)) v[ck(r, c)] = uj || null;
    };
    if (racs.length === 1 && racs[0].length === 1 && (r0 !== r1 || c0 !== c1)) {
      // egy érték több kijelölt cellába: mindegyikbe, mint az Excelben
      for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) tesz(r, c, racs[0][0]);
    } else {
      racs.forEach((sor, i) => sor.forEach((x, j) => tesz(r0 + i, c0 + j, x)));
      this.ar = r0; this.ac = c0;
      this.r = Math.min(MAX_SOR - 1, r0 + racs.length - 1);
      this.c = Math.min((this.o.fixOszlop || MAX_OSZLOP) - 1, c0 + Math.max(...racs.map(s => s.length)) - 1);
    }
    if (Object.keys(v).length) this.o.ir(v); else this.rajzol();
    if (levagva) this.o.uzenet && this.o.uzenet('A beillesztett rész egy része kilógott a táblázatból, azt kihagytam.');
    else if (zart) this.o.uzenet && this.o.uzenet('A fix feliratú cellákba nem lehet írni, azokat kihagytam.');
  }
  fokusz() { if (document.activeElement !== this.bev) this.bev.focus({ preventScroll: true }); }

  // ---- események ----
  esemenyek() {
    const bev = this.bev;
    this.tabla.addEventListener('pointerdown', (e) => {
      const td = e.target.closest('td[data-r]'), thS = e.target.closest('th[data-sor]'), thO = e.target.closest('th[data-oszlop]');
      if (!td && !thS && !thO) return;
      if (e.button !== undefined && e.button > 0) return;
      if (this.mod !== 'nav') this.jovahagy();
      this.o.aktival(this);
      const erintes = e.pointerType === 'touch' || e.pointerType === 'pen';
      if (td) {
        const r = +td.dataset.r, c = +td.dataset.c;
        this.marAktiv = r === this.r && c === this.c && this.ar === r && this.ac === c;
        this.valaszt(r, c, e.shiftKey);
        if (!erintes) { e.preventDefault(); this.huz = true; }
      } else if (thS) {
        const r = +thS.dataset.sor, utolso = (this.o.fixOszlop || this.lathato.oszlopok) - 1;
        if (!e.shiftKey) { this.ar = r; this.ac = 0; }
        this.c = utolso; this.valaszt(r, utolso, true);
        if (!erintes) e.preventDefault();
      } else if (thO) {
        const c = +thO.dataset.oszlop, utolso = Math.max(kiterjedes(this.adat).sorok - 1, this.lathato.sorok - 2, 0);
        if (!e.shiftKey) { this.ar = 0; this.ac = c; }
        this.valaszt(utolso, c, true);
        if (!erintes) e.preventDefault();
      }
      if (!erintes) this.fokusz();
    });
    this.tabla.addEventListener('pointermove', (e) => {
      if (!this.huz || e.pointerType !== 'mouse') return;
      const td = e.target.closest('td[data-r]');
      if (td && (+td.dataset.r !== this.r || +td.dataset.c !== this.c)) this.valaszt(+td.dataset.r, +td.dataset.c, true);
    });
    document.addEventListener('pointerup', () => { this.huz = false; });
    // Érintőképernyőn: a már kijelölt cellára koppintva indul a javítás (így jön fel a billentyűzet)
    this.tabla.addEventListener('click', (e) => {
      const td = e.target.closest('td[data-r]');
      if (!td || !this.marAktiv || this.mod !== 'nav') return;
      if (e.pointerType === 'mouse' || (e.pointerType === undefined && !('ontouchstart' in window))) return;
      this.szerkKezd('szerk');
    });
    this.tabla.addEventListener('dblclick', (e) => {
      const td = e.target.closest('td[data-r]');
      if (td) this.szerkKezd('szerk');
    });
    bev.addEventListener('keydown', (e) => this.billentyu(e));
    bev.addEventListener('input', () => {
      if (this.mod !== 'nav') return;
      if (!this.cellaIrhato()) { bev.value = ''; return; }
      this.szerkKezd('gepel', null);
    });
    bev.addEventListener('compositionstart', () => { if (this.mod === 'nav' && this.cellaIrhato()) this.szerkKezd('gepel', null); });
    // Ha a javítás közben máshova kattintanak, mentjük (az újrarajzoláskor történő áthelyezés nem számít)
    bev.addEventListener('blur', () => setTimeout(() => {
      if (this.mod !== 'nav' && document.activeElement !== bev) this.jovahagy();
    }, 0));
    bev.addEventListener('copy', (e) => { if (this.mod !== 'nav') return; e.preventDefault(); e.clipboardData.setData('text/plain', this.masolSzoveg()); });
    bev.addEventListener('cut', (e) => {
      if (this.mod !== 'nav') return;
      e.preventDefault(); e.clipboardData.setData('text/plain', this.masolSzoveg());
      if (this.irhato) this.torol();
    });
    bev.addEventListener('paste', (e) => {
      const szoveg = e.clipboardData && e.clipboardData.getData('text/plain');
      if (szoveg == null) return;
      if (this.mod !== 'nav' && !/[\t\n]/.test(szoveg.replace(/\r?\n$/, ''))) return; // javítás közben sima szöveg: a cellába
      e.preventDefault();
      if (this.mod !== 'nav') this.megse();
      this.beilleszt(szoveg);
    });
  }

  billentyu(e) {
    const ctrl = (e.ctrlKey || e.metaKey) && !e.altKey;
    if (this.mod !== 'nav') {
      // javítás közben
      if (e.key === 'Escape') { e.preventDefault(); this.megse(); return; }
      if (e.key === 'Enter') { e.preventDefault(); this.jovahagy(); this.mozgat(e.shiftKey ? -1 : 1, 0); return; }
      if (e.key === 'Tab') { e.preventDefault(); this.jovahagy(); this.mozgat(0, e.shiftKey ? -1 : 1); return; }
      if (this.mod === 'gepel' && !ctrl && ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key)) {
        e.preventDefault(); this.jovahagy();
        this.mozgat(e.key === 'ArrowUp' ? -1 : e.key === 'ArrowDown' ? 1 : 0, e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowRight' ? 1 : 0);
      }
      return;
    }
    if (e.isComposing) return;
    if (ctrl) {
      const k = e.key.toLowerCase();
      if (k === 'z' && !e.shiftKey) { e.preventDefault(); this.o.visszavon(); return; }
      if (k === 'y' || (k === 'z' && e.shiftKey)) { e.preventDefault(); this.o.ujra(); return; }
      if (k === 'a') { e.preventDefault(); this.mindKijelol(); return; }
      if (k === 'home') { e.preventDefault(); this.valaszt(0, 0, e.shiftKey); return; }
    }
    const nyil = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] }[e.key];
    if (nyil) { e.preventDefault(); this.mozgat(nyil[0], nyil[1], e.shiftKey, ctrl); return; }
    switch (e.key) {
      case 'Enter': e.preventDefault(); this.mozgat(e.shiftKey ? -1 : 1, 0); break;
      case 'Tab': e.preventDefault(); this.mozgat(0, e.shiftKey ? -1 : 1); break;
      case 'F2': e.preventDefault(); this.szerkKezd('szerk'); break;
      case 'Delete': case 'Backspace': e.preventDefault(); if (this.irhato) this.torol(); break;
      case 'Escape': this.valaszt(this.r, this.c); break;
      case 'Home': e.preventDefault(); this.valaszt(this.r, 0, e.shiftKey); break;
      case 'End': e.preventDefault(); this.valaszt(this.r, Math.max((this.o.fixOszlop || kiterjedes(this.adat).oszlopok) - 1, 0), e.shiftKey); break;
      case 'PageDown': e.preventDefault(); this.mozgat(15, 0, e.shiftKey); break;
      case 'PageUp': e.preventDefault(); this.mozgat(-15, 0, e.shiftKey); break;
    }
  }
}

// ---------------------------------------------------------------------------
// A táblázat oldala: fejléc, eszköztár, rács(ok), mentés, visszavonás
// ---------------------------------------------------------------------------
export class TablazatOldal {
  // k: { fb: { db, doc, onSnapshot, updateDoc, deleteField, serverTimestamp, FieldPath }, lid, tid, nev (a felhasználóé),
  //      sugoGomb, ikon, uzenet, hibaSzoveg, felvetel(t), letoltes(t), masolat(t), torles(t), atnevezes(t) }
  constructor(k) {
    this.k = k;
    this.lid = k.lid; this.tid = k.tid;
    this.t = null;
    this.irhato = false;
    this.vissza = []; this.elore = [];
    // A saját, még meg nem erősített írások: a később érkező, régebbi állapotú adat ne írja felül őket
    this.helyi = new Map(); this.sorszam = 0;
    this.racsok = {};
    this.aktivResz = 'fo';
    this.el = document.createElement('div');
    this.el.className = 'tabla-oldal';
    this.el.innerHTML = '<div class="ures-allapot"><p>Táblázat betöltése…</p></div>';
    this.ref = k.fb.doc(k.fb.db, 'listak', k.lid, 'tablazatok', k.tid);
    this.leiratkoz = k.fb.onSnapshot(this.ref, { includeMetadataChanges: true }, (s) => this.adatJott(s), (e) => {
      console.warn('Táblázat', e && e.code);
      this.el.innerHTML = `<div class="ures-allapot"><p>A táblázat nem nyitható meg. ${esc(k.hibaSzoveg(e))}</p><p><a href="#/l/${esc(this.lid)}">Vissza a listához</a></p></div>`;
    });
    this.el.addEventListener('click', (e) => this.kattintas(e));
  }
  bezar() { if (this.leiratkoz) this.leiratkoz(); this.leiratkoz = null; }
  csatol(hely, { irhato }) {
    if (this.el.parentNode !== hely) hely.appendChild(this.el);
    if (irhato !== this.irhato) {
      this.irhato = irhato;
      if (this.t) this.epit();
    }
    for (const r of Object.values(this.racsok)) r.helyez();
  }

  adatJott(s) {
    if (!s.exists()) {
      if (s.metadata.fromCache) return; // még nem tudni: a szerver válaszára várunk
      this.t = null; this.racsok = {};
      this.el.innerHTML = `<div class="ures-allapot"><p>Ez a táblázat már nem létezik.</p><p><a href="#/l/${esc(this.lid)}">Vissza a listához</a></p></div>`;
      return;
    }
    const elso = !this.t;
    const d = s.data();
    for (const h of this.helyi.values()) {
      const resz = { ...(d[h.resz] || {}) };
      if (h.ertek === null) delete resz[h.kulcs]; else resz[h.kulcs] = h.ertek;
      d[h.resz] = resz;
    }
    this.t = { id: s.id, ...d };
    this.fuggo = s.metadata.hasPendingWrites;
    if (elso) this.epit(); else this.frissit();
  }

  // ---- felépítés ----
  epit() {
    const t = this.t, k = this.k, irhato = this.irhato;
    const suti = t.tipus === 'suti';
    const fokuszVolt = Object.values(this.racsok).some(r => document.activeElement === r.bev);
    this.el.innerHTML = `
      <div class="lista-fej tabla-fej">
        <div>
          <a class="vissza-link" href="#/l/${esc(this.lid)}">← Vissza a listához</a>
          <h1><span data-tabla-nev>${esc(t.nev)}</span>${irhato ? ` <button class="ikon-gomb kicsi-ikon" data-tabla="atnevez" title="Átnevezés" aria-label="Átnevezés">✎</button>` : ''}</h1>
          <div class="halvany"><span class="jelveny">${esc(TIPUS_NEV[t.tipus] || '')}</span> <span data-mentes></span></div>
        </div>
        <div class="fej-gombok">
          ${irhato ? `<button class="gomb fo" data-tabla="felvetel">${k.ikon('plusz')} Felvétel a listára</button>${k.sugoGomb('tablazat-felvetel')}` : ''}
          <button class="gomb" data-tabla="letoltes" title="Letöltés Excelbe (.xlsx)">${k.ikon('le')} <span class="csak-asztal">Letöltés .xlsx</span></button>
          <button class="gomb" data-tabla="masolat">Másolat</button>${k.sugoGomb('tablazat-masolat')}
          ${irhato ? `<button class="gomb veszely" data-tabla="torles">Törlés</button>` : ''}
        </div>
      </div>
      ${irhato ? `<div class="tabla-eszkoztar">
        <button class="gomb kicsi" data-tabla="vissza" title="Visszavonás (Ctrl+Z)">↶ Visszavonás</button>
        <button class="gomb kicsi" data-tabla="ujra" title="Újra (Ctrl+Y)">↷ Újra</button>
        <span class="valaszto"></span>
        <button class="gomb kicsi" data-tabla="sor-be">Sor beszúrása</button>
        <button class="gomb kicsi" data-tabla="sor-ki">Sor törlése</button>
        ${suti ? `<span data-oszlop-gombok><span class="valaszto"></span>
        <button class="gomb kicsi" data-tabla="oszlop-be">Oszlop beszúrása</button>
        <button class="gomb kicsi" data-tabla="oszlop-ki">Oszlop törlése</button></span>` : ''}
        ${k.sugoGomb('tablazat-szerkesztes')}
      </div>` : `<p class="halvany kicsi-szoveg">Ezt a táblázatot csak nézni tudod${t ? '' : ''}. Másolni (Ctrl+C) és letölteni lehet.</p>`}
      ${suti ? `
        <h2 class="tabla-cim">Sütemények és hozzávalók ${k.sugoGomb('tablazat-suti')}</h2>
        <div data-hely="fo"></div>
        <h2 class="tabla-cim">Egyéb – amit még venni kell ${k.sugoGomb('tablazat-egyeb')}</h2>
        <div data-hely="egyeb"></div>`
      : `<div data-hely="fo"></div>`}
      <p class="halvany kicsi-szoveg tabla-tipp">Kattints egy cellára és gépelj. Enter: le · Tab: jobbra · F2 vagy dupla kattintás: javítás · Delete: törlés · Ctrl+C / Ctrl+V: másolás és beillesztés (Excelből is) · Ctrl+Z: visszavonás</p>`;
    this.racsok = {};
    this.racsok.fo = new Racs(suti ? this.sutiOpciok() : this.listaOpciok());
    if (suti) this.racsok.egyeb = new Racs(this.egyebOpciok());
    for (const [resz, r] of Object.entries(this.racsok)) {
      r.irhato = irhato;
      r.adat = t[resz] || {};
      this.el.querySelector(`[data-hely="${resz}"]`).appendChild(r.el);
    }
    this.aktival(this.racsok[this.aktivResz] || this.racsok.fo, false);
    this.mindRajzol();
    if (fokuszVolt) this.racsok[this.aktivResz].fokusz();
    this.allapot();
  }
  frissit() {
    const t = this.t;
    const nevEl = this.el.querySelector('[data-tabla-nev]');
    if (nevEl) nevEl.textContent = t.nev;
    for (const [resz, r] of Object.entries(this.racsok)) r.adat = t[resz] || {};
    this.mindRajzol();
    this.allapot();
  }
  mindRajzol() {
    this.jelek = this.felvettJelek();
    for (const r of Object.values(this.racsok)) { r.rajzol(); if (r.mod !== 'nav') r.helyez(); }
  }
  allapot() {
    const el = this.el.querySelector('[data-mentes]');
    if (!el) return;
    const ki = this.t.modositottaNev ? ` · utoljára: ${this.t.modositottaNev}` : '';
    el.textContent = (this.fuggo ? (navigator.onLine ? 'Mentés…' : 'Offline: a gépen mentve, később szinkronizál') : 'Mentve') + ki;
  }
  aktival(racs, rajzol = true) {
    for (const [resz, r] of Object.entries(this.racsok)) {
      const ez = r === racs;
      r.el.classList.toggle('aktiv-racs', ez);
      if (ez) this.aktivResz = resz;
      if (rajzol && !ez) { if (r.mod !== 'nav') r.jovahagy(); r.jelol(); }
    }
    const og = this.el.querySelector('[data-oszlop-gombok]');
    if (og) og.hidden = this.aktivResz !== 'fo';
  }

  // A felvett sorok jelölése (✓ = felvéve, változatlan; ✎ = azóta módosult)
  felvettJelek() {
    const j = { lista: {}, egyeb: {}, oszlop: {} };
    const e = tablazatTetelek(this.t);
    for (const s of felvettJelol(e.sorok, this.t.felvett || {})) {
      if (!s.jelzes) continue;
      const allapot = s.elore === false ? 'felveve' : 'modosult';
      if (s.racsOszlop !== undefined) j.oszlop[s.racsOszlop] = { allapot, jelzes: s.jelzes };
      else if (s.blokk === 'Egyéb') j.egyeb[s.racsSor] = { allapot, jelzes: s.jelzes };
      else j.lista[s.racsSor] = { allapot, jelzes: s.jelzes };
    }
    return j;
  }
  jelHtml(x) {
    if (!x) return '';
    return x.allapot === 'felveve' ? `<span class="felvett-jel" title="${esc(x.jelzes)}">✓</span>` : `<span class="felvett-jel modosult" title="${esc(x.jelzes)}">✎</span>`;
  }

  // ---- a rácsok beállításai ----
  kozos(resz) {
    return {
      nev: resz,
      ir: (v) => this.valtoztat(resz, v),
      aktival: (r) => this.aktival(r),
      visszavon: () => this.visszavon(),
      ujra: () => this.ujra(),
      uzenet: this.k.uzenet
    };
  }
  listaOpciok() {
    return { ...this.kozos('fo'), cimke: 'Lista-táblázat cellája', osztaly: 'lista-racs', fixOszlop: LISTA_OSZLOPOK.length, minSor: 25,
      oszlopFej: (c) => LISTA_OSZLOPOK[c].cim, sorJel: (r) => this.jelHtml(this.jelek && this.jelek.lista[r]) };
  }
  egyebOpciok() {
    return { ...this.kozos('egyeb'), cimke: 'Egyéb lista cellája', osztaly: 'lista-racs', fixOszlop: EGYEB_OSZLOPOK.length, minSor: 12,
      oszlopFej: (c) => EGYEB_OSZLOPOK[c].cim, sorJel: (r) => this.jelHtml(this.jelek && this.jelek.egyeb[r]) };
  }
  sutiOpciok() {
    return { ...this.kozos('fo'), cimke: 'Sütis táblázat cellája', osztaly: 'suti-racs', minSor: SUTI_ELSO + 10, minOszlop: 10,
      cellaIrhato: (r, c) => !(c === 0 && r < SUTI_ELSO),
      felirat: (r, c) => c === 0 && r === SUTI_FEJ ? 'Sütemény ↓  Hozzávaló →' : c === 0 && r === SUTI_EGYSEG ? 'mértékegység' : '',
      cellaOsztaly: (r, c, v) => {
        if (r === SUTI_FEJ) return 'fej-sor';
        if (r === SUTI_EGYSEG) return 'egyseg-sor';
        if (c === 0) return 'suti-nev';
        return v && szamBe(v) === null ? 'nem-szam' : '';
      },
      lablec: (oszlopok) => {
        const o = sutiOsszesit(this.t.fo || {});
        let h = `<tr class="osszesen-sor"><th class="sorfej">Σ</th><td class="osszesen-cim">Összesen</td>`;
        for (let c = 1; c < oszlopok; c++) {
          const x = o[c];
          if (!x || (!x.bontas.length && !x.nemSzam.length)) { h += '<td></td>'; continue; }
          const cim = x.nemSzam.length ? `Nem szám, kimaradt: ${x.nemSzam.map(n => betu(c) + (n.r + 1)).join(', ')}` : '';
          h += `<td class="szam${x.nemSzam.length ? ' figyelmeztet' : ''}"${cim ? ` title="${esc(cim)}"` : ''}>${x.bontas.length ? esc(szam(x.osszeg)) : ''}${x.egyseg && x.bontas.length ? ' ' + esc(x.egyseg) : ''}${x.nemSzam.length ? ' ⚠️' : ''}${this.jelHtml(this.jelek && this.jelek.oszlop[c])}</td>`;
        }
        return h + '</tr>';
      } };
  }

  // ---- írás, visszavonás ----
  valtoztat(resz, valt, naplo = true) {
    if (!this.irhato || !this.t) return false;
    const regi = this.t[resz] || {};
    const elotte = {}, utana = {};
    for (const [kk, v] of Object.entries(valt)) {
      const uj = v || null, volt = regi[kk] || null;
      if (uj === volt) continue;
      elotte[kk] = volt; utana[kk] = uj;
    }
    if (!Object.keys(utana).length) { this.racsok[resz] && this.racsok[resz].rajzol(); return false; }
    const ujAdat = { ...regi };
    for (const [kk, v] of Object.entries(utana)) { if (v === null) delete ujAdat[kk]; else ujAdat[kk] = v; }
    if (Object.keys(ujAdat).length > HATAR[resz]) {
      this.k.uzenet(`A táblázat ezen része legfeljebb ${HATAR[resz]} kitöltött cellát tud tárolni. A változást nem mentettem.`);
      this.racsok[resz] && this.racsok[resz].rajzol();
      return false;
    }
    if (naplo) { this.vissza.push({ resz, elotte, utana }); if (this.vissza.length > 200) this.vissza.shift(); this.elore = []; }
    this.t = { ...this.t, [resz]: ujAdat, modositottaNev: this.k.nev };
    this.racsok[resz].adat = ujAdat;
    this.mindRajzol();
    const fb = this.k.fb, args = [], jelek = [];
    for (const [kk, v] of Object.entries(utana)) {
      args.push(new fb.FieldPath(resz, kk), v === null ? fb.deleteField() : v);
      const id = resz + '|' + kk, sor = ++this.sorszam;
      this.helyi.set(id, { resz, kulcs: kk, ertek: v, sor });
      jelek.push([id, sor]);
    }
    args.push('modositvaAt', fb.serverTimestamp(), 'modositottaNev', this.k.nev);
    this.fuggo = true; this.allapot();
    fb.updateDoc(this.ref, ...args)
      .catch(e => { console.warn('Táblázat írási hiba', e && e.code); this.k.uzenet('Hiba: ' + this.k.hibaSzoveg(e)); })
      .finally(() => { for (const [id, sor] of jelek) if (this.helyi.get(id)?.sor === sor) this.helyi.delete(id); });
    return true;
  }
  visszavon() {
    const e = this.vissza.pop();
    if (!e) { this.k.uzenet('Nincs mit visszavonni.'); return; }
    this.elore.push(e);
    this.valtoztat(e.resz, e.elotte, false);
  }
  ujra() {
    const e = this.elore.pop();
    if (!e) { this.k.uzenet('Nincs mit újra végrehajtani.'); return; }
    this.vissza.push(e);
    this.valtoztat(e.resz, e.utana, false);
  }
  szerkezet(muvelet) {
    const resz = this.aktivResz, r = this.racsok[resz];
    if (!r || !this.irhato) return;
    if (r.mod !== 'nav') r.jovahagy();
    const { r0, r1, c0, c1 } = r.tartomany();
    const suti = this.t.tipus === 'suti' && resz === 'fo';
    const regi = this.t[resz] || {};
    let uj;
    if (muvelet === 'sor-be') {
      if (suti && r0 < SUTI_ELSO) { this.k.uzenet('A hozzávaló és a mértékegység sor fölé nem lehet sort beszúrni.'); return; }
      uj = sorBeszur(regi, r0, r1 - r0 + 1);
    } else if (muvelet === 'sor-ki') {
      if (suti && r0 < SUTI_ELSO) { this.k.uzenet('A hozzávaló és a mértékegység sor nem törölhető.'); return; }
      uj = sorTorol(regi, r0, r1);
    } else if (muvelet === 'oszlop-be') {
      if (!suti) return;
      if (c0 < 1) { this.k.uzenet('A sütemények oszlopa elé nem lehet oszlopot beszúrni.'); return; }
      uj = oszlopBeszur(regi, c0, c1 - c0 + 1);
    } else if (muvelet === 'oszlop-ki') {
      if (!suti) return;
      if (c0 < 1) { this.k.uzenet('A sütemények oszlopa nem törölhető.'); return; }
      uj = oszlopTorol(regi, c0, c1);
    }
    if (uj) { this.valtoztat(resz, kulonbseg(regi, uj)); r.fokusz(); }
  }

  kattintas(e) {
    const g = e.target.closest('[data-tabla]');
    if (!g || !this.t) return;
    const k = this.k;
    switch (g.dataset.tabla) {
      case 'vissza': this.visszavon(); this.racsok[this.aktivResz].fokusz(); break;
      case 'ujra': this.ujra(); this.racsok[this.aktivResz].fokusz(); break;
      case 'sor-be': case 'sor-ki': case 'oszlop-be': case 'oszlop-ki': this.szerkezet(g.dataset.tabla); break;
      case 'felvetel': k.felvetel(this.t, () => this.t); break;
      case 'letoltes': k.letoltes(this.t); break;
      case 'masolat': k.masolat(this.t); break;
      case 'torles': k.torles(this.t); break;
      case 'atnevez': k.atnevezes(this.t); break;
    }
  }
}
