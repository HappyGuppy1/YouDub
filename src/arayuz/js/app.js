// YouDub arayüzü. Anahtarlar bilgisayardaki yerel sunucudadır (src/sunucu.js); arayüz yalnızca hesap adlarını görür.
import { h, secenekler, durumYaz, ekranAcik } from "./ortak/dom.js";
import { ayar, ayarGuncelle } from "./ortak/ayar.js";
import { kasaAcik, kasaBaglan, kasaYenile, hesapAdlari, hesapEkle, hesapSil } from "./ortak/hesap.js";
import { MODELLER, SESLER, DILLER } from "./ortak/gemini.js";
import { wavBlob } from "./ortak/ses.js";
import { sestenDublaj, sesiTemizle } from "./akis.js";
import { sureYaz, dolguMu } from "./bloklar.js";
import { wavCokKanal } from "./temizle.js";

const kok = document.getElementById("gorunum");
const DIL_ADLARI = { tr: "Türkçe", en: "İngilizce", de: "Almanca", es: "İspanyolca", fr: "Fransızca",
                     pt: "Portekizce", it: "İtalyanca", ar: "Arapça", ru: "Rusça", ja: "Japonca" };
const dilListesi = Object.keys(DILLER).map((k) => [k, DIL_ADLARI[k] || k]);

// ── API hesapları (yerel sunucu) ────────────────────────────────────────────
const OTURUM = document.querySelector('meta[name="youdub-oturum"]')?.content || "";
const sunucuIstegi = async (yol, secenek = {}) => {
  const yanit = await fetch(yol, { ...secenek, headers: { ...(secenek.headers || {}), Authorization: `Bearer ${OTURUM}` } });
  const govde = await yanit.json().catch(() => null);
  if (!yanit.ok) throw new Error(govde?.hata || `Yerel sunucu hatası (${yanit.status}).`);
  return govde;
};
const kasaDurum = h("p", { class: "durum" });
const hesapListesi = h("div", { class: "hesap-grubu" });
const hizmetSec = h("select", {}, secenekler([["gemini", "Gemini (zorunlu)"], ["cloudflare", "Cloudflare Workers AI (önerilir)"]], "gemini"));
const hesapAd = h("input", { type: "text", placeholder: "Hesap adı (ör. kişisel)", autocomplete: "off" });
const anahtar1 = h("input", { type: "password", placeholder: "Gemini API anahtarı (AIza…)", autocomplete: "off" });
const anahtar2 = h("input", { type: "password", placeholder: "Cloudflare API token", autocomplete: "off", hidden: true });
const ekleDurum = h("p", { class: "durum" });
// Anahtar oluşturma sayfaları: düğme varsayılan tarayıcıda açar (src/main.js dış bağlantıları tarayıcıya gönderir).
const OLUSTURMA = {
  gemini: ["https://aistudio.google.com/apikey", "🔗 Gemini API anahtarı oluştur"],
  cloudflare: ["https://dash.cloudflare.com/?to=/:account/api-tokens", "🔗 Cloudflare API token oluştur"],
};
const olusturDugme = h("a", { class: "dugme kucuk", target: "_blank", rel: "noopener", href: OLUSTURMA.gemini[0] }, OLUSTURMA.gemini[1]);
hizmetSec.onchange = () => {
  const cf = hizmetSec.value === "cloudflare";
  [olusturDugme.href, olusturDugme.textContent] = OLUSTURMA[hizmetSec.value];
  anahtar1.type = cf ? "text" : "password";
  anahtar1.placeholder = cf ? "Cloudflare Account ID (32 karakter)" : "Gemini API anahtarı (AIza…)";
  anahtar2.hidden = !cf;
};
const ekleDugme = h("button", { class: "dugme birincil kucuk", onclick: async () => {
  ekleDugme.disabled = true;
  durumYaz(ekleDurum, "Anahtar deneniyor…");
  try {
    const cf = hizmetSec.value === "cloudflare";
    await hesapEkle(hizmetSec.value, hesapAd.value, cf ? { cf_account_id: anahtar1.value, cf_token: anahtar2.value } : { gemini_key: anahtar1.value });
    anahtar1.value = anahtar2.value = hesapAd.value = "";
    durumYaz(ekleDurum, "✅ Hesap eklendi.", "tamam");
    kasaGoster();
  } catch (hata) { durumYaz(ekleDurum, hata.message, "hata"); }
  finally { ekleDugme.disabled = false; }
} }, "Hesabı ekle");
function kasaGoster(mesaj = "") {
  const g = hesapAdlari("gemini"), c = hesapAdlari("cloudflare");
  hesapListesi.replaceChildren(...[["gemini", "Gemini", g], ["cloudflare", "Cloudflare", c]].flatMap(([hizmet, etiket, adlar]) =>
    adlar.map((ad) => h("div", { class: "hesap-satir" }, h("span", { class: "bosluk" }, `${etiket} · ${ad}`),
      h("button", { class: "dugme kucuk", onclick: async () => {
        if (!confirm(`${etiket} '${ad}' hesabı silinsin mi?`)) return;
        try { await hesapSil(hizmet, ad); kasaGoster(); } catch (hata) { durumYaz(ekleDurum, hata.message, "hata"); }
      } }, "Sil")))));
  hesapListesi.hidden = !(g.length + c.length);
  if (!kasaAcik()) { for (const P of [D, T]) P.basla.disabled = true; return durumYaz(kasaDurum, mesaj || "Yerel sunucuya bağlanılamadı; programı yeniden başlat.", "hata"); }
  durumYaz(kasaDurum, `Gemini: ${g.length} hesap · Cloudflare: ${c.length} hesap`
    + (g.length ? "" : " · Başlamak için bir Gemini hesabı ekle.")
    + (c.length ? "" : " · Cloudflare yoksa blok sınırları duraklamalardan tahmin edilir."), g.length ? "tamam" : "hata");
  for (const P of [D, T]) { P.basla.disabled = !g.length; P.uyari.hidden = !!g.length; }
}

