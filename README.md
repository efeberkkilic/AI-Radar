<a href="#turkce"><kbd>Türkçe oku</kbd></a>

# AI-Radar

AI-Radar runs on your computer and helps you follow what has happened in AI over the past month. It brings together new models, product updates, and changes that affect users from OpenAI, Google Gemini, Anthropic, DeepSeek, xAI/Grok, Moonshot AI/Kimi, Qwen, Mistral, and Meta. The app also includes **Intelligence Index** and **Coding Agent Index** charts for comparing models.

<table>
  <tr>
    <td width="50%"><img src="docs/screenshots/news-feed.png" alt="AI-Radar news feed and filters"></td>
    <td width="50%"><img src="docs/screenshots/announcement-detail.png" alt="AI-Radar announcement details"></td>
  </tr>
  <tr>
    <td width="50%"><img src="docs/screenshots/intelligence-index.png" alt="AI-Radar Intelligence Index chart"></td>
    <td width="50%"><img src="docs/screenshots/coding-agent-index.png" alt="AI-Radar Coding Agent Index chart"></td>
  </tr>
</table>

| Feature | How it works |
|---|---|
| News and model updates | Scans official RSS/Atom feeds, GitHub Releases, and changelogs. Scanning requires no personal API key. |
| Intelligence Index | Uses `ARTIFICIAL_ANALYSIS_API_KEY) to refresh scores locally. The collector uses Artificial Analysis’s free API endpoint. |
| Coding Agent Index | When run locally, the chart reads `public/data/coding-agents.json`. Scores are updated manually in that file. |
| News translation and editing | Uses `GEMINI_API_KEY` for Google Gemini. The free quota depends on the model and your Google project settings. |

## Local Setup

You need Node.js 22 or later and npm to run the project on your computer.

```bash
npm ci
npm run dev
```

Open the address shown in the terminal. The default is `http://localhost:3000`.

If Windows PowerShell blocks script execution, use `npm.cmd` in place of `npm`.

### API Configuration (Optional)

Copy `.env.example` to `.env.local` to enable automatic news translation and Intelligence Index updates.

```env
GEMINI_API_KEY=
GEMINI_MODEL=gemini-3.5-flash-lite
GEMINI_MAX_ITEMS=5
ARTIFICIAL_ANALYSIS_API_KEY=
```

| Variable | Description |
|---|---|
| `GEMINI_API_KEY` | Google Gemini API key |
| `GEMINI_MODEL` | Model used for editing and translation |
| `GEMINI_MAX_ITEMS` | Maximum number of articles processed in a regular editing pass (1–30) |
| `ARTIFICIAL_ANALYSIS_API_KEY` | Artificial Analysis API key |

Restart the local server after adding your API keys. You can view existing news without an API key. The index charts display scores when their local data files contain scores.

## Enable the Index Charts Locally

### Intelligence Index

Add your own `ARTIFICIAL_ANALYSIS_API_KEY` to `.env.local` as described in the API configuration section. Then run the following commands in the project folder:

```bash
npm run benchmarks:collect
npm run dev
```

The collector saves Intelligence Index scores to `public/data/benchmarks.json`. This step does not require a Gemini API key.

### Coding Agent Index

There is no automatic collection command for the Coding Agent Index. Add verified scores that you have permission to use locally to `public/data/coding-agents.json` using this template.

```json
{
  "schemaVersion": 1,
  "source": "artificial-analysis",
  "sourceUrl": "https://artificialanalysis.ai/agents/coding-agents",
  "metric": "coding-agent",
  "collectionMethod": "manual",
  "indexVersion": null,
  "updatedAt": null,
  "models": []
}
```

When adding models, use these fields.

- `indexVersion` holds the version of the source index.
- `updatedAt` holds the date and time of verification in ISO 8601 format.
- `models` contains entries with `id`, `name`, `slug`, `creator`, `company`, `releaseDate`, `intelligence`, `coding`, `agent`, and `sourceUrl` fields.

Set `coding` to the source score from 0 to 100 and `sourceUrl` to the official comparison page. Set `intelligence` and any unknown `releaseDate` to `null`. Use the same `id` for models that appear in both indexes.

You can optionally give a coding assistant this request:

> In my AI-Radar project, inspect the `validateCodingAgents` validator in `shared/benchmark-schema.mjs`. Create `public/data/coding-agents.json` using the verified scores I provide. Preserve the model names, scores, and source links. Do not guess missing scores. Validate the output against the existing schema and keep the file local.

Keep both score files local. Check the data provider’s sharing terms before including scores in a public repository. [Artificial Analysis data notes](docs/artificial-analysis.md)

