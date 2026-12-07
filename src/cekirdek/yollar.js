// Kullanıcı verisinin yeri: Belgeler\YouDub (Viral Radar ve StudioFlow ile aynı düzen).
// Program kodu kurulum klasöründe; API anahtarları, çıktılar ve günlük burada durur. Kaldırma bu klasöre dokunmaz.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export function belgeler() {
  // Electron çalışıyorsa onun "documents" yolu (OneDrive'a taşınmış Belgeler dahil); yoksa ev klasörü
  return globalThis.__YD_BELGELER || path.join(os.homedir(), 'Documents');
}

export const KOK = process.env.YOUDUB_VERI || path.join(belgeler(), 'YouDub');
export const AYARLAR = path.join(KOK, 'Ayarlar');
export const CIKTILAR = path.join(KOK, 'Ciktilar');
export const KAYITLAR = path.join(KOK, 'Kayitlar');

export const DOSYA = {
  hesaplar: path.join(AYARLAR, 'api-hesaplari.txt'),
  gunluk: path.join(KAYITLAR, 'youdub.log'),
};

/** İçe aktarılabilecek diğer programların hesap dosyaları (aynı biçim). */
export const DIGER_HESAP_DOSYALARI = [
  ['StudioFlow', path.join(belgeler(), 'StudioFlow', 'Ayarlar', 'api-hesaplari.txt')],
  ['StudioFlow (eski)', 'C:\\Canlandir\\api-hesaplari.txt'],
  ['Viral Radar', path.join(belgeler(), 'Viral Radar', 'Ayarlar', 'api-hesaplari.txt')],
];

export function klasorleriHazirla() {
  for (const k of [AYARLAR, CIKTILAR, KAYITLAR]) fs.mkdirSync(k, { recursive: true });
  const oku = path.join(KOK, 'BENİ OKU.txt');
  if (!fs.existsSync(oku)) {
    fs.writeFileSync(oku, [
      'YouDub kullanıcı klasörü',
      '',
      'Ayarlar\\api-hesaplari.txt : API anahtarların (yalnızca bu bilgisayarda durur, kimseyle paylaşma).',
      'Ciktilar\\                 : ürettiğin dublajlar (WAV, SRT, metin), her biri kendi klasöründe.',
      'Kayitlar\\                 : program günlüğü (sorun bildirirken işe yarar).',
      '',
      'Programı kaldırmak bu klasörü silmez.',
    ].join('\r\n'), 'utf8');
  }
}

export function gunluk(mesaj) {
  try {
    fs.appendFileSync(DOSYA.gunluk, `${new Date().toISOString()}  ${mesaj}\n`, 'utf8');
  } catch { /* günlük yazılamazsa program durmasın */ }
}