// ── İşlem panelleri: her sekmenin kendi dosya seçimi, düğmesi, günlüğü ve sonucu ───
function panel(kip, dugmeYazi) {
  const P = {
    kip, iptal: false,
    dosya: h("input", { type: "file", accept: "audio/*,video/*" }),
    durum: h("p", { class: "durum" }),
    gunluk: h("pre", { class: "gunluk" }),
    sonuc: h("div", { class: "kart", hidden: true }),
    uyari: h("p", { class: "durum hata", hidden: true }, "Önce ", h("a", { href: "#api" }, "API hesapları"),
      " sayfasından bir Gemini anahtarı ekle."),
  };
  P.basla = h("button", { class: "dugme birincil genis", onclick: () => calistir(P) }, dugmeYazi);
  P.durdur = h("button", { class: "dugme kucuk", hidden: true, onclick: () => { P.iptal = true; } }, "Durdur");
  P.yaz = (satir) => {
    P.gunluk.textContent += (P.gunluk.textContent ? "\n" : "") + `[${new Date().toLocaleTimeString("tr-TR")}] ${satir}`;
    P.gunluk.scrollTop = P.gunluk.scrollHeight;
  };
  return P;
}
const D = panel("dublaj", "🎙 Dublajı oluştur");
const T = panel("temizle", "🧹 Sesimi temizle");

// Dublaj ayarları
const kaynakDil = h("select", {}, secenekler(dilListesi, ayar.dublajKaynak || "tr"));
const hedefDil = h("select", {}, secenekler(dilListesi, ayar.dublajHedef || "en"));
const model = h("select", {}, secenekler(MODELLER.map((m) => [m, m]), ayar.model && MODELLER.includes(ayar.model) ? ayar.model : MODELLER[0]));
const sesSec = h("select", {}, secenekler(SESLER.map((s) => [s, s]), ayar.dublajSes || "Charon"));
const stil = h("input", { type: "text", value: ayar.dublajStil || "Doğal, sıcak, sohbet eder gibi; YouTube anlatımı.", placeholder: "Ses yönergesi" });
// Temizleme ayarı
const temizDil = h("select", {}, secenekler(dilListesi, ayar.temizDil || "tr"));