## News Collection and Updates

AI-Radar collects news from providers’ official RSS/Atom feeds, GitHub Releases, and release changelogs.

While the local server is running:

- Under normal conditions, it checks RSS/Atom feeds and GitHub Releases every minute.
- Under normal conditions, it checks documentation changelogs every five minutes.
- With an Artificial Analysis API key configured, it checks for Intelligence Index updates every six hours.
- It automatically removes news older than one calendar month. The feed starts with the past 14 days. Select **Show more** to see the remaining announcements.
- News collection requires no paid API or database. Newly collected announcements appear once their text passes validation in both languages. Without a Gemini key, they remain queued for translation.

News is stored in `public/data/announcements.json`. The local development server serves the updated file without a rebuild.

### GitHub Actions

The main GitHub repository’s workflow is configured to collect news every five minutes. You can also run it manually.

The workflow is defined in `.github/workflows/update-news.yml`. To enable automated news translation, add `GEMINI_API_KEY` to GitHub Actions Secrets. To refresh Intelligence Index scores locally, follow the index setup above.

GitHub may delay scheduled updates. The collection job is enabled only for the main repository.

## User Interface

- Turkish and English
- Light and dark themes
- Filters by company, update type, and audience
- News search and the option to include preview announcements
- Read markers and an unread-only filter
- New announcement notifications
- AI model comparisons
- Personal model comparison lists
- Mobile-friendly layout
- WebGL animated background

The browser stores saved model lists and read markers locally. No user account is required.

The app uses a static background on devices without WebGL or with limited CPU capacity, and when reduced motion or data saving is enabled.

## Available Commands

| Command | Description |
|---|---|
| `npm ci` | Installs project dependencies. |
| `npm run dev` | Starts the development server and local data refresh jobs. |
| `npm test` | Runs the tests. |
| `npm run build` | Builds the project. |
| `npm run preview` | Previews the compiled app. |
| `npm run news:preview` | Scans news sources without changing files. |
| `npm run news:collect` | Collects recent news. |
| `npm run news:prune` | Removes expired news. |
| `npm run news:watch` | Runs the news collector on its own. |
| `npm run news:edit` | Edits the text of existing automatically collected announcements. |
| `npm run news:translate` | Processes pending translations within the configured request limits. |
| `npm run benchmarks:collect` | Refreshes Intelligence Index scores. |

## Security

For local use, store API keys in `.env.local`, which Git ignores. If you use GitHub Actions, add the required automation keys to the repository’s secrets. Keep keys out of the repository and out of variables prefixed with `VITE_`.

Gemini API limits and any charges depend on your Google project settings.

## License

The application code is licensed under the [MIT License](LICENSE). Third-party scores are subject to the source provider’s sharing terms. [Artificial Analysis data notes](docs/artificial-analysis.md)

---

<a name="turkce"></a>

# AI-Radar

AI-Radar, yapay zekâ dünyasında son bir ayda neler olduğunu takip etmenize yardımcı olan, kendi bilgisayarınızda çalışan bir araçtır. OpenAI, Google Gemini, Anthropic, DeepSeek, xAI/Grok, Moonshot AI/Kimi, Qwen, Mistral ve Meta’nın yeni modellerini, ürün güncellemelerini ve kullanıcıya yansıyan yeniliklerini bir araya getirir. Uygulamada ayrıca modelleri karşılaştırmak için **Genel Zekâ** ve **Kodlama Endeksi** grafikleri bulunur.

<table>
  <tr>
    <td width="50%"><img src="docs/screenshots/news-feed.png" alt="AI-Radar haber akışı ve filtreler"></td>
    <td width="50%"><img src="docs/screenshots/announcement-detail.png" alt="AI-Radar haber ayrıntısı"></td>
  </tr>
  <tr>
    <td width="50%"><img src="docs/screenshots/intelligence-index.png" alt="AI-Radar Genel Zekâ grafiği"></td>
    <td width="50%"><img src="docs/screenshots/coding-agent-index.png" alt="AI-Radar Kodlama Endeksi grafiği"></td>
  </tr>
</table>

| Özellik | Nasıl çalışır? |
|---|---|
| Haber ve model güncellemeleri | Resmî RSS/Atom akışları, GitHub Releases ve değişiklik günlükleri taranır. Tarama için kişisel API anahtarı gerekmez. |
| Genel Zekâ | Puanları yerelde yenilemek için `ARTIFICIAL_ANALYSIS_API_KEY` kullanılır. Toplayıcı, Artificial Analysis’in ücretsiz API uç noktasını kullanır. |
| Kodlama Endeksi | Yerel kullanımda grafik `public/data/coding-agents.json` dosyasını okur. Puanlar bu dosyada elle güncellenir. |
| Haber çevirisi ve metin düzenleme | Google Gemini için `GEMINI_API_KEY` kullanılır. Ücretsiz kota, seçilen modele ve Google projesinin ayarlarına bağlıdır. |

