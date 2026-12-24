# ORVANTA — Gizlilik, Veri Haritası ve Saklama Politikası Taslağı

Bu belge teknik veri envanteri ve ürün politikası taslağıdır; hukuki görüş değildir. Yayın öncesi Türkiye KVKK ve hizmet verilecek diğer ülkelerin veri koruma kuralları uzman hukuk incelemesinden geçirilmelidir.

## Veri kategorileri

| Veri | Amaç | Erişim |
|---|---|---|
| E-posta ve kullanıcı adı | Hesap ve iletişim | Kullanıcı, yetkili destek |
| Parola hash'i | Kimlik doğrulama | Sistem; düz parola tutulmaz |
| Session token hash'i | Oturum doğrulama | Sistem |
| İmparatorluk/gezegen/kaynak | Oyun durumu | Kullanıcı ve oyun servisleri |
| Filo/görev/savaş raporu | Oyun simülasyonu | İlgili taraflar ve kurallar çerçevesinde herkese açık özet |
| Arkadaş/ittifak ilişkileri | Sosyal oynanış | Gizlilik izinlerine bağlı |
| Özel mesaj | Oyuncu iletişimi ve rapor inceleme | Gönderen/alıcı; yetkili moderasyon gerekçeli erişim |
| Cüzdan/ledger/ödeme referansı | İşlem ve dolandırıcılık önleme | Finans/ödeme yetkisi sınırlı personel |
| Güvenlik/audit logu | İstismar tespiti ve olay inceleme | Yetkili güvenlik/ops |
| Analitik olayları | Ürün kalitesi | Tercihen takma adlı/aggregate |

## Veri minimizasyonu

- Parola hiçbir zaman düz metin saklanmaz veya loglanmaz.
- Ham ödeme kartı verisi ORVANTA tarafından saklanmaz; sağlayıcının token/işlem referansı tutulur.
- Oyun analitiğine özel mesaj içeriği eklenmez.
- Loglara session cookie, auth header veya secret yazılmaz.
- Yönetici erişimi role-based ve audit kayıtlı olur.

## Başlangıç saklama hedefleri

Aşağıdaki süreler ürün varsayımıdır; hukuk ve operasyon incelemesiyle onaylanmalıdır:

| Veri | Önerilen hedef |
|---|---|
| Aktif session | 14 gün varsayılan; kullanıcı çıkışında silinir |
| Rate-limit geçici kayıtları | Kısa ömür; süreç/Redis TTL ile temizlenir |
| Güvenlik erişim logları | 30–90 gün |
| Sensor Phalanx tarama görüntüleri ve moon işlem tekrar kayıtları | 90 gün; worker retention job ile silinir |
| Oyun audit/ekonomi ledger | Hesap ve işlem itirazları için gerekli süre; erişim kısıtlı |
| Özel mesajlar | Ürün ayarı ve hukuki gerekliliğe göre; alfa süresince sınırlı test verisi |
| Destek talepleri | Talep kapandıktan sonra belirlenmiş destek saklama süresi |
| Ödeme/tax kayıtları | Sağlayıcı ve yasal yükümlülüklerle belirlenir |
| Yedekler | Belirlenmiş döngüyle; silme talepleri yedek döngüsüne yansıtılır |

## Kullanıcı hakları ve hesap kapatma

- Kullanıcı, hesap verilerinin kopyasını ve silme talebini destek kanalı üzerinden iletebilir.
- Silme talebi kimlik doğrulamasıyla doğrulanır.
- Dolandırıcılık, muhasebe, güvenlik veya yasal saklama gereği olan kayıtlar için gerekçe ve saklama süresi açıklanır.
- Oyun hesabı kapandığında aktif oturumlar iptal edilir; kişisel profil herkese açık görünümden kaldırılır.
- Yedekler ana sistemden silinmiş verileri döngü sonunda temizler; restore işlemlerinde silme tombstone'ları tekrar uygulanır.

## Alfa öncesi gerekli

- Gizlilik bildirimi ve çerez/analitik açıklaması.
- Veri sorumlusu ve iletişim kanalı.
- İşleyenler/hosting/ödeme sağlayıcısı listesi.
- Hesap erişim, düzeltme ve silme süreci.
- Veri ihlali müdahale prosedürü.
- Retention job ve silme kanıtı.
