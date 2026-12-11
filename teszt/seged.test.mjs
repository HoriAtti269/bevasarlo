// Egységtesztek a segédfüggvényekhez: node teszt/seged.test.mjs
import assert from 'node:assert/strict';
import * as s from '../js/seged.js';

let db = 0;
function t(nev, fn) { fn(); db++; console.log('OK  ' + nev); }

t('kulcs: kis/nagybetű és szóköz nem számít', () => {
  assert.equal(s.kulcs('  Paradicsom '), 'paradicsom');
  assert.equal(s.kulcs('PARADICSOM'), s.kulcs('paradicsom'));
  assert.equal(s.kulcs('kifli  krumpli'), 'kifli krumpli');
  assert.notEqual(s.kulcs('krumpli'), s.kulcs('kifli krumpli'));
  assert.equal(s.kulcs('Őszibarack'), 'őszibarack');
});
t('szamBe: vesszős szám', () => {
  assert.equal(s.szamBe('1,5'), 1.5);
  assert.equal(s.szamBe(''), null);
  assert.equal(s.szamBe('abc'), null);
  assert.equal(s.szamBe('-2'), null);
});
t('mennyisegOsszeg: azonos egység összead', () => {
  assert.equal(s.mennyisegOsszeg([{ mennyiseg: 1, egyseg: 'kg' }, { mennyiseg: 2, egyseg: 'kg' }]), '3 kg');
});
t('mennyisegOsszeg: egység kis/nagybetű nem számít', () => {
  assert.equal(s.mennyisegOsszeg([{ mennyiseg: 1, egyseg: 'kg' }, { mennyiseg: 0.5, egyseg: 'KG ' }]), '1,5 kg');
});
t('mennyisegOsszeg: eltérő egység felsorol, nincs átváltás', () => {
  assert.equal(s.mennyisegOsszeg([{ mennyiseg: 1, egyseg: 'kg' }, { mennyiseg: 50, egyseg: 'dkg' }, { mennyiseg: 2, egyseg: 'db' }]), '1 kg + 50 dkg + 2 db');
});
t('mennyisegOsszeg: mennyiség nélküli tétel', () => {
  assert.equal(s.mennyisegOsszeg([{ mennyiseg: 2, egyseg: 'db' }, { mennyiseg: null, egyseg: '' }]), '2 db + 1 tétel mennyiség nélkül');
});
t('mennyisegOsszeg: egység szám nélkül', () => {
  assert.equal(s.mennyisegOsszeg([{ mennyiseg: null, egyseg: 'csokor' }, { mennyiseg: null, egyseg: 'csokor' }]), '2× csokor');
});
t('mennyisegOsszeg: lebegőpontos hiba nincs', () => {
  assert.equal(s.mennyisegOsszeg([{ mennyiseg: 0.1, egyseg: 'l' }, { mennyiseg: 0.2, egyseg: 'l' }]), '0,3 l');
});
t('osszevon: csak pontos (normalizált) egyezés', () => {
  const g = s.osszevon([{ nev: 'Krumpli' }, { nev: 'kifli krumpli' }, { nev: 'krumpli ' }]);
  assert.equal(g.length, 2);
  assert.equal(g[0].length, 2);
});
t('esc: HTML-t semlegesít', () => {
  assert.equal(s.esc('<b>"x"&\'</b>'), '&lt;b&gt;&quot;x&quot;&amp;&#39;&lt;/b&gt;');
});
t('biztonsagosLink: javascript: tiltva', () => {
  assert.equal(s.biztonsagosLink('javascript:alert(1)'), '');
  assert.equal(s.biztonsagosLink('https://pelda.hu/x'), 'https://pelda.hu/x');
});
t('forint', () => { assert.equal(s.forint(12500).replace(/\s/g, ' '), '12 500 Ft'); });
console.log(`\n${db} teszt sikeres`);
