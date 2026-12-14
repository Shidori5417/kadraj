# Kadraj — ayrıntılı belge

> **Kadraj** is a zero-install, browser-based product demo video studio built for Linux and Windows developers (inspired by Screen Studio on macOS).
> Everything runs locally in your browser with Canvas 2D, WebCodecs (`VideoEncoder` + `mp4-muxer`), and MediaRecorder — no backend, no uploads, no desktop installer.

---

## Ne yapar?

Kadraj, ekran veya sekme kaydınızı (ya da mevcut MP4/WebM videonuzu) doğrudan tarayıcı içinde temiz arka plan, pencere çerçevesi, gölge, kırpma ve yumuşak yay (critically-damped spring) animasyonlu kamera yakınlaştırmalarıyla paylaşılabilir ürün demo videolarına dönüştürür.

Ana sayfayı açtığınızda pazarlama sayfası yerine doğrudan stüdyo açılır; yerleşik sentetik terminal demosu sayesinde tek tıklama beklemeden tüm sahne, zaman çizelgesi, odak seçimi ve dışa aktarma akışını hemen deneyebilirsiniz.

## Özellikler (MVP)

- **Kaynaklar**
  - Tarayıcıdan doğrudan ekran veya sekme kaydı (`getDisplayMedia` + `MediaRecorder`).
  - Mevcut `.mp4` / `.webm` video dosyalarını içe aktarma.
  - Yerleşik sentetik terminal demosu (Canvas 2D ile anlık üretilir; harici medya veya telifli içerik içermez).
- **Sahne ve Canlı Önizleme**
  - Hazır koyu/nötr gradyanlar, düz renk seçici veya özel arka plan görseli yükleme.
  - Kenar boşluğu, köşe yuvarlatma, gölge yoğunluğu.
  - Pencere çerçevesi seçenekleri: **Yok**, **Terminal** (düzenlenebilir başlık çubuğuyla) ve **Minimal**.
- **Zaman Çizelgesi ve Kamera**
  - Oynat/duraklat, zaman çizelgesi üzerinde gezinme (scrub) ve başlangıç/bitiş kırpma tutamaçları.
  - Zoom keyframe ekleme, sürükleyerek taşıma, sağ kenardan süre uzatma/kısaltma ve silme.
  - Keyframe'ler arasında aşmasız (zero-overshoot) **critically-damped spring** kamera animasyonu.
  - Önizleme videosu üzerine doğrudan tıklayarak zoom odak noktası `(x, y)` seçme.
- **Dışa Aktarma**
  - `16:9`, `1:1`, `9:16` ve `4:3` en-boy oranları; `720p` ve `1080p` çözünürlük; `30` ve `60` fps.
  - İlerleme çubuğu ve iptal desteğiyle **MP4 (H.264)**, **WebM** ve **GIF (15 fps)** dışa aktarma.
