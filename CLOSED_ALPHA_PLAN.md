# ORVANTA — Kapalı Alfa Test Planı

**Sürüm:** v1.0.0-rc.2  
**Aşama:** Davetli staging / kapalı alfa hazırlığı  
**Durum:** Test ortamı ve canlı PostgreSQL doğrulaması tamamlanmadan oyuncu kabulü başlamaz.

## 1. Amaç

Kapalı alfa; oyunun eğlenceli olduğunu kanıtlamak için değil, çekirdek döngünün anlaşılır, adil, tutarlı ve teknik olarak güvenilir olup olmadığını küçük bir grupla ölçmek için yürütülür. Katılımcılar gerçek oyunculardır. NPC sayısı üç sabit, betiklenmiş komşuyla sınırlıdır; gerçek oyuncu yoğunluğu varmış gibi sahte hesap/aktivite üretilmez.

## 2. Önerilen kapsam

- İlk dalga: 20–30 davetli testçi.
- İkinci dalga: ilk dalga bloklayıcı hataları kapattıktan sonra 40–60 testçi.
- Test süresi: her dalga için 7–14 gün; takvim değil, test kapsamı tamamlanma ölçütüdür.
- Bölgeler: tek bir staging galaksisi; üretim verisi kullanılmaz.
- Ödemeler: gerçek ödeme kapalı. Simüle Orbits yalnızca test ortamında ve açık TEST etiketiyle kullanılabilir.
- PvP: ilk dalgada gönüllü opt-in; testçi koruması ve saldırı limitleri açıkça gösterilir.
- NPC: Asterion Compact, Helion Exchange, Veyra Survey Union. Harici AI/LLM veya otonom NPC ekonomisi yok.

## 3. Testçi profilleri

Test grubunda aşağıdaki davranış tiplerinin bulunması hedeflenir:

1. OGame benzeri tarayıcı stratejisi deneyimi olan oyuncular.
2. Yeni başlayan strateji oyuncuları.
3. Keşif/PvE ağırlıklı oynayanlar.
4. Ekonomi ve optimizasyon odaklı oyuncular.
5. İttifak ve sosyal oyun odaklı oyuncular.
6. Mobil tarayıcı kullanan oyuncular.

Testçilerden gerçek ödeme yapmaları, sürekli çevrimiçi kalmaları veya bildirimleri açmaları istenmez.

## 4. Katılımcıya gösterilecek açıklama

- Bu sürüm test sürümüdür; ilerleme sıfırlanabilir.
- Oyuncular hata, denge değişikliği ve bakım nedeniyle kesinti yaşayabilir.
- Gerçek para tahsilatı yapılmaz.
- Test ortamındaki Orbits, kaynaklar ve ürünler gerçek parasal değer taşımaz.
- Oyuncu raporları özel destek kanalı üzerinden alınır; hassas hesap bilgileri istenmez.
- Testçi, diğer oyuncuları taciz etmeden ve oyun hatalarını kasıtlı biçimde kötüye kullanmadan test yapmayı kabul eder.

## 5. Test dalgaları

### Dalga A — Çekirdek deneyim

- Kayıt, giriş, çıkış ve oturum süresi.
- Gezegen seçimi ve ilk koloni.
- Kaynak üretimi, depo kapasitesi ve enerji.
- Bina kuyruğu, araştırma ve gemi üretimi.
- NPC görev panosu, görev başlatma, sonuç ve ödül talebi.
- Keşif, enkaz ve salvage.

### Dalga B — Sosyal ve rekabet

- Profil gizliliği, arkadaşlık ve engelleme.
- İttifak kurma, davet, kabul, ayrılma ve rol yetkileri.
- Oyuncular arası ticaret ve escrow iadesi.
- PvP saldırısı, savunma, ittifak destek filosu ve savaş raporu.
- Sektör operasyonu, nüfuz, mega yapı katkısı ve sezon skoru.

### Dalga C — Ticari ve uzun dönem

- Mağaza kataloğunun TEST etiketiyle incelenmesi.
- Orbits demo işlemi; gerçek ödeme yok.
- P2W etkisinin açıkça anlaşılması ve limitlerinin algılanması.
- 6 saatlik soak testi; oyuncu cihazları açık kalmaya zorlanmaz.
- Kaynak enflasyonu, kaynak kıtlığı ve pazar likiditesi incelemesi.

## 6. Kapalı alfa geçiş ölçütleri

Aşağıdaki teknik değişmezler sıfır ihlalle geçmelidir:

- Negatif kaynak veya cüzdan bakiyesi: 0.
- Çift ödül / çift görev çözümü: 0.
- Aynı geminin aynı anda iki yerde kullanılabilir görünmesi: 0.
- Ledger ile cüzdan bakiyesi farkı: 0.
- Escrow'da kaybolan veya iki kere aktarılan varlık: 0.
- Yetkisiz kaynak, gemi, ittifak veya sektör değişikliği: 0.
- Açık P0/P1 güvenlik veya veri kaybı hatası: 0.

Önerilen performans test hedefleri (staging'de ölçülecek, garanti değildir):

- 50 eşzamanlı kullanıcıda read API p95 < 750 ms.
- 50 eşzamanlı kullanıcıda transactional write p95 < 1.5 sn.
- 50 kullanıcı profili yükünde gecikmiş görev çözüm kuyruğu < 30 sn.
- Worker heartbeat her 30 saniyeden yeni.
- 6 saatlik soak testte sınırsız bellek veya kuyruk büyümesi yok.

## 7. Ürün sinyalleri

D1, D7, D30, ilk bina tamamlama, ilk keşif tamamlama, ilk NPC sözleşmesi, ilk koloni, ilk ittifak etkileşimi, raporlanan hata, görev terk oranı, bildirim kapatma oranı ve oyuncu memnuniyeti izlenir.

İlk küçük örneklemde retention oranları mutlak başarı eşiği olarak kullanılmaz. Kohort büyüklüğü ve güven aralığı raporlanır; düşük örneklemle ürün kararı verilmez.

## 8. Test sonunda istenecek geri bildirim

- İlk 10 dakikada neyi anlamadın?
- İlk anlamlı hedefin neydi?
- Hangi bekleme süresi adil veya gereksiz hissettirdi?
- Keşif sonucunun raporu yeterince anlaşılır mıydı?
- PvP riskini başlamadan anlayabildin mi?
- P2W ürünlerinin etkisi açıkça gösteriliyor mu?
- Hangi ekranda kaybolduğun veya yanlış tıkladığın oldu?
- Oyuna geri dönmek için kendi kendine belirlediğin hedef neydi?

## 9. Alfa sırasında yayın yönetimi

- Her yeni build ayrı sürüm numarası ve değişiklik kaydı alır.
- Veritabanı migration'ı staging backup doğrulanmadan uygulanmaz.
- P0/P1 hata bulunduğunda ilgili özellik veya staging erişimi durdurulur.
- Ekonomi düzeltmeleri geriye dönük oyuncu kaynaklarını değiştirecekse telafi/iletişim planı önceden onaylanır.
- Test ortamı verisi üretim sistemine kopyalanmaz.
- Alfa sonunda testçi hesapları ve verileri için önceden açıklanmış sıfırlama/koruma planı uygulanır.

## 10. Alfa onay kararı

Alfa, yalnızca teknik testler, iki hesapla E2E, backup restore, moderasyon akışı ve staging operasyon kontrolü kanıtlandıktan sonra açılır. Bu belge test planıdır; testlerin yapıldığına dair kanıt değildir.
