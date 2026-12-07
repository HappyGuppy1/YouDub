<p align="center"><img src="marka/youdub.png" width="128" alt="YouDub"></p>

# YouDub

Videonun ya da ses kaydının konuşmasını yazıya döker, **"eee", "ııı", "hmm"** gibi dolguları keser ve
konuşmayı yeniden seslendirir (istersen başka bir dile çevirerek). Çıkan dublaj **kaynakla birebir aynı
sürededir**: her cümle orijinalde başladığı saniyede başlar, kesilen dolguların yeri sessiz kalır.

> **Sürüm 0.1 (ilk sürüm).** Windows için. Hata bulursan bir [issue](https://github.com/HappyGuppy1/YouDub/issues) aç;
> **Belgeler\YouDub\Kayitlar\youdub.log** dosyasını eklersen sorunu bulmak kolaylaşır.

## Kurulum

1. [Releases](https://github.com/HappyGuppy1/YouDub/releases) sayfasından son sürümün
   **`YouDub-Setup-x.y.z.exe`** dosyasını indir.
2. Çift tıkla, kurulumu tamamla. Masaüstüne ve Başlat menüsüne **YouDub** kısayolu gelir.
3. Program açılınca **API hesapları** bölümünden bir Gemini anahtarı ekle (ücretsiz). StudioFlow ya da
   Viral Radar kullanıyorsan **İçe aktar** düğmesi hesaplarını oradan kopyalar.

İlk açılışta program, kendi klasörünü **Belgeler\YouDub** altında oluşturur:

| Klasör | İçinde ne var |
|---|---|
| `Ayarlar\api-hesaplari.txt` | API anahtarların. Yalnızca bu bilgisayarda durur; kimseyle paylaşma. |
| `Ciktilar\` | Her dublaj kendi klasöründe: `.wav` ses, `.srt` altyazı, dublaj metni, ham döküm |
| `Kayitlar\` | Program günlüğü (sorun bildirirken işe yarar) |

Programı kaldırmak bu klasörü silmez.

## Nasıl çalışır?

1. **Döküm:** ses Gemini 3.5 Transcribe ile kelime kelime, zamanlarıyla yazıya dökülür (~5 dakikalık
   parçalar, sessiz yerlerden bölünür).
2. **Dolgu kesme:** dökümde yazan dolgular atılır. Gemini'nin hiç yazmadığı dolgular da sesten bulunur:
   iki kelime arasındaki **sesli boşluk** dolgu sayılır.
3. **Bloklar:** konuşma cümle sonlarından, kesilen dolguların yerinden ve uzun duraklamalardan bloklara
   bölünür. Her blok orijinal başlangıç saniyesine oturur.
4. **Çeviri (dil farklıysa):** bütün bloklar tek istekte, her biri kendi süresine sığacak kelime
   bütçesiyle çevrilir. Sığmayan blok bir kez daha, daha kısa çevrilir.
5. **Seslendirme:** bloklar ~1500 karakterlik büyük okumalar hâlinde **tek seferde** okunur (tını sabit
   kalır, istek sayısı ~20 kat düşer). Okuma whisper ile dinlenip blok sınırlarından, en sessiz noktadan
   kesilir. Okuma geçişlerinde yüksek başlayan ses yumuşatılır.
6. **Yerleştirme:** uzun kalan blok ton değişmeden en fazla 1,12× hızlanır; sesler asla üst üste binmez.
   Çıktı, dosyanın süresine **örneğine kadar** eşitlenir.

| Servis | Ne için | Zorunlu mu |
|---|---|---|
| Gemini | Döküm, çeviri, seslendirme | Evet ([ücretsiz anahtar](https://aistudio.google.com/apikey)) |
| Cloudflare Workers AI | Okumayı dinleyip blok sınırlarını bulma (whisper) | Hayır, ama önerilir; yoksa sınırlar duraklamalardan tahmin edilir |

Aynı servise birden çok hesap ekleyebilirsin: kotası dolan hesabın yerine sıradaki kullanılır.

## Geliştiriciler için

[Node.js](https://nodejs.org/) 22 veya üstü gerekir. Derleme adımı yoktur: arayüz düz HTML, CSS ve
JavaScript modülleridir.

```
npm install
npm run baslat      # programı geliştirme kipinde açar (Electron)
npm run sunucu      # yalnızca yerel sunucu: http://127.0.0.1:47610 (tarayıcıda aç)
npm test            # saf hesapların testleri (ağ gerekmez)
npm run paketle     # dist\YouDub-Setup-x.y.z.exe üretir (Windows'ta)
```

`main` dalına her yüklemede GitHub Actions kurulum dosyasını Windows'ta derler, testleri çalıştırır ve
dosyayı **Releases** sayfasına koyar. Sürüm adı `package.json`'daki `version`'dan gelir (ör. `v0.1.0`); yeni
sürüm için önce onu artır.

### Klasör ağacı

```
YouDub/
├── .github/workflows/derle.yml   Windows'ta test + kurulum dosyası; v* etiketinde Releases'e yükler
├── marka/
│   ├── youdub.svg                Logonun kaynağı (vektör)
│   └── youdub.png                README için 512 px
├── src/
│   ├── main.js                   Electron: kullanıcı klasörü, yerel sunucu, pencere
│   ├── sunucu.js                 Yerel sunucu (yalnızca 127.0.0.1): arayüzü sunar, isteği anahtarla servise iletir
│   ├── gelistirici.js            Electron'suz çalıştırma (npm run sunucu)
│   ├── cekirdek/
│   │   ├── yollar.js             Belgeler\YouDub klasörleri ve günlük
│   │   └── hesaplar.js           api-hesaplari.txt: ekle / sil / dene / StudioFlow'dan içe aktar
│   └── arayuz/
│       ├── index.html            Tek sayfa
│       ├── stil.css              Görünüm (StudioFlow Mobil ile aynı renkler)
│       ├── youdub.ico / .png     Program simgesi
│       └── js/
│           ├── app.js            Ekran: kaynak, ayarlar, ilerleme, sonuç, hesaplar
│           ├── akis.js           Ana akış: döküm → dolgu → blok → çeviri → okuma → yerleştirme
│           ├── dokum.js          Gemini 3.5 Transcribe ile kelime zamanlı döküm
│           ├── bloklar.js        Dolgular, bloklar, pencere/bütçe, yerleştirme, karışım, SRT (saf)
│           ├── kesim.js          Okumayı blok sınırlarından kesme: whisper eşleşmesi / duraklama ataması (saf)
│           ├── gecis.js          Okuma geçişlerinde ses yumuşatma (saf)
│           └── ortak/            StudioFlow Mobil'den alınan modüller
│               ├── ag.js         Servis isteği, hata sınıflandırma
│               ├── hesap.js      Hesap havuzu: kota bekleme, sıradaki hesaba geçiş
│               ├── gemini.js     Gemini seslendirme (TTS)
│               ├── cloudflare.js Workers AI (whisper)
│               ├── hizalama.js   Sesi dinleme, yeniden örnekleme
│               ├── tempo.js      Ton değişmeden hızlandırma (WSOLA)
│               ├── ses.js        Ses çözme, WAV yazma
│               ├── ayar.js       Tercihler
│               └── dom.js        Küçük DOM yardımcıları
├── test/bloklar.test.js          npm test
└── package.json                  Electron + electron-builder (NSIS kurulum) ayarları
```

### Güvenlik

- Anahtarlar yalnızca `Belgeler\YouDub\Ayarlar\api-hesaplari.txt` dosyasında durur; hiçbir yanıtta arayüze
  dönmez, günlüğe yazılmaz. Arayüz yalnızca hesap **adlarını** görür.
- Yerel sunucu yalnızca `127.0.0.1`'i dinler ve her açılışta yeni bir oturum parolası üretir; parolasız
  istek reddedilir. Yalnızca Gemini ve Cloudflare Workers AI adreslerine istek iletir.
- Kaynak dosya bilgisayardan çıkmaz; servislere yalnızca ses parçaları gider.

`bloklar.js`, `kesim.js` ve `gecis.js` masaüstü [StudioFlow](https://github.com/HappyGuppy1/StudioFlow)'un
dublaj kodunun (`sahne_dublaji.py`, `ses_gecis.py`) JavaScript karşılığıdır; aynı girdilerde aynı sonucu verir.

## Lisans

[MIT](LICENSE). YouDub; YouTube, Google veya Cloudflare ile bağlantılı değildir.