## Yerel Kurulum

Projeyi kendi bilgisayarınızda çalıştırmak için Node.js 22 veya üzeri ve npm gereklidir.

```bash
npm ci
npm run dev
```

Tarayıcınızda terminalde gösterilen adresi açın. Varsayılan adres `http://localhost:3000`.

Windows PowerShell'de script çalıştırma hatası alırsanız `npm` yerine `npm.cmd` kullanabilirsiniz.

### API Yapılandırması (İsteğe Bağlı)

Otomatik haber çevirisi ve Genel Zekâ puanlarının güncellenmesi için `.env.example` dosyasını `.env.local` olarak kopyalayın.

```env
GEMINI_API_KEY=
GEMINI_MODEL=gemini-3.5-flash-lite
GEMINI_MAX_ITEMS=5
ARTIFICIAL_ANALYSIS_API_KEY=
```

| Değişken | Açıklama |
|---|---|
| `GEMINI_API_KEY` | Google Gemini API anahtarı |
| `GEMINI_MODEL` | Metin düzenleme ve çeviride kullanılan model |
| `GEMINI_MAX_ITEMS` | Normal bir metin düzenleme turunda işlenecek en fazla haber sayısı (1–30) |
| `ARTIFICIAL_ANALYSIS_API_KEY` | Artificial Analysis API anahtarı |

API anahtarlarını ekledikten sonra yerel sunucuyu yeniden başlatın. Mevcut haberleri görüntülemek için API anahtarı gerekmez. Endeksler, ilgili yerel veri dosyalarında puan bulunduğunda görüntülenir.

## Endeksleri Yerelde Etkinleştirme

### Genel Zekâ

API yapılandırması bölümünde anlatıldığı şekilde `.env.local` dosyasına kendi `ARTIFICIAL_ANALYSIS_API_KEY` anahtarınızı ekleyin. Ardından proje klasöründe şu komutları çalıştırın:

```bash
npm run benchmarks:collect
npm run dev
```

Genel Zekâ puanları `public/data/benchmarks.json` dosyasına kaydedilir. Bu işlem için Gemini API anahtarı gerekmez.

### Kodlama Endeksi

Kodlama Endeksi için otomatik veri toplama komutu bulunmaz. Yerel kullanım izniniz olan doğrulanmış puanları `public/data/coding-agents.json` dosyasına aşağıdaki şablona uygun şekilde ekleyebilirsiniz.

```json
{
  "schemaVersion": 1,
  "source": "artificial-analysis",
  "sourceUrl": "https://artificialanalysis.ai/agents/coding-agents",
  "metric": "coding-agent",
  "collectionMethod": "manual",
  "indexVersion": null,
  "updatedAt": null,
  "models": []
}
```

Model eklerken:

- `indexVersion`: Kaynak endeksin sürümü.
- `updatedAt`: ISO 8601 biçiminde doğrulama tarihi ve saati.
- `models`: Her model için `id`, `name`, `slug`, `creator`, `company`, `releaseDate`, `intelligence`, `coding`, `agent` ve `sourceUrl` alanları.

`coding` alanına kaynaktaki 0–100 arası puanı, `sourceUrl` alanına resmî karşılaştırma bağlantısını yazın. `intelligence` ve bilinmeyen `releaseDate` değerleri `null` olmalıdır. İki endekste de bulunan modeller için aynı `id` değerini kullanın.

İsteğe bağlı olarak bir kodlama asistanına şu isteği verebilirsiniz:

> AI-Radar projemde `shared/benchmark-schema.mjs` içindeki `validateCodingAgents` doğrulamasını incele. Vereceğim doğrulanmış puanlardan `public/data/coding-agents.json` dosyasını oluştur. Model adlarını, puanları ve kaynak bağlantılarını koru. Eksik puanları tahmin etme. Çıktıyı mevcut şemayla doğrula ve dosyayı yerelde bırak.

Her iki endeksin puan dosyalarını yerel ortamda tutun. Herkese açık bir repoda paylaşmadan önce veri sağlayıcısının paylaşım koşullarını kontrol edin. Ayrıntılar: [Artificial Analysis veri notları](docs/artificial-analysis.md).

## Haberlerin Toplanması ve Güncellenmesi

