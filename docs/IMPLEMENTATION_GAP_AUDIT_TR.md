# ORVANTA — Uygulama Eksikleri ve Gerçek Kod Durumu

**Denetim tarihi:** 17 Aralık 2026  
**Denetlenen kod dalı:** `feature/orbits-officer-percent-balance`  
**Ürün hedefi:** OGame'den daha geniş, 800+ gün devam eden, kalıcı evren.

Bu rapor, tasarım dokümanındaki hedeflerle repository'deki gerçek çalışma kodunu karşılaştırır. Bir özelliğin tasarım belgesinde bulunması, oyunda uygulanmış olduğu anlamına gelmez.

## 1. Kısa durum

| Alan | Kodda bugün | Tasarım hedefi | Durum |
|---|---|---|---|
| Kalıcı evren | Yeni migration/API ve sezon rotasyonunun kaldırılması PR #56'da | Aynı evren, sonsuz süre, lifetime puan | PR açık; main'e henüz merge edilmedi |
| Bina | 9 tanım | 32 ortak + 30+ yaşam formu özel | Kısmi |
| Araştırma | 7 teknoloji, beş mevcut dal | 36 genel + 40+ yaşam formu seçeneği | Kısmi |
| Gemi | 6 sınıf | 24 sınıf | Kısmi |
| Gezegen | 6 arketip | 14 arketip ve çok eksenli çevre özellikleri | Kısmi |
| Savunma | 4 yapı | 14 farklı savunma türü | Kısmi |
| Koloniler | Seed Ark ile koloni kurma, 8 slotlu sistem, koloni rolleri | 14 gezegen, biyom/yaşam formu ve ay/uydu katmanı | Temel mevcut |
| Yaşam formları | Ayrı yaşam formu sistemi tespit edilmedi | 5 özgün uygarlık/yaşam formu | Yok |
| Ay / yörünge altyapısı | Ayrı ay ve Jump Gate sistemi tespit edilmedi | 6 ay/yörünge yapısı | Yok |
| Filo şablonları | Mevcut | 12 doktrin, görev odaklı uzmanlaşma | Kısmi |
| Keşif | 2 genel keşif türü, 7 yazılmış hikâye zinciri | 20+ anomali ailesi, kalıcı frontier noktaları | Kısmi |
| NPC PvE | 3 betiklenmiş NPC komşusu, 9 sözleşme ve korsan yuvaları | Çok dalgalı operasyonlar ve özel hedefler | Kısmi |
| ORBITS cüzdanı | Wallet, ledger, purchase ve entitlement altyapısı | Güvenli premium ekonomi | Temel mevcut |
| Yeni Officer sistemi | Yeni beş Advisor/Command Staff runtime etkisi yok | Geologist, Technocrat, Engineer, Admiral, Commander | Yok |
| Gerçek ödeme | Checkout açık değil; provider yapılandırılmamış | Doğrulanmış ödeme/webhook/iadeler | Yok |
| Premium UI | Simüle top-up ve eski ürün mağazası | Command, portreler, temalar, raporlar, Merchant | Kısmi |

## 2. Gerçek kodda bulunanlar

### 2.1 Ekonomi, bina ve araştırma
- 9 bina: Deep Bore, Nanite Hive, Star Siphon, Energy Core, Codex, Slipway, Memory Core, Storage Sphere, Orbital Ring.
- 7 teknoloji: Alloy Science, Plasma Containment, Quantum Mind, Drydock Doctrine, Star Atlas, Far Listening, Overseer AI.
- Bina ve araştırma hedef seviyesi kodda 100 ile sınırlandırılmış.
- Empire Level 30 tavanı ve Level 5/7/8/10 temel açılımları bulunuyor.
- İnşa kuyruğu 3; Empire Level 10'da 5 iş, Level 5'te iki paralel inşa hattı.

**Eksik:** Sekiz araştırma dalına genişleme, yaşam formu özel araştırmaları, yeni bina zincirleri, ileri seviye yatay ustalık ve bunların tam UI/ekonomi dengesi.

### 2.2 Gemi, gezegen ve savunma
- 6 gemi: Spark, Falcon, Lance, Bastion, Wayfarer, Seed Ark.
- 6 gezegen arketipi: Volcanic, Oceanic, Glacial, Arid, Terran, Exotic.
- 4 savunma: Thorn Battery, Sentinel, Aegis Dome, Swarm Drones.
- Seed Ark kolonileştirme ve koloni uzmanlık rolleri bulunuyor.

**Eksik:** 24 gemi hedefi, 14 gezegen arketipi, yerçekimi/atmosfer/ısı/alan gibi bağımsız gezegen parametreleri, aylar, orbital istasyonlar, 14 farklı savunma ve gemi modülleri.