- **Yerel Kalıcılık ve Kısayollar**
  - Sahne, çıkış, kırpma ve zoom ayarları otomatik olarak `localStorage` içine, büyük arka plan görselleri ise `IndexedDB` içine kaydedilir (video dosyası kaydedilmez).
  - Klavye kısayolları: `Space` (oynat/duraklat), `Z` (zoom ekle), `Delete` (seçili zoom'u sil), `←` / `→` (0.1 sn / `Shift` ile 1 sn adım).

## Durum ve Tarayıcı Desteği

Kadraj şu an ilk çalışan MVP aşamasındadır. Tüm işlemler tarayıcı içinde yerel olarak gerçekleşir.

| Özellik | Chromium (Chrome, Edge, Brave, Opera) | Firefox |
| --- | --- | --- |
| Canlı Canvas 2D önizleme ve düzenleme | Çalışır | Çalışır |
| Ekran/sekme kaydı (`getDisplayMedia`) | Çalışır (Windows & Linux PipeWire/X11) | Çalışır |
| **MP4 (H.264) dışa aktarma** (`WebCodecs` + `mp4-muxer`) | **Çalışır** | WebCodecs H.264 kodlayıcı yoksa otomatik WebM yedeğine geçer |
| **WebM dışa aktarma** (`MediaRecorder`) | Çalışır | Çalışır |
| **GIF dışa aktarma** (`gifenc`) | Çalışır | Çalışır |

### Şu an kapsam dışı olanlar (dürüst özet)
- Video içindeki ses kanalının MP4/WebM çıkışına aktarılması (MVP yalnızca görüntü akışını işler).
- Otomatik fare imleci takibi ve tıklama halkası (tarayıcı güvenlik modeli sistem geneli imleç koordinatlarını vermez; odak noktası manuel tıklamayla seçilir).
- Gerçek tarayıcıda otomatik uçtan uca (E2E) görsel test paketi (şimdilik saf TypeScript çekirdeği için Vitest birim testleri mevcuttur).

## Kurulum

Gereksinimler: Node.js 22+ (önerilen 24) ve pnpm 10+.

```bash
pnpm install
pnpm dev
```

Tarayıcıda `http://localhost:3000` adresini açın.

### Doğrulama komutları

```bash
pnpm typecheck
pnpm lint
pnpm test
pnpm build
```

`pnpm build`, projeyi Next.js statik çıktısı olarak `out/` dizinine derler.

## Mimari

Proje iki katmana ayrılmıştır: tarayıcıdan bağımsız, birim testli saf TypeScript çekirdeği ve bu çekirdeği süren ince React/Canvas arayüzü.

```text
src/
├── app/
│   ├── globals.css          # Koyu tema ve stüdyo slider stilleri
│   ├── layout.tsx           # Kök yerleşim ve metadata
│   └── page.tsx             # Doğrudan stüdyoyu açan ana sayfa
├── components/
│   ├── KadrajStudio.tsx     # Oynatma döngüsü, kısayollar, kayıt/export yönetimi
│   ├── TopBar.tsx           # Kaynak işlemleri, kısayol yardımı, dışa aktarma
│   ├── PreviewStage.tsx     # Canlı Canvas 2D sahnesi ve tıklayarak odak seçimi
│   ├── InspectorPanel.tsx   # Sahne, Zoom ve Çıkış denetçisi
│   └── Timeline.tsx         # Kırpma tutamaçları ve sürüklenebilir zoom izi
└── lib/
    ├── types.ts             # Proje durumu, sahne/çıkış tipleri ve renk paletleri
    ├── aspect.ts            # En-boy oranı boyutları, yerleşim ve koordinat dönüşümü
    ├── camera.ts            # Analitik critically-damped spring ve keyframe motoru
    ├── storage.ts           # localStorage + IndexedDB kalıcılık ve doğrulama
    ├── compositor.ts        # Canvas 2D sahne/çerçeve/gölge/kamera kompozitörü
    ├── demo-video.ts        # Deterministik sentetik terminal demo üreteci
    ├── recorder.ts          # getDisplayMedia + MediaRecorder ekran kaydı
    ├── exporter.ts          # WebCodecs MP4, MediaRecorder WebM ve GIF dışa aktarma
    └── __tests__/           # Vitest birim testleri (aspect, camera, storage)
```

## Yol Haritası

- **Ses desteği:** Mikrofon ve sistem/sekme sesini WebCodecs `AudioEncoder` + `mp4-muxer` ile MP4 çıkışına dahil etme.
- **İmleç ve vurgu katmanı:** Kayıt sırasında sekme içi tıklama noktalarını kaydedip otomatik zoom keyframe önerisi üretme.
- **Web Worker kodlama:** Yüksek çözünürlüklü dışa aktarmaları ana iş parçacığından ayırarak arayüzü tamamen akıcı tutma.
- **Klip kırpma ve çoklu sahne:** Birden fazla kesit (cut) ve hızlandırma (speed ramp) desteği.
- **İleri aşama / Pro fikri (plan aşamasında — ödeme entegrasyonu yoktur):** 4K dışa aktarma, özel marka/filigran şablonları ve tekrar kullanılabilir ekip sahne önayarları.

## Lisans

[MIT](../LICENSE)
