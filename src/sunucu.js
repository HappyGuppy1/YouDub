// Yerel sunucu: yalnızca 127.0.0.1'e bağlanır. İki işi vardır:
//   1. Arayüzü (src/arayuz) sunar.
//   2. "Yerel kasa": StudioFlow Mobil'in Cloudflare kasasıyla (araci/kasa.js) aynı adresleri karşılar. Arayüz isteği
//      buraya gönderir, sunucu doğru hesabın anahtarını ekleyip Gemini'ye / Cloudflare Workers AI'a iletir.
//      Anahtarlar Belgeler\YouDub\Ayarlar\api-hesaplari.txt'de durur ve hiçbir yanıtta arayüze dönmez.
//
// Her açılışta rastgele bir oturum parolası üretilir ve yalnızca arayüz sayfasına gömülür; parolasız istek reddedilir.
// Böylece bilgisayardaki başka bir program ya da tarayıcıda açık bir site bu sunucuyu kullanamaz.
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { CIKTILAR, gunluk } from './cekirdek/yollar.js';
import * as hesaplar from './cekirdek/hesaplar.js';

const ARAYUZ = path.join(path.dirname(fileURLToPath(import.meta.url)), 'arayuz');
const TURLER = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.png': 'image/png', '.ico': 'image/x-icon', '.svg': 'image/svg+xml', '.json': 'application/json' };
const AZAMI_GOVDE = 200 * 1024 * 1024;
const GUVENLI_AD = /^[\p{L}\p{N} _.\-()]{1,120}$/u;

const json = (kod, govde, ek = {}) => ({ kod, govde: Buffer.from(JSON.stringify(govde)), tur: 'application/json', ek });
// Sunucunun kendi hataları X-Kasa-Hata taşır: arayüz bunları servis hatasından ayırır (hesap havuzu sağlam hesabı elemez).
const hata = (kod, mesaj) => json(kod, { hata: mesaj }, { 'X-Kasa-Hata': '1' });

async function govdeOku(istek) {
  const parcalar = [];
  let boy = 0;
  for await (const p of istek) {
    boy += p.length;
    if (boy > AZAMI_GOVDE) throw Object.assign(new Error('İstek çok büyük.'), { kod: 413 });
    parcalar.push(p);
  }
  return Buffer.concat(parcalar);
}

function statik(yol, oturum) {
  const goreli = decodeURIComponent(yol === '/' ? '/index.html' : yol).replace(/^\/+/, '');
  const tam = path.resolve(ARAYUZ, goreli);
  if (!tam.startsWith(ARAYUZ + path.sep) || !fs.existsSync(tam) || !fs.statSync(tam).isFile()) return hata(404, 'Bulunamadı.');
  let govde = fs.readFileSync(tam);
  if (goreli === 'index.html') govde = Buffer.from(govde.toString('utf8').replace('%%OTURUM%%', oturum), 'utf8');
  return { kod: 200, govde, tur: TURLER[path.extname(tam)] || 'application/octet-stream', ek: {} };
}

/** Servis isteğini doğru hesabın anahtarıyla iletir (kasa.js ile aynı kalıplar; başka adrese istek gitmez). */
async function ilet(istek, yol, govde) {
  let es, hizmet, hedef;
  if ((es = /^\/gemini(\/v1beta\/(?:models\/[\w.\-]+:generateContent|interactions))$/.exec(yol))) {
    hizmet = 'gemini';
    hedef = 'https://generativelanguage.googleapis.com' + es[1];
  } else if ((es = /^\/cloudflare\/ai\/run\/(@cf\/[\w.\-]+\/[\w.\-]+)$/.exec(yol))) {
    hizmet = 'cloudflare';
    hedef = es[1];
  } else {
    return hata(404, 'Bu istek iletilmez.');
  }
  let ad;
  try { ad = decodeURIComponent(istek.headers['x-kasa-hesap'] || ''); } catch { ad = ''; }
  const deger = hesaplar.hesaplar(hizmet)[ad];
  if (!deger) return hata(404, `'${ad}' adlı ${hizmet} hesabı yok.`);
  const basliklar = {};
  if (istek.headers['content-type']) basliklar['Content-Type'] = istek.headers['content-type'];
  if (hizmet === 'gemini') {
    basliklar['x-goog-api-key'] = deger;
  } else {
    const [hesap, token] = deger.split(/\s+/);
    hedef = `https://api.cloudflare.com/client/v4/accounts/${hesap}/ai/run/${hedef}`;
    basliklar.Authorization = `Bearer ${token}`;
  }
  let yanit;
  try {
    yanit = await fetch(hedef, { method: 'POST', headers: basliklar, body: govde, signal: AbortSignal.timeout(600_000) });
  } catch (h) {
    gunluk(`${hizmet} isteği ulaşmadı: ${h.message}`);
    return hata(502, 'Servise ulaşılamadı; internet bağlantısını denetle.');
  }
  return { kod: yanit.status, govde: Buffer.from(await yanit.arrayBuffer()), tur: yanit.headers.get('content-type') || 'application/octet-stream', ek: {} };
}

