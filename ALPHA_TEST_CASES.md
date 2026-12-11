# ORVANTA — Kapalı Alfa Senaryo Matrisi

Her senaryo için testçi kimliği, build, UTC zaman damgası, beklenen sonuç, gerçek sonuç, ekran görüntüsü/video referansı ve hata ID kaydedilir. Gerçek parola, ödeme verisi veya session token rapora eklenmez.

| ID | Alan | Senaryo | Beklenen sonuç |
|---|---|---|---|
| A-001 | Auth | Yeni hesap oluştur | Tek hesap, tek başlangıç imparatorluğu |
| A-002 | Auth | Var olan e-posta ile kayıt | Güvenli ve anlaşılır hata; ikinci hesap yok |
| A-003 | Auth | Geçersiz parola ile giriş | Oturum açılmaz, limit uygulanır |
| A-004 | Auth | Oturum süresi dolması | Sonraki istek 401, güvenli yeniden giriş |
| A-005 | Planet | Gezegen sınıfı seçimi | Yalnızca sunucu kataloğundaki türler |
| A-006 | Economy | Üretim bekletme | Süreye bağlı doğru kaynak artışı |
| A-007 | Economy | Depo dolması | Üretim cap'e dayanır; kaynak kaybolmaz |
| A-008 | Economy | Eşzamanlı iki harcama | Bakiye eksiye düşmez |
| A-009 | Building | Bina kuyruğu başlat | Kaynak bir kez düşer, job bir kez açılır |
| A-010 | Building | Aynı idempotency key'i tekrarla | İkinci bina/harcama oluşmaz |
| A-011 | Research | Araştırma tamamlansın | Seviye bir kez artar |
| A-012 | Ships | Üretim tamamlanması | Gemiler envantere bir kez eklenir |
| A-013 | NPC PvE | Altı sözleşme panosu | Yalnızca üç sabit NPC kaynaklı içerik |
| A-014 | NPC PvE | Minimum filo ile görev | Şablon gereksinimi doğrulanır |
| A-015 | NPC PvE | Görev sonucunu tekrar işle | Çift ödül/çift gemi dönüşü yok |
| A-016 | NPC PvE | Depo taşması | Fazla ödül claim kasasında korunur |
| A-017 | Wreckage | Aynı enkaza iki salvage | Yalnızca ilk geçerli rezervasyon |
| A-018 | Wreckage | Enkaz süresi dolsun | Açık görev/escrow kurallarına göre güvenli kapanış |
| A-019 | Defense | Savunma inşası | Kaynak ve iş kuyruğu atomik |
| A-020 | PvP | Yeni oyuncu koruması | Koruma süresinde saldırı reddedilir |
| A-021 | PvP | 3:1 güç sınırı | Limit dışı saldırı reddedilir |
| A-022 | PvP | Aynı hedefe cooldown | Tekrar saldırı engellenir |
| A-023 | PvP | Filo varışında hedef durumu değişsin | Koruma/hesap durumu yeniden kontrol edilir |
| A-024 | PvP | Savaş tekrar çözümleme isteği | İkinci rapor veya ödül oluşmaz |
| A-025 | Social | Arkadaş isteği gönder | Canonical pair ve izinler korunur |
| A-026 | Social | Engellenen kullanıcı mesajı | Mesaj iletilemez |
| A-027 | Social | Spam mesaj | Rate limit uygulanır |
| A-028 | Alliance | Davet kabulü | Tek ittifak üyeliği ve doğru rol |
| A-029 | Alliance | Yetkisiz rol işlemi | 403; durum değişmez |
| A-030 | Alliance | Destek filosu gönder | Gemiler sahibinden rezerve edilir |
| A-031 | Alliance | İttifaktan ayrıl | Destek ve sektör yetkileri kurala göre kapanır |
| A-032 | Trade | Teklif oluştur | Varlık escrow'a bir kez alınır |
| A-033 | Trade | Teklifi kabul et | Atomik transfer, tek receipt |
| A-034 | Trade | Teklif süresi dolsun | İade kayıpsız ve idempotent |
| A-035 | Sector | Patrol/Survey başlat | Yakıt ve gemi rezervasyonu doğru |
| A-036 | Sector | Operasyon sırasında ittifak değiştir | Eski ittifaka haksız etki yazılmaz |
| A-037 | Mega | Katkı yap | Kalan ihtiyacı aşmaz, çift tahsil yok |
| A-038 | Season | Sezon değişimi | Sezon puanı döner, kalıcı varlıklar korunur |
| A-039 | Store | Demo mağaza işlemi | TEST ortamı dışında tahsilat yok |
| A-040 | Store | Production simüle ödeme denemesi | Sunucu başlangıç/işlem reddi |
| A-041 | Security | Origin uyuşmazlığı | State-changing istek reddedilir |
| A-042 | Security | Geçersiz/çok büyük JSON | Güvenli 4xx, process çökmez |
| A-043 | Worker | İki worker aynı anda başlasın | Global cycle advisory lock ile tekilleşir |
| A-044 | Worker | Worker durup yeniden başlasın | Due işler tekrar/çift ödül üretmeden tamamlanır |
| A-045 | Ops | Worker heartbeat eski | Readiness 503 |
| A-046 | Ops | Backup restore | İzole DB'de kayıt tutarlılığı doğrulanır |

## Hata önceliği

- **P0:** Veri kaybı, hesap ele geçirme, sınırsız/çift varlık üretimi, tüm kullanıcıları etkileyen kesinti.
- **P1:** Çekirdek oynanışın tamamlanamaması, ödeme/ledger tutarsızlığı, yetkisiz varlık erişimi.
- **P2:** Önemli ama workaround bulunan oynanış/arayüz sorunu.
- **P3:** Kozmetik, metin, küçük yerleşim sorunu.

P0/P1 açıkken alfa dalgası genişletilmez.
