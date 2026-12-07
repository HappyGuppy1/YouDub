// Electron ana süreci: kullanıcı klasörünü hazırlar, yerel sunucuyu başlatır, pencereyi açar (Viral Radar ile aynı yapı).
import { app, BrowserWindow, Menu, shell, session } from 'electron';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const KOK = path.dirname(fileURLToPath(import.meta.url));
let pencere = null, sunucu = null;

if (!app.requestSingleInstanceLock()) {
  app.quit(); // program zaten açık: ikinci kopya açılmaz, var olan pencere öne gelir
} else {
  app.on('second-instance', () => {
    if (!pencere) return;
    if (pencere.isMinimized()) pencere.restore();
    pencere.focus();
  });

  app.whenReady().then(async () => {
    // Belgeler klasörü (OneDrive'a taşınmışsa onun yolu) yollar.js yüklenmeden önce bildirilmeli
    globalThis.__YD_BELGELER = app.getPath('documents');
    const { klasorleriHazirla, gunluk } = await import('./cekirdek/yollar.js');
    klasorleriHazirla();
    process.on('uncaughtException', h => gunluk(`Yakalanmayan hata: ${h.stack || h}`));
    process.on('unhandledRejection', h => gunluk(`Yakalanmayan söz: ${h?.stack || h}`));

    const { baslat } = await import('./sunucu.js');
    sunucu = await baslat();

    // Ekranı açık tutma (wakeLock) dışında hiçbir izin verilmez
    session.defaultSession.setPermissionRequestHandler((_wc, izin, cevap) => cevap(izin === 'screen-wake-lock'));

    Menu.setApplicationMenu(null);
    pencere = new BrowserWindow({
      width: 1100, height: 900, minWidth: 420, minHeight: 600, show: false,
      backgroundColor: '#0e1118', title: 'YouDub', icon: path.join(KOK, 'arayuz', 'youdub.ico'),
      webPreferences: { contextIsolation: true, sandbox: true, nodeIntegration: false },
    });
    pencere.once('ready-to-show', () => pencere.show());
    // Dış bağlantılar varsayılan tarayıcıda açılır; program penceresi yalnızca kendi sayfasını gösterir
    pencere.webContents.setWindowOpenHandler(({ url }) => {
      if (/^https?:\/\//.test(url)) shell.openExternal(url);
      return { action: 'deny' };
    });
    pencere.webContents.on('will-navigate', (olay, url) => {
      if (!url.startsWith(sunucu.adres)) { olay.preventDefault(); if (/^https?:\/\//.test(url)) shell.openExternal(url); }
    });
    await pencere.loadURL(sunucu.adres);
  });

  app.on('window-all-closed', () => app.quit());
  app.on('before-quit', olay => {
    if (!sunucu) return;
    const s = sunucu;
    sunucu = null;
    olay.preventDefault();
    s.kapat().finally(() => app.quit());
  });
}
