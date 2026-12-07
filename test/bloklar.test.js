// Saf hesapların testleri: `npm test` (Node 22+; tarayıcı ya da ağ gerekmez).
import test from 'node:test';
import assert from 'node:assert/strict';
import * as B from '../src/arayuz/js/bloklar.js';
import { kesimNoktalari, duraklamayaOturt } from '../src/arayuz/js/kesim.js';

const ham = [[0.5, 0.9, 'Merhaba'], [0.95, 1.4, 'arkadaşlar.'], [2, 2.3, 'Bugün'], [2.35, 2.9, 'ııı'], [3.2, 3.6, 'yeni'],
  [3.65, 4.8, 'özellik.'], [6, 6.4, 'Eee,'], [6.5, 6.9, 'önce'], [6.95, 8.4, 'dinleyin.']];

test('dolgular tanınır, kelimeler korunur', () => {
  for (const k of ['ııı', 'Eee,', 'hmm', 'aa', 'ıhm', 'Öööm']) assert.ok(B.dolguMu(k), k);
  for (const k of ['a', 'e', 'ama', 'anne', 'Merhaba']) assert.ok(!B.dolguMu(k), k);
});

test('dolgu yerinde blok bölünür ve dublaj o boşluğa taşmaz', () => {
  const { kelimeler, dolgular } = B.dolgulariAyikla(ham);
  assert.equal(dolgular.length, 2);
  assert.equal(kelimeler.find((k) => k[2].startsWith('önce') || k[2].startsWith('Önce'))[2], 'Önce');
  const bloklar = B.bloklariKur(kelimeler, dolgular);
  assert.deepEqual(bloklar.map((b) => b.text), ['Merhaba arkadaşlar.', 'Bugün', 'yeni özellik.', 'Önce dinleyin.']);
  assert.ok(Math.abs(bloklar[1].bitis - 2.45) < 1e-9);
  const y = B.yerlestir(bloklar, [0.9, 0.8, 1.5, 1.9], 10);
  assert.ok(y[1].hiz <= B.AZAMI_HIZ + 1e-9);
  for (let i = 1; i < y.length; i++) assert.ok(y[i].bas >= y[i - 1].bas + y[i - 1].sure - 1e-9, 'üst üste binme yok');
});

test('karışım kaynağın süresine örneğine kadar eşittir', () => {
  for (const toplam of [12.0371, 31.061, 0.5]) {
    const { pcm } = B.karistir([new Float32Array(24000).fill(0.3)], [{ bas: 0.2 }], toplam, 24000);
    assert.equal(pcm.length, Math.round(toplam * 24000));
  }
});

test('okuma whisper kelimeleriyle blok sınırlarından kesilir', () => {
  const hiz = 16000, ses = new Float32Array(4 * hiz);
  const kel = [[0.1, 0.5, 'Bir'], [0.55, 0.9, 'iki.'], [1.5, 1.9, 'Üç'], [1.95, 2.4, 'dört.'], [3.0, 3.5, 'Beş.']];
  for (const [a, b] of kel) for (let i = a * hiz; i < b * hiz; i++) ses[i | 0] = Math.sin(i) * 0.3;
  const kesim = kesimNoktalari(['Bir iki.', 'Üç dört.', 'Beş.'], kel, ses, hiz);
  assert.ok(kesim[0] > 0.9 && kesim[0] < 1.5, String(kesim));
  assert.ok(kesim[1] > 2.4 && kesim[1] < 3.0, String(kesim));
  const tahmin = duraklamayaOturt(['Bir iki.', 'Üç dört.', 'Beş.'], ses, hiz);
  assert.equal(tahmin.length, 2);
});
