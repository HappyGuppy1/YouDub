// API hesapları: StudioFlow ve Viral Radar ile AYNI dosya biçimi, hizmet başına birden çok hesap.
//
// Yer: Belgeler\YouDub\Ayarlar\api-hesaplari.txt
//     gemini.aktif = ana
//     gemini.ana.gemini_key = AIza...
//     cloudflare.ev.cf_account_id = 023e...
//     cloudflare.ev.cf_token = cfut_...
//
// Anahtarlar hiçbir zaman arayüze gönderilmez ve günlüğe yazılmaz; arayüz yalnızca hesap ADLARINI görür.
import fs from 'node:fs';
import path from 'node:path';
import { DOSYA, DIGER_HESAP_DOSYALARI } from './yollar.js';

const BASLIK = '# YouDub API hesapları. Bu dosyayı paylaşma.\n';
export const HIZMETLER = {
  gemini: { alanlar: ['gemini_key'] },
  cloudflare: { alanlar: ['cf_account_id', 'cf_token'] },
};

function dosyaOku(yol) {
  const veri = {};
  try {
    for (let satir of fs.readFileSync(yol, 'utf8').replace(/^\uFEFF/, '').split(/\r?\n/)) {
      satir = satir.trim();
      if (!satir || satir.startsWith('#') || !satir.includes('=')) continue;
      const i = satir.indexOf('=');
      veri[satir.slice(0, i).trim()] = satir.slice(i + 1).trim();
    }
  } catch { /* dosya yok */ }
  return veri;
}
const oku = () => dosyaOku(DOSYA.hesaplar);

function yaz(veri) {
  fs.mkdirSync(path.dirname(DOSYA.hesaplar), { recursive: true });
  const satirlar = [BASLIK];
  for (const h of Object.keys(HIZMETLER)) {
    if (veri[`${h}.aktif`]) satirlar.push(`${h}.aktif = ${veri[`${h}.aktif`]}`);
    for (const [k, v] of Object.entries(veri)) if (k.startsWith(h + '.') && !k.endsWith('.aktif')) satirlar.push(`${k} = ${v}`);
    satirlar.push('');
  }
  fs.writeFileSync(DOSYA.hesaplar, satirlar.join('\n'), 'utf8');
}

/** Hizmetin hesapları `{ ad: değer }` (Cloudflare'de değer "accountId token"), aktif hesap başta. */
function listele(veri, hizmet) {
  const alanlar = HIZMETLER[hizmet].alanlar;
  const adlar = [...new Set(Object.keys(veri).filter(k => k.startsWith(hizmet + '.') && k.split('.').length === 3
    && alanlar.includes(k.split('.')[2])).map(k => k.split('.')[1]))];
  const aktif = veri[`${hizmet}.aktif`];
  adlar.sort((a, b) => (a !== aktif) - (b !== aktif));
  const sonuc = {};
  for (const ad of adlar) {
    const degerler = alanlar.map(a => veri[`${hizmet}.${ad}.${a}`] || '');
    if (degerler.every(Boolean)) sonuc[ad] = degerler.join(' ');
  }
  return sonuc;
}

export const hesaplar = hizmet => listele(oku(), hizmet);
export const adlar = () => Object.fromEntries(Object.keys(HIZMETLER).map(h => [h, Object.keys(hesaplar(h))]));

