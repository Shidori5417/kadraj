# Kadraj

**Tarayıcıda çalışan ürün demo videosu stüdyosu.** Linux ve Windows için kurulumsuz bir Screen Studio alternatifi.

*A zero-install, browser-based demo video studio: Canvas 2D, WebCodecs and MediaRecorder. No backend, no uploads.*

![Kadraj ekran görüntüsü](docs/ekran.png)

## Ne yapar?

- Ekranını ya da bir sekmeyi tarayıcıdan kaydeder, veya mevcut bir MP4/WebM videoyu içe aktarır.
- Videoyu arka plan, pencere çerçevesi, kenar boşluğu, köşe yuvarlatma ve gölgeyle sarar.
- Zaman çizelgesine zoom ekleyip odak noktasını videoya tıklayarak seçersin; kamera yumuşak bir yay animasyonuyla geçiş yapar.
- MP4 (H.264), WebM veya GIF (15 fps) olarak dışa aktarır: 16:9, 1:1, 9:16, 4:3; 720p veya 1080p; 30 veya 60 fps.
- Açılışta hazır bir terminal demosu yüklenir, yani hemen deneyebilirsin.

## Kullanım

[Releases](../../releases) sayfasından `kadraj-web-*.zip` dosyasını indir, aç ve bir statik sunucuyla çalıştır:

```bash
npx serve kadraj-web
```

Kaynaktan çalıştırmak için:

```bash
pnpm install
pnpm dev        # http://localhost:3000
```

MP4 dışa aktarma için Chromium tabanlı bir tarayıcı (Chrome, Edge, Brave) önerilir. Firefox'ta WebM'e düşer.

## Durum

İlk çalışan sürüm (v0.1). Videodaki ses dışa aktarılmıyor. İmleç takibi yok; odak noktası elle seçiliyor.

Özellikler, tarayıcı desteği ve mimari: [docs/AYRINTILAR.md](docs/AYRINTILAR.md) · [docs/DURUM.md](docs/DURUM.md)

## Lisans

[MIT](LICENSE)