AI-Radar, haberleri yapay zekâ sağlayıcılarının resmî RSS/Atom akışlarından, GitHub Releases ve sürüm değişiklik günlüklerinden toplar.

Yerel sunucu çalışırken:

- RSS/Atom ve GitHub Releases kaynakları normal koşullarda dakikada bir kontrol edilir.
- Dokümantasyon değişiklik günlükleri normal koşullarda beş dakikada bir kontrol edilir.
- Artificial Analysis API anahtarı eklenmişse Genel Zekâ puanları altı saatte bir güncelleme için kontrol edilir.
- Son bir takvim ayından eski haberler otomatik olarak silinir. İlk açılışta son 14 gün gösterilir; **Daha fazla göster** ile kalan haberlere ulaşabilirsiniz.
- Haber toplamak için ücretli bir API veya veri tabanı gerekmez. Yeni otomatik haberler iki dildeki metinleri doğrulandıktan sonra gösterilir. Gemini anahtarı yoksa haberler çeviri için bekler.

Haberler `public/data/announcements.json` dosyasında saklanır. Yerel geliştirme sunucusu güncellenen dosyayı yeniden derleme gerektirmeden sunar.

### GitHub Actions

Projenin ana GitHub reposunda haber toplama işlemi GitHub Actions üzerinden beş dakikalık aralıklarla çalışacak şekilde yapılandırılmıştır. İş akışı elle de başlatılabilir.

Otomasyon ayarları `.github/workflows/update-news.yml` dosyasındadır. Otomatik haber çevirisi için `GEMINI_API_KEY`, GitHub Actions Secrets bölümüne eklenebilir. Genel Zekâ puanlarını yerelde güncellemek için yukarıdaki endeks kurulumunu kullanın.

GitHub kaynaklı gecikmeler nedeniyle güncellemeler anlık olmayabilir. İş akışındaki toplama görevi yalnızca ana repo için etkinleştirilmiştir.

## Kullanıcı Arayüzü

- Türkçe ve İngilizce dil desteği
- Açık ve koyu tema desteği
- Şirket, haber türü ve hedef kitle filtreleri
- Haber arama ve önizleme duyurularını dahil etme
- Okunan haberlerin işaretlenmesi ve yalnızca okunmayanları gösterme
- Yeni haber bildirimleri
- Yapay zekâ modellerinin karşılaştırılması
- Kişisel model karşılaştırma listeleri
- Mobil cihazlarla uyumlu tasarım
- WebGL tabanlı animasyonlu arka plan

Kaydedilen model listeleri ve okunan haberler tarayıcının yerel depolama alanında tutulur. Kullanıcı hesabı oluşturmak gerekmez.

WebGL desteği olmayan cihazlarda, düşük işlemci kapasitesinde veya hareket azaltma ve veri tasarrufu tercihleri etkin olduğunda statik arka plan kullanılır.

## Kullanılabilir Komutlar

| Komut | Açıklama |
|---|---|
| `npm ci` | Proje bağımlılıklarını yükler. |
| `npm run dev` | Geliştirme sunucusunu ve yerel veri güncelleme görevlerini başlatır. |
| `npm test` | Testleri çalıştırır. |
| `npm run build` | Projeyi derler. |
| `npm run preview` | Derlenen projeyi önizler. |
| `npm run news:preview` | Dosyaları değiştirmeden haber kaynaklarını tarar. |
| `npm run news:collect` | Güncel haberleri toplar. |
| `npm run news:prune` | Eski haberleri temizler. |
| `npm run news:watch` | Haber toplama servisini bağımsız çalıştırır. |
| `npm run news:edit` | Mevcut otomatik haber metinlerini düzenler. |
| `npm run news:translate` | Bekleyen haber çevirilerini yapılandırılan istek limitleri içinde işler. |
| `npm run benchmarks:collect` | Genel Zekâ puanlarını günceller. |

## Güvenlik

Yerel kullanımda API anahtarlarını Git tarafından yok sayılan `.env.local` dosyasında saklayın. GitHub Actions kullanıyorsanız gerekli otomasyon anahtarlarını repository secrets bölümüne ekleyin. Anahtarları repoya veya `VITE_` ile başlayan değişkenlere eklemeyin.

Gemini API kullanım limitleri ve olası ücretlendirmeler Google projesinin ayarlarına bağlıdır.

## Lisans

Uygulama kodu [MIT](LICENSE) lisanslıdır. Üçüncü taraf puan verileri için kaynak sağlayıcının paylaşım koşulları geçerlidir. [Artificial Analysis veri notları](docs/artificial-analysis.md)