/** Anahtarı servise sorar: geçerliyse null, değilse hata metni. Kota harcamaz. */
async function dogrula(hizmet, deger) {
  try {
    if (hizmet === 'gemini') {
      const r = await fetch('https://generativelanguage.googleapis.com/v1beta/models?pageSize=1', { headers: { 'x-goog-api-key': deger }, signal: AbortSignal.timeout(20_000) });
      return r.ok || r.status === 429 ? null : `Gemini bu anahtarı kabul etmedi (HTTP ${r.status}).`;
    }
    const [hesap, token] = deger.split(/\s+/);
    for (const adres of ['https://api.cloudflare.com/client/v4/user/tokens/verify', `https://api.cloudflare.com/client/v4/accounts/${hesap}/tokens/verify`]) {
      const r = await fetch(adres, { headers: { Authorization: 'Bearer ' + token }, signal: AbortSignal.timeout(20_000) });
      if (r.ok && (await r.json()).success) return null;
      if (![401, 403].includes(r.status)) return `Cloudflare yanıtı: HTTP ${r.status}.`;
    }
    return 'Cloudflare bu token\'ı kabul etmedi (Workers AI izni ve Account ID\'yi denetle).';
  } catch {
    return 'Servise ulaşılamadı; internet bağlantısını denetle.';
  }
}

const temizAd = ad => String(ad || '').trim().replace(/[.\s=#]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);

/** Hesap ekler ya da günceller; kaydetmeden önce servise sorarak dener. Güncel ad listesini döndürür. */
export async function ekle(hizmet, ad, deger) {
  ad = temizAd(ad);
  deger = String(deger || '').trim();
  if (!ad) throw new Error('Hesaba bir ad ver (ör. kişisel).');
  if (!deger || deger.length > 600 || /[^\x20-\x7e]/.test(deger)) throw new Error('Anahtarda geçersiz karakter var; yeniden yapıştır.');
  const parcalar = deger.split(/\s+/);
  if (hizmet === 'cloudflare' && (parcalar.length !== 2 || !/^[0-9a-f]{32}$/.test(parcalar[0]))) throw new Error('Cloudflare Account ID 32 karakter olmalı (0-9, a-f).');
  if (hizmet === 'gemini' && parcalar.length !== 1) throw new Error('Anahtarda boşluk var; yeniden yapıştır.');
  const sorun = await dogrula(hizmet, deger);
  if (sorun) throw new Error(sorun);
  const veri = oku();
  HIZMETLER[hizmet].alanlar.forEach((alan, i) => { veri[`${hizmet}.${ad}.${alan}`] = parcalar[i]; });
  if (!veri[`${hizmet}.aktif`]) veri[`${hizmet}.aktif`] = ad;
  yaz(veri);
  return Object.keys(hesaplar(hizmet));
}

export function sil(hizmet, ad) {
  const veri = oku();
  if (!Object.keys(veri).some(k => k.startsWith(`${hizmet}.${ad}.`))) throw new Error(`'${ad}' adlı hesap yok.`);
  for (const k of Object.keys(veri)) if (k.startsWith(`${hizmet}.${ad}.`)) delete veri[k];
  if (veri[`${hizmet}.aktif`] === ad) delete veri[`${hizmet}.aktif`];
  yaz(veri);
  return Object.keys(hesaplar(hizmet));
}

/** StudioFlow / Viral Radar'ın hesap dosyalarındaki Gemini ve Cloudflare hesaplarını kopyalar (var olanlara dokunmaz). */
export function iceAktar() {
  const veri = oku(), rapor = [];
  for (const [program, yol] of DIGER_HESAP_DOSYALARI) {
    if (!fs.existsSync(yol)) continue;
    const diger = dosyaOku(yol);
    let adet = 0;
    for (const hizmet of Object.keys(HIZMETLER)) {
      for (const [ad, deger] of Object.entries(listele(diger, hizmet))) {
        if (Object.keys(veri).some(k => k.startsWith(`${hizmet}.${ad}.`))) continue;
        deger.split(' ').forEach((p, i) => { veri[`${hizmet}.${ad}.${HIZMETLER[hizmet].alanlar[i]}`] = p; });
        if (!veri[`${hizmet}.aktif`]) veri[`${hizmet}.aktif`] = ad;
        adet++;
      }
    }
    rapor.push(`${program}: ${adet} hesap`);
  }
  yaz(veri);
  return rapor.length ? rapor.join(' · ') : 'StudioFlow ya da Viral Radar hesap dosyası bulunamadı.';
}