const videoMu = (dosya) => dosya.type.startsWith("video") || /\.(mp4|mov|m4v|webm|mkv)$/i.test(dosya.name);

/** Dosyanın oynatıcıdaki süresi (sn); okunamazsa 0. Dublaj tam bu uzunlukta yazılır. */
async function medyaSuresi(dosya) {
  const el = document.createElement(videoMu(dosya) ? "video" : "audio");
  const url = URL.createObjectURL(dosya);
  try {
    return await new Promise((coz) => {
      el.preload = "metadata";
      el.onloadedmetadata = () => coz(Number.isFinite(el.duration) ? el.duration : 0);
      el.onerror = () => coz(0);
      setTimeout(() => coz(0), 15000);
      el.src = url;
    });
  } finally {
    URL.revokeObjectURL(url);
  }
}

function indirme(P, blob, ad, etiket) {
  const url = URL.createObjectURL(blob);
  P.urller.push(url);
  return h("a", { class: "dugme kucuk", href: url, download: ad }, etiket);
}

/**
 * Dosyanın sesini kanallarıyla çözer (temizlemede stereo korunur). Çözme 48 kHz'de yapılır: videoların sesi
 * zaten 48 kHz'dir ve örnekleri değişmeden gelir; başka hızlar 48 kHz'e yükseltilir (duyulur bir fark olmaz).
 */
async function sesiCoz(veri) {
  const Baglam = window.AudioContext || window.webkitAudioContext;
  let baglam;
  try { baglam = new Baglam({ sampleRate: 48000 }); } catch { baglam = new Baglam(); }
  try {
    const tampon = await baglam.decodeAudioData(veri);
    return { kanallar: Array.from({ length: tampon.numberOfChannels }, (_, k) => tampon.getChannelData(k).slice()), hiz: tampon.sampleRate };
  } finally {
    baglam.close().catch(() => {});
  }
}

async function calistir(P) {
  const dosya = P.dosya.files?.[0];
  if (!dosya) return durumYaz(P.durum, "Önce bir ses ya da video dosyası seç.", "hata");
  ayarGuncelle(P.kip === "temizle" ? { temizDil: temizDil.value }
    : { dublajKaynak: kaynakDil.value, dublajHedef: hedefDil.value, model: model.value, dublajSes: sesSec.value, dublajStil: stil.value });
  P.basla.disabled = true; P.durdur.hidden = false; P.iptal = false;
  P.sonuc.hidden = true; P.gunluk.textContent = "";
  durumYaz(P.durum, "Çalışıyor… Ekranı açık tut.");
  const t0 = performance.now();
  try {
    await ekranAcik(async () => {
      P.yaz(`Dosya çözülüyor: ${dosya.name} (${(dosya.size / 1048576).toFixed(1)} MB)…`);
      const hedefSure = await medyaSuresi(dosya);
      const { kanallar, hiz } = await sesiCoz(await dosya.arrayBuffer());
      P.yaz(`Dosya süresi: ${hedefSure ? sureYaz(hedefSure) : "okunamadı"} · çözülen ses: ${sureYaz(kanallar[0].length / hiz)} · ${hiz} Hz · ${kanallar.length} kanal`);
      const ortak = { kaynakHiz: hiz, hedefSure, dosyaKimligi: `${dosya.name}|${dosya.size}|${dosya.lastModified}`,
        bildir: P.yaz, iptal: () => P.iptal };
      let s;
      if (P.kip === "temizle") {
        s = await sesiTemizle({ ...ortak, kanallar, secenek: { kaynakDil: temizDil.value } });
      } else {
        const mono = new Float32Array(kanallar[0].length);
        for (const k of kanallar) for (let i = 0; i < mono.length; i++) mono[i] += k[i] / kanallar.length;
        s = await sestenDublaj({ ...ortak, kaynakPcm: mono, secenek: { kaynakDil: kaynakDil.value, hedefDil: hedefDil.value,
          dilAdi: DILLER[hedefDil.value], model: model.value, ses: sesSec.value, stil: stil.value } });
      }
      sonucGoster(s, dosya, P);
      durumYaz(P.durum, `✅ Tamam (${Math.round((performance.now() - t0) / 1000)} sn).`, "tamam");
    });
  } catch (hata) {
    P.yaz("❌ " + hata.message);
    durumYaz(P.durum, "❌ " + hata.message, "hata");
  } finally {
    P.basla.disabled = !kasaAcik() || !hesapAdlari("gemini").length; P.durdur.hidden = true;
  }
}