### 2.3 Keşif ve PvE
- İki genel keşif türü: Resource Survey ve Deep Space Exploration.
- Yedi keşif/hikâye zinciri.
- Üç sabit betiklenmiş NPC komşusu, yazılmış sözleşmeler, korsan yuvaları ve eser sistemi mevcut.
- Filo şablonları ve bazı ittifak/sector operasyonları mevcut.

**Eksik:** Kalıcı frontier POI durumları, 20+ farklı anomali ailesi, çok aşamalı keşif protokolleri, kurtarma/ikmal/bilim görevleri ve dalga tabanlı PvE boss/komuta hedefleri.

## 3. ORBITS: kritik uygulama açığı

### 3.1 Bugün çalışan altyapı
- Cüzdan, bakiye, işlem defteri, mağaza satın alma kaydı ve entitlement tabloları var.
- Development/test ortamında DEMO cüzdana 400 ORBITS verilebiliyor.
- Demo top-up endpoint'i ödeme almaz.
- Gerçek checkout `PAYMENT_PROVIDER_NOT_CONFIGURED` hatası döndürüyor.
- Store satın almaları server-side transaction, idempotency ve audit event kullanıyor.

### 3.2 Canlı kodda halen bulunan eski ürünler
`src/catalog.js` kataloğunda şu ürünler bulunuyor:
- `industrial_reserve`, `research_cache`, `fleet_fuel_reserve`: doğrudan kaynak paketleri.
- `construction_overdrive`, `quantum_research_burst`: sabit 15 dakika hızlandırma.
- `industrial_overdrive`: +%20 üretim.
- `frontier_membership_7d`: +%5 üretim bonuslu üyelik.
- `combat_protocol_charge`: bir savaşta +%5 saldırı.

Bunların bazıları gerçekten runtime'da uygulanıyor: üretim entitlements'i `src/game.js` üzerinden, combat charge ise `src/combat.js` üzerinden okunuyor. Dolayısıyla PR #58'deki yeni yüzde tablosu henüz mevcut kod davranışı değildir.

### 3.3 PR #58'de tasarlanan fakat henüz runtime'da olmayan bonuslar
- Geologist: +%5 kaynak üretimi, Command Staff ile +%7.
- Technocrat: yeni araştırmada -%10 süre.
- Engineer: +%5 enerji, Command Staff ile +%7.
- Admiral: +%5 filo hızı, -%3 görev yakıtı.
- Commander: -%5 bina inşa süresi.
- Command Staff: beş hizmetin paketi; Geologist ve Engineer'a +2 yüzde puanı sinerji.

Kodda yeni Advisor entitlement anahtarları, aktivasyon/yenileme/son kullanma akışı, bu etkiler için server-side hesaplama ve yeni mağaza UI'ı henüz yok. Eski ürünler temizlenmeden yeni bonusların açılması, aynı hesaba birden fazla üretim/hızlandırma bonusu bindirebilir.

### 3.4 ORBITS canlıya çıkmadan önce zorunlu işler
1. Eski kaynak paketleri, +%20 üretim, +%5 üretim üyeliği ve +%5 saldırı charge'ı kaldırılmalı veya yeni ürün politikasıyla uyumlu hale getirilmeli.
2. Eski ürün kimlikleri farklı güç etkileriyle yeniden kullanılmamalı; satın alma geçmişi korunmalı.
3. Advisor/Command Staff için sürümlenmiş entitlement anahtarları, başlangıç/bitiş zamanları ve paket kapsamı tanımlanmalı.
4. Geologist üretim etkisi yalnızca bina üretimine uygulanmalı; ticaret/ganimet/keşif ödüllerine taşmamalı.
5. Technocrat ve Commander bonusları yeni işin başlangıcında süreye işlenmeli; devam eden işin bitişi geriye dönük değiştirilmemeli.
6. Engineer yalnızca enerji üretimini artırmalı; enerji tüketimini ve savunma gücünü değiştirmemeli.
7. Admiral yalnızca filo yolculuk süresi ve görev yakıtına uygulanmalı; saldırı/kaçış/filo slotu sağlamamalı.
8. Bonus tavanları, aynı anda birden çok Advisor aktifliği, sürenin bitmesi ve hızlandırma kombinasyonları test edilmeli.
9. Purchase idempotency, webhook idempotency, iade/chargeback ve ledger uzlaşması tamamlanmalı.
10. Gerçek ödeme sağlayıcısı ve mağaza ürünleri doğrulanmadan checkout açılmamalı.

## 4. Arayüz ve ürün deneyiminde eksikler
- Yeni premium komuta merkezi, Officer portreleri ve Advisor sayfaları yok.
- Premium UI temaları / galaksi haritası temaları yok.
- Unvan, profil çerçevesi ve ittifak arması mağaza akışı yok.
- Gelişmiş Merchant/Exchange pazar ekranları ve açık artırma sistemi yok.
- Ücretsiz oyuncu ile premium oyuncu arasındaki entitlement durumunu açıkça gösteren hesap paneli yok.
- Şu anki mağaza ekranı "simulated top-ups" ve eski "Game advantages" ürünlerini gösteriyor; Command/Officer kataloğu değil.

