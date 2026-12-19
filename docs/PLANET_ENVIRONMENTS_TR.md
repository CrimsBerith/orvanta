# ORVANTA — Gezegen Çevre Sistemi

## Amaç
Gezegenin arketipi, yörünge konumu, çapı ve sıcaklığına ek olarak bağımsız çevre parametreleri üretmek. Aynı arketipteki iki koloni farklı yerçekimi, atmosfer, toksisite, kullanılabilir alan ve kaynak yatkınlıklarına sahip olabilir. Bu, koloni seçiminde uzmanlaşma kararı yaratır.

## Parametreler
- **Yerçekimi:** 700–1300 milli-g; 1000 milli-g = 1 g.
- **Atmosfer:** Solunabilir, ince, yoğun, aşındırıcı veya vakum.
- **Toksisite:** Atmosfer türüne göre sınırlandırılan 0–100 endeksi.
- **Kullanılabilir alan:** Üretilen profillerde %40–90. Mevcut bina field kapasitesinden ayrı bir çevre niteliğidir; field hesabını değiştirmez.
- **Kaynak yatkınlığı:** Metal, nanite, plasma ve data için 9700–10300 basis points. 10000 nötr, 10300 +%3 demektir.

## Üretim ve nüfus etkisi
- Kaynak yatkınlığı yalnızca ilgili bina kaynak üretimine uygulanır; savaş ganimeti, ticaret, görev ödülü veya kaynak transferini etkilemez.
- Nüfus kapasitesi ve büyümesi yerçekimi, atmosfer, toksisite ve kullanılabilir alan faktörlerinden sınırlı ölçüde etkilenir.
- Çevre çarpanlarının toplam aşağı yönlü etkisi yaklaşık %11 ile sınırlandırılır. Mevcut araştırma, koloni rolleri, enerji ve depolama formülleri korunur.
- Çevre verisi bulunmayan eski/simülasyon çağrıları nötr kabul edilir.

## Kalıcılık
generatePlanetEnvironment koordinat, slot, seed ve gezegen türü üzerinden deterministik profil döndürür. Ev gezegeni ve Seed Ark ile kurulan koloni aynı sunucu kuralını kullanır. Migration 044_planet_environments.sql, mevcut dünyalara kaynak stoklarını veya bina seviyelerini değiştirmeden deterministik çevre değerleri atar. İmparatorluk paneli gezegenin kayıtlı çevre değerlerini gösterir. Yakın galaksi API'si yalnızca kamuya açık gezegenlerin çevre profilini yanıt nesnesine ekler.

## Kapsam dışı
Bu dilim tek başına 14 gezegen arketipi, yaşam formları, atmosfer temizleme binaları, terraforming veya bina alanı artırımı eklemez. Bunlar ayrı ve tam dikey geliştirmeler olmalıdır.
