// Kendi sesinle temizleme: seslendirme yok. Dökümün bulduğu "eee", "ııı", "hmm" anları orijinal kayıtta
// sessizliğe çevrilir; ses tamamen konuşanın kendi sesi kalır, süre ve zamanlama birebir aynıdır.
// Kanallar (stereo) ve örnekleme hızı korunur. Saf hesaplar: DOM ve ağ yok.
import { dolguMu } from "./bloklar.js";

export const KENAR_PAYI = 0.03;    // dolgunun iki yanına eklenen pay (sn); komşu kelimeye asla taşmaz
export const KOMSU_PAYI = 0.01;    // komşu kelimeyle arada bırakılan en az boşluk (sn)
export const YUMUSAMA = 0.012;     // sessizliğe giriş ve çıkışta "çıt" sesi olmasın diye kısma süresi (sn)

/**
 * Susturulacak aralıklar `[[bas, son]]` (sıralı, birleşik). `ham`: dolgular dahil döküm kelimeleri;
 * `sesten`: dökümde yazmayan, sesli boşluklardan bulunan dolgular. Aralık komşu kelimelere taşmaz.
 */
export function susturmaAraliklari(ham, sesten = []) {
  const araliklar = [];
  ham.forEach(([bas, son, kelime], i) => {
    if (!dolguMu(kelime)) return;
    let onceki = 0, sonraki = Infinity;
    for (let j = i - 1; j >= 0; j--) if (!dolguMu(ham[j][2])) { onceki = ham[j][1]; break; }
    for (let j = i + 1; j < ham.length; j++) if (!dolguMu(ham[j][2])) { sonraki = ham[j][0]; break; }
    const a = Math.max(bas - KENAR_PAYI, onceki + KOMSU_PAYI), b = Math.min(son + KENAR_PAYI, sonraki - KOMSU_PAYI);
    if (b - a > 0.02) araliklar.push([a, b]);
  });
  for (const [a, b] of sesten) if (b - a > 0.02) araliklar.push([a, b]);
  araliklar.sort((x, y) => x[0] - y[0]);
  const birlesik = [];
  for (const [a, b] of araliklar) {
    const son = birlesik[birlesik.length - 1];
    if (son && a <= son[1]) son[1] = Math.max(son[1], b);
    else birlesik.push([a, b]);
  }
  return birlesik;
}

/**
 * Kanalların kopyasında aralıkları susturur ve her kanalı tam `n` örneğe getirir (eksikse sessizlikle
 * tamamlanır, fazlaysa kırpılır). Sessizliğin kenarları `YUMUSAMA` boyunca yumuşakça kısılır.
 */
export function sustur(kanallar, hiz, araliklar, n) {
  const yum = Math.max(1, Math.round(YUMUSAMA * hiz));
  return kanallar.map((kanal) => {
    const cikti = new Float32Array(n);
    cikti.set(kanal.subarray(0, Math.min(n, kanal.length)));
    for (const [bas, son] of araliklar) {
      const a = Math.max(0, Math.round(bas * hiz)), b = Math.min(n, Math.round(son * hiz));
      if (b <= a) continue;
      for (let i = a; i < b; i++) cikti[i] = 0;
      for (let k = 1; k <= yum; k++) {                       // giriş ve çıkışta kosinüs kısma
        const g = 0.5 - 0.5 * Math.cos(Math.PI * k / (yum + 1));
        if (a - k >= 0) cikti[a - k] *= g;
        if (b - 1 + k < n) cikti[b - 1 + k] *= g;
      }
    }
    return cikti;
  });
}

/** Çok kanallı 16 bit WAV. */
export function wavCokKanal(kanallar, hiz) {
  const k = kanallar.length, n = kanallar[0].length;
  const veri = new DataView(new ArrayBuffer(44 + n * k * 2));
  const yaz = (konum, metin) => { for (let i = 0; i < metin.length; i++) veri.setUint8(konum + i, metin.charCodeAt(i)); };
  yaz(0, "RIFF"); veri.setUint32(4, 36 + n * k * 2, true); yaz(8, "WAVEfmt ");
  veri.setUint32(16, 16, true); veri.setUint16(20, 1, true); veri.setUint16(22, k, true);
  veri.setUint32(24, hiz, true); veri.setUint32(28, hiz * k * 2, true);
  veri.setUint16(32, k * 2, true); veri.setUint16(34, 16, true);
  yaz(36, "data"); veri.setUint32(40, n * k * 2, true);
  let konum = 44;
  for (let i = 0; i < n; i++) {
    for (let c = 0; c < k; c++) {
      const s = Math.max(-1, Math.min(1, kanallar[c][i]));
      veri.setInt16(konum, s < 0 ? s * 0x8000 : s * 0x7fff, true);
      konum += 2;
    }
  }
  return new Blob([veri], { type: "audio/wav" });
}
