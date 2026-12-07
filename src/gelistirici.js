// Geliştirme için: programı Electron olmadan, yalnızca yerel sunucu olarak çalıştırır.
//   node src/gelistirici.js [port]   → http://127.0.0.1:47610 (tarayıcıda aç)
// YOUDUB_VERI ortam değişkeniyle ayrı bir deneme klasörü kullanılabilir.
const { klasorleriHazirla, KOK } = await import('./cekirdek/yollar.js');
klasorleriHazirla();
const { baslat } = await import('./sunucu.js');
const s = await baslat(Number(process.argv[2]) || 47610);
console.log(`YouDub sunucusu: ${s.adres}  (veri: ${KOK})`);