async function diskeYaz(klasor, dosyalar) {
  let sonYol = "";
  for (const [ad, blob] of dosyalar) {
    const { klasor: yol } = await sunucuIstegi(`/kaydet?klasor=${encodeURIComponent(klasor)}&ad=${encodeURIComponent(ad)}`,
      { method: "POST", body: blob });
    sonYol = yol;
  }
  return sonYol;
}

function sonucGoster(s, dosya, P) {
  (P.urller || []).forEach((u) => URL.revokeObjectURL(u));
  P.urller = [];
  const temiz = s.mod === "temizle";
  const ad = dosya.name.replace(/\.[^.]+$/, "").replace(/[^\p{L}\p{N} _.\-()]+/gu, "_").slice(0, 60) + (temiz ? "-temiz" : `-dublaj-${hedefDil.value}`);
  const etiket = temiz ? "Temiz ses" : "Dublaj";
  const an = new Date(), damga = `${an.getFullYear()}${String(an.getMonth() + 1).padStart(2, "0")}${String(an.getDate()).padStart(2, "0")}-${String(an.getHours()).padStart(2, "0")}${String(an.getMinutes()).padStart(2, "0")}${String(an.getSeconds()).padStart(2, "0")}`;
  const klasor = `${ad}-${damga}`;
  const wav = s.kanallar ? wavCokKanal(s.kanallar, s.hiz) : wavBlob(s.pcm, s.hiz);
  const kayitDurum = h("p", { class: "durum" }, "Belgeler\\YouDub\\Ciktilar klasörüne kaydediliyor…");
  diskeYaz(klasor, [[ad + ".wav", wav], [ad + ".srt", new Blob([s.srt])], [ad + ".txt", new Blob([s.metinler.join("\n") + "\n"])],
                    [ad + "-dokum.txt", new Blob([s.ham.map((k) => k[2]).join(" ") + "\n"])]])
    .then((yol) => durumYaz(kayitDurum, "💾 Kaydedildi: " + yol, "tamam"))
    .catch((hata) => durumYaz(kayitDurum, "Kaydedilemedi: " + hata.message, "hata"));
  const klasorAc = h("button", { class: "dugme kucuk", onclick: () => sunucuIstegi(`/klasoru-ac?klasor=${encodeURIComponent(klasor)}`, { method: "POST" }).catch(() => {}) }, "📂 Klasörü aç");
  const sesUrl = URL.createObjectURL(wav);
  P.urller.push(sesUrl);
  const dublajSes = h("audio", { controls: true, src: sesUrl });
  const fark = Math.abs(s.cikisSure - s.toplam);
  const ayni = fark <= 1 / s.hiz + 1e-9;
  const kaynakMedya = h(videoMu(dosya) ? "video" : "audio", { controls: true, src: URL.createObjectURL(dosya), playsinline: true });
  P.urller.push(kaynakMedya.src);
  const kaynakSure = h("b", {}, "…");
  kaynakMedya.addEventListener("loadedmetadata", () => { kaynakSure.textContent = sureYaz(kaynakMedya.duration); }, { once: true });

  // Kaynakla birlikte dinleme: kaynak sessiz, dublaj onunla aynı anda çalar.
  const birlikte = h("button", { class: "dugme kucuk", onclick: () => {
    kaynakMedya.muted = true; kaynakMedya.currentTime = 0; dublajSes.currentTime = 0;
    kaynakMedya.play(); dublajSes.play();
  } }, `▶ Kaynakla birlikte oynat (kaynak sessiz, ${etiket.toLocaleLowerCase("tr")} çalar)`);

  const satirlar = s.bloklar.map((b, i) => h("tr", {},
    h("td", { class: "zaman" }, `${b.bas.toFixed(2)}→${s.yerlesim[i].bas.toFixed(2)}`),
    h("td", {}, b.text), h("td", {}, s.metinler[i]),
    h("td", { class: "zaman" }, s.yerlesim[i].hiz > 1.001 ? `${s.yerlesim[i].hiz.toFixed(2)}×` : "")));
  const dokumMetni = s.ham.map((k) => k[2]).join(" ");

  P.sonuc.replaceChildren(
    h("h2", {}, "Sonuç"),
    h("div", { class: "sure-kutu" },
      h("div", {}, h("span", {}, "Kaynak dosya"), kaynakSure),
      h("div", {}, h("span", {}, "Çözülen ses"), h("b", {}, sureYaz(s.sesSure))),
      h("div", { class: ayni ? "tamam" : "hata" }, h("span", {}, etiket), h("b", {}, sureYaz(s.cikisSure)))),
    kayitDurum, h("div", { class: "satir" }, klasorAc),
    h("p", { class: "soluk" }, `${temiz ? `${s.dolgular.length} yer susturuldu` : `${s.dolgular.length} dolgu kesildi`} (dökümden ${s.yazilanDolgu}, sesten ${s.sestenDolgu}) · ${s.bloklar.length} blok · hedef ${sureYaz(s.toplam)} · süre farkı ${(fark * 1000).toFixed(2)} ms (${ayni ? "birebir" : "TUTMADI"})`),
    h("label", {}, etiket, dublajSes),
    h("label", {}, "Kaynak", kaynakMedya),
    h("div", { class: "satir" }, birlikte),
    h("div", { class: "satir" },
      indirme(P, wav, ad + ".wav", "⬇ WAV"),
      indirme(P, new Blob([s.srt], { type: "text/plain" }), ad + ".srt", "⬇ SRT"),
      indirme(P, new Blob([s.metinler.join("\n") + "\n"], { type: "text/plain" }), ad + ".txt", temiz ? "⬇ Temiz metin" : "⬇ Dublaj metni"),
      indirme(P, new Blob([dokumMetni + "\n"], { type: "text/plain" }), ad + "-dokum.txt", "⬇ Ham döküm")),
    h("ul", { class: "notlar" }, s.notlar.map((n) => h("li", {}, n))),
    h("details", {}, h("summary", {}, "Ham döküm (dökümde yazan dolgular kırmızı)"),
      h("p", {}, s.ham.flatMap((k, i) => [i ? " " : "", dolguMu(k[2]) ? h("span", { class: "dolgu" }, k[2]) : k[2]]))),
    h("details", {}, h("summary", {}, `Bloklar (${s.bloklar.length})`),
      h("div", { class: "tablo-kap" }, h("table", { class: "tablo" },
        h("thead", {}, h("tr", {}, h("th", {}, `Orijinal → ${etiket.toLocaleLowerCase("tr")} (sn)`), h("th", {}, "Orijinal"), h("th", {}, etiket), h("th", {}, "Hız"))),
        h("tbody", {}, satirlar)))),
  );
  P.sonuc.hidden = false;
  P.sonuc.scrollIntoView({ behavior: "smooth", block: "start" });
}

