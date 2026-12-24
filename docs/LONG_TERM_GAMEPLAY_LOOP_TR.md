# ORVANTA — Aylar Süren Oynanış Döngüsü ve Frontier Keşif Planı

**Durum:** Tasarım / mühendislik planı — henüz oyun mekaniği kodu değildir  
**Takip:** [Issue #55](https://github.com/CrimsBerith/orvanta/issues/55)  
**Hedef:** Aynı evrende 800+ gün boyunca oyuncunun anlamlı filo, keşif, ekonomi, araştırma ve topluluk hedeflerine sahip kalması  
**Koruma:** Mevcut sunucu otoritesi, veri değişmezleri ve üç sabit betiklenmiş NPC modeli korunur.

---

## 1. Ürün kararı

ORVANTA'nın hedefi oyuncuyu her birkaç saatte bir zorla oyuna sokmak değil; oyuncunun galakside kurduğu medeniyeti aylar boyunca kendi temposunda yönetebilmesidir.

Oyuncu istediğinde 2–5 dakikalık kontrol yapabilmeli; daha uzun bir oturumda filo ve keşif planlamalı; ardından saatler veya birkaç gün süren görevleri güvenli şekilde bırakabilmelidir. Oyuna geri döndüğünde cezalandırılmış bir hesap değil, devam edebileceği yeni raporlar, sonuçlar ve kararlar görmelidir.

**Ana tasarım ilkesi:** Uzun ömür, sayaçları uzatarak değil; kalıcı dünya durumu, yeni kararlar, farklı filo kullanımları, tekrar oynanabilir ama dengeli görevler ve aynı evren boyunca biriken uzmanlık ile sağlanır.

## 2. Mevcut kodun doğrulanmış fotoğrafı

Bu plan hazırlanırken main dalındaki kod ve GDD incelendi. Mevcut sistemler iyi bir erken/orta oyun temeli oluşturuyor; ancak aylar süren keşif ve filo deneyimi için içerik derinliği henüz sınırlı.

| Alan | Şu anki uygulama | Uzun vadeli eksik |
|---|---|---|
| Genel keşif | 2 görev türü: Resource Survey ve Deep Space Exploration; temel süreler 90 ve 180 saniye; her gönderimde tek ağırlıklı sonuç | Kalıcı keşif sahaları, farklı görev hedefleri, olay kararları ve bölge ilerlemesi |
| Hikâye keşifleri | 7 özgün zincir; her biri 3–5 adım ve bir eser; zincir imparatorluk başına bir kez tamamlanabilir | Zincirler bittikten sonra devam eden frontier kampanyaları |
| Keşif filosu | Standart seferde Spark veya Wayfarer; 1–5 gemi | Sensör, eskort, kargo, bilim, kurtarma ve savunma rolleri arasında gerçek kompozisyon kararları |
| NPC görevleri | 3 sabit NPC ve 9 yazılmış görev; en fazla 2 aktif görev, günlük başlatma limiti | Aynı görevleri tekrar etmek yerine değişen hedef kombinasyonları ve kalıcı bölgesel sonuçlar |
| Korsan PvE | İmparatorluk başına 5 yuva seviyesi; 2–12 saat arasında yeniden doğma | Farklı düşman davranışları, üs/filo varyantları, ödül hedefleri ve coğrafi keşif bağlantısı |
| Gemi kataloğu | 6 kayıt: Spark, Falcon, Lance, Bastion, Wayfarer ve sivil Seed Ark | Savaş dışı gemi rolleri ve filo görevlerinin çeşitlendirilmesi |
| Araştırma | 7 teknoloji tanımı; teknoloji seviyeleri ayrı ilerliyor | Teknoloji sonrası uzmanlık tercihleri ve daha fazla yatay ilerleme seçeneği |
| İmparatorluk seviyesi | Seviye üst sınırı 30; temel açılımlar 5, 7, 8 ve 10. seviyelerde | 10. seviyeden sonra daha görünür ve anlamlı uzun dönem ödülleri |
| Galaktik rekabet | 9 stratejik sektör; mevcut kodda 90 günlük sezon döngüsü ve sezonluk skor tabloları bulunuyor | Bu geliştirmeyle sezon döngüsü kaldırılacak; evren yaşı, sektör kontrolü, ittifak tarihi ve oyuncu/ittifak puanları kalıcı olacak |

Bu tablo “oyunda bunların hiçbiri yok” anlamına gelmez. Önemli olan, mevcut parçaların aylar süren tek bir devamlı deneyime bağlanmamış olmasıdır. Özellikle yedi keşif zinciri bittiğinde oyuncunun önünde aynı iki genel sefer türünden fazlası kalmalıdır.

## 3. Oyuncunun zamanına göre oyun döngüsü

Her oturumun kendi anlamı olmalı. Oyuncu bütün katmanları aynı gün bitirmek zorunda kalmamalıdır.

| Zaman | Oyuncunun yapabileceği şeyler | Beklenen sonuç |
|---|---|---|
| 2–5 dakika | Dönüş raporlarını gör, kaynak/üretim durumunu kontrol et, tamamlanan işleri sıraya koy | Hızlı kontrol ve net sonraki adım |
| 10–30 dakika | Filo kompozisyonu kur, keşif hedefi seç, pazar/ittifak işlemi yap | Aktif karar ve planlama |
| 1–4 saat | Orta menzilli keşif, eskort, kurtarma veya sektör operasyonu | Birkaç anlamlı olay ve rapor |
| 1–7 gün | Çok aşamalı frontier seferi, koloni gelişimi, ortak proje | Uzun dönem hedefin adım adım ilerlemesi |
| 30–90 gün | Frontier keşifleri, filo uzmanlığı, ittifak projeleri ve aylık hikâye bölümleri | Kalıcı evren geçmişi büyür |
| 90–365 gün | Uzak keşif bölgeleri, filo doktrinleri, koloni uzmanlıkları ve uzun kampanyalar | İmparatorluk yatay ilerler; önceki başarılar korunur |
| 365–800+ gün | Yeni frontier katmanları, galaktik arşiv, ittifak mirası ve endgame ustalıkları | Aynı dünya 800. günden sonra da devam eder; puan, harita ve tarih sıfırlanmaz |

Uzun görevler, oyuncu çevrimdışıyken de önceden belirlenmiş protokole göre güvenli ilerlemelidir. Bir görevin tamamlanması için oyuncunun tam o anda çevrimiçi olması gerekmemelidir.

## 4. Dört ana uzun dönem oyun sütunu

### 4.1 Kalıcı Frontier haritası ve keşif

Keşif sadece bir kaynak çekilişi olmamalı. Oyuncunun gönderdiği filo galakside kalıcı olarak bilinen, araştırılan veya güvence altına alınan yerler oluşturmalıdır.

Önerilen frontier noktaları:

- Terk edilmiş araştırma istasyonları ve eski uygarlık kalıntıları.
- Kayıp kargo konvoyları ve enkaz alanları.
- Korsan sığınakları ve savunma ağları.
- Haritalanmamış yıldız sistemleri ve kolonileştirilebilir alanlar.
- Eski iletişim röleleri, navigasyon işaretleri ve veri arşivleri.
- Tehlikeli ama değerli kaynak bölgeleri.

Her keşif noktası sunucu tarafında kalıcı durum taşımalıdır: **bilinmiyor → tespit edildi → tarandı → araştırıldı / kurtarıldı / güvence altına alındı**. Her nokta için aynı ödülün sınırsız alınması engellenmelidir. İlk keşif, kişisel araştırma, ittifak katkısı ve daha sonra yapılabilen lojistik görevler farklı sonuçlar vermelidir.

Mevcut yedi hikâye zinciri korunur; bunlar ilk büyük anlatı katmanı olarak kalır. Yeni frontier görevleri bu zincirlerin yerine geçmez, onları tamamlar.

### 4.2 Çok aşamalı Expedition sistemi

Bir keşif görevi aşağıdaki aşamalara ayrılmalıdır:

1. **Hazırlık:** Hedef, görev amacı, filo, kargo/sensör tercihi ve risk protokolü seçilir.
2. **Yolculuk:** Filo yakıt ve süre harcar; yolculuk olayları sunucu tarafında deterministik biçimde kaydedilir.
3. **Temas:** Oyuncu önceden seçtiği protokole göre tarama, kaçınma, kurtarma, yardım veya çatışma kararını uygular.
4. **Sonuç:** Kayıt, eser, veri, kaynak, kurtarılan gemi, itibar, yeni koordinat veya hasar raporu oluşur.
5. **Dönüş:** Filo geri döner; gemi ve yük envanteri tek transaction içinde güvenli biçimde iade edilir.

Başlangıç denge hedefleri (simülasyonla ayarlanacak, kesin süre taahhüdü değildir):

- Kısa tarama: 10–20 dakika.
- Standart keşif: 45–120 dakika.
- Frontier seferi: 4–12 saat.
- Çok aşamalı kampanya: 1–3 gün; her adımı kendi başına anlamlı.

Oyuncu görev başında şu protokollerden seçim yapabilmelidir: **güvenli dönüş**, **yük dolunca dön**, **tehlike eşiğinde geri çekil**, **düşman temasından kaçın**, **kurtarma önceliği**, **bilimsel veri önceliği**. Bunlar gerçek zamanlı müdahale zorunluluğunu azaltır.

Görev uzunluğu yalnızca bekleme üretmemelidir. Oyuncu başka gezegenini yönetebilmeli, ticaret yapabilmeli, başka bir filosunu gönderebilmeli veya araştırma planlayabilmelidir.

### 4.3 Filo kimliği ve uzmanlaşma

Filo yalnızca gemi sayısı olmaktan çıkmalıdır. Oyuncunun farklı görevler için farklı filo kurma sebebi olmalıdır.

Önerilen operasyon rolleri:

| Rol | Görev katkısı | Bedeli / takası |
|---|---|---|
| Keşif / sensör | Daha fazla ipucu ve daha düşük belirsizlik | Düşük kargo ve savaş gücü |
| Eskort | Konvoy ve bilim filosunu koruma | Daha fazla yakıt ve yavaşlama |
| Savaş | Korsan ve düşman hedefleri temizleme | Daha yüksek bakım ve kayıp riski |
| Kurtarma / salvage | Enkaz, modül ve kaynak çıkarma | Kargo yuvası ve daha uzun operasyon |
| Bilim | Araştırma verisi ve eser analizi | Daha düşük doğrudan kaynak getirisi |
| Lojistik | Yakıt, ikmal ve uzun sefer sürdürülebilirliği | Filo kapasitesinin bir kısmını tüketme |

İlk uygulamada yeni gemi sayısını kontrolsüz artırmak yerine mevcut Spark, Wayfarer, Falcon, Lance ve Bastion rollerinin görevlerdeki etkisi netleştirilmelidir. Yeni Scout, Carrier, Repair veya Salvage sınıfları ancak görev tasarımı ve savaş/ekonomi simülasyonu bunlara gerçek ihtiyaç gösterirse eklenmelidir.

Mevcut combat fleet template sisteminden ayrı olarak **mission templates / fleet orders** eklenmelidir. Oyuncu “survey”, “escort”, “salvage” veya “pirate suppression” filosunu bir kez kaydedip sonraki görevde tekrar kullanabilmelidir. Şablonun kendisi gizli savaş bonusu vermemelidir.

### 4.4 Seviye 30 sonrası kalıcı ustalık

Empire Level 30 tavanı korunabilir; uzun dönem ilerleme sadece sonsuz ham saldırı/üretim artışına dönüştürülmemelidir.

Seviye tavanından sonra dört yatay ustalık yolu önerilir:

- **Explorer:** Daha gelişmiş frontier hedefleri, arşiv kayıtları, keşif protokolleri ve bölgesel harita bilgisi.
- **Fleet Commander:** Yeni filo doktrinleri, görev şablonları ve filo operasyon planları.
- **Industrialist:** Koloni uzmanlığı, üretim planları ve lojistik seçenekleri.
- **Diplomat:** NPC itibar kayıtları, ittifak görevleri, ortak projeler ve diplomatik seçenekler.

Ustalık ödüllerinin çoğu yeni seçenek, görünür unvan, kronik kaydı, kozmetik, koleksiyon veya alternatif takas sağlamalıdır. Düz ve sınırsız güç artışı yaratılmamalıdır. Herhangi bir sayısal bonus, 90/180/365/800 günlük ekonomi ve savaş simülasyonları geçmeden onaylanmamalıdır.

## 5. Sezonsuz, kalıcı evren ve sürekli canlı dünya

ORVANTA tek bir evrende yıllarca devam eden bir oyun olmalıdır. Her sunucu kendi açılış tarihine sahip olur; evren 90, 180, 365 veya 800 gün sonunda kapanmaz, yeniden başlamaz ve puanları sıfırlanmaz. 800 günlük evrenin ertesi günü 801. gündür; aynı ittifaklar, gezegenler, keşifler, sektörler, kronik ve liderlik tablosu devam eder.

### Kalıcı evren kuralları

- Universe age sunucunun/evrenin ilk açıldığı tarihten hesaplanır; oyuncu kayıt tarihinden değil.
- Empire, gezegen, koloni, araştırma, eser, keşif kaydı, ittifak, sektör nüfuzu ve galaktik kronik kalıcıdır.
- Bireysel ve ittifak rekabet puanları evren ömrü boyunca birikir. Hiçbir takvim dönemi puanları sıfırlamaz.
- Eski sezon tabloları ve geçmiş puanlar upgrade sırasında kaybolmaz; migration ile lifetime evren sıralamasına toplanır ve eski tablolar arşiv olarak kalır.
- Worker hiçbir otomatik sezon kapatma, yeni sezon açma veya sıralama resetleme işi çalıştırmaz.
- Sektör kontrolü için 12 saatlik taktik kontrol kilidi gibi oyun içi süreler kalabilir; bunlar sezon veya dünya sıfırlaması değildir.

### İçerik takvimi — reset değil, yeni içerik

Haftalık Operations ve aylık Frontier Chapter yalnızca yeni görev, olay veya hedef açar. Bunlar kalıcı evren puanlarını, haritayı veya oyuncu gelişimini temizlemez. Kaçırılan ana hikâye ve keşif içerikleri sonradan tamamlanabilir; günlük giriş serisi veya zorunlu süre baskısı kullanılmaz.

Örnek aylık bölüm akışı:

- Yeni sinyal ve frontier koordinatlarının açılması.
- Kayıp istasyonun araştırılması veya kurtarılması.
- İttifak lojistiği, sektör güvenliği ve ortak mega proje.
- Kararların evren kroniğine kalıcı olarak yazılması.

Savaş, keşif, ticaret, araştırma ve lojistik aynı hikâyeye katkı verebilmelidir. Her ay yeni hedefler eklenebilir ama evrenin yaşı ve geçmişi asla yeniden başlamaz.

## 6. Solo, casual ve ittifak dengesi

- Temel keşif, teknoloji ve kalıcı koleksiyon ilerlemesinin tamamı solo oynanışla erişilebilir olmalıdır.
- İttifaklar büyük görevleri daha hızlı, güvenli veya farklı şekilde çözebilir; ancak kritik temel içeriğin tek kapısı olmamalıdır.
- Oyuncu birkaç gün çevrimdışı kaldığı için filosunu veya imparatorluğunu otomatik kaybetmemelidir.
- Riskli göreve gönderilen filonun olası kayıpları baştan anlaşılır olmalıdır.
- Günlük seri, kaçırılan ödül, sahte aciliyet veya zorunlu giriş baskısı kullanılmamalıdır.
- Geri dönüş ekranı tamamlanan inşaat, araştırma, dönen filo, kayıp, keşif bulgusu, ittifak olayı ve tek bir önerilen sonraki hedefi göstermelidir.

## 7. İçerik tekrarını ve ekonomi enflasyonunu kontrol etme

Tekrar oynanabilirlik, aynı görevi sınırsız ödülle tekrarlatmak değildir.

Yeni görevler yazılmış olay parçalarından ve doğrulanmış kombinasyon kurallarından üretilmelidir. Her görev seed'i sunucuda saklanmalı; oyuncu sonucu yeniden deneyerek değiştirememelidir. Bölge, tehlike, hedef ve olay kombinasyonu çeşitlilik üretirken ödül, mevcut productionReward mantığı gibi imparatorluğun üretimi ve harcanan zamanla dengelenmelidir.

Kontrol edilmesi gerekenler:

- Bir görev/alan tek kaynak için sonsuz farm noktası olamamalı.
- Nadir eserler yalnızca şanslı tek bir çekilişe bağlanmamalı; alternatif araştırma veya katkı yolu bulunmalı.
- Aynı filonun aynı anda iki yerde görünmesi mümkün olmamalı.
- Çift worker çalışması, tekrar istek veya retry çift ödül üretmemeli.
- Envantere dönmeyen gemi, kaybolan yük veya negatif kaynak sıfır toleranslı hata olmalı.
- Ödül büyümesi, yeni kaynak sink'leri ve bina/araştırma maliyetleriyle uzun dönem simülasyonda dengelenmeli.

## 8. Teknik uygulama sırası

### Aşama 0 — Long-horizon balance ve telemetri

Önce mevcut gerçek kuralları kullanan simülasyon 90, 180 ve 365 güne genişletilir. Mevcut bot profilleri (active, passive, warrior, architect, explorer, trader, diplomat, scientist) kullanılır ve casual/solo davranışları ayrıca modellenir.

Raporlar şunları göstermelidir: gün bazında kaynak stoğu ve üretim, bina/teknoloji ilerlemesi, aktif filo dağılımı, keşif/kontrat tekrar oranı, açık hedef sayısı, kaynak taşması, gemi kaybı ve görevi tamamlanmadan terk etme.

**Çıkış kapısı:** En az üç seed ve farklı oyuncu profilleri boyunca ekonomi çökmez veya kontrolsüz büyümez; 30/90/180/365/800. günlerde kaynak/filo değişmezleri korunur ve oyuncular anlamlı hedeflere sahip kalır.

### Aşama 1 — Frontier data model ve API

Önce keşif noktalarının sahipliğini ve durumunu kalıcılaştıran model tasarlanır. Önerilen kavramsal kayıtlar:

- frontier region / system;
- point of interest ve keşif durumu;
- keşif kaydı ve ilk bulan bilgisi;
- expedition blueprint / instance;
- fleet order ve görev protokolü.

Bunlar mevcut galaxy_systems, empire_discovery_chains, expedition ve worker modelleriyle uyumlu olmalıdır. İsimler ve tablo yapıları kod incelemesinde kesinleştirilir; gereksiz paralel veri modeli oluşturulmaz.

**Çıkış kapısı:** Idempotency, sahiplik doğrulaması, concurrency, retry, worker restart, kaynak ve gemi rezervasyonu testleri geçer.

### Aşama 2 — Expedition v2

Görev amacı, filo kompozisyonu, risk tutumu, kargo/sensör tercihi, olay çözümü ve offline protokolü eklenir. Kısa mevcut seferler geriye dönük uyumlu kalır; yeni görev bantları simülasyonla açılır.

**Çıkış kapısı:** Oyuncu görev sürerken kapalı olsa bile protokol doğru işler; görev tek kez çözülür ve gemi/yük tek kez döner.

### Aşama 3 — Fleet orders ve mastery

Keşif, eskort, kurtarma, bilim ve savaş için tekrar kullanılabilir görev şablonları eklenir. Ustalık kayıtları gerçek görev başarılarından kazanılır; aynı kaynağı tekrar tekrar farm etmek sınırsız ilerleme sağlamaz.

**Çıkış kapısı:** Her rolün gerçek karar farkı vardır; rol çeşitliliği tek bir en iyi filoya çökmez.

### Aşama 4 — Frontier campaigns ve kalıcı canlı içerik

Haftalık operasyonlar, aylık hikâye bölümleri, tekrarlanabilir görev kombinasyonları ve yeni frontier bölgeleri eklenir. İçerik takvimi yalnızca yeni hedefler yayınlar; sunucu, sıralama veya oyuncu gelişimi resetlenmez.

**Çıkış kapısı:** 800+ günlük evrende yeni içerik eklenmeye devam eder; oyuncu/ittifak puanları, sektör nüfuzu, harita, ilişkiler ve koleksiyon aynı evrende korunur.

## 9. Kabul kriterleri

- Oyuncunun mevcut yedi hikâye zinciri bittikten sonra da keşif için en az iki anlamlı görev rotası bulunur.
- 30, 60 ve 90 günlük simülasyonlarda Explorer, Combat, Economy ve Casual profillerinin ilerlemesi tek bir zorunlu aktiviteye bağlı kalmaz.
- 800. günden sonra da kalıcı ustalık, frontier kampanyası, sektör/ittifak hedefi ve koleksiyon hedefleri devam eder.
- Uzun seferler gerçek zamanlı müdahale gerektirmez; offline protokoller oyuncu tercihine uyar.
- 800. günden sonra da imparatorluk, teknoloji, koloni, eser, ilişki, harita ve lifetime sıralama ilerlemesi korunur.
- Solo oyuncu temel içerik ve kalıcı ilerleme için ittifaka mecbur kalmaz.
- Günlük seri ve kaçırma baskısı yoktur.
- Kaynak, gemi rezervasyonu, görev çözümü, idempotency ve ledger invariant testlerinde ihlal sayısı sıfırdır.
- Performans, worker backlog ve restore testleri yeni görev/olay hacmi altında tekrar geçer.

## 10. Ölçülecek ürün sinyalleri

Sadece oturum süresi veya DAU yeterli değildir. Kohort bazında şu metrikler izlenmelidir:

- D1 / D7 / D30 / D60 / D90 / D180 / D365 / D800 geri dönüş.
- Oyuncunun 7, 30 ve 90. günlerde tamamladığı farklı görev türü sayısı.
- Keşif zincirinden frontier görevlerine geçiş oranı.
- Filo rolü ve kompozisyon çeşitliliği.
- Görevlerin başarı, geri çekilme, kayıp ve tamamlanma oranları.
- Solo ve ittifak oyuncularının hedef tamamlama farkı.
- Uzun süre sonra dönen oyuncunun ilk oturumda yeniden hedef bulma oranı.
- 365. ve 800. günlerde kalıcı evrende devam eden oyuncu oranı.

Bu metrikler oyuncuyu daha uzun süre çevrimiçi tutma hedefi olarak kullanılmamalıdır. Amaç, oyuncunun oyundan değer alıp istediğinde geri dönebileceği kadar içerik ve anlam sunmaktır.

## 11. Bilinçli olarak yapılmayacaklar

- Sadece görev sürelerini günlerce uzatmak.
- 90 günlük sezon, server wipe, sıralama reseti veya evreni yeniden başlatmak.
- Her gün girilmezse kaybolan kritik ödül veya güç.
- Tüm yeni içeriği PvP veya büyük ittifaka bağlamak.
- Sınırsız ham hasar/üretim artışıyla eski oyuncuyu yeni oyuncudan koparmak.
- Ücretli rastgele keşif, gacha veya gizli olasılıklar.
- Gerçek oyuncu gibi davranan sahte NPC hesaplar veya harici AI/LLM NPC'leri.
- Simülasyon ve regression testleri olmadan canlı ekonomi değerlerini değiştirmek.

---

**İlk somut geliştirme adımı:** 90/180/365/800 günlük simülasyon ve kalıcı universe-age/lifetime-score altyapısı. Bu temel doğrulanmadan yeni görev ödüllerini, sürelerini veya filo güçlerini dengelemek doğru olmaz. Ardından Frontier veri modeli ve Expedition v2 ayrı, küçük ve test edilebilir PR'larla uygulanmalıdır.


## 12. First implementation evidence — LT-001

The first implementation slice is now on the same development branch:

- `npm run sim:long` runs the existing economy simulator at 90, 180, 365 and 800 days (one seed by default; additional seeds can be supplied).
- The report records checkpoints at days 30, 60, 90, 180, 365 and 800 for Empire Level/XP, score, building and research levels, fleet count/composition, resource stock/storage and mission totals.
- The automated test suite now runs all seven current profiles through a 90-day simulation and checks for non-negative resources, storage limits and continuous measurable progression.
- The CLI deliberately labels itself as an existing-game economy diagnostic. It does **not** claim that Frontier v2 missions or future mastery systems already exist.
- The 90-day regression, 800-day horizon and all existing checks must pass in GitHub Actions before this slice is considered verified.

Commands:

```bash
npm run sim:long
npm run sim:long -- --horizons 90 --seeds 1,2,3
npm run sim:long -- --horizons 180,365,800 --seeds 1,2,3 --json
```

A passing 90-day economy simulation is necessary but not sufficient for the 800-day persistent-universe goal. It validates the current economy's ability to run over a longer horizon; it does not prove that players have enough varied exploration content, fleet decisions or long-term goals. Those remain the next implementation slices: persistent Frontier points of interest, Expedition v2 and mission-specific fleet orders.


## 13. Persistent universe implementation decision

The current code had a rotating 90-day season worker and seasonal player/alliance score tables. This no longer matches the product direction. The implementation in this PR replaces the live rotation and rankings with a permanent universe clock and lifetime score tables.

- Migration `038_persistent_universe.sql` creates one persistent universe record per server database and backfills lifetime player/alliance scores by summing legacy season records.
- The old season tables are retained as archival data; they are no longer written by runtime code.
- The worker no longer starts or completes seasons.
- `/api/universe/current` exposes universe age and `/api/universe/leaderboard` exposes lifetime player/alliance rankings.
- Megaproject contribution scoring uses an atomically incremented lifetime counter, backfilled from history during migration, rather than a rolling 90-day window or repeated full-history scans.
- There is no server wipe, new-season reset, or season countdown.

The first validation horizon is now 800 days. The CLI reports checkpoints at days 30, 60, 90, 180, 365 and 800. This verifies the existing economy's long-run invariants; it is not yet proof that the not-yet-built Frontier v2 content is sufficiently varied.
