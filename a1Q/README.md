# α1Q v19.5 — Magma Hexa Shield

ATA APPS portalına entegre sürüm. Eski video tabanlı kilit motorunun yerine GPU hızlandırmalı Hexa Shield ve Canvas2D yedek motoru kullanılır.

- Portalın mevcut erişim anahtarı ve admin şifresi doğrulaması korunur; hatalı girişte `window.A1Q.startLock()` çağrılır.
- 3 saniye sonra kilit ekranı gelir. Kilit durumu `ata_a1q_lock_v1` adıyla yerel tarayıcı depolamasında saklanır.
- Kilit ekranında α1Q etiketine arka arkaya iki kez dokunulduğunda şifre paneli açılır.
- Şifre doğrulaması mevcut JSONBin ayarını kullanır. Kilit açıldığında portalın eski erişim akışı devam eder.
- Kilit açıkken animasyon döngüsü çalışmaz; kilitliyken yeniden açılışta parçalar baştan birleşir.

Entegrasyon API'si: `startLock()`, `isLocked()`, `isCountingDown()`, `onStateChange(callback)`.

Bu istemci taraflı bir arayüz kilididir. Yerel depolama veya tarayıcı kodu gerçek yetkilendirme sağlamaz; erişim kontrolü ve gizli anahtarlar sunucuda tutulmalıdır.