// ── Sayfalar: Dublaj · Temizle · API hesapları ───────────────────────────────
const isAlani = (P) => [P.basla, h("div", { class: "satir" }, P.durdur), P.durum, P.gunluk];
const altNot = h("p", { class: "alt-not" }, "YouDub · dosyan bilgisayardan çıkmaz; yalnızca ses parçaları Gemini ve Cloudflare'e gider.");

const sayfaDublaj = h("div", {},
  h("section", { class: "kart" }, h("h2", {}, "Dublaj"), D.uyari,
    h("label", {}, "Ses ya da video dosyası", D.dosya),
    h("div", { class: "izgara-2" }, h("label", {}, "Konuşma dili", kaynakDil), h("label", {}, "Dublaj dili", hedefDil)),
    h("div", { class: "izgara-2" }, h("label", {}, "Gemini ses modeli", model), h("label", {}, "Ses", sesSec)),
    h("label", {}, "Ses yönergesi", stil),
    ...isAlani(D)),
  D.sonuc, altNot.cloneNode(true));

const sayfaTemizle = h("div", {},
  h("section", { class: "kart" }, h("h2", {}, "Sesimi temizle"), T.uyari,
    h("p", { class: "soluk" }, "Kaydındaki \"eee\", \"ııı\", \"hmm\"ler susturulur; ses tamamen senin sesin kalır, süre aynı kalır."),
    h("label", {}, "Ses ya da video dosyası", T.dosya),
    h("label", {}, "Konuşma dili", temizDil),
    ...isAlani(T)),
  T.sonuc, altNot);