/** Çıktıyı Belgeler\YouDub\Ciktilar\<klasör>\<ad> olarak yazar. */
function kaydet(u, govde) {
  const klasor = u.searchParams.get('klasor') || '', ad = u.searchParams.get('ad') || '';
  if (!GUVENLI_AD.test(klasor) || !GUVENLI_AD.test(ad) || klasor.startsWith('.') || ad.startsWith('.')) return hata(400, 'Geçersiz dosya adı.');
  const hedef = path.join(CIKTILAR, klasor);
  fs.mkdirSync(hedef, { recursive: true });
  fs.writeFileSync(path.join(hedef, ad), govde);
  return json(200, { yol: path.join(hedef, ad), klasor: hedef });
}

function klasoruAc(u) {
  const klasor = u.searchParams.get('klasor') || '';
  const hedef = klasor && GUVENLI_AD.test(klasor) ? path.join(CIKTILAR, klasor) : CIKTILAR;
  fs.mkdirSync(hedef, { recursive: true });
  const komut = process.platform === 'win32' ? 'explorer' : process.platform === 'darwin' ? 'open' : 'xdg-open';
  spawn(komut, [hedef], { detached: true, stdio: 'ignore' }).on('error', () => {}).unref();
  return json(200, { yol: hedef });
}

async function isle(istek, u, oturum) {
  const yol = u.pathname;
  if (istek.method === 'GET' && !yol.startsWith('/hesaplar')) return statik(yol, oturum);

  const verilen = String(istek.headers.authorization || '').replace(/^Bearer\s+/i, '');
  const a = Buffer.from(verilen), b = Buffer.from(oturum);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return hata(401, 'Oturum parolası yanlış; programı yeniden başlat.');

  if (istek.method === 'GET' && yol === '/hesaplar') return json(200, { ...hesaplar.adlar(), huggingface: [], yazilabilir: true });
  let es;
  if ((es = /^\/hesap\/(gemini|cloudflare)(?:\/([^/]+))?$/.exec(yol))) {
    try {
      if (istek.method === 'DELETE') return json(200, { adlar: hesaplar.sil(es[1], decodeURIComponent(es[2] || '')) });
      if (istek.method === 'PUT') {
        const g = JSON.parse((await govdeOku(istek)).toString('utf8') || '{}');
        return json(200, { adlar: await hesaplar.ekle(es[1], g.ad, g.deger) });
      }
    } catch (h) {
      return hata(400, String(h.message || h));
    }
  }
  if (istek.method === 'POST' && yol === '/ice-aktar') return json(200, { mesaj: hesaplar.iceAktar() });
  if (istek.method === 'POST' && yol === '/kaydet') return kaydet(u, await govdeOku(istek));
  if (istek.method === 'POST' && yol === '/klasoru-ac') return klasoruAc(u);
  if (istek.method === 'POST') return ilet(istek, yol, await govdeOku(istek));
  return hata(404, 'Bulunamadı.');
}

/** Sunucuyu başlatır; `{ adres, kapat }` döndürür. Önce sabit port denenir (ayarlar hatırlansın), doluysa boş port. */
export function baslat(port = 47610) {
  const oturum = crypto.randomBytes(24).toString('base64url');
  const sunucu = http.createServer(async (istek, cevap) => {
    const u = new URL(istek.url, 'http://127.0.0.1');
    let y;
    try {
      y = await isle(istek, u, oturum);
    } catch (h) {
      gunluk(`${istek.method} ${u.pathname}: ${h.stack || h}`);
      y = hata(h.kod || 500, String(h.message || h));
    }
    cevap.writeHead(y.kod, { 'Content-Type': y.tur, 'Content-Length': y.govde.length, 'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff', ...y.ek });
    cevap.end(y.govde);
  });
  sunucu.requestTimeout = 0;
  const dinle = p => new Promise((coz, reddet) => {
    sunucu.once('error', reddet);
    sunucu.listen(p, '127.0.0.1', () => { sunucu.removeListener('error', reddet); coz(); });
  });
  return dinle(port).catch(() => dinle(0)).then(() => ({
    adres: `http://127.0.0.1:${sunucu.address().port}`,
    kapat: () => new Promise(c => { sunucu.close(() => c()); sunucu.closeAllConnections?.(); }),
  }));
}