## 5. CI ve doğrulama durumu

PR #58'in ilk GitHub Actions koşusu #411 PostgreSQL container'ını başlatıp checkout yaptıktan sonra iki sorun yüzünden `npm run verify` aşamasında durdu:
1. `tests/sector-migration-static.test.js` içine yanlışlıkla literal `\n` yazılmıştı; JavaScript syntax error.
2. `public/js/app.js` hâlâ kaldırılmış `seasonRankCategory` ID'sini okuyordu.

Bu iki sorun PR #58 dalında düzeltilip yeni CI koşusu #414 başlatıldı. Bu rapor yazılırken #414 henüz çalışıyor; bu nedenle test, migration, uzun dönem simülasyonu veya staging'in geçtiği iddia edilmez.

## 6. Öncelik sırası — önerilen uygulama planı

### P0 — CI ve kalıcı evrenin güvenilir hale gelmesi
- PR #58'in #414 ve takip koşularında statik, unit, balance, 90/180/365/800 simülasyon, migration, DB regression ve staging aşamalarını tamamlaması.
- PR #56 ve #58'in inceleme/merge sırasını netleştirmek; draft PR'ları testler geçmeden merge etmemek.
- Persistent universe migration'ın mevcut canlı veriden güvenli yükseltme testlerini tamamlamak.

### P1 — ORBITS v2 runtime (öncelikli sonraki geliştirme)
- Yeni Officer/Command Staff entitlement modeli ve server-side bonus hesapları.
- Yeni katalog ve mağaza UI.
- Eski pay-to-win ürünlerin kaldırılması/ikame edilmesi.
- 7/30/90 günlük üyelik, oyun içi ücretsiz lisans kazanma ve son kullanma davranışı.
- Bonus tavanı/çakışma/idempotency/invoice/refund testleri.
- Gerçek ödeme entegrasyonunu ayrı iş olarak tutmak; provider ve secret'lar hazır olmadan açmamak.

### P2 — İlk gerçek içerik genişletme dalgası
Hepsini tek dev PR'a eklemek yerine tam dikey dilimler:
1. Gezegen çevre özellikleri ve ilk 2 yeni gezegen arketipi.
2. 9→18 bina: yeni kaynaklar eklemeden önce mevcut dört kaynağa bağlı üretim/enerji/lojistik zincirleri.
3. 7→18 teknoloji ve araştırma dallarını gerçekten etkileyen 11 yeni teknoloji.
4. 6→12 gemi: her gemiye görev rolü, karşı rol ve gerçek filo/keşif etkileşimi.
5. 4→8 savunma ve savaş simülasyonu.
Her dilimde UI, migration, server API, worker, ekonomi/savaş simülasyonu ve testler aynı PR'da olmalı.

### P3 — Yeni büyük sistemler
- Beş yaşam formu ve her birinin bina/araştırma yolu.
- Ay/uydu/Jump Gate sistemi.
- Dalga tabanlı NPC PvE karşılaşmaları.
- 20+ anomali ailesi ve kalıcı frontier POI.
- 6 megaproje ve Level 30 sonrası yatay ustalık.

### P4 — Premium görsel kalite ve mağaza
- Commander/Advisor karakter portreleri ve animasyonları.
- Gemi/gezegen/istasyon kozmetikleri.
- Premium panel ve galaksi haritası temaları.
- İttifak armaları ve profil unvanları.
- Store ve ödeme tasarımını responsive/erişilebilir hale getirme.

## 7. Tamamlanma ölçütü

Bir özellik ancak şu koşullarda “uygulandı” sayılır:
- Kod, migration, server-side yetkilendirme ve kullanıcı arayüzü tamam.
- Unit/DB/API/worker/idempotency testleri var.
- Güncel CI koşusu başarılı.
- 90/180/365/800 günlük ekonomi ve PvE/PvP denge testleri geçiyor.
- Eski hesapların mevcut verileri korunuyor.
- Özellik ücretsiz/premium ayrımı ve açıklanan limitleri ihlal etmiyor.
- Üretim ortamına alınmadan önce staging ve backup/restore testleri başarılı.

**Genel sonuç:** ORVANTA'nın temel oyun altyapısı düşündüğümüzden daha geniş; koloniler, eserler, görevler, korsanlar, savunma, ticaret, diplomasi, fleet templates, sektör kontrolü ve megaproje temelleri mevcut. En büyük açık, tasarlanan genişletme kataloglarının henüz gerçek oyun içeriğine dönüşmemiş olması ve ORBITS'in yeni tasarımının henüz runtime'a uygulanmaması.