const sayfaApi = h("div", {},
  h("section", { class: "kart" }, h("h2", {}, "API hesapları"), kasaDurum, hesapListesi),
  h("section", { class: "kart" }, h("h2", {}, "Hesap ekle"),
    h("div", { class: "hesap-ekle" }, h("label", {}, "Servis", hizmetSec), h("div", { class: "satir" }, olusturDugme), hesapAd, anahtar1, anahtar2,
      h("div", { class: "satir" }, ekleDugme), ekleDurum)),
  h("section", { class: "kart" }, h("h2", {}, "Anahtarlar nereden alınır?"),
    h("ul", { class: "notlar" },
      h("li", {}, h("b", {}, "Gemini (zorunlu): "), "ücretsiz anahtar; döküm, çeviri ve seslendirme için kullanılır. ",
        h("a", { href: OLUSTURMA.gemini[0], target: "_blank", rel: "noopener" }, "Anahtar oluştur")),
      h("li", {}, h("b", {}, "Cloudflare Workers AI (önerilir): "), "Account ID ve Workers AI izinli bir API token. Okumayı dinleyip blok sınırlarını bulur; yoksa sınırlar duraklamalardan tahmin edilir. ",
        h("a", { href: OLUSTURMA.cloudflare[0], target: "_blank", rel: "noopener" }, "Token oluştur")),
      h("li", {}, "Aynı servise birden çok hesap ekleyebilirsin: kotası dolan hesabın yerine sıradaki kullanılır."),
      h("li", {}, "Anahtarlar yalnızca bu bilgisayarda, Belgeler\\YouDub\\Ayarlar\\api-hesaplari.txt dosyasında durur; ekranda yalnızca hesap adları görünür."))));

const SAYFALAR = { dublaj: sayfaDublaj, temizle: sayfaTemizle, api: sayfaApi };
function sayfaGoster() {
  const ad = location.hash.slice(1) in SAYFALAR ? location.hash.slice(1) : "dublaj";
  for (const [k, el] of Object.entries(SAYFALAR)) el.hidden = k !== ad;
  document.querySelectorAll(".sekmeler a").forEach((a) => a.classList.toggle("acik", a.getAttribute("href") === "#" + ad));
  window.scrollTo(0, 0);
}
window.addEventListener("hashchange", sayfaGoster);
kok.append(sayfaDublaj, sayfaTemizle, sayfaApi);
sayfaGoster();
kasaBaglan(location.origin, OTURUM)
  .then(() => { kasaGoster(); if (!hesapAdlari("gemini").length && !location.hash) location.hash = "#api"; })
  .catch((hata) => kasaGoster(hata.message));
