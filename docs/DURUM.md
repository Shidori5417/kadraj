# Kadraj — Durum Raporu

- **Repo URL:** https://github.com/Shidori5417/kadraj (PRIVATE)
- **Temel kod + CI doğrulanan commit:** `9aa242e2ddd0f204774c6dc95d411b50a05c110d` (bu raporun eklendiği commit `git log -1` ile görüntülenir)

## Ne çalışıyor?

- **Doğrudan açılan stüdyo arayüzü (`/`):** Pazarlama sayfası olmadan doğrudan koyu temalı, tek vurgu renkli (amber) stüdyo açılır; yerleşik sentetik Canvas 2D terminal demosu hemen oynar ve düzenlenebilir.
- **Kaynaklar:** `getDisplayMedia` + `MediaRecorder` ile ekran/sekme kaydı başlat-durdur, yerel MP4/WebM video dosyası içe aktarma ve yerleşik sentetik demo arasında geçiş.
- **Sahne ve Canvas 2D kompozitör:** 8 hazır koyu/nötr gradyan, düz renk seçici, özel görsel yükleme; kenar boşluğu, köşe yuvarlatma, gölge yoğunluğu; `Yok`, `Terminal` (düzenlenebilir başlık çubuğu) ve `Minimal` pencere çerçevesi seçenekleriyle canlı 60fps önizleme.
- **Zaman çizelgesi ve kamera:** Oynat/duraklat, scrub, sürüklenebilir başlangıç/bitiş kırpma tutamaçları, zoom keyframe ekleme/taşıma/süre uzatma/silme, video üzerine tıklayarak zoom odak noktası `(x, y)` seçme, keyframe'ler arası aşmasız analitik critically-damped spring kamera animasyonu.
- **Dışa aktarma:** `16:9`, `1:1`, `9:16`, `4:3` oranları; `720p`/`1080p`; `30`/`60` fps; ilerleme çubuğu ve iptal desteğiyle WebCodecs (`VideoEncoder`) + `mp4-muxer` MP4 çıkışı, WebCodecs H.264 olmayan tarayıcılarda otomatik MediaRecorder WebM yedeği ve `gifenc` ile 15 fps GIF çıkışı.
- **Kalıcılık ve kısayollar:** Proje ayarları `localStorage` içine kaydedilir (video hariç). `Space`, `Z`, `Delete`/`Backspace` ve `←`/`→` kısayolları etkin.

### Doğrulama komutları

- `pnpm typecheck` → geçti (0 hata)
- `pnpm lint` → geçti (0 hata, 0 uyarı)
- `pnpm test` → geçti (3 test dosyası, 25/25 Vitest birim testi: `aspect.test.ts`, `camera.test.ts`, `storage.test.ts`)
- `pnpm build` → geçti (Next.js 15 statik export `out/` üretildi)

## Testler ve CI durumu

- **Yerel testler:** 25/25 geçti (`src/lib/__tests__/{aspect,camera,storage}.test.ts`).
- **GitHub Actions CI:** `.github/workflows/ci.yml` (`Typecheck, Lint, Test & Build`) `ubuntu-latest` üzerinde başarıyla geçti (`https://github.com/Shidori5417/kadraj/actions/runs/49116808730`).

## Ne eksik?

- Video/kayıt içindeki ses kanalının (mikrofon veya sekme sesi) WebCodecs `AudioEncoder` ile MP4 çıkışına muxlanması.
- Gerçek Chromium/Firefox tarayıcılarında Playwright ile otomatik uçtan uca (kayıt/export) testleri.
- Büyük 1080p 60fps dışa aktarmaları ana iş parçacığından ayıracak Web Worker + `OffscreenCanvas` taşıması.

## Bir sonraki 3 adım

1. **Ses akışı desteği:** Kaydedilen/içe aktarılan videolardaki ses kanalını `AudioEncoder` + `mp4-muxer` ses izi üzerinden MP4 dışa aktarmaya eklemek.
2. **Web Worker + OffscreenCanvas dışa aktarma:** Uzun 1080p 60fps MP4 ve GIF kodlamalarını arka plan iş parçacığına alarak arayüz tepkiselliğini korumak.
3. **Tarayıcı E2E doğrulaması:** Chromium (WebCodecs MP4) ve Firefox (MediaRecorder WebM yedeği) üzerinde gerçek dosya üretimini doğrulayan Playwright testleri eklemek.
