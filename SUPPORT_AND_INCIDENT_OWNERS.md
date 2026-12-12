# ORVANTA — Destek ve Olay Sahipliği

Durum: **isimler bekleniyor**. Boş hücreleri proje sahibi doldurur. Bir kişi birden fazla rol alabilir,
ama her rolün bir yedeği olmalı.

## Roller

| Rol | Sorumluluk | Asıl | Yedek | Ulaşma yolu |
|---|---|---|---|---|
| Olay sorumlusu | Kesinti ve veri hatalarında karar verir, duyuru onaylar | | | |
| Backend nöbetçisi | API, worker ve veritabanı sorunlarını çözer, geri alma yapar | | | |
| Veritabanı / yedek | Yedeklerin alındığını doğrular, geri yükleme yapar | | | |
| Topluluk ve destek | Oyuncu raporları, engelleme ve yaptırım kararları | | | |
| Güvenlik | Hesap ele geçirme, kötüye kullanım ve sızıntı bildirimleri | | | |

## Önem seviyeleri ve yanıt süreleri (alfa)

| Seviye | Örnek | İlk yanıt | Kime haber verilir |
|---|---|---|---|
| P0 | Oyun açılmıyor, veri kaybı, kaynak/gemi çoğalması, güvenlik açığı | 1 saat | Olay sorumlusu + backend |
| P1 | Worker durdu, saldırı/ticaret çalışmıyor, ödeme dışı ciddi hata | 4 saat | Backend nöbetçisi |
| P2 | Tek oyuncuyu etkileyen hata, yavaşlık | 1 iş günü | Destek |
| P3 | Görsel hata, öneri | Haftalık gözden geçirme | Destek |

## Olay akışı

1. Fark eden kişi olayı destek kanalına yazar: ne oldu, ne zaman, kaç oyuncu etkilendi.
2. Olay sorumlusu seviyeyi belirler. P0 ve P1 için worker ve API logları ile `/api/health/ready` (detay için `HEALTH_DETAILS_TOKEN`) kontrol edilir.
3. Gerekirse `DEPLOYMENT_RUNBOOK.md` içindeki geri alma adımları uygulanır; veri sorunu varsa yazma trafiği durdurulur ve yedekten geri yükleme değerlendirilir.
4. Oyunculara kısa bir durum duyurusu yapılır; düzelince ikinci duyuru.
5. 48 saat içinde kısa bir olay notu yazılır: neden, etki, düzeltme, tekrar olmaması için yapılacak iş.

## Oyuncu destek kanalı

| Konu | Karar |
|---|---|
| Oyuncuların destek için kullanacağı kanal | |
| Rapor/engelleme itirazlarını kim inceler | |
| Destek mesajlarının saklanma süresi | `PRIVACY_AND_DATA_RETENTION.md` ile uyumlu olmalı |
