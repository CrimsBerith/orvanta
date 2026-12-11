# ORVANTA
## Master Game Design Document (GDD)

**Sürüm:** 22.0 — v1.0.0-rc.2, paketlenmiş Closed Alpha hazırlık kiti ve doğrulanabilir release manifest  
**Tarih:** 10 Aralık 2026  
**Durum:** v1.0.0-rc.2: 123/123 yerel otomatik test başarılı; RC2 kaynak paketi ZIP bütünlük kontrolünden geçti; PostgreSQL 16 migration, API/worker readiness, iki hesaplı smoke, trade yarış testi, kısa yük testi ve Docker build CI içine bağlandı ancak bu oturumda çalıştırılmadı. Yalnızca staging adayı; kapalı alfa ve public launch onaylı değildir.
**Tür:** Persistent 4X Grand Strategy / Space MMO / Ekonomi Simülasyonu / Keşif  
**Platform hedefi:** Öncelik web tarayıcısı; responsive masaüstü ve mobil web, isteğe bağlı PWA. Native uygulamalar sonraki aşama.  
**Çalışma adı:** ORVANTA (marka/alan adı uygunluğu henüz doğrulanmadı)  
**Ana slogan:** *The Galaxy Remembers. Build Your Empire. Discover the Unknown.*

> **Ürün özeti:** ORVANTA, MS 3000'de geçen, oyuncuların gezegenler ve yıldız sistemleri üzerinde kendi medeniyetlerini kurduğu, kalıcı ve yaşayan, tarayıcı tabanlı bir galaktik strateji MMO'sudur. İlk sürüm masaüstü ve mobil tarayıcıda çalışır; 2D arayüz, SVG/Canvas harita, statik illüstrasyonlar ve hafif CSS animasyonları kullanır. Oyun; OGame'in anlaşılır kaynak–inşaat–araştırma–filo–keşif döngüsünü korurken bunu daha derin keşif zincirleri, oyuncu ekonomisi, diplomasi, ittifak projeleri, modüler gemi tasarımı ve oyuncu eylemleriyle değişen bir galaksiyle genişletir.


> **Önemli NPC sadeleştirme kararı (v13.0):** Bu belgedeki önceki 12 NPC, kapsamlı NPC simülasyonu, bağımsız NPC karar motoru ve AI kontrollü medeniyet anlatımları tarihsel tasarım kayıtlarıdır. Güncel ürün kararı 121. bölümdeki modeldir: yalnızca üç görünür, sabit metinli, betik tabanlı NPC komşusu; harici AI/LLM bağlantısı yok; NPC stratejik büyüme simülasyonu yok. Güncel uygulama ve kabul kriterlerinde 121. bölüm önceliklidir.

> **v10.0 sürüm notu:** Bu sürüm, v9.0 Pay-to-Win ticari modelini korur ve v0.2 yerel ORBIT mağazasının uygulama davranışlarını ekler. Prototipteki yüklemeler gerçek ödeme değildir.

> **v9.0 ticari model değişikliği:** Önceki v8.0 ve daha eski sürümlerdeki Pay-to-Win karşıtı hükümler bu sürümde güncellenmiştir. Eski bölümlerde tarihsel karar kaydı olarak kalmış ters ifadeler, bu sürümün 21., 63. ve 110. bölümlerindeki hükümlerle geçersizdir. ORVANTA artık kaynak, hız, üretim ve sınırlı savaş avantajları satan açık bir Pay-to-Win oyun modelidir. Bu, yeni ana ürün kararıdır.

> **v17.0 uygulama güncellemesi:** v0.8.0 kalıcı enkaz, salvage, gezegen savunması ve ittifak destek sistemlerini ekler. Otomatik test paketi 84/84 geçmiştir. PostgreSQL staging, gerçek HTTP/DB entegrasyonu ve tarayıcı E2E henüz doğrulanmamıştır.

> **v14.0 uygulama güncellemesi:** v0.5.0 Player Community katmanı ve v0.5.1 arayüz/erişilebilirlik düzeltmeleri eklendi. Üç sabit NPC komşu modeli değişmedi. Gerçek oyuncu topluluğu, profil gizliliği, arkadaşlık, arkadaşlara özel mesajlaşma, blok yönetimi, temel ittifaklar, kaynak takası için escrow/refund, sıralama ve Community ekranı uygulama kapsamına girdi. Harici AI/LLM kullanılmaz. PvP ve gerçek ödeme sağlayıcısı bu sürümde etkin değildir.

> **v21.0 güncel yayın durumu:** ORVANTA `1.0.0-rc.2` staging-only release candidate seviyesindedir. 123/123 yerel otomatik test, 53 JS statik/syntax kontrolü, 155 HTML ID ve 190 DOM lookup kontrolü geçmiştir. PostgreSQL staging, authenticated HTTP/DB smoke, concurrent trade acceptance, kısa yük testi ve Docker build GitHub Actions workflow içine bağlanmıştır. Workflow run kanıtı bu oturumda elde edilmedi; public launch kapalıdır.

> **v20.0 alfa kararı:** İlk kapalı alfa dalgası 20–30 davetli testçiyle; ikinci dalga 40–60 testçiyle planlanır. Gerçek ödeme kapalıdır. Simüle Orbits yalnızca test ortamında ve TEST etiketiyle kullanılabilir. NPC modeli üç sabit betiklenmiş komşudan ibarettir; harici AI/LLM veya gerçek oyuncu gibi gösterilen sahte hesaplar yoktur.

---

# 0. Belgenin amacı ve tasarım sınırları

Bu belge, ORVANTA'nın ürün vizyonunu ve ilk uygulanabilir tasarımını tek yerde toplar. Oyun fikrini ekiplerin konuşabileceği, prototipleyebileceği ve test edebileceği bir sisteme dönüştürür. Bütün sayısal değerler, aksi belirtilmedikçe, **ilk prototip için başlangıç varsayımıdır**; canlı oyun dengesi, oyuncu testleri ve simülasyon sonuçlarıyla yeniden ayarlanmalıdır.

Bu belge bir başarı garantisi veya bitmiş teknik şartname değildir. Özellikle ekonomi, savaş, çevrimdışı koruma, oyuncu pazarı ve sunucu ölçeklendirmesi gerçek prototiplerle doğrulanmalıdır.

## Tasarımın değişmez ilkeleri

1. **Anlamlı bekleyiş:** İnşaat, araştırma, filo yolculuğu ve keşif süreleri oyuncuya hedef ve beklenti verir; boş zaman veya zorunlu çevrimiçi kalma talep etmez.
2. **Merak ve keşif:** Keşifler yalnızca rastgele kaynak ödülü değil; ipucu, karar, hikâye, risk ve yeni hedef zincirleri üretir.
3. **Şeffaf rekabet:** ORVANTA Pay-to-Win modelini benimser; para kaynak, hız, üretim ve sınırlı savaş avantajı sağlayabilir. Satın alınan güç açıkça açıklanır, üst limitlere tabidir ve rekabet etkisi sürekli ölçülür.
4. **Oyuncu emeğine saygı:** Uzun süre çevrimdışı kalmak tek başına imparatorluğun veya filonun yok olmasına yol açmaz.
5. **Yaşayan galaksi:** Oyuncu ve NPC eylemleri ekonomi, sınırlar, keşifler, siyaset ve galaktik tarih üzerinde iz bırakır.
6. **Uzmanlaşma:** Her oyuncu her alanda en güçlü olamaz; farklı oyun tarzları birbirine ihtiyaç duyar.
7. **Okunabilir karmaşıklık:** Derin sistemler sunulur; fakat arayüz oyuncuyu bilgiye boğmaz.
8. **Uzun ömür:** Kalıcı imparatorluk ilerlemesi sezon sonunda silinmez. Sezonlar yeni etkinlik, hikâye ve rekabet katmanı ekler.
9. **Şeffaf sonuçlar:** Savaş, keşif, ekonomi ve pazar sonuçları anlaşılabilir kurallara dayanır.
10. **Sağlıklı etkileşim:** Oyuncuyu geri getiren şey FOMO, cezalandırıcı günlük seri veya bildirim baskısı değil; merak, ustalık, aidiyet ve ilerlemedir.

---

# 1. Ürün vizyonu ve konumlandırma

## 1.1 Oyun vaadi

Oyuncu küçük bir koloniyle başlar. Zaman içinde üretim merkezleri, araştırma kompleksleri, tersaneler ve koloniler kurar. Keşif filolarını bilinmeyene yollar, kaynakları yönetir, gemiler tasarlar, diğer oyuncularla ticaret ve diplomasi yapar, ittifaklarla devasa projelere katılır. Yıllar içinde kendi medeniyetinin tarihini oluşturur.

ORVANTA'nın ana duygusu şudur:

**“Ben yalnızca bir hesap geliştirmiyorum; kendi tarihini yazan bir medeniyet inşa ediyorum.”**

## 1.2 Referanslardan alınan tasarım dersleri

- **OGame:** Kolay kavranan kaynak yönetimi, inşaat kuyrukları, araştırma, filo hareketi, keşif ve uzun vadeli hedefler.
- **EVE Online:** Oyuncuların oluşturduğu ekonomi, uzmanlaşma, diplomasi, ittifaklar ve oyuncu kaynaklı hikâyeler.
- **Modern 4X stratejileri:** Keşif, genişleme, sömürü/üretim ve mücadele döngüsü; farklı medeniyet ve teknoloji tercihleri.
- **Canlı servis oyunları:** Düzenli içerik ve topluluk olayları; ancak sezon sonunda kalıcı emeği silmeyen yapı.

Bunlar doğrudan kopyalanacak oyun sistemleri değil, ürün tasarımına yön veren referanslardır. ORVANTA'nın kendine ait ekonomi, evren, sanat yönetimi ve oyun kuralları bulunmalıdır.

## 1.3 Hedef oyuncu grupları

- Uzun vadeli strateji ve optimizasyon seven oyuncular.
- Uzay, bilimkurgu ve dünya kurma meraklıları.
- Keşif, koleksiyon ve hikâye zincirlerinden hoşlanan oyuncular.
- Ticaret, üretim ve ekonomi simülasyonu seven oyuncular.
- Sosyal strateji, diplomasi ve ittifak oyunlarını seven oyuncular.
- OGame benzeri tarayıcı strateji deneyiminde PC'de derin yönetim, mobil tarayıcıda hızlı kontrol isteyen oyuncular.

## 1.4 Oyun kimliği

ORVANTA bir aksiyon uzay savaşı oyunu değildir. Oyuncunun ana deneyimi **zaman içinde medeniyet yönetimi**dir. Savaşlar önemli ve heyecanlıdır; ancak ekonomi, keşif, inşa, ticaret, siyaset ve hikâye de aynı derecede güçlü olmalıdır.

---

# 2. Evren: MS 3000

## 2.1 Temel tarihçe

Evren, bugünkü insanlığın kültür ve tarih mirasından doğan uzak bir gelecekte geçer. Aşağıdaki zaman çizelgesi kurgusal kanondur ve oyunun hikâye ekibi tarafından genişletilebilir.

| Dönem | Galaktik tarih |
|---|---|
| 2026–2150 | Yapay zekâ, robotik, biyoteknoloji, enerji ve uzay endüstrisinin hızlanması |
| 2150–2300 | Ay, Mars ve yörünge yerleşimlerinin kurulması |
| 2300–2500 | Güneş Sistemi genelinde ekonomik ve siyasi merkezlerin oluşması |
| 2500–2700 | İlk yıldızlararası koloniler ve yeni insan toplulukları |
| 2700–2900 | Dünya merkezli düzenin çözülmesi; farklı galaktik güçlerin yükselişi |
| 2900–3000 | Yeni keşif çağının başlaması; bilinmeyen sistemlerle ilk büyük temaslar |

Bu kronoloji bilimsel bir gelecek tahmini değil, kurgu çerçevesidir.

## 2.2 3000 yılında insanlık

İnsanlık tek merkezden yönetilen homojen bir uygarlık değildir. Yıldız sistemleri arasında farklı yönetim biçimleri, ekonomik modeller ve kültürler oluşmuştur.

Örnek insan uygarlıkları:

- **Terran Heritage:** Dünya'nın tarihî, kültürel ve bilimsel mirasını koruyan topluluklar.
- **Martian Industrial Bloc:** Ağır sanayi, mühendislik ve üretimde uzmanlaşmış koloniler.
- **Outer Moons Compact:** Europa, Titan ve diğer dış uydu yerleşimlerinden oluşan araştırma ve yaşam ağı.
- **Frontier Settlements:** Sınır sistemlerinde bağımsızlık ve keşif odaklı koloniler.
- **Corporate Enclaves:** Büyük şirketlerin yönettiği üretim ve ticaret merkezleri.
- **Autonomous Networks:** İnsan toplumu ile yapay zekâ sistemlerinin ortak yönettiği medeniyetler.

Bunlar oyuncunun seçmek zorunda olduğu ırklar veya sınıflar değildir; evrenin tarihsel ve siyasi çeşitliliğini sağlar.

## 2.3 Günümüzden gelen unsurlar

3000 yılı yalnızca neon ışıklar ve dev gemilerden ibaret olmamalı. Günümüzün kültürel izleri gelecekte farklı biçimlerde yaşamalıdır:

- Eski Dünya şehirlerinin mimari motifleri koloni şehirlerinde korunur.
- İstanbul, Roma, Tokyo, New York ve diğer tarihî merkezler arşivlerde, anıtlarda ve kültürel bölgelerde yer alır.
- 21. yüzyıl müziği, sporları, yemekleri ve sanat akımları farklı gezegenlerde yeniden yorumlanır.
- Eski internet arşivleri ve dijital veri merkezleri arkeolojik öneme kavuşur.
- İlk uydu ağları, terk edilmiş uzay araçları ve eski otomasyon tesisleri keşif içeriklerine dönüşebilir.

Bu detaylar dekor değil, keşif ve hikâye tasarımına malzeme olmalıdır.

## 2.4 Galaktik gizem

İnsanlığın bildiği uzay geniştir ama tamamı bilinmez. Eski medeniyetlerin izleri, kayıp koloniler, açıklanamayan sinyaller ve henüz haritalanmamış bölgeler vardır. Galaksinin temel gizemi, farklı keşif zincirleriyle aşamalı olarak açığa çıkar.

---

# 3. Görsel sanat yönetimi

## 3.1 Onaylanan ana görsel yön

**Ana yön: İlk galaksi konsepti.** Koyu, sinematik ve derin uzay atmosferi; lacivert/siyaha yakın arka plan; turkuaz ve elektrik mavisi yıldız ışıkları; kontrollü altın vurgular; büyük ölçek hissi veren bulutsular ve galaktik yapılar.

Daha sonra gösterilen parlak, yeşil ağırlıklı, organik ve pastoral bilimkurgu yaklaşımı ana tema olarak kullanılmayacaktır. Gezegen çeşitlerinde doğal renkler bulunabilir, ancak oyunun genel arayüz ve marka dili ilk galaksi estetiğine bağlı kalmalıdır.

## 3.2 Renk paleti

| Kullanım | Renk yönü | Örnek HEX |
|---|---|---|
| Ana arka plan | Deep Space Navy | `#07111F` |
| İkincil arka plan | Midnight Blue | `#0B1B2B` |
| Panel | Dark Slate | `#102437` |
| Ana vurgu | Electric Cyan | `#23C7D9` |
| İkincil vurgu | Stellar Blue | `#4C8DFF` |
| Nadirlik / tarihî öğe | Muted Gold | `#D8B46A` |
| Başarılı durum | Soft Teal | `#49C6A5` |
| Uyarı | Warm Amber | `#E9A94B` |
| Tehlike | Controlled Red | `#E56868` |
| Ana metin | Cool White | `#E8F0F7` |
| İkincil metin | Blue Gray | `#91A6B9` |

Renkler durum ve anlam taşımalıdır. Her öğeyi parlak renkle vurgulamak görsel gürültü yaratır.

## 3.3 Görsel dil

- Koyu galaktik arka planlar ve katmanlı yıldız haritaları.
- Gerçekçi ölçekte tasarlanmış gemiler, tersaneler ve mega yapılar.
- Turkuaz/mavi enerji kaynakları; nadir teknoloji ve tarihî eserlerde sınırlı altın.
- Parlak neon yerine kontrollü ışık ve materyal hissi.
- Okunabilir, sade ve premium strateji oyunu arayüzü.
- 2D gezegen illüstrasyonları, küçük bina/gemi görselleri, SVG/Canvas haritalar ve hafif CSS animasyonları; 3D motoru veya gerçek zamanlı 3D sahneler gerektirmez.
- Aşırı fotogerçekçilik yerine stil tutarlılığı ve güçlü siluetler.

## 3.4 Arayüz ilkeleri

- Masaüstü: yüksek bilgi yoğunluğu, çoklu panel ve gelişmiş filtreler.
- Mobil: tek elle kullanılabilir, önceliklendirilmiş bilgi, sade işlem akışları.
- Tablet: iki deneyimin dengeli birleşimi.
- Metin kontrastı WCAG erişilebilirlik hedeflerine uygun test edilir.
- Butonların dokunma alanları, aralıkları, radius değerleri ve durumları ortak tasarım tokenlarıyla yönetilir.
- Animasyon bilgi verir; işlemi gereksiz yere yavaşlatmaz.
- Kullanıcı aynı işleme her seferinde farklı menü yolundan ulaşmak zorunda kalmaz.

## 3.5 Ekran bazlı sanat varlıkları

1. Galactic Overview — ana galaksi haritası.
2. Planet View — gezegen ve şehir gelişimi.
3. Construction View — bina inşa aşamaları.
4. Research Center — teknoloji ağacı.
5. Fleet Command — gemi ve filo yönetimi.
6. Expedition Control — keşif hazırlığı ve görev raporu.
7. Combat Report — savaş aşamaları ve sonuçlar.
8. Galactic Exchange — oyuncu pazarı.
9. Alliance Hub — ittifak, ortak projeler ve diplomasi.
10. Galactic Chronicle — evren tarihi.

---

# 4. Temel oyun döngüsü

ORVANTA'nın döngüsü birbirini besleyen beş aşamadan oluşur:

1. **Kolonileştir:** Gezegen, ay veya istasyon üzerinde yerleşim kur.
2. **Üret ve araştır:** Kaynak üret, binaları geliştir, teknolojileri aç.
3. **Hazırlan ve gönder:** Filo tasarla; keşif, ticaret, savunma veya savaş görevi ver.
4. **Etkileşime gir:** Oyuncularla ticaret yap, ittifak kur, diplomasi yürüt ve rekabet et.
5. **Galaksiyi değiştir:** Yeni yerler keşfet, bölgesel güç dengesini değiştir, kroniğe iz bırak.

## 4.1 Zaman ölçekleri

| Oturum / hedef | Örnek faaliyet |
|---|---|
| 2–5 dakika | Kaynakları kontrol et, inşaat kuyruğu düzenle, raporları oku |
| 10–30 dakika | Filo planla, keşif hazırla, pazar işlemi yap, diplomatik karar ver |
| 1–7 gün | Koloni kur, ileri bina tamamla, keşif zinciri ilerlet, ittifak projesine katkı ver |
| 1–12 ay | İmparatorluk uzmanlığı geliştir, galaktik bölgede nüfuz kazan, büyük hikâyeyi çöz |
| Yıllar | Medeniyet mirası, galaktik tarih ve kalıcı oyuncu ilişkileri oluştur |

Bu süreler oyuncuyu zorunlu olarak çevrimiçi tutmak için değil, farklı büyüklükte hedefler sunmak içindir.

---

# 5. Yeni oyuncu deneyimi ve başlangıç

## 5.1 İlk durum

Oyuncu küçük bir koloninin yöneticisi olarak başlar:

- Bir başlangıç gezegeni.
- Temel maden ve enerji tesisleri.
- Küçük bir uzay limanı.
- Başlangıç araştırma laboratuvarı.
- Basit bir keşif gemisi veya keşif filosu.
- Sınırlı kaynak stoku.
- Koloni yönetim sistemi.

## 5.2 İlk 30 dakika hedefi

Yeni oyuncu ilk yarım saatte şu temel fikirleri öğrenmelidir:

1. Kaynaklar binaları ve gemileri üretir.
2. Binalar üretim kapasitesini artırır.
3. Araştırma yeni seçenekler açar.
4. Filolar görev için gönderilir.
5. Keşif bilinmeyen sonuçlar doğurabilir.
6. Oyun çevrimdışı kalındığında da ilerlemeye devam eder.

İlk 30 dakika oyuncuyu gereksiz sistemlerle boğmamalı; adım adım açılan görevler kullanmalıdır. Zorunlu uzun eğitim yerine kısa, atlanabilir ve bağlama duyarlı rehberlik tercih edilmelidir.

## 5.3 İlk başarı anları

- İlk binanın tamamlanması.
- İlk araştırmanın açılması.
- İlk filonun yola çıkması.
- İlk keşif raporunun alınması.
- İlk yeni sistem veya kaynak noktasının haritaya eklenmesi.

Bu anlar net ses, görsel ve metin geri bildirimiyle desteklenmeli; abartılı ödül bombardımanına dönüşmemelidir.

---

# 6. Gezegenler, koloniler ve imparatorluk yönetimi

## 6.1 Gezegen tipleri

| Başlangıç tipi | Doğal uzmanlık | Sınırlayıcı özellik | Başlangıç bonusu (prototip) |
|---|---|---|---:|
| Volcanic | Metal, jeotermal enerji ve ağır sanayi | Yaşam altyapısı daha maliyetli | Metal üretimi +%10 |
| Oceanic | Biyoteknoloji, veri ve yaşam bilimleri | Ağır metal üretimi görece zayıf | Biyolojik veri +%10 |
| Glacial | İzotop ve soğuk zincir teknolojileri | Isıtma ve yaşam desteği ihtiyacı | İzotop üretimi +%10 |
| Arid | Kristal, mineral çıkarımı ve rafinaj | Su ve nüfus gelişimi sınırlı | Kristal üretimi +%10 |
| Terran | Nüfus, temel üretim ve dengeli gelişim | Tek alanda aşırı uzmanlık yok | Nüfus gelişimi +%8 |
| Exotic | Kuantum araştırmaları ve özel materyal | Temel üretim altyapısı maliyetli | Araştırma verimliliği +%10 |

**Başlangıç seçimi ile keşfedilebilir gezegenler ayrıdır.** Oyuncu ilk aşamada yalnızca bu altı başlangıç sınıfından birini seçer. Crystal-rich, Gaia, Ancient, Industrial Moon, Toxic, Rogue ve benzeri özel gezegen varyantları ileride keşfedilebilir; bunlar başlangıç seçimi olarak sunulmaz. Başlangıç bonusları yalnızca ana gezegende geçerlidir. Gezegen türleri mutlak sınıf değildir; modüller, araştırmalar ve terraformasyon ile uzmanlıkları değiştirilebilir.

## 6.2 Koloni rolleri

Oyuncular farklı kolonileri farklı işlerde uzmanlaştırabilir:

- Ana başkent ve yönetim merkezi.
- Ağır sanayi ve maden merkezi.
- Kristal ve elektronik üretim merkezi.
- Araştırma ve veri merkezi.
- Gemi tersanesi ve filo bakım merkezi.
- Ticaret ve lojistik merkezi.
- Savunma ve ileri karakol.
- Arkeoloji ve keşif merkezi.

## 6.3 Nüfus ve iş gücü

Nüfus, bina üretimi ve koloni hizmetlerinde rol oynar. Ancak oyuncunun sürekli mikro yönetim yapması gerekmez.

- Temel iş gücü otomatik dağıtılır.
- Oyuncu öncelik belirleyebilir: üretim, araştırma, lojistik, savunma veya yaşam kalitesi.
- Robotik otomasyon nüfus baskısını azaltır.
- Yaşam kalitesi ve altyapı, koloni verimliliğini etkiler.
- Nüfus sistemi cezalandırıcı açlık/ölüm döngüsüne dönüşmemelidir.

## 6.4 Terraformasyon

Terraformasyon ileri teknoloji ve yüksek kaynak gerektiren uzun vadeli projedir. Gezegenin atmosferi, sıcaklığı, suyu ve ekolojisi değiştirilebilir. Değişiklikler görsel, ekonomik ve stratejik sonuç üretir.

---

# 7. Bina ve inşaat sistemi

## 7.1 Tasarım hedefi

İnşaat, OGame'deki gibi tatmin edici bir kaynak ve zaman kararı olmalıdır; fakat yalnızca bir sayaçtan ibaret kalmamalıdır. Oyuncu inşaatın ilerlediğini, tesisin büyüdüğünü ve tamamlandığında kolonisinin değiştiğini görmelidir.

## 7.2 İnşaat aşamaları

1. Kaynakların rezerve edilmesi ve projenin başlatılması.
2. Malzeme ve robotik ekipmanın sahaya taşınması.
3. Temel iskeletin kurulması.
4. Ana modüllerin montajı.
5. Enerji ve lojistik bağlantılarının tamamlanması.
6. Sistem testi ve devreye alma.

Görsel aşamalar binanın türüne göre değişir. Bu, her bina için ayrı sinematik video gerektirmez; modüler animasyonlar ve seviye bazlı yapı değişimleri kullanılabilir.

## 7.3 İnşaat süreleri — ilk prototip hedefi

| Bina aşaması | Örnek süre |
|---|---:|
| Başlangıç yapıları | 30 saniye – 2 dakika |
| Düşük seviye yükseltmeler | 3–10 dakika |
| Orta seviye yükseltmeler | 15–60 dakika |
| İleri seviye projeler | 2–8 saat |
| Mega yapılar | 12–48 saat veya ortak proje takvimi |

Bu süreler üretim ve oyuncu testleriyle dengelenmelidir. Bekleme süresi yalnızca oyuncunun oyuna daha sık girmesini sağlamak için artırılmamalıdır.

## 7.4 İnşaat ekipleri ve kuyruklar

- Başlangıçta sınırlı sayıda eşzamanlı inşaat yuvası bulunur.
- Teknoloji ve koloni altyapısı yeni ekipler açabilir.
- Aynı gezegendeki bağımsız projeler ayrı ekiplerle paralel yürüyebilir.
- Oyuncu sonraki projeleri kuyruğa koyabilir.
- Kuyruk otomasyonu ücretsiz ve adil olmalıdır; ücretli oyuncuya özel üretim hızı sağlamamalıdır.
- Proje iptali ve kaynak iadesi kuralları açıkça gösterilmelidir.

## 7.5 Örnek binalar

| Bina | İşlev | Uzmanlaşma/modül örnekleri |
|---|---|---|
| Metal Extraction Complex | Metal üretimi | Derin sondaj, otonom maden robotları |
| Crystal Synthesizer | Kristal üretimi | Saflaştırma, sentetik kristal |
| Isotope Reactor | Enerji ve yakıt | Füzyon, izotop geri kazanımı |
| Quantum Research Center | İleri araştırma | Kuantum hesaplama, deney laboratuvarı |
| AI Core | Otomasyon ve analiz | Lojistik AI, savunma AI, araştırma AI |
| Nanofabrication Plant | Hassas üretim | Mikro modül, gemi parçası, robotik |
| Shipyard | Gemi üretimi | Hafif gemi, ağır gemi, modüler üretim |
| Orbital Dock | Onarım ve bakım | Onarım kapasitesi, yakıt ikmali |
| Planetary Defense Grid | Gezegen savunması | Kalkan, önleme, sensör ağı |
| Spaceport | Ulaşım ve filo yönetimi | Lojistik, taşıma, filo koordinasyonu |
| Trade Exchange | Ticaret | Pazar analizi, sözleşme yönetimi |
| Intelligence Center | İstihbarat | Sinyal analizi, karşı istihbarat |
| Colony Administration | Nüfus ve yönetim | Hizmet, vergi, planlama |
| Terraforming Complex | Gezegen dönüşümü | Atmosfer, su, biyosfer |
| Archaeology Institute | Antik kalıntılar | Dil çözümleme, eser analizi |
| Habitat Network | Yaşam alanı | Nüfus kapasitesi, konfor, sağlık |
| Orbital Ring | Yörünge altyapısı | Lojistik, savunma, tersane yuvası |
| Deep Space Relay | İletişim ve tarama | Sensör menzili, veri aktarımı |

## 7.6 Bina modülleri

Her binaya sınırlı sayıda modül takılabilir. Modüller güçlü uzmanlaşma sağlar ama tüm istatistikleri aynı anda artırmaz. Her seçim fırsat maliyeti yaratır.

Örnek: Nanofabrication Plant bir gezegende gemi modülleri, başka bir gezegende maden robotları üretiminde uzmanlaşabilir.

## 7.7 Bina üretim formülü için çerçeve

Üretim, tek bir seviyeye bağlı kalmamalıdır. Önerilen model:

`Net Üretim = Temel Üretim × Seviye Katsayısı × Gezegen Modifiyeri × Teknoloji Bonusu × Modül Bonusu × Verimlilik`

- Seviye katsayısı kontrollü büyümelidir.
- Gezegen avantajı anlamlı ama aşırı belirleyici olmamalıdır.
- Modüller uzmanlaşma yaratmalıdır.
- Enerji açığı, üretimi düşürebilir; fakat oyuncuya sorunun kaynağını açıkça göstermelidir.
- Kaynak depoları ve üretim kapasiteleri ölçeklendirilmelidir.

Kesin katsayılar ekonomi simülasyonu sonrasında belirlenmelidir.

---

# 8. Kaynak ekonomisi

## 8.1 Ana kaynaklar

| Kaynak | Ana kullanım | Ekonomideki rolü |
|---|---|---|
| Metal | Binalar, gemi gövdeleri, altyapı | Temel endüstriyel kaynak |
| Crystal | Elektronik, araştırma ve hassas modüller | Teknoloji girdisi |
| Isotope | Enerji, yakıt, ileri üretim | Operasyon ve lojistik girdisi |
| Exotic Matter | İleri teknoloji ve özel projeler | Nadir, kontrollü kaynak |
| Quantum Data | AI, analiz ve araştırma | Veri ekonomisi |
| Ancient Relics | Antik teknoloji ve özel araştırma | Keşifle elde edilen kıt kaynak |

Kaynaklar birbirinin yerine geçmemelidir. Her biri farklı karar ve uzmanlaşma yaratmalıdır.

## 8.2 Üretim, tüketim ve lojistik

- Binalar düzenli üretim yapar.
- Gemiler görev sırasında yakıt ve bakım tüketir.
- Araştırmalar ve üretim kaynak harcar.
- Taşıma filoları kaynakları koloniler arasında aktarır.
- Ticaret rotaları zaman, mesafe ve risk içerir.
- Depo kapasitesi ve lojistik altyapısı önemlidir.

## 8.3 Ekonomi dengesi

Ekonomi ekibi şu başlıkları izlemelidir:

- Kaynak üretimi ve tüketimi arasındaki oran.
- Erken, orta ve ileri oyun kaynak darboğazları.
- Enflasyon ve kaynak birikimi.
- Çoklu hesap ve bot kaynaklı istismar.
- Oyuncu pazarındaki yoğunlaşma.
- Yeni oyuncular ile eski oyuncular arasındaki ekonomik uçurum.
- Kaynakların gerçek kullanım değeri.

Kaynak kıtlığı stratejik karar yaratmalı; oyuncuyu günlük angaryaya zorlamamalıdır.

---

# 9. Araştırma ve teknoloji ağacı

## 9.1 Beş ana araştırma kolu

### 1. Endüstri Bilimi

- Fusion Engineering
- Matter Synthesis
- Nanofabrication
- Advanced Robotics
- Planetary Infrastructure
- Mega-Structure Engineering

### 2. Kuantum ve Temel Bilimler

- Quantum Computing
- Dimensional Physics
- Exotic Matter Stabilization
- Advanced Materials
- Energy Containment
- Spatial Navigation

### 3. Askerî Bilim

- Plasma Weaponry
- Antimatter Systems
- Shield Matrix
- Electronic Warfare
- Fleet Doctrine
- Autonomous Defense

### 4. Keşif Bilimi

- Deep Space Scanning
- Long-Range Sensor Arrays
- Ancient Language Decoding
- Anomaly Analysis
- Xenobiology
- Relic Preservation

### 5. Yapay Zekâ

- Cognitive Networks
- Autonomous Logistics
- Fleet Coordination AI
- Predictive Modeling
- Colony Automation
- Ethical AI Governance

## 9.2 Teknoloji açma yöntemleri

Teknolojiler yalnızca kaynak harcayarak açılmamalıdır. Bazıları için:

- Ön koşul araştırmalar.
- Belirli bina veya modül seviyesi.
- Belirli keşif zincirinin tamamlanması.
- Antik eser veya veri kaydı bulunması.
- NPC medeniyetiyle ilişki kurulması.
- İttifak araştırma projesine katkı verilmesi.

## 9.3 Uzmanlaşma ve denge

Oyuncular zaman içinde bazı kollarda uzmanlaşabilir. Her oyuncunun tüm teknolojileri aynı hızda ve aynı verimlilikte elde etmesi hedeflenmez. Ancak temel oyun sistemlerine erişim kalıcı biçimde engellenmemelidir.

## 9.4 Ortak araştırmalar

İttifaklar kaynak ve veri katkısıyla ortak araştırmalar yapabilir. Sonuçlar ittifak üyelerine farklı biçimlerde fayda sağlayabilir. Ortak araştırma, küçük ittifakları anlamsızlaştıracak kadar büyük ölçekli olmamalıdır.

---

# 10. Gemi tasarımı ve filo yönetimi

## 10.1 Gemi sınıfları

| Sınıf | Rol | Tipik güçlü yanı |
|---|---|---|
| Interceptor | Hızlı önleme | Hız ve hedef takibi |
| Strike Fighter | Saldırı desteği | Hafif hedeflere karşı etkinlik |
| Frigate | Devriye ve eskort | Esneklik ve düşük maliyet |
| Destroyer | Savunma kırma | Ağır silah ve önleme |
| Cruiser | Çok amaçlı savaş | Dengeli saldırı ve dayanıklılık |
| Battleship | Ağır saldırı | Yüksek ateş gücü |
| Carrier | Filo taşıma ve destek | Avcı kapasitesi ve lojistik |
| Recon Vessel | İstihbarat | Sensör menzili ve gizlilik |
| Science Vessel | Keşif | Analiz ve araştırma modülleri |
| Repair Vessel | Onarım | Saha bakım kapasitesi |
| Dreadnought | Büyük filo savaşı | Ağır zırh ve komuta |
| Titan | Mega savaş platformu | Çok yüksek maliyetli stratejik varlık |

MVP'de bu listenin tamamı değil, temel rolleri temsil eden sınırlı bir gemi seti kullanılmalıdır. Gelişmiş sınıflar sonraki sürümlerde açılır.

## 10.2 Modüler gemi sistemi

Gemiler aşağıdaki alanlarda modüler olabilir:

- Silah sistemi.
- Kalkan ve zırh.
- Motor ve manevra.
- Sensör ve elektronik harp.
- Yakıt ve menzil.
- Kargo ve taşıma.
- Keşif ve bilim modülleri.
- Onarım ve destek modülleri.

Aynı gövde farklı doktrinler için yapılandırılabilir. Modül yuvaları sınırlıdır; her yapılandırma bir avantaj karşılığında başka bir kapasiteden vazgeçer.

## 10.3 Filo doktrinleri

Oyuncu filoya görev öncesi doktrin tanımlar:

- Hızlı müdahale.
- Savunma hattı.
- Uzun menzilli saldırı.
- Keşif ve temastan kaçınma.
- Konvoy koruma.
- Kurtarma ve enkaz toplama.
- Elektronik harp.

Doktrinler sonucu garanti etmez; savaş simülasyonunda öncelikleri ve karar kurallarını belirler.

## 10.4 Filo bakımı ve lojistik

- Yakıt ve menzil hesabı.
- Onarım ve hasar durumu.
- Mürettebat/otonom sistem kapasitesi.
- Kargo alanı.
- İkmal noktaları.
- Filo üsleri ve orbital dock.

Lojistik önemli bir stratejik sistem olmalı, fakat gereksiz mikro yönetim yaratmamalıdır.

---

# 11. Keşif sistemi — Expedition System 3.0

## 11.1 Oyunun imza mekaniği

Keşif, ORVANTA'nın en ayırt edici özelliği olarak tasarlanmalıdır. Oyuncu bir filo gönderdiğinde yalnızca rastgele kaynak kazanmayı beklemez; ipuçları toplar, bilinmeyen olaylarla karşılaşır, karar verir ve yeni hikâyelerin kilidini açar.

Keşif deneyimi üç temel fazdan oluşur:

1. **Mission Preparation:** Hedef bölge, filo, bilim ekibi, kargo, sensör ve risk tercihi belirlenir.
2. **Deep Space Journey:** Filo yolculuğa çıkar; sinyaller, anomaliler, enkazlar veya bilinmeyen temaslar tespit edilebilir.
3. **Discovery & Return:** Olay çözülür, bulgular raporlanır, kaynak veya veri alınır, yeni zincirler açılabilir.

## 11.2 Keşif türleri

### A. Abandoned Civilizations

Terk edilmiş koloniler, uzay gemileri, istasyonlar, şehirler ve veri merkezleri. Oyuncu araştırma veya kurtarma kararı alabilir.

### B. Ancient Artifacts

Antik teknoloji parçaları, enerji kaynakları, şifreli kayıtlar ve bilinmeyen mühendislik sistemleri.

### C. Cosmic Anomalies

Uzay-zaman bozulmaları, olağandışı enerji alanları, yoğun kütle bölgeleri ve açıklanamayan sinyaller.

### D. Lost Fleets

Kayıp savaş filoları, terk edilmiş askerî platformlar, şifrelenmiş operasyon kayıtları ve kurtarılabilir gemiler.

### E. Unknown Worlds

Yeni gezegenler, yaşam formları, atmosferler, kaynaklar ve kolonileştirme fırsatları.

### F. Hostile Encounters

Korsan grupları, düşman NPC filoları, savunma sistemleri veya bilinmeyen uygarlıklarla temas.

### G. Historical Echoes

İnsanlığın 21.–29. yüzyıl geçmişinden kalan uydular, arşivler, uzay araçları, veri merkezleri ve kültürel kalıntılar.

## 11.3 Keşif zincirleri

Bir keşif tek görevle bitmek zorunda değildir. Örneğin **The Silent Civilization** zinciri:

1. Uzak bir sektörde bilinmeyen sinyal tespit edilir.
2. Sinyal kaynağının terk edilmiş bir istasyon olduğu anlaşılır.
3. İstasyonun arşivlerinde şifrelenmiş veriler bulunur.
4. Oyuncu farklı sistemlerde veri parçaları arar.
5. Eski uygarlığın kayboluşuna ilişkin ipuçları birleştirilir.
6. Oyuncu final görevinde riskli bir bölgeye gitmeyi seçer.
7. Sonuçta yeni teknoloji, tarih kaydı, ilişki veya galaktik olay açılır.

Keşif zincirleri oyuncular arasında paylaşılabilir; bazıları kişisel, bazıları ittifak veya sunucu çapında olabilir.

## 11.4 Yolculuk sırasında olaylar

Yolculuk süresi yalnızca sayaç olmamalıdır. Oyun sunucu tarafında görev olayları üretir. Örnekler:

- Bilinmeyen sinyal.
- Enerji izi.
- Terk edilmiş kargo.
- Navigasyon anomalisi.
- Yakın yıldız sisteminden yardım çağrısı.
- Tanımlanamayan yapı.
- Tehlikeli alan uyarısı.

Bu olaylar oyuncuya rapor olarak gösterilir. Gerçek zamanlı müdahale zorunlu değildir. Oyuncu önceden bir keşif protokolü belirleyebilir.

## 11.5 Keşif protokolleri

Oyuncu çevrimdışıyken görevin güvenli biçimde ilerlemesini sağlayan otomatik kurallar:

- Bilinmeyen yapı tespit edilirse uzaktan tarama yap.
- Risk belirli seviyeyi aşarsa geri dön.
- Kargo kapasitesi dolarsa dönüşe geç.
- Düşman teması görülürse kaçın veya savunma protokolünü uygula.
- Antik eser bulunursa koruma prosedürünü çalıştır.
- Bilimsel veri bulunduğunda otomatik analiz başlat.

Protokoller oyuncuya anlamlı kontrol verir; anlık giriş yapmaya zorlamaz.

## 11.6 Keşif sonuçları

- Kaynak bulgusu.
- Yeni sistem veya gezegen koordinatı.
- Antik eser.
- Veri ve teknoloji ipucu.
- Terk edilmiş gemi veya modül.
- NPC ilişkisi.
- Hasar veya gecikme.
- Boş/az verimli dönüş.
- Yeni görev zinciri.

Sonuç olasılıkları şeffaf tasarlanmalı. Nadir keşifler gerçekten nadir olabilir; ancak temel ilerleme yalnızca şanslı düşüşlere bağlanmamalıdır.

## 11.7 Keşif adaleti

- Oyuncuya risk seviyesi ve olası sonuç türleri gösterilir.
- Keşif ödülleri gerçek para ile tekrar tekrar şans denemesine bağlanmaz.
- Aynı oyuncunun sonsuz tekrarlarla tek bir nadir kaynağı tekeline alması engellenir.
- Keşif kaybı, tüm ilerlemeyi yok etmemelidir.
- Alternatif araştırma ve hikâye yolları bulunmalıdır.

---

# 12. Savaş sistemi

## 12.1 Savaşın aşamaları

1. İstihbarat ve hedef analizi.
2. Filo ve modül yapılandırması.
3. Hedefe yolculuk.
4. İlk temas ve sensör değerlendirmesi.
5. Savaş simülasyonu.
6. Hasar, kayıp ve geri çekilme hesabı.
7. Enkaz ve kurtarma aşaması.
8. Onarım, rapor ve diplomatik sonuçlar.

## 12.2 Savaş modları

### Strategic Mode

Oyuncu filo kompozisyonu, formasyon, hedef önceliği, angajman mesafesi ve geri çekilme koşulları belirler. Savaş sunucu tarafında simüle edilir.

### Tactical Intervention

Bazı özel operasyonlarda oyuncu belirlenmiş karar noktalarında taktik seçebilir. Bu mod gerçek zamanlı refleks gerektirmemeli; strateji oyununun doğasına uygun olmalıdır.

## 12.3 Savaş hesaplama prensipleri

- Sunucu otoriter olmalıdır; istemci savaş sonucunu belirleyemez.
- Aynı girdiler aynı simülasyon sürümünde aynı sonucu vermelidir.
- Savaş raporu hasarın nasıl oluştuğunu açıklamalıdır.
- Gemi rolü, modül, doktrin, sensör, mesafe ve savunma anlamlı etki yaratmalıdır.
- Salt gemi sayısı tek belirleyici olmamalıdır.
- Rastlantısallık sınırlı, test edilebilir ve denetlenebilir olmalıdır.

Kesin hasar formülleri prototip ve simülasyon testlerinden sonra belirlenmelidir.

## 12.4 Savaş sonrası sistemler

- Enkaz alanı oluşabilir.
- Kurtarma filoları gönderilebilir.
- Hasarlı gemiler onarılabilir.
- Kayıplar ve savaş kayıtları kroniğe eklenebilir.
- Bölgesel ticaret ve nüfuz etkilenebilir.
- Diplomatik ilişkiler değişebilir.

## 12.5 Çevrimdışı oyuncu koruması

Saldırı ve savunma sistemi stratejik risk barındırır, ancak çevrimdışı kalmak tek başına ağır kayıp anlamına gelmemelidir.

Önerilen koruma katmanları:

- Varsayılan savunma doktrini.
- Güvenli filo park etme / koruma protokolü.
- Yeni oyuncular için güç ve gelişim koruması.
- Tekrarlanan saldırı ve hedef kilitlemeye karşı sınırlamalar.
- İmparatorluğun tamamen silinmesini önleyen kayıp sınırları.
- İttifak ve müttefik savunma çağrıları.
- Oyuncunun kolayca kapatabileceği bildirim ayarları.

Koruma, PvP'yi anlamsızlaştırmamalı; yenilginin sonucunu yönetilebilir kılmalıdır.

---

# 13. Yaşayan galaksi

## 13.1 Galaksi yapısı

Önerilen hiyerarşi:

`Galaksi → Sektör → Yıldız Sistemi → Gezegen / Uydu / İstasyon / Anomali`

- Galaksi: Büyük ölçekli ortak dünya.
- Sektör: Ekonomik ve siyasi bölge.
- Yıldız sistemi: Filo hareketi ve yerel keşif merkezi.
- Gezegen/uydu: Koloni ve kaynak alanı.
- İstasyon/anomali: Özel görev, ticaret, araştırma veya çatışma noktası.

İlk sürüm tek ana galaksi veya sınırlı sayıda bağlantılı bölgeyle başlamalıdır. Harita ölçeği oyuncu yoğunluğuna göre büyütülmelidir.

## 13.2 Galaktik simülasyon

Galaksi aşağıdaki sistemlerle canlı tutulur:

- Oyuncu ticaret rotaları.
- NPC medeniyetlerinin kaynak ve nüfus hareketleri.
- Bölgesel kaynak arzı ve talebi.
- Diplomatik anlaşmalar ve çatışmalar.
- Keşfedilen yeni sistemler.
- İttifakların bölgesel nüfuzu.
- Galaktik olaylar ve krizler.
- Tarihsel keşifler ve arşiv kayıtları.

Simülasyon tüm galaksiyi saniyede binlerce kez güncellemek zorunda değildir. Bölgesel olaylar, zamanlanmış güncellemeler ve olay tabanlı hesaplama kullanılabilir.

## 13.3 NPC medeniyetleri

NPC medeniyetleri dekoratif botlar olmamalıdır. Kendi hedefleri, ekonomi tercihleri, diplomatik davranışları ve bölgesel stratejileri bulunmalıdır.

NPC davranış rolleri:

- Ticaret ortakları.
- İzolasyonist uygarlıklar.
- Keşif odaklı topluluklar.
- Sınır güvenliği güçleri.
- Genişlemeci güçler.
- Eski uygarlıkların otomatik savunma ağları.
- Korsan ve bağımsız gruplar.

NPC'ler oyuncuyla aynı kurallara olabildiğince yakın çalışmalı; haksız kaynak veya savaş avantajına sahip olmamalıdır.

## 13.4 Galaktik olaylar

Örnek olay: **THE SILENCE**

Galaksinin yedinci sektöründeki otomatik istasyonlar iletişimi keser. Son veri paketinde tek bir mesaj bulunur: “We were never alone.”

Oyuncular:

- Araştırma filosu gönderebilir.
- Bölgeyi karantinaya alabilir.
- İttifakla ortak operasyon yapabilir.
- Kaynak veya istihbarat sağlayabilir.
- Bölgeyi güvence altına almaya çalışabilir.

Olayın sonucu tek bir sabit final olmamalıdır. Topluluk davranışına göre farklı sonuçlar ortaya çıkabilir. Ancak sonuçlar önceden belirlenmiş kurallar ve içerik dalları içinde kalmalı; sunucu bütünlüğü korunmalıdır.

## 13.5 Galactic Chronicle

Kalıcı tarih arşivi aşağıdaki olayları kaydeder:

- İlk koloniler.
- İlk keşfedilen antik uygarlıklar.
- İlk mega yapı.
- Önemli ittifak kuruluşları.
- Büyük savaşlar.
- Diplomatik federasyonlar.
- Sunucu çapında keşifler.
- Yeni sektörlerin açılması.

Kronik, oyuncuların isimlerini ve katkılarını izin verilen görünürlük ayarlarıyla gösterir. Kişisel veriler veya hassas hesap bilgileri yayınlanmaz.

---

# 14. İttifaklar, diplomasi ve galaktik siyaset

## 14.1 İttifak özellikleri

- Üyelik ve rütbe sistemi.
- Ortak görev panosu.
- Ortak araştırma projeleri.
- Ortak mega yapı projeleri.
- Ticaret anlaşmaları.
- Savunma paktları.
- Savaş ve ateşkes ilanları.
- İttifak arşivi ve kronik.
- Katkı ve rol bazlı görünürlük.

İttifak üyeliği zorunlu olmamalı. Solo oyuncular da keşif, ticaret ve gelişim açısından anlamlı bir yol izleyebilmelidir.

## 14.2 İttifak mega projeleri

Örnek projeler:

- Yıldız enerjisi toplama istasyonu.
- Galaktik geçit / uzun menzilli aktarım ağı.
- Devasa uzay tersanesi.
- Ortak araştırma kompleksi.
- Bölgesel sensör ağı.
- Büyük arşiv ve müze.

Projeler günler veya haftalar sürebilir. Katkılar kaynak, araştırma verisi, lojistik veya görev başarısı şeklinde verilebilir.

## 14.3 Diplomasi

- Ticaret anlaşması.
- Saldırmazlık paktı.
- Ortak savunma.
- Bilgi paylaşımı.
- Geçiş izni.
- Bölgesel kaynak anlaşması.
- Savaş ilanı ve ateşkes.
- NPC medeniyetleriyle ilişki.

Diplomatik sözleşmelerin süresi, ihlal sonuçları ve fesih koşulları açıkça belirtilmelidir.

## 14.4 Solo ve küçük grup dengesi

Büyük ittifaklar güçlü olmalı, ancak haritanın tamamını kalıcı biçimde tekelleştirememelidir. Bölgesel kaynak dağılımı, lojistik maliyetleri, diplomatik karşılıklar, ittifak içi koordinasyon ve rekabetçi etkinlikler güç yoğunlaşmasını dengelemelidir.

---

# 15. Oyuncu ekonomisi ve Galactic Exchange

## 15.1 Pazar özellikleri

- Kaynak alış ve satış emirleri.
- Gemi ve modül siparişleri.
- Üretim sözleşmeleri.
- Uzun vadeli tedarik anlaşmaları.
- Taşıma ve lojistik sözleşmeleri.
- Bölgesel pazarlar.
- Fiyat geçmişi ve arz-talep grafikleri.

## 15.2 Pazar tasarım ilkeleri

- İşlem ücretleri ve vergi kuralları açık olmalıdır.
- Pazar manipülasyonu ve çoklu hesap istismarı izlenmelidir.
- Oyuncuların kişisel hesaplarını birbirine kaynak aktarmak için kullanması sınırlanmalıdır.
- Yeni oyuncuların pazara katılımı kolay olmalıdır.
- Tek bir ittifakın kritik kaynakların tamamını kontrol etmesi zorlaştırılmalıdır.
- Pazar verileri anlaşılır olmalıdır; oyuncu fiyatın neden değiştiğini analiz edebilmelidir.

## 15.3 Üretim uzmanlığı

Bir oyuncu yüksek kaliteli gemi modülü üretebilir; başka bir oyuncu yakıt ve enerji sağlar; üçüncü bir oyuncu lojistik hizmeti sunar. Uzmanlaşma oyuncuların birbirine ihtiyaç duymasını sağlar.

---

# 16. Medeniyet kimliği ve yönetim

Oyuncu yalnızca gezegenleri değil, medeniyetinin politik ve kültürel karakterini de şekillendirir.

## 16.1 Başlangıç medeniyet eğilimleri

| Eğilim | Avantaj yönü |
|---|---|
| Industrial Federation | Üretim, sanayi ve altyapı |
| Scientific Republic | Araştırma ve veri |
| Military Dominion | Savunma ve filo doktrini |
| Exploration Collective | Keşif ve haritalama |
| Commercial Union | Ticaret ve lojistik |
| Autonomous Network | AI ve otomasyon |

Bunlar kesin sınıf veya kilitli ırk değildir; oyuncuya başlangıç yönü ve küçük farklılıklar verir. Zaman içinde politika ve araştırma tercihleriyle dönüşebilir.

## 16.2 Yönetim politikaları

- Araştırma öncelikleri.
- Koloni yatırım politikası.
- Ticaret vergisi.
- Savunma bütçesi.
- Göç ve nüfus politikası.
- AI otomasyon seviyesi.
- Ekolojik koruma veya endüstriyel genişleme.
- Diplomatik öncelikler.

Politikalar anlamlı takaslar yaratmalı; tek bir en iyi ayar bulunmamalıdır.

---

# 17. Yapay zekâ sistemleri

## 17.1 Galactic Advisor

Oyuncunun ekonomisini, kolonilerini, araştırma ve filolarını analiz eden yardımcı katmandır.

Yapabilecekleri:

- Üretim darboğazını göstermek.
- Enerji açığını açıklamak.
- İnşaat ve araştırma önceliği önermek.
- Filo risklerini özetlemek.
- Keşif raporlarını sadeleştirmek.
- Pazar eğilimlerini açıklamak.
- Oyuncunun seçtiği hedefe göre seçenekleri kıyaslamak.

AI oyuncunun adına kritik savaş, ticaret veya diplomasi kararı vermemelidir. Öneriler gerekçeli, denetlenebilir ve devre dışı bırakılabilir olmalıdır.

## 17.2 NPC yapay zekâsı

NPC'ler hedef, kaynak, diplomasi ve bölgesel durumlara göre davranır. Oyuncularla aynı temel oyun kurallarına uymalıdır. NPC kararlarının oyuncuya etkisi raporlanabilir olmalıdır.

## 17.3 AI güvenliği ve maliyet kontrolü

- AI yalnızca gerekli yerlerde kullanılmalıdır.
- Kritik ekonomi ve savaş hesapları deterministik oyun motorunda yürütülmelidir.
- AI çıktıları oyun kurallarını değiştiremez.
- Üretilen metinler moderasyondan geçmelidir.
- Maliyet ve gecikme bütçeleri belirlenmelidir.
- AI yanıtları oynanış açısından zorunlu olmamalıdır.

---

# 18. Oyuncu deneyimi ve arayüz mimarisi

## 18.1 Ana navigasyon

1. Galactic Overview
2. Empire Management
3. Planet Management
4. Construction
5. Research Center
6. Fleet Command
7. Exploration
8. Galactic Market
9. Alliance Hub
10. Diplomacy
11. Intelligence
12. Rankings
13. Galactic Chronicle
14. Events / Missions

## 18.2 Galactic Command Center

Ana ekranda oyuncu aşağıdakileri bir bakışta görür:

- İmparatorluk seviyesi ve koloni sayısı.
- Ana kaynak bakiyeleri ve üretim hızı.
- Aktif inşaatlar.
- Aktif araştırmalar.
- Yoldaki filolar.
- Keşif görevlerinin durumu.
- Önemli savaş ve diplomasi raporları.
- İttifak projelerinin durumu.
- Yeni keşfedilen bölgeler.

Ana ekran bir kontrol merkezi olmalı; bütün sistemleri aynı anda gösteren karmaşık bir tabloya dönüşmemelidir.

## 18.3 Örnek durum kartları

- **Orbital Shipyard:** Seviye 12 → 13, inşaat %67, tahmini 18 dakika.
- **Expedition X-092:** Bilinmeyen sinyal tespit edildi, 46 dakika kaldı.
- **Fleet Gamma:** Askerî görevden dönüş, 12 dakika kaldı.
- **Alliance Project:** Ortak araştırma %82.

Bu süreler örnek UI verisidir, oyun dengesi taahhüdü değildir.

## 18.4 Rapor merkezi

Raporlar kategorilere ayrılmalıdır:

- İnşaat ve üretim.
- Araştırma.
- Keşif.
- Savaş.
- Ticaret.- Diplomasi.
- İttifak.
- Galaktik olaylar.

Önemli raporlar arşivlenebilir, filtrelenebilir ve paylaşım izinleriyle ittifak üyelerine iletilebilir.

## 18.5 Bildirim ilkeleri

- Oyuncu bildirim türlerini ayrı ayrı açıp kapatabilir.
- Acil olmayan olaylar özetlenebilir.
- Gece sessiz saatleri desteklenir.
- Bildirimler oyuna geri dönmek için tehdit veya suçluluk dili kullanmaz.
- Oyuncu bildirim almadan da görevlerini güvenli protokollerle yönetebilir.

---

# 19. Oyuncu motivasyonu ve sağlıklı canlı servis tasarımı

Oyunun oyuncuyu geri çağıran sistemi psikolojik baskıya dayanmamalıdır. Tasarım hedefi güçlü ve sürdürülebilir bağlılıktır.

## 19.1 Beş motivasyon

1. **Merak:** Keşiflerin ve galaktik hikâyelerin sonucu.
2. **İlerleme:** İmparatorluğun görünür biçimde büyümesi.
3. **Ustalık:** Filo, ekonomi ve teknoloji stratejisini geliştirmek.
4. **Aidiyet:** İttifak ve oyuncu topluluğuna katkı sağlamak.
5. **Başarı:** Kendi medeniyetinin tarihine iz bırakmak.

## 19.2 Anlamlı bekleyiş

İnşaat, araştırma, filo ve keşif zamanlayıcıları farklı beklentiler yaratır. Bekleme sırasında oyuncu başka bir gezegeni yönetebilir, ticaret yapabilir veya raporları okuyabilir. Bekleme süresi, oyuncuyu oyunda tutmak için yapay biçimde uzatılmamalıdır.

## 19.3 Kullanılmaması gereken karanlık tasarım örüntüleri

ORVANTA Pay-to-Win avantajları satabilir; ancak satın alma davranışını manipülasyonla tetiklememelidir.

- Kaçırma korkusu yaratan cezalandırıcı günlük seriler.
- Uykuyu veya gerçek hayatı bozacak zorunlu çevrimiçi kontrol.
- Yenilgi, kaynak kaybı veya saldırıdan hemen sonra zorla açılan satın alma pencereleri.
- Sahte geri sayım, sahte stok ve gerçekte olmayan indirim.
- İstatistikleri veya satın alınan avantajın etkisini gizlemek.
- Ücretli rastgele ganimet, gacha veya açıklanmayan olasılıklar.
- Oyuncunun ödeme yapmadığında yaşayacağı dezavantajı kasıtlı biçimde yapaylaştırmak.
- Harcama limitini aşmaya yönlendiren bildirimler veya satın alma akışını zorlaştıran iptal süreçleri.
- Oyuncunun ayrılmasını veya üyeliği iptal etmesini cezalandıran yapay sistemler.

## 19.4 Geri dönüş deneyimi

Uzun süre oyuna girmeyen oyuncuya:

- Kolonilerin genel durumu.
- Tamamlanan inşaatlar.
- Devam eden araştırmalar.
- Dönen filolar.
- Önemli galaktik gelişmeler.
- İttifak mesajları.

tek bir anlaşılır özet ekranında gösterilir. Dönüş oyuncuya ceza ve panik değil, yeniden kontrol hissi vermelidir.

---

# 20. Sezonlar ve canlı içerik

## 20.1 Kalıcı ilerleme

İmparatorluk, gezegenler, temel teknolojiler, keşif koleksiyonları ve oyuncu ilişkileri sezon bittiğinde silinmez.

## 20.2 İçerik ritmi

| Döngü | Örnek içerik |
|---|---|
| Haftalık | Keşif fırsatları, ticaret değişimleri, ortak küçük hedefler |
| Aylık | Bölgesel kriz, NPC hareketi, galaktik araştırma projesi |
| 10–12 haftalık sezon | Yeni hikâye dalı, yeni sektör, yeni modül veya rekabet katmanı |

Bu takvim örnektir; canlı ekip kapasitesine göre belirlenmelidir.

## 20.3 Sezon sıralamaları

Sıralamalar yalnızca toplam güç üzerine kurulmamalıdır. Farklı başarı türleri bulunabilir:

- En büyük keşif katkısı.
- En verimli ekonomi.
- En iyi araştırma ilerlemesi.
- En başarılı savunma.
- En fazla diplomatik katkı.
- En başarılı ittifak projesi.

Böylece yalnızca savaş odaklı oyuncular görünür olmaz.

---

# 21. Para kazanma modeli — Pay-to-Win

## 21.1 Önerilen model

ORVANTA ücretsiz oynanabilen (free-to-play), tarayıcı tabanlı ve açıkça Pay-to-Win avantajları sunan bir strateji MMO'sudur. Gerçek para karşılığında premium para birimi, kaynak paketleri, inşaat/araştırma hızlandırmaları, üretim güçlendirmeleri, ek yönetim kapasitesi ve sınırlı savaş avantajları satın alınabilir.

Bu karar, oyunun temel ekonomisine ve PvP tasarımına baştan işlenmelidir. Satın alınabilir güç gizlenmez; her ürünün etkisi, süresi, üst limiti ve hangi oyun modlarında geçerli olduğu satın alma öncesinde gösterilir.

## 21.2 Satılabilir avantaj türleri

- **İlerleme:** İnşaat, araştırma ve gemi üretimi hızlandırmaları.
- **Ekonomi:** Hesaba bağlı kaynak paketleri ve süreli üretim bonusları.
- **Kapasite:** Sınırlı ek inşaat/araştırma kuyruğu veya görev planlama yuvası.
- **Askerî güç:** Sınırlı prototip modüller ve tek savaşlık saldırı/kalkan güçlendirmeleri.
- **Üyelik:** Premium para birimi, hızlandırma ve dönemsel avantaj içeren abonelik.
- **Sezon bileti:** Kozmetik ödüllere ek olarak açıkça belirtilmiş miktarda oyun içi gelişim öğesi.

## 21.3 Denge ilkesi

Pay-to-Win, otomatik galibiyet anlamına gelmemelidir. Satın alma ekonomik ve askeri avantaj sağlar; ancak filo kompozisyonu, teknoloji, istihbarat, formasyon, diplomasi ve oyuncu kararları önemini korur. Ücretli etkiler üst üste sınırsız birikemez. Oyunun özel turnuva ve prestij liglerinde ücretli savaş güçlendirmeleri devre dışı bırakılabilir.

## 21.4 Ticari güven

- Fiyat ve gerçek para karşılığı açıkça gösterilir.
- Ücretli avantajın sayısal etkisi satın alma öncesinde açıklanır.
- Rastgele ücretli ganimet kutuları kullanılmaz.
- İsteğe bağlı harcama limitleri, satın alma geçmişi ve makbuz erişimi sağlanır.
- Sahte aciliyet, zorla satın alma penceresi ve yanıltıcı indirim kullanılmaz.
- Yeni oyuncu koruması ve başlangıç bölgeleri, satın alma gücünden bağımsız olarak korunur.


# 22. Teknik mimari

## 22.1 Mimari yaklaşım

Başlangıçta gereksiz sayıda mikroservis yerine modüler monolit veya iyi sınırlandırılmış modüler backend tercih edilmelidir. Trafik ve operasyonel ihtiyaç büyüdükçe bağımsız servisler ayrılabilir.

## 22.2 Genel katmanlar

```text
WEB BROWSER CLIENTS (DESKTOP / TABLET / MOBILE)
                 |
          API GATEWAY
                 |
       AUTH / IDENTITY / SECURITY
                 |
     GAME APPLICATION / DOMAIN LAYER
                 |
  ------------------------------------------------
  | Economy | Construction | Research | Fleet     |
  | Combat  | Exploration  | Market   | Alliance  |
  | Diplomacy | World Simulation | Chronicle     |
  ------------------------------------------------
                 |
         EVENT / JOB PROCESSING
                 |
  ------------------------------------------------
  | PostgreSQL | Redis | Event Queue | Object Store|
  | Analytics  | Logs  | Metrics     | Backups     |
  ------------------------------------------------
```

## 22.3 Temel teknik ilkeler

- **Server-authoritative:** Kaynak, inşaat, savaş, ticaret ve keşif sonuçlarını sunucu belirler.
- **Deterministik savaş:** Aynı savaş girdileri ve simülasyon sürümü aynı sonucu üretir.
- **Olay tabanlı işlem:** İnşaat bitişi, filo varışı, görev olayı ve pazar işlemi güvenilir event/job sistemiyle yürütülür.
- **İdempotent işlemler:** Aynı olay yanlışlıkla tekrar işlense bile kaynak çoğaltma veya çift ödül oluşmaz.
- **Zaman doğruluğu:** Sunucu zamanı tek otoritedir; istemci sayaçları yalnızca gösterim içindir.
- **Yatay ölçeklenebilirlik:** Sektör, görev veya oyuncu yükü gerektiğinde ayrıştırılabilir.
- **Gözlemlenebilirlik:** Log, metrik, izleme, alarm ve hata takibi bulunur.
- **Yedekleme ve kurtarma:** Düzenli yedek, geri yükleme testi ve felaket kurtarma planı vardır.
- **Güvenlik:** Yetkilendirme, rate limiting, input validation, anti-cheat ve ekonomi istismarı kontrolleri uygulanır.

## 22.4 Önerilen veri ve altyapı bileşenleri

Kesin teknoloji seçimi ekip deneyimine göre yapılmalıdır. İlk değerlendirme:

- İlişkisel ana veri: PostgreSQL.
- Cache ve kısa ömürlü state: Redis.
- Asenkron event/job: yönetilen kuyruk veya güvenilir mesajlaşma altyapısı.
- Analitik: olay deposu ve veri ambarı.
- Dosya ve görsel varlıkları: object storage + CDN.
- İzleme: merkezi log, metrik ve tracing.

## 22.5 Zamanlayıcı ve kalıcı görev sistemi

İnşaat, araştırma, filo ve keşif görevleri istemcide çalışan timer olmamalıdır.

Her görev için:

- Benzersiz görev kimliği.
- Başlangıç ve bitiş sunucu zamanı.
- Görev türü ve parametreleri.
- Kaynak rezervasyonu.
- Durum makinesi.
- Sonuç üretme anahtarı.
- Tekrarlı işlem koruması.
- Audit kaydı.

bulunmalıdır.

Oyuncu bağlantısı koptuğunda görev devam eder. Sunucu yeniden başladığında tamamlanması gereken işler güvenilir biçimde yeniden işlenir.

## 22.6 Anti-cheat ve ekonomi güvenliği

- İstemciden gelen kaynak ve savaş sonucu kabul edilmez.
- İşlem ve görev tekrarları korunur.
- Çoklu hesap ve bot davranışı izlenir.
- Pazar manipülasyonu analiz edilir.
- Şüpheli kaynak transferleri işaretlenir.
- Kritik yönetim işlemleri audit log'a yazılır.
- Moderasyon ve hesap itiraz süreçleri bulunur.

## 22.7 Platform mimarisi

- Masaüstü tarayıcı: kapsamlı strateji, çoklu panel ve harita yönetimi.
- Mobil tarayıcı: hızlı gezegen kontrolü, raporlar, inşaat kuyruğu ve filo takibi.
- Tablet: iki deneyimin dengeli birleşimi.
- Tek hesap ve senkronize imparatorluk durumu.
- Responsive web; PWA kurulumu isteğe bağlı.
- Native iOS/Android uygulamaları MVP kapsamı dışındadır; ürün-pazar uyumu doğrulanınca değerlendirilebilir.

---

# 23. Güvenlik, moderasyon ve topluluk

- Hesap güvenliği ve çok faktörlü doğrulama desteği.
- Hesap kurtarma prosedürleri.
- Oyuncu engelleme ve raporlama.
- İttifak ve genel sohbet moderasyonu.
- Taciz, tehdit, spam ve dolandırıcılık önlemleri.
- Pazar dolandırıcılığı ve hesap satışı risklerinin yönetimi.
- Oyuncu verilerinin minimizasyonu ve gizlilik ayarları.
- Çocukların ve genç oyuncuların korunmasına uygun yaş ve iletişim politikaları.
- Şeffaf yaptırım ve itiraz süreci.

---

# 24. İçerik üretim sistemi ve araçlar

Canlı galaksi sürekli yeni içerik ister. Bu yüzden geliştiricilerin özel içerik araçları olmalıdır.

## 24.1 İçerik editörü

- Görev zinciri oluşturma.
- Keşif olayları tanımlama.
- NPC davranış parametreleri.
- Galaktik etkinlik koşulları.
- Ödül tabloları ve olasılık incelemesi.
- Dil ve yerelleştirme yönetimi.
- Görsel ve ses varlıklarını bağlama.
- Sürümleme, test ve geri alma.

## 24.2 İçerik kalite kontrolü

- Ödül ekonomisi simülasyonu.
- Keşif zinciri için erişilebilirlik testi.
- Çıkmaz görev ve kilitlenme kontrolü.
- Çeviri ve metin uzunluğu kontrolü.
- Mobil ekran uyumluluğu.
- Etkinlik öncesi staging testi.

---

# 25. Ses ve müzik yönü

- Ana müzik: geniş, atmosferik, sinematik ambient bilimkurgu.
- Gezegen yönetimi: düşük yoğunluklu endüstriyel ve elektronik katmanlar.
- Keşif: merak, yalnızlık ve bilinmeyen hissi.
- Savaş: güçlü ama uzun süre dinlenebilir, yorucu olmayan müzik.
- Galaktik olaylar: özgün tematik motifler.
- Arayüz sesleri: kısa, temiz ve abartısız.

Sesler bilgi vermeli; her kaynak artışında veya her küçük işlemde dikkat dağıtan efekt çalınmamalıdır. Müzik ve ses seviyesi ayrı ayrı ayarlanabilmelidir.

---

# 26. MVP kapsamı

İlk sürümün amacı bütün galaksiyi üretmek değil; bina, kaynak, araştırma, filo ve keşif döngüsünün gerçekten eğlenceli olduğunu kanıtlamaktır.

## 26.1 MVP'de mutlaka bulunması gerekenler

| Sistem | Öncelik | MVP kapsamı |
|---|---|---|
| Hesap ve kimlik | P0 | Güvenli kayıt, giriş, hesap kurtarma |
| Gezegen yönetimi | P0 | Bir başlangıç gezegeni, temel koloniler |
| Kaynak ekonomisi | P0 | Metal, kristal, izotop ve enerji dengesi |
| Bina sistemi | P0 | Temel bina grubu, seviye, süre, kuyruk |
| Araştırma | P0 | İlk teknoloji ağacı ve ön koşullar |
| Gemi üretimi | P0 | Temel savaş, taşıma ve keşif gemileri |
| Filo hareketi | P0 | Görev gönderme, süre ve dönüş |
| Savaş | P0 | Sunucu taraflı temel savaş simülasyonu |
| Keşif | P0 | Keşif görevleri ve farklı sonuç türleri |
| Keşif zinciri | P0 | En az 2–3 küçük zincir |
| Galaksi haritası | P0 | Sınırlı ama keşfedilebilir bölge |
| Rapor merkezi | P0 | İnşaat, keşif, savaş ve filo raporları |
| Çevrimdışı ilerleme | P0 | Sunucu zamanı ve güvenilir görev sistemi |
| Temel ittifak | P1 | Üyelik, sohbet/duyuru, ortak hedef |
| Oyuncu pazarı | P1 | Basit kaynak alım-satımı |
| NPC medeniyetleri | P1 | Birkaç basit davranış profili |
| Gelişmiş diplomasi | P2 | Paktlar, bölgesel anlaşmalar |
| Mega yapılar | P2 | İttifak ortak projeleri |
| Galactic Chronicle | P1 | Önemli olay arşivi |
| AI danışman | P2 | İlk sürümden sonra öneri katmanı |
| Geniş galaktik krizler | P2 | Canlı içerik kapasitesi oluşunca |

## 26.2 MVP dışı bırakılabilecekler

- Çok sayıda oynanabilir uzaylı ırkı.
- Tam kapsamlı gerçek zamanlı taktik savaş.
- Yüzlerce gemi gövdesi.
- Çok büyük galaktik harita.
- Karmaşık nüfus siyaseti.
- Tam simüle edilen bütün NPC ekonomileri.
- Çok katmanlı oyuncu yönetim konseyleri.

Bunlar temel döngü doğrulandıktan sonra eklenmelidir.

---

# 27. Üretim yol haritası

Aşağıdaki sıra takvim taahhüdü değil, bağımlılıklara göre önerilen geliştirme sırasıdır.

## Aşama 1 — Pre-production ve prototip

- Oyun ekonomisi taslağı.
- Ana kullanıcı akışları.
- Görsel stil rehberi.
- Bina, kaynak ve zamanlayıcı prototipi.
- Basit filo ve keşif prototipi.
- İlk oynanış testi.

**Çıkış kriteri:** Oyuncu bina kurma, araştırma ve keşif döngüsünü anlayıp yeniden oynamak istiyor.

## Aşama 2 — Core Game

- Hesap ve gezegen sistemi.
- Kaynak üretimi.
- İnşaat ve araştırma.
- Gemi üretimi ve filo hareketi.
- Rapor merkezi.
- Çevrimdışı ilerleme.

**Çıkış kriteri:** Görevler ve zamanlayıcılar güvenilir; ekonomi temel aralıkta dengeli.

## Aşama 3 — Exploration & Combat

- Keşif türleri.
- Keşif zincirleri.
- Savaş simülasyonu.
- Enkaz ve onarım.
- Filo doktrinleri.

**Çıkış kriteri:** Keşif sonuçları anlamlı çeşitlilik sunuyor; savaş sonuçları anlaşılır ve denetlenebilir.

## Aşama 4 — Multiplayer

- Galaksi haritası.
- Ticaret.
- İttifaklar.
- Temel diplomasi.
- PvP korumaları.

**Çıkış kriteri:** Oyuncular arası ekonomi ve rekabet istismar edilebilir açıklar bırakmıyor.

## Aşama 5 — Living Galaxy

- NPC medeniyetleri.
- Bölgesel simülasyon.
- Galaktik olaylar.
- Chronicle.
- İttifak mega projeleri.

**Çıkış kriteri:** Oyuncu ve NPC eylemleri kalıcı, izlenebilir dünya sonuçları oluşturuyor.

## Aşama 6 — Cross-platform ve live operations

- Masaüstü ve mobil tarayıcı deneyimi.
- Bildirim ve rapor altyapısı.
- İçerik yönetim araçları.
- Analitik ve dengeleme araçları.
- Canlı etkinlik operasyonu.

**Çıkış kriteri:** Platformlar arası veri tutarlılığı ve canlı operasyon araçları güvenilir.

## Aşama 7 — Kapalı test, açık test ve yayın

- Yük ve stres testleri.
- Güvenlik denetimi.
- Ekonomi simülasyonu.
- Hile ve bot testleri.
- Kullanılabilirlik testi.
- Erişilebilirlik ve yerelleştirme.
- Yedekleme ve geri yükleme tatbikatı.
- Mağaza ve yayın hazırlığı.

---

# 28. Başarı metrikleri ve test planı

Sadece DAU veya oyun süresi başarı ölçütü olmamalıdır. Oyuncunun gerçekten değer aldığı ölçülmelidir.

## 28.1 Ürün metrikleri

- İlk oturumda temel mekaniği anlama oranı.
- İlk bina ve ilk araştırmaya ulaşma süresi.
- İlk keşif görevini tamamlama oranı.
- Keşif raporlarını okuma ve zincire devam etme oranı.
- D1 / D7 / D30 geri dönüş oranları.
- Oyuncu memnuniyeti ve tavsiye etme eğilimi.
- İttifaklara katılım ve solo oyuncu memnuniyeti.
- Bildirim kapatma ve sessiz saat kullanımı.
- Oyuncu kayıp ve saldırı sonrası geri dönüş oranı.
- Uzun vadeli hedeflerin anlaşılabilirliği.

## 28.2 Oyun dengesi metrikleri

- Kaynak üretim/tüketim oranları.
- Bina ve araştırma ilerleme dağılımı.
- Gemi sınıflarının kullanım oranı.
- Savaş kazanma oranları ve filo kompozisyonları.
- Keşif sonuç türlerinin dağılımı.
- Nadir keşiflerin oyuncu ve sunucu bazında dağılımı.
- Pazar fiyatı ve işlem yoğunluğu.
- İttifak güç yoğunlaşması.
- Yeni oyuncu ile eski oyuncu arasındaki güç farkı.

## 28.3 Teknik metrikler

- API gecikmesi ve hata oranı.
- Görev kuyruğu gecikmesi.
- Filo varış ve inşaat bitiş doğruluğu.
- Çift işlem ve kaynak çoğaltma vakaları.
- Sunucu kapasitesi ve maliyet.
- Çökme ve veri kaybı oranı.
- Yedekten geri dönüş süresi.
- Hile tespit doğruluğu ve yanlış pozitif oranı.

## 28.4 Oyuncu testleri

Her ana sistem için farklı oyuncu profilleri test edilmelidir:

- İlk kez strateji oyunu oynayanlar.
- OGame benzeri oyun deneyimi olanlar.
- Ekonomi/üretim odaklı oyuncular.
- Keşif ve hikâye odaklı oyuncular.
- Rekabetçi ve ittifak odaklı oyuncular.
- Yalnızca mobil oynayanlar.

Testlerde yalnızca “beğendin mi?” sorusu sorulmamalıdır. Oyuncunun neyi anladığı, nerede kararsız kaldığı ve hangi kararı neden verdiği gözlemlenmelidir.

---

# 29. Büyük riskler ve önlemler

| Risk | Etkisi | Önlem |
|---|---|---|
| Kapsamın aşırı büyümesi | Üretim uzar, kalite düşer | Önce core loop, sonra genişleme |
| Kaynak enflasyonu | Ekonomi anlamsızlaşır | Simülasyon, kaynak sink'leri, pazar takibi |
| Eski oyuncuların aşırı güçlenmesi | Yeni oyuncular ayrılır | Bölgesel hedefler, koruma ve uzmanlaşma |
| İttifak tekelleşmesi | Galaksi çeşitliliği azalır | Lojistik maliyet, çok merkezli kaynaklar, diplomasi |
| Keşfin tekrara düşmesi | Merak kaybolur | Zincirli içerik, olay çeşitliliği, arkeoloji |
| Bekleyişin angaryaya dönüşmesi | Oyuncu sıkılır | Anlamlı görevler, kuyruk ve güvenli otomasyon |
| P2W algısı | Güven kaybı | Kozmetik gelir modeli, şeffaf ekonomi |
| Hile ve bot | Rekabet bozulur | Server-authoritative mimari, izleme ve yaptırım |
| Mobil arayüzün karmaşıklığı | Mobil oyuncu kaybı | Göreve göre sadeleştirme ve kullanım testleri |
| Canlı içerik maliyeti | Uzun vadeli sürdürülebilirlik düşer | İçerik editörü ve modüler görev sistemi |
| AI maliyeti ve tutarsızlığı | Operasyonel risk | AI'ı kritik oyun hesaplarından ayırma |
| Çevrimdışı saldırı baskısı | Sağlıksız oyun davranışı | Savunma protokolü ve kayıp sınırları |

---

# 30. Örnek oyuncu oturumu

Oyuncu Galactic Command Center'a girer. Ana gezegeninde Orbital Shipyard yükseltmesinin %67'ye geldiğini görür. Bir araştırma tamamlanmıştır. Keşif filosu bilinmeyen bir sinyal tespit etmiş, askerî filo da görevden dönmek üzeredir.

Oyuncu:

1. İnşaat raporunu açar ve sonraki projeyi kuyruğa alır.
2. Araştırmanın açtığı yeni keşif modülünü inceler.
3. Keşif raporundaki sinyali analiz eder ve görev zincirini başlatır.
4. Dönen filonun hasarlı gemilerini onarıma gönderir.
5. İttifakının ortak araştırmasına veri katkısı yapar.
6. Pazar üzerinden eksik izotopu satın alır.
7. Bir sonraki oturumda tamamlanacak hedefleri belirler ve çıkar.

Oyuncu birkaç dakika içinde anlamlı kararlar almıştır. Çıkması, imparatorluğunun duracağı veya cezalandırılacağı anlamına gelmez.

---

# 31. Örnek oyun içi içerik paketleri

## 31.1 Örnek keşif zinciri: The Silent Civilization

**Tema:** Kaybolmuş bir medeniyetin izleri.  
**Aşamalar:** Sinyal → istasyon → veri parçaları → kayıp sistem → final keşfi.  
**Ödül türleri:** Tarihî arşiv, araştırma verisi, modül planı, yeni ilişki veya galaktik olay.  
**Tasarım hedefi:** Tek bir rastgele ödül yerine uzun vadeli merak ve keşif hissi.

## 31.2 Örnek galaktik olay: The Silence

**Başlangıç:** Bir sektörde otomatik istasyonlar sessizleşir.  
**Katılımcılar:** Solo keşifçiler, bilim ittifakları, askerî gruplar, ticaret aktörleri.  
**Olası sonuçlar:** İstasyonların kurtarılması, bölgenin karantinaya alınması, yeni tehdidin ortaya çıkması veya eski teknolojinin açığa çıkması.  
**Kalıcı iz:** Sonuç Galactic Chronicle'a eklenir.

## 31.3 Örnek mega yapı: Stellar Harvest Array

Bir ittifak, yıldız enerjisini toplayan büyük bir yörünge yapısı inşa eder. Proje kaynak, veri, gemi lojistiği ve savunma katkısı gerektirir. Tamamlandığında bölgeye enerji ve bilimsel fayda sağlar; aynı zamanda stratejik açıdan görünür ve korunması gereken bir hedef hâline gelir.

---

# 32. İlk üretim öncelikleri — neyi önce kusursuzlaştırmalıyız?

Öncelik sırası:

1. **Kaynak → bina → araştırma döngüsü.** Oyuncu üretim ve büyümeyi anlamalı, tamamlanma anı tatmin vermeli.
2. **Filo oluşturma ve görev gönderme.** Oyuncu gemi seçiminin neden önemli olduğunu anlamalı.
3. **Keşif sistemi.** Farklı sonuçlar, keşif zincirleri ve anlamlı raporlar oyunun imza özelliği olmalı.
4. **Savaş simülasyonu.** Kurallar adil, anlaşılır ve tekrarlanabilir olmalı.
5. **Çevrimdışı ilerleme ve koruma.** Oyuncu gerçek hayatını oyuna göre düzenlemek zorunda kalmamalı.
6. **Oyuncular arası ekonomi ve ittifak.** Sosyal dünya core loop doğrulandıktan sonra büyütülmeli.
7. **Yaşayan galaksi.** NPC, olaylar ve Chronicle ile oyuncu eylemleri kalıcı dünya tarihine dönüşmeli.

---

# 33. Nihai ürün tanımı

ORVANTA; MS 3000'de geçen, koyu ve sinematik galaksi estetiğine sahip, kalıcı bir uzay medeniyeti strateji MMO'sudur. Oyuncu kendi gezegenlerini inşa eder, kaynak ve teknoloji geliştirir, modüler uzay filoları kurar, bilinmeyene keşif görevleri yollar, savaşır, ticaret yapar, diplomasi yürütür ve ittifaklarla galaktik mega projelere katılır.

Oyunun en güçlü üç deneyimi:

1. **İnşa:** Gezegenin ve medeniyetin gözle görülür biçimde büyümesi.
2. **Keşif:** Bilinmeyene gönderilen filoların yeni sinyaller, eserler, uygarlıklar ve hikâyeler getirmesi.
3. **Yaşayan galaksi:** Oyuncu ve NPC kararlarının ortak evrenin ekonomisini, siyasetini ve tarihini değiştirmesi.

Bunları savaş, ticaret, diplomasi, teknoloji ve sosyal aidiyet tamamlar.

**ORVANTA'nın hedefi oyuncunun zamanını ele geçirmek değil; oyuncunun dönmekten keyif aldığı, kendi izini bıraktığı ve uzun yıllar sonra bile yeni şeyler bulabildiği bir galaksi yaratmaktır.**

---

# Ek A — İlk sürüm için örnek içerik sayısı hedefleri

Aşağıdaki sayılar MVP veya ilk büyük içerik hedefi için öneridir; üretim kapasitesine göre değişebilir.

| İçerik | MVP hedefi | Genişleme hedefi |
|---|---:|---:|
| Gezegen tipi | 4–5 | 8+ |
| Temel bina | 10–12 | 25+ |
| Gemi gövdesi | 6–8 | 20+ |
| Teknoloji düğümü | 20–30 | 80+ |
| Keşif olay şablonu | 20–30 | 100+ |
| Keşif zinciri | 2–3 | 15+ |
| NPC profil tipi | 2–3 | 10+ |
| Galaktik olay | 1 | Düzenli içerik |
| İttifak projesi | 1–2 | 10+ |

# Ek B — Terimler sözlüğü

| Terim | Açıklama |
|---|---|
| Empire | Oyuncunun yönettiği medeniyet ve koloniler bütünü |
| Colony | Gezegen veya uydu üzerindeki yerleşim |
| Sector | Birden fazla yıldız sistemini kapsayan bölge |
| Expedition | Keşif filosunun görevi |
| Discovery Chain | Birbirine bağlı keşif ve hikâye görevleri |
| Fleet Doctrine | Filonun görev ve savaş öncelikleri |
| Mega-Structure | Büyük ölçekli, çoğunlukla ortak inşa edilen yapı |
| Galactic Chronicle | Galaksideki önemli olayların tarih arşivi |
| Galactic Exchange | Oyuncu pazarı |
| Living Galaxy | Oyuncu ve NPC eylemleriyle değişen kalıcı evren |
| Server-authoritative | Oyun sonuçlarının sunucu tarafından belirlenmesi |
| Event-driven | Zaman ve oyun olaylarının güvenilir event sistemiyle yürütülmesi |

---


---

# 34. Ürün kararları ve kapsam kilidi — ORVANTA 2.0

Bu bölüm, önceki taslaklarda farklı yorumlanabilecek kararları tek bir ürün yönünde sabitler.

## 34.1 Marka ve adlandırma

- Ürünün çalışma adı **ORVANTA**'dır.
- ORVANTA adı yaratıcı çalışma adıdır; marka tescili, ticari kullanım, mağaza adı ve alan adı uygunluğu henüz doğrulanmamıştır.
- “3000” evrenin geçtiği yılı ifade eder; ana marka adına eklenmesi zorunlu değildir.
- Nihai marka kararı öncesinde marka/alan adı ve benzer oyun isimleri kontrol edilmelidir.

## 34.2 Platform kararı: browser-first

ORVANTA, OGame benzeri tarayıcı tabanlı bir strateji oyunu olarak tasarlanır.

- İlk sürüm modern masaüstü ve mobil tarayıcıda çalışır.
- Responsive web arayüzü ve isteğe bağlı PWA desteği yeterlidir.
- İlk sürümde Unity, Unreal, WebGL tabanlı 3D sahneler veya native mobil uygulamalar gerekli değildir.
- Galaksi haritası SVG veya Canvas ile çizilir. Gezegen, bina ve gemiler için optimize edilmiş 2D ikonlar ve statik illüstrasyonlar kullanılır.
- Görsel hareketler hafif CSS/SVG animasyonlarıyla sağlanır.
- Ana performans yatırımı render efektlerine değil veri sorgularına, sunucu simülasyonuna, ekran açılış hızına ve güvenilir zamanlanmış görevlere ayrılır.
- Native uygulama ancak web ürününün oyuncu ihtiyacı ve ürün-pazar uyumu doğrulandıktan sonra değerlendirilir.

## 34.3 Ana sanat yönü

Onaylanan yön: ilk galaksi konseptindeki koyu ve derin uzay atmosferi.

- Ana zemin: deep navy / midnight blue.
- Ana vurgu: cyan / turquoise.
- İkincil vurgu: electric blue.
- Nadir keşif ve tarihî eser: ölçülü muted gold.
- Tehlike: kontrollü kırmızı.
- Yeşil, pastel veya parlak gündüz estetiği ana tema değildir.
- Ekranlar sade, okunaklı, bilgi yoğunluğu kontrollü ve premium bir browser strategy arayüzüne sahip olmalıdır.

## 34.4 Başlangıç gezegeni kararı

Oyuncu başlangıçta altı sınıftan birini seçer: Volcanic, Oceanic, Glacial, Arid, Terran veya Exotic. Seçim yalnızca kozmetik değildir; doğal kaynak profili, gezegen özellikleri ve küçük uzmanlık bonusları sağlar. Ancak hiçbir sınıf diğerinden mutlak biçimde güçlü değildir.

Oyuncu daha sonra farklı özel gezegen tiplerini keşfedebilir. Başlangıç gezegeni seçimi, oyuncuyu tek bir oyun tarzına hapsetmez.

---

# 35. Keşif motoru 4.0 — Expedition & Discovery Engine

## 35.1 Ürün rolü

Keşif, ORVANTA'nın imza sistemlerinden biridir. Bu sistemin amacı yalnızca rastgele kaynak ödülü dağıtmak değildir. Keşif; gezegen ekonomisini, araştırmayı, NPC ilişkilerini, galaktik haritayı, hikâyeyi ve oyuncu tarihini birbirine bağlar.

Keşif motorunun temel vaadi:

**Her seferde mutlaka nadir ödül çıkmaz; fakat her sefer oyuncuya bir bilgi, karar, ilerleme veya yeni hedef sunmalıdır.**

Bu nedenle “boş dönüş” tamamen anlamsız bir sonuç olmamalıdır. Oyuncu hiçbir maddi ödül bulamasa bile rota verisi, sensör kalibrasyonu, araştırma verisi, görev bilgisi veya gelecekteki keşif ihtimalini geliştiren bir ipucu edinebilir.

## 35.2 Keşif görevinin beş aşaması

1. **Scanning:** Filo hedef bölgeyi tarar; yıldız, gezegen, sinyal ve anomali verisi toplar.
2. **Discovery:** Bir bulgu tespit edilir; sınıfı ve ilk risk göstergeleri belirlenir.
3. **Investigation:** Oyuncunun önceden belirlediği protokol veya sonradan seçtiği karar doğrultusunda inceleme yapılır.
4. **Consequence:** Sonuç; kaynak, veri, eser, hasar, ilişki, yeni koordinat veya hikâye zinciri olarak işlenir.
5. **Chronicle:** Önemli bulgular kişisel arşive ve uygunsa galaktik tarihe kaydedilir.

Oyuncunun her aşamada çevrimiçi olması gerekmez. Görev öncesinde otomatik protokol belirlenebilir.

## 35.3 Keşif görev tipleri

| Görev tipi | Ana hedef | Tipik sonuç |
|---|---|---|
| Resource Survey | Kaynak alanı bulmak | Kaynak koordinatı, rezerv tahmini |
| Deep Space Exploration | Bilinmeyen bölgeyi incelemek | Yeni sistem, sinyal veya olay |
| Ancient Ruins | Antik yapı araştırmak | Eser, veri, hikâye zinciri |
| Derelict Recovery | Terk edilmiş gemi/istasyon | Parça, kayıt veya kurtarılabilir modül |
| Anomaly Research | Kozmik anomalileri incelemek | Araştırma verisi, özel teknoloji ipucu |
| First Contact | Bilinmeyen uygarlıkla temas | Diplomasi, tehdit veya kültürel bilgi |
| Rescue Operation | Yardım çağrısına yanıt vermek | İtibar, NPC ilişkisi, kaynak veya yeni görev |
| Salvage Mission | Enkaz ve terk edilmiş alanı toplamak | Hurda, materyal, teknoloji parçası |
| Frontier Survey | Kolonileşmeye uygun alan bulmak | Gezegen profili ve kolonileşme verisi |
| Hostile Zone Investigation | Tehlikeli bölgeyi anlamak | İstihbarat, risk haritası, taktik bilgi |
| Historical Echoes | İnsanlığın eski mirasını bulmak | Arşiv, kültür kaydı, tarihî eser |
| Escort / Scientific Convoy | Bilim veya ticaret seferini korumak | Sözleşme ödülü, ilişki, itibar |

## 35.4 Keşif hazırlığı

Görev hazırlığında oyuncu aşağıdaki seçimleri yapar:

- Hedef yıldız sistemi veya hedef koordinat.
- Görev tipi.
- Filo ve gemi sınıfları.
- Sensör, kargo, araştırma ve savunma modülleri.
- Yakıt ve ikmal bütçesi.
- Bilim ekibi / uzmanlık desteği (ilerleyen sürüm).
- Risk politikası.
- Otomatik görev protokolü.

Hazırlık ekranı görev başlamadan önce tahmini süreyi, yakıt maliyetini, bilinen riskleri, kargo kapasitesini ve olası bulgu sınıflarını gösterir. Bilinmeyen her şey açıklanmak zorunda değildir; ancak bilinen risk gizlenmemelidir.

## 35.5 Risk politikaları

| Politika | Davranış | Beklenen profil |
|---|---|---|
| Conservative | Bilinmeyen tehlikeden kaçınır, erken dönüş tercih eder | Daha düşük risk, daha sınırlı erişim |
| Balanced | Bilinen fırsatları değerlendirir, aşırı riskten kaçınır | Dengeli ödül ve risk |
| Ambitious | Belirli yüksek riskli incelemelere devam eder | Daha yüksek potansiyel, daha yüksek hasar/gecikme olasılığı |

Risk politikaları “daha çok ödül almak için gerçek para harca” mekanizması olmamalıdır. Oyuncu risk kararını görev öncesinde ve mümkün olan yerlerde olay raporunda değiştirebilir.

## 35.6 Görev süresi tasarım hedefleri

| Görev ölçeği | İlk prototip süre aralığı | Kullanım |
|---|---|---|
| Local Scan | 2–10 dakika | Yakın sistem ve kaynak taraması |
| Standard Expedition | 15–60 dakika | İlk keşif ve basit olaylar |
| Regional Expedition | 1–4 saat | Uzak sistem ve birden fazla olay |
| Deep Space Mission | 4–12 saat | Uzun keşif ve nadir bulgular |
| Story Chain | Birkaç ayrı görev; toplamda günlere yayılabilir | Hikâye ve antik uygarlık zincirleri |

Bu süreler kesin denge değildir. Görevler çevrimdışı ilerler. Hikâye zincirleri oyuncunun belirli bir saatte giriş yapmasını gerektirmez; kararlar sıraya alınabilir veya güvenli varsayılan protokolle çözülebilir.

## 35.7 Keşif sonucunu hesaplama modeli

Keşif sonucu yalnızca rastgele bir yüzdeye bağlı olmamalıdır. Önerilen skor bileşenleri:

- Sensor Rating: bulguyu tespit etme kabiliyeti.
- Navigation Rating: rota ve seyahat güvenliği.
- Science Rating: bulguyu doğru analiz etme.
- Mission Fit: gemi/modül ile görev uyumu.
- Route Knowledge: daha önce toplanmış harita bilgisi.
- Threat Rating: bölgenin tehlikesi.
- Protocol Quality: oyuncunun görev öncesi belirlediği davranış.

Basitleştirilmiş prototip modeli:

`DiscoveryScore = Sensor + Science + RouteKnowledge + MissionFit - EnvironmentalPenalty`

Bu değer, hangi olay havuzunun erişilebilir olduğunu ve bulgunun ne kadar iyi analiz edildiğini etkiler. Bir oyuncu yalnızca yüksek teknolojiyle bütün gizemleri otomatik çözmemeli; bazı zincirlerde farklı kanıtlar, koordinatlar veya diplomatik erişim gerekir.

Rastgelelik kullanıldığında sonuç sunucu tarafında üretilir ve görev kaydına seed / simulation version yazılır. Böylece hata incelemesi ve sonuç tekrar üretimi mümkündür.

## 35.8 Olay kütüphanesi mimarisi

500–1.000 “tamamen elle yazılmış bağımsız hikâye” yerine, tekrar kullanılabilen olay şablonları, içerik parçaları ve koşullarla zengin bir havuz kurulmalıdır.

Her olay kaydı aşağıdaki alanları taşımalıdır:

| Alan | Açıklama |
|---|---|
| Event ID | Benzersiz ve değişmez kayıt kimliği |
| Event Type | Anomali, enkaz, sinyal, NPC teması vb. |
| Rarity Band | Common, Uncommon, Rare, Very Rare, Unique |
| Biome / Region Tags | Gezegen, sektör ve ortam koşulları |
| Required Tech | Olayın açılması için gereken teknoloji |
| Required Evidence | Gerekli ipucu veya önceki keşif |
| Mission Compatibility | Uygun görev sınıfları |
| Risk Profile | Hasar, gecikme veya ilişki riski |
| Choice Set | Oyuncu kararları ve seçenekler |
| Outcome Set | Sonuçlar ve koşulları |
| Reward Tags | Kaynak, veri, eser, itibar, koordinat |
| Chain ID | Bağlı olduğu hikâye zinciri |
| Cooldown / Repeat Rule | Tekrar sıklığı ve tekrar davranışı |
| Chronicle Rule | Kişisel veya galaktik kayda geçme koşulu |
| Localization Key | Çok dilli metin anahtarı |
| Version | İçerik sürüm takibi |

### Olay havuzu büyütme yöntemi

Bir olay şablonu farklı yıldız sistemleri, gezegen koşulları, NPC grupları, bulgu türleri ve kararlarla varyasyon üretebilir. Ancak metinler ve sonuçlar tutarlı kalmalıdır. Sadece isim ve ödül değiştirerek yapay çeşitlilik üretilmemelidir.

İçerik hedefleri:

| Sürüm | Olay şablonu hedefi | Hikâye zinciri hedefi |
|---|---:|---:|
| İlk prototip | 25–40 | 2–3 kısa zincir |
| Kapalı beta | 100–150 | 8–12 zincir |
| İlk genel yayın | 250–350 | 20–30 zincir |
| Uzun vadeli içerik | 500+ | Düzenli yeni zincirler |

Bu hedefler üretim kapasitesi ve oyuncu tekrar verileriyle güncellenmelidir. 1.000 kayıt sayısına ulaşmak kendi başına kalite göstergesi değildir.

## 35.9 Örnek olay kütüphanesi — ilk 30 tohum

Aşağıdaki olaylar ilk içerik paketinin yaratıcı tohumlarıdır; her biri oyun içinde birden fazla koşullu sonuçla uygulanabilir.

| # | Olay | İlk ipucu | Oyuncu kararı |
|---:|---|---|---|
| 1 | Silent Beacon | Tekrarlayan dar bant sinyali | Kaynağı izlemek veya koordinatı arşivlemek |
| 2 | Drift Colony | Kontrolden çıkmış yerleşim modülü | Kurtarma veya karantina |
| 3 | Glass Asteroid | Olağandışı kristal yüzey | Örnek toplamak veya tam tarama |
| 4 | Cold Reactor | Terk edilmiş izotop tesisi | Güç vermek veya güvenli söküm |
| 5 | Broken Navlog | Bozulmuş navigasyon kaydı | Veri onarmak veya rota satmak/paylaşmak |
| 6 | Empty Convoy | Sahipsiz kargo gemileri | Kurtarmak veya sinyal kaynağını aramak |
| 7 | Blue Echo | Sensörlerde tekrar eden enerji dalgası | Spektral analiz veya yakın geçiş |
| 8 | Forgotten Archive | Eski Dünya veri kasası | Arşivi açmak veya korumalı taşımak |
| 9 | The Last Garden | Kapalı biyosfer | Numune almak veya ekosistemi korumak |
| 10 | Silent Shipyard | İşlevsiz otomatik tersane | Yeniden başlatmak veya parçalamak |
| 11 | Unmapped Moon | Haritada olmayan uydu | Yörünge taraması veya iniş |
| 12 | Migrating Signal | Yer değiştiren sinyal | Takip etmek veya kayıt bırakmak |
| 13 | Salvage Claim | İki NPC grubunun hak iddiası | Arabuluculuk veya taraf seçmek |
| 14 | Red Dust Vault | Mars kökenli tarihî depo | Veriyi kurtarmak veya kamuya açmak |
| 15 | The Listening Field | Sinyale tepki veren alan | Pasif izleme veya aktif yayın |
| 16 | Ancient Relay | Antik haberleşme düğümü | Çözümlemek veya kapatmak |
| 17 | Lost Surveyors | Kayıp araştırma ekibi | Kurtarma veya bölgeyi işaretlemek |
| 18 | False Horizon | Sensör yanılsaması | Sensörü kalibre etmek veya riski almak |
| 19 | The Glass Sea | Kristalimsi okyanus | Biyolojik tarama veya mineral analiz |
| 20 | Wandering Habitat | Hareketli yaşam istasyonu | Temas kurmak veya refakat etmek |
| 21 | Quarantine Moon | Karantina sinyali | Karantinaya uymak veya uzaktan analiz |
| 22 | The Quiet Fleet | Enerjisi kesilmiş gemi filosu | Yardım etmek veya kayıtları incelemek |
| 23 | Broken Gate | Çalışmayan geçit halkası | Onarmak veya haritalamak |
| 24 | Memory Fragment | Parçalı antik kayıt | Veri parçalarını birleştirmek |
| 25 | Dust Choir | Birden fazla kaynaktan gelen sinyal | Kaynakları eşleştirmek |
| 26 | Unclaimed Beacon | Sahipsiz acil durum işaretçisi | Yardım göndermek veya kökeni aramak |
| 27 | Living Alloy | Kendi yapısını değiştiren materyal | İzole etmek veya kontrollü test |
| 28 | The Long Orbit | Olağandışı yörüngedeki yapı | Uzun tarama veya yakın yaklaşım |
| 29 | Border Witness | NPC sınır ihlaline tanık kayıt | Bilgiyi paylaşmak veya gizlemek |
| 30 | The First Map | Eski galaksi haritası | Kroniğe eklemek veya doğrulama aramak |

## 35.10 Örnek uzun keşif zinciri: THE SILENT CIVILIZATION

**Zincir türü:** Antik uygarlık / çok aşamalı keşif  
**Önerilen aşama:** Orta oyun  
**Ana tema:** Galaksiden kaybolan bir medeniyetin neden ortadan kalktığını araştırmak.

### Aşama 1 — The Repeating Signal

Uzak bir sistemden aynı aralıklarla gelen sinyal tespit edilir. Oyuncu sinyalin kaynağını belirlemek için tarama filosu gönderir.

### Aşama 2 — The Abandoned Relay

Terk edilmiş bir haberleşme istasyonu bulunur. İstasyondaki kayıtların bir bölümü okunabilir, geri kalanı şifrelenmiştir.

### Aşama 3 — Three Coordinates

Kayıt üç ayrı koordinat verir. Bunlardan biri terk edilmiş bir koloniye, biri bir enkaz alanına, diğeri ise bilinmeyen bir yıldız sistemine çıkar.

### Aşama 4 — The Empty Colony

Oyuncu koloniyi inceler. Yaşam belirtileri yoktur, fakat bütün sistemler aynı anda kapatılmıştır. Şiddetli bir savaş izi yoktur.

### Aşama 5 — The Memory Vault

Kurtarılan veri parçaları bir araya getirilir. Oyuncu araştırma laboratuvarında çözümleme başlatır. Bu aşama veri ve zaman gerektirir; çevrimiçi bekleme zorunlu değildir.

### Aşama 6 — The Second Voice

Yeni bir sinyal ortaya çıkar. Bunun ilk uygarlığa ait olmadığı anlaşılır. Oyuncu bir NPC grubuyla temas kurabilir veya sinyali gizli tutabilir.

### Aşama 7 — The Last Observatory

Tehlikeli bir sistemde son gözlemevi bulunur. Oyuncu güvenli tarama, kurtarma veya ileri araştırma seçeneklerinden birini seçer.

### Aşama 8 — The Chronicle

Zincirin finalinde oyuncu uygarlığın kayboluşuna dair güçlü bir açıklama ve yeni araştırma yolu elde eder. Nihai cevap tek bir basit ödüle indirgenmez; bulguların bir kısmı galaktik arşive eklenir ve ileride yeni bir zincire kapı açabilir.

**Önemli tasarım ilkesi:** Bu zincirin bütün oyuncular için aynı anda tüketilen tek seferlik içeriğe dönüşmesi gerekmez. İlk keşif yapan oyuncu Chronicle'da tanınır; diğer oyuncular da kendi araştırma yollarıyla hikâyeyi deneyimleyebilir.

## 35.11 Keşif arşivi ve koleksiyon

Her oyuncunun kişisel **Discovery Codex** bölümü bulunur:

- Keşfedilen yıldız sistemleri.
- Gezegen ve biyom kayıtları.
- Antik uygarlıklar.
- Bulunan eserler.
- Çözülen sinyaller.
- Karşılaşılan NPC grupları.
- Tamamlanan keşif zincirleri.
- Keşif raporları ve koordinatlar.

Koleksiyon ödülleri ağırlıklı olarak bilgi, kozmetik, unvan, arşiv kaydı ve alternatif görev açılımı sağlamalıdır. Rekabetçi güç, yalnızca nadir koleksiyona sahip olma üzerinden dağıtılmamalıdır.

## 35.12 İlk keşif ve galaktik tarih

Bazı keşifler sunucu çapında “ilk keşif” olarak kaydedilebilir.

- İlk bulan oyuncunun adı, koordinatı ve tarih/saat bilgisi Chronicle'a yazılır.
- Keşif verisi, oyunun hikâye tasarımına uygun olduğunda diğer oyuncular için de erişilebilir olur.
- İlk keşif bonusu sınırlı ve prestij odaklı olmalıdır: unvan, kozmetik işaret, arşiv kredisi veya küçük bir defalık araştırma verisi.
- İlk keşif avantajı kalıcı ve ezici bir savaş gücü yaratmamalıdır. Ücretli avantajlar keşif olasılığını değil; açıkça belirtilen üretim, hız ve sınırlı savaş parametrelerini etkiler.
- Aynı keşif zinciri tekrar oynandığında içerik bağlamı değişebilir; ancak oyuncunun daha önce gördüğü metni tekrar tekrar göstermemek için keşif hafızası tutulur.

## 35.13 Tekrar, çeşitlilik ve içerik yorgunluğu

Keşif motoru oyuncunun aynı olayı art arda görmesini önlemelidir.

- Aynı oyuncu için olay bazlı tekrar bekleme süresi uygulanır.
- Yakın geçmişte görülen olaylara düşük ağırlık verilir.
- Bir oyuncunun daha önce tamamladığı tekil olaylar, yeni varyant veya araştırma sonucu yoksa tekrar sunulmaz.
- Bölgesel olay çeşitliliği korunur.
- Aynı ödülün sürekli gelmesini önleyen kaynak ve eser dağıtım kuralları uygulanır.
- Tekrar görevlerde alternatif değerler sunulur: veri, ticari materyal, itibar veya araştırma puanı.

## 35.14 Keşif kaybı ve risk adaleti

- Rastgele bir olayın tek başına ana filonun tamamını yok etmesi kabul edilmez.
- Ağır riskli bölgeye girerken risk göstergesi ve bilinen tehditler açıklanır.
- Oyuncu geri çekilme ve otomatik güvenlik protokolü kurabilir.
- Kayıp yaşanırsa kurtarma, enkaz toplama veya alternatif araştırma yolu bulunur.
- Keşif sonucunda gerçek para harcayarak tekrar zar atma veya kaybı anında geri alma sistemi yapılmaz.
- Görev başarısızlığı bile bilgi veya harita ilerlemesi üretebilir.

## 35.15 Keşif raporu arayüzü

Her görev tamamlandığında tek bir rapor kartı ve ayrıntılı zaman çizelgesi gösterilir:

- Görev adı ve hedef koordinatı.
- Görev süresi ve harcanan yakıt.
- Filo durumu.
- Tespit edilen bulgular.
- Oyuncunun protokol kararları.
- Kazanılan kaynak/veri/eser.
- Hasar veya gecikme.
- Açılan görev zincirleri.
- Chronicle kaydı.

Rapor okunabilir olmalı; nadir bulgu olduğunda dikkat çekici ama ölçülü bir görsel vurgu kullanılmalıdır. Her sıradan kaynak dönüşü büyük bir kutlama ekranına dönüşmemelidir.

## 35.16 Teknik uygulama modeli

Keşif görevleri zamanlayıcı tabanlı, sunucu otoriter ve tekrar işlenmeye dayanıklı olmalıdır.

Önerilen veri kayıtları:

| Entity | Temel alanlar |
|---|---|
| Expedition | id, player_id, fleet_id, target_id, mission_type, start_at, due_at, status, protocol_id |
| ExpeditionEvent | id, expedition_id, event_template_id, occurred_at, seed, simulation_version, resolution_status |
| Discovery | id, player_id, discovery_type, target_id, discovered_at, evidence_id, chronicle_visibility |
| DiscoveryChain | id, chain_key, player_id, current_node, state, updated_at |
| DiscoveryEvidence | id, player_id, evidence_key, source_event_id, quality, acquired_at |
| ExpeditionReward | id, expedition_id, reward_type, amount_or_item, ledger_transaction_id |
| ChronicleEntry | id, entry_type, subject_id, actor_player_id, occurred_at, visibility_scope |

İşleme akışı:

1. Görev başlatılırken kaynak ve yakıt sunucuda rezerve edilir.
2. Görev durumu ve bitiş zamanı veritabanına kaydedilir.
3. Worker zamanı geldiğinde görevi işler.
4. Olaylar deterministik seed ve simülasyon sürümüyle çözülür.
5. Ödüller ledger üzerinden tek sefer uygulanır.
6. Görev sonucu ve Chronicle kaydı atomik veya güvenli bir işlem akışıyla yazılır.
7. İstemci yalnızca görev durumunu ve raporu görüntüler.

İstemci sayacı oyun gerçeği değildir. Sunucu zamanı esas alınır. Aynı event birden fazla kez işlenirse ödül tekrar verilmemelidir.

## 35.17 Keşif sistemi başarı metrikleri

- İlk keşif görevini başlatan yeni oyuncu oranı.
- İlk keşif görevini tamamlayan oyuncu oranı.
- Olay çeşitliliği ve tekrar oranı.
- Keşif zincirine başlayan ve bitiren oyuncu oranı.
- Oyuncuların keşif raporlarını açma ve arşivde gezinme oranı.
- Keşif görevlerinin ekonomi üzerindeki etkisi.
- Görev başına kayıp ve başarısızlık oranı.
- Farklı uzmanlıkta oyuncuların keşif sistemine katılımı.
- Keşif nedeniyle oluşan destek talebi ve anlaşılmayan sonuç oranı.

Başarı yalnızca keşif başına geçirilen süreyle ölçülmemelidir. Oyuncunun keşif sonuçlarını adil ve anlamlı bulup bulmadığı niteliksel araştırmayla da değerlendirilmelidir.

---

# 36. Gezegen üretimi ve başlangıç seçimi 2.0

## 36.1 Başlangıç seçimi akışı

Oyuncu ilk gezegenini seçerken üç adımdan geçer:

1. Altı başlangıç sınıfından birini seçer.
2. Sistem o sınıf içinde birbirinden biraz farklı üç gezegen profili sunar.
3. Oyuncu her adayın açıkça gösterilen özelliklerini karşılaştırarak birini seçer.

Seçim “iyi/kötü gezegen” şeklinde sunulmamalıdır. Her adayın avantajı ve dezavantajı açıkça gösterilir.

## 36.2 Altı başlangıç sınıfı

| Sınıf | Doğal uzmanlık | Prototip başlangıç bonusu |
|---|---|---:|
| Volcanic | Metal ve jeotermal enerji | Metal üretimi +%10 |
| Oceanic | Biyolojik veri ve yaşam bilimleri | Biyolojik veri +%10 |
| Glacial | İzotop ve soğuk zincir | İzotop üretimi +%10 |
| Arid | Kristal ve mineral rafinajı | Kristal üretimi +%10 |
| Terran | Nüfus ve dengeli altyapı | Nüfus gelişimi +%8 |
| Exotic | Kuantum ve özel materyal araştırması | Araştırma verimliliği +%10 |

Bonuslar yalnızca başlangıç gezegeninde geçerlidir. Aynı türden başka kolonilerde aynı başlangıç bonusu otomatik kopyalanmaz.

## 36.3 Gezegen özellik vektörü

Her gezegenin türünden bağımsız bir özellik vektörü bulunur:

- Size: yapı ve nüfus kapasitesi.
- Gravity: inşaat ve taşıma parametreleri.
- Atmosphere: yaşam altyapısı.
- Temperature: enerji dengesi.
- Mineral Density: metal/mineral potansiyeli.
- Crystal Density: kristal potansiyeli.
- Isotope Potential: izotop potansiyeli.
- Energy Potential: enerji üretim fırsatı.
- Biosphere: yaşam bilimi potansiyeli.
- Radiation: koruma gereksinimi.
- Anomaly Index: keşif araştırması fırsatı.
- Orbital Stability: yörünge altyapısı uygunluğu.

## 36.4 Açık ve gizli özellikler

Başlangıç seçiminde oyuncuya karar için gerekli temel değerler açıkça gösterilir. Gizli özellikler, oynanışta adaletsiz sürpriz oluşturmak için kullanılmaz; araştırmayla öğrenilebilecek ikincil keşiflerdir. Örneğin derin tarama, başlangıçta görünmeyen antik bir yapıyı veya ek kaynak rezervini açığa çıkarabilir.

## 36.5 Gezegen kapasitesi

Yüzey yapı yuvaları, yörünge yuvaları ve yeraltı/derin altyapı birbirinden ayrılmalıdır. Gezegenin sınırlı yüzey alanı bütün büyümeyi durdurmamalıdır. Orbital Ring, Underground Expansion, Artificial Platform ve Terraforming gibi araştırma/proje seçenekleri yeni kapasite açabilir.

## 36.6 Özel keşfedilebilir gezegenler

Özel gezegen sınıfları başlangıç seçiminden ayrı tutulur:

- Crystal World: olağanüstü kristal rezervi.
- Gaia World: zengin ve hassas biyosfer.
- Ancient World: antik uygarlık kalıntıları.
- Toxic World: tehlikeli atmosfer, özel materyaller.
- Rogue Planet: yıldızsız, zor ulaşılır gezegen.
- Industrial Moon: eski tersane veya üretim altyapısı.
- Oceanic Abyss: derin okyanus ve biyolojik keşif.
- Magnetic World: sıra dışı alanlar ve sensör zorlukları.

Bu özel dünyalar her zaman kolonileştirilebilir olmak zorunda değildir. Bazıları yalnızca araştırma veya geçici üs için uygundur.
---

# 37. İçerik üretim hattı ve kalite kontrol

Keşif ve hikâye içeriği üretmek, yalnızca metin yazmak değildir. Her olayın koşulu, sonucu, ödülü, risk düzeyi ve tekrar kuralı test edilmelidir.

## 37.1 İçerik üretim akışı

1. Narrative Designer olay fikrini ve hikâye amacını tanımlar.
2. Game Designer görev koşulları, seçimler, risk ve ödül kurallarını yazar.
3. Economy Designer kaynak etkisini değerlendirir.
4. Technical Designer olayın veri şemasını doğrular.
5. QA, olayın bütün dallarını ve tekrar durumlarını test eder.
6. Localization, metin anahtarlarını hazırlar.
7. İçerik sürümlemesiyle canlıya alınır.

## 37.2 İçerik kalite kontrol listesi

- Olayın açık bir amacı var mı?
- Oyuncu hangi bilgiyi bildiğini ve hangisini bilmediğini anlayabiliyor mu?
- Seçenekler gerçekten farklı sonuçlar üretiyor mu?
- Ödül ekonomiyi bozuyor mu?
- Olay yanlış teknoloji seviyesinde çıkabilir mi?
- Aynı oyuncuya çok sık gösteriliyor mu?
- Mobil ekranda metin ve kararlar okunabiliyor mu?
- Görev çevrimdışıyken güvenle çözülebiliyor mu?
- Tekrarlı işlem ödülü iki kere verebilir mi?
- İçerik daha önceki hikâyeyle çelişiyor mu?

---

# 38. Revize edilmiş üretim öncelikleri

1. Browser-first ürün iskeleti ve hesap sistemi.
2. Kaynak/ekonomi motoru ve sunucu taraflı zamanlayıcılar.
3. Gezegen seçimi, bina ve inşaat döngüsü.
4. Araştırma ve ilk teknoloji ağacı.
5. Filo ve temel seyahat.
6. Keşif motoru: 25–40 olay, 2–3 zincir ve rapor arayüzü.
7. Temel savaş simülasyonu.
8. Galaksi haritası, sistem keşfi ve kolonileşme.
9. İttifak ve oyuncu pazarı.
10. NPC medeniyetleri ve galaktik olaylar.
11. İçerik araçları, Chronicle ve uzun vadeli canlı operasyon.

Önemli karar: İlk prototipte bütün 40 bina, 50 teknoloji, 17 gemi ve 300 keşif olayı tamamlanmak zorunda değildir. Önce bir oyuncunun bir gezegeni yönetip, bir bina geliştirip, araştırma açıp, gemi gönderip anlamlı bir keşif sonucu alabileceği uçtan uca dikey dilim tamamlanmalıdır.

---

# 39. ORVANTA'nın güncellenmiş ürün tanımı

ORVANTA; MS 3000'de geçen, koyu ve sinematik galaksi estetiğine sahip, OGame'in anlaşılır kaynak, inşaat, araştırma, filo ve keşif döngüsünü modern bir yaşayan galaksi simülasyonuyla genişleten **tarayıcı tabanlı 2D strateji MMO'sudur**.

Oyuncu altı başlangıç gezegen sınıfından birini seçerek başlar. Binalar kurar, kaynak üretir, teknoloji araştırır, filolar tasarlar, keşif seferleri düzenler, koloniler kurar, oyuncularla ticaret yapar, ittifaklara katılır ve galaktik olayların parçası olur. Keşif sistemi antik uygarlıklar, kayıp filolar, bilinmeyen gezegenler, tarihî izler ve birbirine bağlı hikâye zincirleri sunar.

Ürünün teknik ve görsel hedefi pahalı 3D grafikler değil; hızlı açılan web arayüzü, okunaklı 2D galaksi haritası, sağlam sunucu simülasyonu, dengeli ekonomi, güvenilir zamanlayıcılar ve yıllarca genişleyebilen içerik sistemidir.

**ORVANTA'nın vaadi:** Bir gezegenle başla. Kendi medeniyetini kur. Bilinmeyeni keşfet. Galaksinin tarihine iz bırak.

---

> v2.0 ana içerik bölümü burada tamamlanır; üretime hazırlık ekleri v3.0 bölümlerinde devam eder.

---

# 40. Üretime hazırlık: ORVANTA GDD v3.0

Bu ek, v2.0 belgesindeki ürün vizyonunu daha uygulanabilir sistem tanımlarına dönüştürür. Amaç bütün içerik sayılarını ilk sürüme yüklemek değil; içerik ve yazılım ekiplerinin aynı veri modelini, formülleri, ön koşulları ve kabul kriterlerini kullanmasını sağlamaktır.

## 40.1 Sayısal değerlerin statüsü

Bu belgede üç tür değer kullanılır:

- **Kural:** Oyunun ürün davranışını belirleyen ve tasarım onayı olmadan değiştirilmemesi gereken ilke.
- **Başlangıç parametresi:** Prototipte kullanılacak, simülasyon ve testlerle ayarlanabilecek sayı.
- **İçerik hedefi:** Yayın öncesi veya canlı operasyon sırasında ulaşılması istenen içerik miktarı.

Aşağıdaki fiyatlar, istatistikler, süreler ve katsayılar başlangıç parametresidir. Bunlar doğrulanmış canlı oyun dengesi veya gelir tahmini değildir.

## 40.2 Ortak birim ve yuvarlama kuralları

- Sunucu saati UTC tutulur; arayüz oyuncunun yerel saat diliminde gösterir.
- Kaynaklar tam sayı olarak saklanır. Üretim kesirleri iç hesapta sabit hassasiyetle tutulur ve oyuncuya gösterilirken aşağı yuvarlanır.
- Savaş simülasyonu sabit nokta veya kontrollü kayan nokta kurallarıyla deterministik çalışır.
- Süreler saniye tabanında saklanır; arayüz gün/saat/dakika biçiminde gösterir.
- Kaynak sırası bütün ekranlarda `Metal / Crystal / Isotope / Quantum Data / Exotic Matter / Credits` olur.
- Bütün oranlar oyuncuya yüzde veya açık katsayı şeklinde açıklanır.
- Sunucu tarafındaki işlem, kaynakları ve nesneleri tek bir atomik işlemde günceller.

## 40.3 Kaynak rolü ve ekonomik katman

| Kaynak | Üretim kaynağı | Başlıca harcama | Kıtlık rolü |
|---|---|---|---|
| Metal | Maden, geri dönüşüm, ticaret | Binalar, gövdeler, istasyonlar | Genişleme sınırı |
| Crystal | Kristal üretimi, ticaret | Elektronik, modüller, araştırmalar | Teknolojik üretim sınırı |
| Isotope | İzotop tesisleri, bazı keşifler | Yakıt, enerji, ileri üretim | Operasyon ve lojistik sınırı |
| Quantum Data | Araştırma, tarama, veri arşivleri | Araştırma, AI, analiz | Bilgi ilerlemesi sınırı |
| Exotic Matter | Nadir anomaliler, ileri tesisler | İleri teknoloji ve mega projeler | Geç oyun uzmanlaşması |
| Ancient Relics | Antik keşif zincirleri | Benzersiz teknoloji ve Chronicle koleksiyonu | Hikâye kilidi; standart para birimi değildir |
| Credits | Sözleşme, pazar işlemleri, görevler | Pazar ücretleri, bazı hizmetler, lisanslar | Ekonomik değişim aracı |

**Ancient Relics** normal üretim binasıyla sınırsız üretilemez. Oyuncu bunları keşif, NPC ilişkileri, etkinlik veya sınırlı koleksiyon görevlerinden edinir. Bu kaynak gerçek para ile satılmamalıdır.

## 40.4 Üretim ve maliyet formüllerinin tekleştirilmesi

Bütün binalar aynı ana formül ailesini kullanır; her bina veri tabanındaki parametreleriyle farklılaşır.

`ProductionPerHour = BaseOutput × LevelCurve × PlanetModifier × TechModifier × ModuleModifier × EnergyEfficiency × WorkforceEfficiency`

`LevelCurve = Level × GrowthFactor^(Level - 1)`

Bu formülün prototipteki başlangıç değerleri:

- `GrowthFactor`: 1.06–1.10 aralığında bina sınıfına göre seçilir.
- Gezegen doğal uzmanlık modifiyeri: başlangıçta en fazla +%10.
- Aynı türden genel teknoloji bonusları çarpımsal biçimde sınırsız birikmez; toplam bonus için kategori bazlı üst sınır bulunur.
- Enerji verimliliği 0–1 aralığındadır; enerji açığı varsa düşük öncelikli tesisler kademeli kısılır.
- İş gücü verimliliği, nüfusu cezalandıran bir açlık simülasyonuna dönüşmeden 0.85–1.05 aralığında tutulur.

Bina maliyeti:

`Cost(resource, level) = BaseCost(resource) × CostGrowth^(level - 1) × TierModifier`

Başlangıç maliyet büyümesi bina sınıfına göre 1.42–1.58 aralığındadır. Oyuncu bir yükseltmeyi onaylamadan önce bütün kaynak maliyetini, süreyi, üretim farkını ve tahmini geri ödeme süresini görebilmelidir.

İnşaat süresi:

`BuildSeconds = BaseSeconds × TimeGrowth^(level - 1) / (1 + ConstructionBonus)`

İnşaat teknolojileri ve robotik tesisler süreyi azaltabilir; bonuslar için kategori başına üst sınır uygulanır. Ücretli satın alma doğrudan inşaat hızı sağlamaz.

## 40.5 Ekonomik geri ödeme hedefi

Bina seviyeleri yalnızca daha yüksek üretim sayısı vermemeli; oyuncu yatırımın ne zaman geri döneceğini anlayabilmelidir.

- Erken oyun kaynak binaları: hedef geri ödeme 2–8 saatlik üretim.
- Orta oyun uzmanlaşma binaları: hedef geri ödeme 12–48 saatlik üretim veya belirgin bir yeni özellik.
- Geç oyun/mega yapılar: yalnızca ham kaynak geri ödemesiyle değerlendirilmez; yeni rota, kapasite, özel görev veya ittifak faydası açar.
- Savunma, araştırma ve keşif binaları yalnızca kaynak üretimiyle kıyaslanmaz; sağladıkları risk azaltımı, erişim ve bilgi değeri ayrıca ölçülür.

Bunlar denge hedefidir; her bina birebir bu aralığa uymak zorunda değildir.

---

# 41. Bina kataloğu ve veri tabanı başlangıç parametreleri

Aşağıdaki katalog, 40 temel yapıyı üretim verisiyle tanımlar. `M/C/I/D` sırasıyla Metal, Crystal, Isotope ve Quantum Data başlangıç maliyetidir. `Süre` ilk seviye inşa süresidir. Binalar için genel seviye üst sınırı 30'dur; özel yapılar için tabloda daha düşük üst sınır verilir.

| ID | Bina | Rol | M/C/I/D | Süre | Ön koşul | Üst seviye |
|---|---|---|---:|---:|---|---:|
| BLD-001 | Metal Extraction Complex | Metal üretimi | 150/40/0/0 | 90 sn | Colony Administration 1 | 30 |
| BLD-002 | Crystal Synthesizer | Crystal üretimi | 120/100/0/0 | 120 sn | Colony Administration 1 | 30 |
| BLD-003 | Isotope Extraction Facility | Isotope üretimi | 180/90/20/0 | 180 sn | Colony Administration 2 | 30 |
| BLD-004 | Solar Energy Array | Enerji | 120/60/0/0 | 90 sn | Colony Administration 1 | 30 |
| BLD-005 | Geothermal Generator | Enerji | 220/100/30/0 | 240 sn | Science Laboratory 2, Geothermal Engineering 1 | 25 |
| BLD-006 | Fusion Reactor | Enerji | 500/350/120/20 | 600 sn | Fusion Technology 1 | 25 |
| BLD-007 | Advanced Fusion Core | İleri enerji | 2.500/1.800/900/250 | 3.600 sn | Advanced Fusion 1 | 15 |
| BLD-008 | Mineral Refinery | Ham madde işleme | 250/120/20/0 | 240 sn | Metal Extraction 3 | 25 |
| BLD-009 | Deep Core Drill | Derin rezerv | 600/300/80/0 | 600 sn | Mineral Refinery 3 | 20 |
| BLD-010 | Nanomaterial Factory | İleri materyal | 700/500/100/30 | 900 sn | Nanofabrication 1 | 20 |
| BLD-011 | Resource Recycling Plant | Geri dönüşüm | 350/220/40/0 | 420 sn | Mineral Refinery 2 | 25 |
| BLD-012 | Science Laboratory | Araştırma | 180/220/20/0 | 240 sn | Colony Administration 2 | 30 |
| BLD-013 | Quantum Research Center | İleri araştırma | 900/1.100/200/100 | 1.800 sn | Quantum Computing 1 | 20 |
| BLD-014 | AI Core | Otomasyon | 750/900/100/180 | 1.500 sn | Machine Learning 1 | 20 |
| BLD-015 | Xenology Institute | Yabancı yaşam bilimi | 600/700/100/80 | 1.200 sn | Habitation Complex 3, Science Laboratory 2 | 20 |
| BLD-016 | Archaeology Institute | Antik araştırma | 500/800/60/120 | 1.500 sn | Science Laboratory 3, Data Archive 2 | 20 |
| BLD-017 | Data Archive | Veri kapasitesi | 250/350/20/0 | 300 sn | Science Laboratory 2 | 25 |
| BLD-018 | Sensor Observatory | Tarama | 300/450/40/20 | 480 sn | Science Laboratory 2, Spaceport 1 | 25 |
| BLD-019 | Advanced Simulation Center | Simülasyon | 900/1.000/100/120 | 1.800 sn | Quantum Computing 2 | 15 |
| BLD-020 | Robotic Assembly Plant | İnşaat otomasyonu | 350/250/60/0 | 420 sn | Colony Administration 3 | 25 |
| BLD-021 | Nanofabrication Plant | Hassas üretim | 700/650/150/60 | 1.200 sn | Nanofabrication 2 | 25 |
| BLD-022 | Shipyard | Gemi üretimi | 450/300/100/0 | 600 sn | Spaceport 1 | 25 |
| BLD-023 | Orbital Dock | Onarım | 600/500/120/0 | 900 sn | Shipyard 2 | 20 |
| BLD-024 | Advanced Shipyard | Ağır gemi | 1.800/1.400/500/100 | 2.400 sn | Shipyard 8, Armor Engineering 2, Robotic Assembly 4 | 15 |
| BLD-025 | Spaceport | Filo yönetimi | 300/220/50/0 | 360 sn | Colony Administration 2 | 25 |
| BLD-026 | Cargo Terminal | Lojistik | 280/180/40/0 | 300 sn | Spaceport 1 | 25 |
| BLD-027 | Trade Exchange | Ticaret | 450/550/50/30 | 720 sn | Colony Administration 3, Data Archive 1 | 20 |
| BLD-028 | Colony Administration | Yönetim | 200/150/0/0 | 180 sn | Başlangıç yapısı | 30 |
| BLD-029 | Habitation Complex | Nüfus kapasitesi | 220/120/20/0 | 240 sn | Colony Administration 1 | 30 |
| BLD-030 | Life Support Center | Yaşam desteği | 300/180/40/0 | 360 sn | Habitation Complex 2 | 25 |
| BLD-031 | Biosphere Complex | Biyolojik yaşam | 500/450/100/30 | 900 sn | Habitation Complex 3, Science Laboratory 2 | 20 |
| BLD-032 | Medical Research Center | Sağlık ve yaşam kalitesi | 400/500/60/40 | 720 sn | Science Laboratory 3 | 20 |
| BLD-033 | Terraforming Center | Gezegen dönüşümü | 2.000/1.600/600/150 | 3.600 sn | Molecular Engineering 3, Xenobiology 3 | 10 |
| BLD-034 | Planetary Shield Generator | Gezegen kalkanı | 1.000/800/250/40 | 1.800 sn | Shield Matrix 1 | 20 |
| BLD-035 | Missile Defense Grid | Savunma | 700/450/180/20 | 1.200 sn | Strategic Defense 1 | 20 |
| BLD-036 | Orbital Defense Platform | Yörünge savunması | 1.200/900/350/60 | 2.400 sn | Orbital Dock 2, Strategic Defense 2 | 15 |
| BLD-037 | Intelligence Center | İstihbarat | 450/600/60/80 | 900 sn | Sensor Observatory 2 | 20 |
| BLD-038 | Orbital Ring | Yörünge altyapısı | 3.000/2.200/900/180 | 7.200 sn | Orbital Dock 3, Quantum Fabrication 1 | 10 |
| BLD-039 | Deep Space Relay | İletişim/rota | 1.100/1.000/250/80 | 1.800 sn | Quantum Communication 2 | 15 |
| BLD-040 | Exotic Matter Observatory | Nadir madde | 1.500/1.800/700/250 | 3.600 sn | Exotic Matter Physics 1 | 10 |

## 41.1 Bina sınıfına göre seviye büyüme parametreleri

| Sınıf | Maliyet büyümesi | Süre büyümesi | Üretim büyümesi hedefi |
|---|---:|---:|---|
| Temel kaynak | 1.48 | 1.30 | 1.07–1.09 |
| Enerji | 1.52 | 1.34 | 1.07–1.10 |
| Araştırma | 1.55 | 1.36 | Doğrudan üretim yerine kapasite/hız |
| Sanayi | 1.52 | 1.34 | Kapasite ve üretim hızı |
| Yaşam/yönetim | 1.45 | 1.28 | Nüfus ve hizmet kapasitesi |
| Savunma | 1.58 | 1.40 | Savunma kapasitesi; azalan marjinal verim |
| Mega yapı | 1.65 | 1.48 | Yeni özellik/erişim; salt istatistik değil |

## 41.2 Seviye 1 bina etkileri — üretim ve kapasite başlangıç tablosu

Bu tablo, maliyet tablosunu tamamlar. Enerji sütununda pozitif değer üretimi, negatif değer tüketimi gösterir. Kaynak üretimi saatliktir. Kapasite/bonus etkileri birinci seviye başlangıç etkisidir; seviye yükseldikçe ilgili binanın sınıf eğrisi uygulanır.

| ID | Seviye 1 etkisi | Enerji/saat | İş gücü |
|---|---|---:|---:|
| BLD-001 | +20 Metal/saat | -8 | 12 |
| BLD-002 | +12 Crystal/saat | -10 | 10 |
| BLD-003 | +5 Isotope/saat | -14 | 12 |
| BLD-004 | +50 Energy/saat | 0 | 4 |
| BLD-005 | +80 Energy/saat | -5 | 8 |
| BLD-006 | +220 Energy/saat; 3 Isotope/saat tüketim | -20 | 18 |
| BLD-007 | +1.100 Energy/saat; 18 Isotope/saat tüketim | -120 | 45 |
| BLD-008 | Gezegen Metal üretimine +%3 rafinaj verimi | -16 | 18 |
| BLD-009 | +8 Metal/saat derin rezerv; sınırlı rezerv havuzu | -35 | 25 |
| BLD-010 | Nanomateryal üretim kapasitesi +2 birim/saat | -24 | 20 |
| BLD-011 | Enkaz kurtarma verimine +%3 | -18 | 14 |
| BLD-012 | Araştırma kapasitesi +%5 | -18 | 20 |
| BLD-013 | Araştırma kapasitesi +%12; Quantum Data depolama +500 | -60 | 50 |
| BLD-014 | Bir otomasyon protokol yuvası açar | -45 | 35 |
| BLD-015 | Xenology veri üretimi +1/saat | -40 | 30 |
| BLD-016 | Arkeolojik bulgu analiz kapasitesi +1 | -32 | 25 |
| BLD-017 | Quantum Data depo kapasitesi +1.000 | -8 | 6 |
| BLD-018 | Sensör tarama gücü +10 | -12 | 8 |
| BLD-019 | Araştırma simülasyon verimliliği +%5 | -50 | 40 |
| BLD-020 | Gezegen inşaat verimliliği +%2 | -22 | 18 |
| BLD-021 | Modül üretim kapasitesi +1 kuyruk | -40 | 28 |
| BLD-022 | Bir temel gemi üretim hattı | -25 | 18 |
| BLD-023 | 100 Hull/saat onarım kapasitesi | -30 | 20 |
| BLD-024 | İki ileri gemi üretim hattı | -90 | 55 |
| BLD-025 | Filo komuta kapasitesi +2 görev | -15 | 10 |
| BLD-026 | Kaynak transfer kapasitesi +500 | -12 | 8 |
| BLD-027 | Pazar emir kapasitesi +2 açık emir | -25 | 20 |
| BLD-028 | Koloni idari kapasitesi +1 yerleşim seviyesi | -10 | 10 |
| BLD-029 | Nüfus kapasitesi +500 | -18 | 10 |
| BLD-030 | Yaşam destek kapasitesi +500 nüfus | -22 | 15 |
| BLD-031 | Biyolojik veri +1/saat | -35 | 25 |
| BLD-032 | Tıbbi/yaşam kalitesi kapasitesi +%3 | -30 | 25 |
| BLD-033 | Bir Terraforming proje yuvası | -100 | 80 |
| BLD-034 | Gezegen kalkan kapasitesi +500 | -40 | 30 |
| BLD-035 | Füze önleme puanı +20 | -30 | 25 |
| BLD-036 | Yörünge savunma yuvası +1 | -60 | 50 |
| BLD-037 | İstihbarat operasyon kapasitesi +1 | -28 | 20 |
| BLD-038 | Yörünge yapı kapasitesi +2 | -120 | 100 |
| BLD-039 | İletişim/rota aktarım kapasitesi +1 bölgesel bağlantı | -35 | 20 |
| BLD-040 | Anomali taramasında Exotic Matter sinyal hassasiyeti +%5 | -80 | 60 |

Enerji üretim binalarının kendi iç tüketimi ayrı muhasebeleştirilir. Üretim ve tüketim değerleri oyuncuya net enerji dengesi olarak gösterilir. BLD-009 gibi rezerv kullanan yapılar için rezerv tükenme hızı da arayüzde görünür.

## 41.3 Bina veri şeması

Her bina kaydı en az şu alanları taşımalıdır:

```json
{
  "id": "BLD-001",
  "slug": "metal-extraction-complex",
  "nameKey": "building.metal_extraction.name",
  "category": "resource",
  "maxLevel": 30,
  "baseCost": { "metal": 150, "crystal": 40, "isotope": 0, "data": 0 },
  "costGrowth": 1.48,
  "baseBuildSeconds": 90,
  "timeGrowth": 1.30,
  "prerequisites": [{ "type": "building", "id": "BLD-028", "level": 1 }],
  "energyPerHour": 8,
  "workforce": 12,
  "effects": [{ "type": "resource_production", "resource": "metal", "baseOutputPerHour": 20 }],
  "allowedModules": ["deep_drill", "robotic_extraction"]
}
```

Bu JSON yalnızca şema örneğidir. Gerçek kaynak kodunda doğrulama şeması ve sürüm alanı bulunmalıdır.

---

# 42. Teknoloji ağacı: 50 teknoloji için ön koşul ve açılımlar

Teknoloji listesi beş değil, yedi uzmanlık koluna ayrılır. Bu ayrım UI'da karmaşa yaratmamalı; ağaç filtrelenebilir ve arama yapılabilir olmalıdır.

| ID | Teknoloji | Kol | Ön koşul | Açtığı sistem |
|---|---|---|---|---|
| TEC-001 | Advanced Metallurgy | Endüstri | Science Laboratory 1 | Rafineri verimliliği |
| TEC-002 | Crystal Processing | Endüstri | Science Laboratory 1 | Kristal saflaştırma |
| TEC-003 | Nanofabrication | Endüstri | Advanced Metallurgy 2 | Nanofabrication Plant |
| TEC-004 | Robotic Assembly | Endüstri | Advanced Metallurgy 1 | Robotic Assembly Plant |
| TEC-005 | Automated Production | Endüstri | Robotic Assembly 3, AI Core 1 | Otomatik üretim protokolleri |
| TEC-006 | Molecular Engineering | Endüstri | Nanofabrication 2 | İleri modüller |
| TEC-007 | Advanced Recycling | Endüstri | Crystal Processing 2 | Enkaz geri dönüşümü |
| TEC-008 | Matter Synthesis | Endüstri | Molecular Engineering 3, Exotic Matter Physics 1 | Özel materyal üretimi |
| TEC-009 | Solar Conversion | Enerji | Science Laboratory 1 | Solar Array verimi |
| TEC-010 | Geothermal Engineering | Enerji | Solar Conversion 2 | Geothermal Generator |
| TEC-011 | Fusion Technology | Enerji | Solar Conversion 3, Crystal Processing 2 | Fusion Reactor |
| TEC-012 | Advanced Fusion | Enerji | Fusion Technology 4 | Advanced Fusion Core |
| TEC-013 | Energy Distribution | Enerji | Fusion Technology 2 | Enerji kayıp azaltımı |
| TEC-014 | Zero Point Physics | Enerji/Kuantum | Advanced Fusion 5, Dimensional Physics 2 | Zero-point araştırmaları |
| TEC-015 | Quantum Energy Storage | Enerji/Kuantum | Energy Distribution 3, Quantum Computing 2 | İleri enerji depolama |
| TEC-016 | Quantum Computing | Kuantum | Science Laboratory 3, Data Archive 2 | Quantum Research Center |
| TEC-017 | Quantum Communication | Kuantum | Quantum Computing 2 | Deep Space Relay |
| TEC-018 | Quantum Simulation | Kuantum | Quantum Computing 3, Advanced Simulation Center 1 | İleri simülasyon |
| TEC-019 | Exotic Matter Physics | Kuantum | Quantum Computing 4, Anomaly Detection 1 | Exotic Matter araştırması |
| TEC-020 | Dimensional Physics | Kuantum | Exotic Matter Physics 2 | Anomali erişimi |
| TEC-021 | Matter Stabilization | Kuantum | Dimensional Physics 2, Molecular Engineering 3 | Relic stabilizasyonu |
| TEC-022 | Quantum Fabrication | Kuantum | Matter Stabilization 2, Nanofabrication 4 | İleri modül üretimi |
| TEC-023 | Ballistic Systems | Askerî | Science Laboratory 1 | Temel silahlar |
| TEC-024 | Plasma Weapons | Askerî | Ballistic Systems 3, Fusion Technology 2 | Plasma silah modülü |
| TEC-025 | Energy Cannons | Askerî | Plasma Weapons 2, Energy Distribution 2 | Enerji topu |
| TEC-026 | Antimatter Systems | Askerî | Exotic Matter Physics 3, Matter Stabilization 1 | Antimatter silah/enerji |
| TEC-027 | Shield Matrix | Askerî | Energy Distribution 2, Quantum Computing 1 | Kalkan sistemi |
| TEC-028 | Armor Engineering | Askerî | Advanced Metallurgy 3 | Gelişmiş zırh |
| TEC-029 | Electronic Warfare | Askerî | Quantum Communication 2, Sensor Observatory 2 | ECM/ECCM modülleri |
| TEC-030 | Fleet Command | Askerî | AI Core 2, Quantum Communication 1 | Filo komuta kapasitesi |
| TEC-031 | Advanced Targeting | Askerî | Electronic Warfare 1, Sensor Observatory 3 | Hedefleme bonusu |
| TEC-032 | Strategic Defense | Askerî | Shield Matrix 2, Armor Engineering 2 | Gezegen savunması |
| TEC-033 | Deep Space Scanning | Keşif | Sensor Observatory 1 | Keşif görevleri |
| TEC-034 | Stellar Cartography | Keşif | Deep Space Scanning 2 | Yıldız haritası çözünürlüğü |
| TEC-035 | Advanced Navigation | Keşif | Stellar Cartography 2 | Uzak rota ve navigasyon |
| TEC-036 | Anomaly Detection | Keşif | Deep Space Scanning 3, Quantum Computing 1 | Anomali olay havuzu |
| TEC-037 | Ancient Language Decoding | Keşif | Archaeology Institute 1, Data Archive 2 | Antik yazıtlar |
| TEC-038 | Xenobiology | Keşif | Science Laboratory 3, Biosphere Complex 1 | Yaşam formları |
| TEC-039 | Archaeological Analysis | Keşif | Ancient Language Decoding 2 | Antik zincirler |
| TEC-040 | First Contact Protocols | Keşif/Diplomasi | Xenobiology 2, Ancient Language Decoding 1 veya tamamlanmış İlk Temas olayı | İlk temas seçenekleri |
| TEC-041 | Machine Learning | AI | Science Laboratory 2, Data Archive 1 | AI Core |
| TEC-042 | Autonomous Systems | AI | Machine Learning 2, Robotic Assembly 2 | Otomatik koloni sistemleri |
| TEC-043 | Predictive Logistics | AI | Machine Learning 2, Cargo Terminal 2 | Lojistik önerileri |
| TEC-044 | Cognitive Networks | AI | Quantum Computing 2, Machine Learning 3 | Gelişmiş AI koordinasyonu |
| TEC-045 | Autonomous Fleet Operations | AI | Autonomous Systems 3, Fleet Command 2 | Filo protokolleri |
| TEC-046 | Planetary AI Administration | AI | Cognitive Networks 2, Colony Administration 5 | Koloni otomasyonu |
| TEC-047 | Interstellar Diplomacy | Diplomasi | First Contact Protocols 1 veya tamamlanmış ilk temas görevi | Diplomasi seçenekleri |
| TEC-048 | Galactic Trade Networks | Diplomasi/Ekonomi | Predictive Logistics 1, Trade Exchange 1 | Bölgesel pazarlar |
| TEC-049 | Cultural Integration | Diplomasi | Interstellar Diplomacy 2, Xenobiology 1 | NPC entegrasyonu |
| TEC-050 | Political Influence | Diplomasi | Interstellar Diplomacy 3, Galactic Trade Networks 2 | Bölgesel nüfuz sistemi |

## 42.1 Ön koşul grafiği doğrulaması

Teknoloji ve bina ön koşulları yönlü bir grafik oluşturur. İçerik yayınından önce bütün ön koşullar topolojik sıralama testinden geçmeli; kendi kendine veya dolaylı döngü oluşturan bağımlılıklar reddedilmelidir. Örneğin bir binayı açan teknoloji aynı binayı gerektiremez. İlk katalogda bu kontrol özellikle Sensor Observatory, Archaeology Institute, Biosphere Complex, Trade Exchange ve First Contact hattına uygulanmalıdır.

## 42.2 Teknoloji seviyeleri

- Temel teknoloji seviyeleri 1–5 aralığında kullanılabilir.
- Uzmanlık ve geç oyun teknolojileri 1–10 aralığına çıkabilir.
- Seviye yükseltmek her zaman yeni içerik açmak zorunda değildir; bazı seviyeler verimlilik veya kapasiteyi geliştirir.
- Aynı kategorideki yüzde bonusların toplamı üst sınırla kontrol edilir.
- Teknoloji ağaçları geri dönülmez biçimde oyuncuyu kilitlemez. Uzmanlaşma seçimleri güçlüdür, fakat temel oyun sistemlerine erişimi tamamen engellemez.

## 42.3 Araştırma maliyeti ve süre modeli

`ResearchCost(level) = BaseResearchCost × ResearchGrowth^(level - 1)`

Başlangıç `ResearchGrowth` aralığı 1.45–1.60'tır. Araştırma süresi laboratuvar kapasitesi, veri üretimi ve ilgili teknoloji seviyesine bağlıdır. Araştırma süresi sunucu tarafından hesaplanır; v9.0 monetizasyon kararı uyarınca ücretli hızlandırmalar bu süreyi kısaltabilir ve bu etki mağazada açıkça gösterilir.

## 42.4 Teknoloji veritabanı alanları

Her teknoloji için `id`, `slug`, `branch`, `tier`, `maxLevel`, `baseCost`, `costGrowth`, `baseSeconds`, `prerequisites`, `unlockEffects`, `effectCaps`, `loreEntry` ve `version` alanları tutulur. Ön koşul doğrulaması istemcide değil sunucuda yapılır.

---

# 43. Gemi kataloğu: 17 gemi sınıfı

Gemi istatistikleri, aynı simülasyon birimine göre verilir. `Hull` gövde dayanımı, `Shield` kalkan puanı, `Armor` hasar azaltma puanı, `Attack` tur başına temel saldırı, `Speed` seyahat katsayısı, `Cargo` taşıma kapasitesi, `Sensor` sensör değeri ve `Fuel` 100 mesafe birimi başına temel yakıt değeridir.

| ID | Gemi | Hull | Shield | Armor | Attack | Speed | Cargo | Sensor | Fuel |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|
| SHP-001 | Scout | 100 | 30 | 2 | 8 | 180 | 20 | 80 | 2 |
| SHP-002 | Probe | 40 | 10 | 0 | 0 | 220 | 5 | 120 | 1 |
| SHP-003 | Explorer | 240 | 120 | 4 | 18 | 110 | 100 | 100 | 4 |
| SHP-004 | Survey Vessel | 500 | 220 | 8 | 25 | 80 | 180 | 150 | 6 |
| SHP-005 | Interceptor | 160 | 50 | 5 | 45 | 160 | 10 | 35 | 3 |
| SHP-006 | Strike Fighter | 240 | 80 | 6 | 65 | 120 | 15 | 30 | 4 |
| SHP-007 | Frigate | 700 | 250 | 12 | 130 | 90 | 80 | 45 | 8 |
| SHP-008 | Destroyer | 1.300 | 400 | 18 | 260 | 75 | 100 | 50 | 12 |
| SHP-009 | Cruiser | 2.800 | 900 | 24 | 440 | 55 | 180 | 55 | 18 |
| SHP-010 | Battleship | 6.000 | 2.000 | 35 | 950 | 35 | 250 | 60 | 30 |
| SHP-011 | Carrier | 5.000 | 2.500 | 30 | 350 | 30 | 500 | 70 | 32 |
| SHP-012 | Bomber | 900 | 220 | 10 | 300 | 50 | 40 | 25 | 14 |
| SHP-013 | Recon Vessel | 420 | 180 | 8 | 15 | 100 | 80 | 180 | 7 |
| SHP-014 | Science Vessel | 650 | 350 | 10 | 10 | 75 | 220 | 200 | 9 |
| SHP-015 | Repair Vessel | 1.100 | 500 | 15 | 0 | 55 | 150 | 45 | 12 |
| SHP-016 | Dreadnought | 18.000 | 8.000 | 55 | 2.500 | 20 | 600 | 90 | 75 |
| SHP-017 | Titan | 60.000 | 25.000 | 75 | 7.500 | 8 | 2.000 | 120 | 240 |

Bu tablo yalnızca savaş ve filo simülatörü için başlangıç statü setidir. Gemiler saldırı gücüne göre tek bir sıralamaya yerleştirilmemelidir. Keşif, sensör, kargo, onarım ve filo destek rolü bazı gemileri savaş gücünden bağımsız olarak değerli kılar.

## 43.1 Gemi üretim maliyet profilleri

Maliyetler tam sayı kaynak vektörü olarak tanımlanır. Aşağıdaki değerler ilk gövde üretim maliyetidir; modül ve özel yükseltmeler ayrı ek maliyet oluşturur.

| Gemi | Metal | Crystal | Isotope | Data | Üretim süresi hedefi |
|---|---:|---:|---:|---:|---:|
| Scout | 300 | 100 | 20 | 0 | 2 dk |
| Probe | 120 | 180 | 10 | 0 | 1 dk |
| Explorer | 650 | 500 | 80 | 10 | 6 dk |
| Survey Vessel | 1.000 | 900 | 160 | 20 | 10 dk |
| Interceptor | 500 | 180 | 40 | 0 | 3 dk |
| Strike Fighter | 750 | 260 | 60 | 0 | 4 dk |
| Frigate | 1.800 | 900 | 180 | 10 | 12 dk |
| Destroyer | 3.800 | 1.800 | 420 | 20 | 22 dk |
| Cruiser | 7.500 | 4.000 | 800 | 40 | 40 dk |
| Battleship | 16.000 | 8.000 | 1.800 | 80 | 90 dk |
| Carrier | 14.000 | 10.000 | 2.000 | 100 | 100 dk |
| Bomber | 2.200 | 1.700 | 350 | 20 | 18 dk |
| Recon Vessel | 1.200 | 1.000 | 180 | 35 | 15 dk |
| Science Vessel | 1.800 | 2.200 | 250 | 60 | 22 dk |
| Repair Vessel | 2.600 | 1.300 | 300 | 20 | 25 dk |
| Dreadnought | 75.000 | 45.000 | 12.000 | 800 | 8 saat |
| Titan | 350.000 | 250.000 | 80.000 | 8.000 | 48 saat |

## 43.2 Gemi ön koşulları

- Scout / Probe: Spaceport 1, Ballistic Systems 1 (Probe için sensör teknolojisi).
- Explorer / Survey Vessel: Shipyard 2, Deep Space Scanning 1.
- Interceptor / Strike Fighter: Shipyard 2, Ballistic Systems 2.
- Frigate: Shipyard 4, Armor Engineering 1.
- Destroyer: Shipyard 6, Plasma Weapons 1.
- Cruiser: Shipyard 8, Energy Cannons 1.
- Battleship: Advanced Shipyard 2, Shield Matrix 2.
- Carrier: Advanced Shipyard 2, Fleet Command 2.
- Bomber: Shipyard 7, Strategic Defense 1.
- Recon Vessel: Shipyard 3, Stellar Cartography 2.
- Science Vessel: Shipyard 4, Quantum Computing 2.
- Repair Vessel: Orbital Dock 2, Robotic Assembly 3.
- Dreadnought: Advanced Shipyard 8, Antimatter Systems 3, Fleet Command 5.
- Titan: Orbital Ring 5, Mega-Structure Engineering 5, en az bir ittifak/galaktik proje kilidi.

## 43.3 Modül yuvaları

Gemi modülleri beş ana kategoriye ayrılır:

1. **Weapon:** Hasar tipi, menzil, ateş frekansı.
2. **Defense:** Kalkan, zırh, karşı önlem.
3. **Engine:** Hız, yakıt verimi, manevra.
4. **Utility:** Kargo, sensör, onarım, elektronik harp.
5. **Mission:** Keşif, arkeoloji, kurtarma, kolonileşme.

Her gövdenin sınırlı yuva puanı vardır. Oyuncu bütün güçlü modülleri aynı gemiye takamaz. Modül ağırlığı, güç tüketimi ve ısı/operasyon kapasitesi birbiriyle dengelenir.

---

# 44. Savaş simülasyonu: çözüm sırası ve denge kuralları

## 44.1 Savaş turu

Bir savaş turu aşağıdaki sırayla çözülür:

1. Sensör ve gizlilik tespiti.
2. Formasyon ve hedef önceliği.
3. Elektronik harp/karşı önlem.
4. Silah sistemlerinin ateşi.
5. Kalkan hasarının uygulanması.
6. Zırh ve gövde hasarının uygulanması.
7. İmha ve kritik sistem kontrolü.
8. Geri çekilme koşullarının kontrolü.
9. Sonraki tur veya savaşın bitişi.

## 44.2 Hasar modeli

Prototipte silahın temel hasarı:

`RawDamage = WeaponPower × FireRate × TechnologyModifier × ModuleModifier`

İsabet olasılığı:

`HitChance = clamp(BaseAccuracy + SensorAdvantage - TargetEvasion - EWPenalty, 0.10, 0.95)`

Beklenen hasar:

`ExpectedDamage = RawDamage × HitChance × TargetMatchup`

Hasar önce kalkanı tüketir. Kalkan tükendikten sonra zırh azaltımı uygulanır ve kalan değer gövdeye yazılır. Zırh azaltımı sınırsız bir yüzdeye dönüşemez; prototipte tek vuruşta hasar azaltma üst sınırı %70 olarak test edilir.

## 44.3 Zırh puanının hasara çevrilmesi

İlk prototipte zırh puanı doğrudan hasar puanı değildir. Azaltım oranı şu şekilde türetilir:

`ArmorReduction = min(0.70, Armor / (Armor + 200))`

Kalkan, kalan hasarı önce emer. Kalkan sıfırlandıktan sonra kalan hasarın `1 - ArmorReduction` bölümü gövdeye yazılır. Bu formül test parametresidir; zırhın aşırı güçlü hâle gelmesini önlemek için üst sınır vardır.

Savaş motoru eş gemileri tek tek simüle etmek zorunda değildir. Aynı durum ve modüle sahip gemi yığınlarını toplu hesaplayabilir; ancak hasar dağılımı, imha sayısı ve savaş raporu tekrar üretilebilir olmalıdır.

## 44.4 Silah ve hedef etkileşimi

| Silah tipi | Güçlü hedef | Zayıf hedef / karşı önlem |
|---|---|---|
| Kinetic / Railgun | Ağır zırhı aşma | Yüksek manevralı küçük gemiler |
| Plasma | Orta/ağır gövde | Enerji dağıtıcı kalkanlar |
| Missile | Sabit savunma ve yavaş gemi | Interceptor ve önleme ağı |
| Beam / Energy | Kalkan aşındırma | Enerji soğurma/dağıtma modülü |
| Antimatter | Çok ağır hedef, pahalı özel operasyon | Maliyet, güvenlik ve sınırlı mühimmat |
| Electronic Warfare | Sensör ve hedefleme sistemi | Sertleştirilmiş iletişim/ECM karşıtı modül |

## 44.5 Savaş doktrinleri

- **Balanced:** Hedef sınıflarına dengeli öncelik verir.
- **Screen Breaker:** Savunma ve önleme gemilerini hedefler.
- **Capital Hunter:** Ağır gemileri önceliklendirir.
- **Escort:** Taşıma, bilim ve destek gemilerini korur.
- **Disengage:** Belirlenen kayıp/hasar eşiğinde geri çekilir.
- **Salvage First:** Savaş sonrası enkaz alanına erişim ve kurtarmayı önceliklendirir.

Doktrin seçimi otomatik zafer sağlamaz. Filonun yapısı, istihbarat ve karşı tarafın doktriniyle birlikte değerlendirilir.

## 44.6 Savaş raporu standardı

Her rapor şu bölümleri içerir:

- Taraflar, koordinat, görev ve zaman.
- İlk tespit ve sensör belirsizlikleri.
- Tarafların gemi kompozisyonu.
- Tur bazında hasar ve kayıplar.
- Kalkan, zırh ve gövde değişimleri.
- Yakıt ve mühimmat harcaması.
- Geri çekilme veya imha koşulu.
- Enkaz ve kurtarma fırsatı.
- Sonuç ve diplomatik etkiler.
- Simülasyon sürümü ve tekrar üretilebilir savaş kimliği.

---

# 45. Keşif içerik kataloğu: olay aileleri ve yeni tohumlar

Mevcut 30 olay tohumuna ek olarak içerik üretim havuzu aşağıdaki olay aileleriyle genişletilir. İlk yayında bütün kayıtlar gerekmiyor; önce 25–40 yüksek kaliteli olay ve 2–3 zincir tamamlanmalıdır.

## 45.1 Olay aileleri

| Aile | Hedef oyuncu duygusu | Örnek içerik |
|---|---|---|
| Historical Echo | Geçmişle bağ | Eski Dünya uydusu, Mars arşivi, kayıp veri merkezi |
| Derelict Technology | Teknoloji merakı | Terk edilmiş tersane, otonom üretim tesisi |
| Alien Ecology | Bilinmeyen yaşam | Biyolüminesan okyanus, mineral yaşam formu |
| Cosmic Anomaly | Gizem | Tekrarlayan zaman sinyali, kütle sapması |
| Lost Fleet | Askerî tarih | Kayıp konvoy, boş savaş istasyonu |
| Human Diaspora | İnsan kültürü | Kaybolmuş koloni, dil ve gelenek arşivi |
| First Contact | Diplomasi | Sessiz sinyal, sınır gözlemcisi |
| Rescue & Ethics | Karar ve sonuç | Yardım çağrısı, tahliye kararı |
| Resource Frontier | Ekonomi | Nadir damar, kararsız yakıt alanı |
| Living Galaxy | Ortak dünya | Başka oyuncunun açtığı yol, NPC göçü |

## 45.2 İlave 40 keşif olayı tohumu

Aşağıdaki başlıklar olay içeriği üretim kuyruğudur. Her biri için ayrı metin, ön koşul, seçenek ve sonuç kaydı hazırlanmalıdır.

| ID | Olay adı | Aile | Ana karar |
|---|---|---|---|
| EVT-031 | The Last Weather Satellite | Historical Echo | Arşivi mi kurtar, parçaları mı sök? |
| EVT-032 | Mars Dust Library | Historical Echo | Veri bütünlüğünü koru veya hızla kopyala |
| EVT-033 | The Silent Elevator | Historical Echo | Eski yörünge asansörünü incele veya atla |
| EVT-034 | A Message in Old Turkish | Historical Echo | Dil arşivini çözmek için veri ayır |
| EVT-035 | The Unfinished City | Human Diaspora | Şehri mi araştır, koloni kayıtlarını mı takip et? |
| EVT-036 | The Empty Generation Ship | Human Diaspora | Yaşam izlerini araştır veya gemiyi kurtar |
| EVT-037 | The Seed Vault | Human Diaspora | Biyolojik örnekleri koruma kararı |
| EVT-038 | The Forgotten Broadcast | Human Diaspora | Yayını yeniden ilet veya kaynağı gizli tut |
| EVT-039 | The Blue Orchard | Alien Ecology | Örnek al, gözlemle veya bölgeyi koru |
| EVT-040 | The Glass Reef | Alien Ecology | Ekosistemi analiz et veya kaynak çıkar |
| EVT-041 | The Moving Continent | Alien Ecology | Uzaktan gözlem veya iniş operasyonu |
| EVT-042 | The Sleeping Biosphere | Alien Ecology | Uyandırma riskini değerlendir |
| EVT-043 | The Unmapped Moon | Resource Frontier | Haritalama ve rezerv analizi |
| EVT-044 | The Cryogenic Vein | Resource Frontier | Güvenli çıkarım veya derin sondaj |
| EVT-045 | The Isotope Storm | Resource Frontier | Kalkanla geç veya veri topla |
| EVT-046 | The Crystal Forest | Resource Frontier | Kristalleri örnekle veya bölgeyi koru |
| EVT-047 | The Broken Relay | Derelict Technology | Onar, sök veya sinyalini izle |
| EVT-048 | The Autonomous Foundry | Derelict Technology | Sistemi devre dışı bırak veya devralmayı dene |
| EVT-049 | The Prototype Hull | Derelict Technology | Tasarım verisini kopyala veya gövdeyi kurtar |
| EVT-050 | The Clockwork Dock | Derelict Technology | Üretim protokolünü çöz |
| EVT-051 | The Repeating Minute | Cosmic Anomaly | Ölçüm yap veya uzaklaş |
| EVT-052 | The Dark Lens | Cosmic Anomaly | Sensör dizisini yönlendir |
| EVT-053 | The Blue Shift | Cosmic Anomaly | Rota düzelt veya veri toplamak için yaklaş |
| EVT-054 | The Unstable Horizon | Cosmic Anomaly | Güvenli geri dönüş veya kontrollü örnekleme |
| EVT-055 | Convoy 7A | Lost Fleet | Konvoy kayıtlarını ara |
| EVT-056 | The Empty Bridge | Lost Fleet | Komuta kayıtlarını incele |
| EVT-057 | The Last Escort | Lost Fleet | Kurtarma sinyaline cevap ver |
| EVT-058 | The Broken Formation | Lost Fleet | Enkazı toplamak veya kayıp gemiyi bulmak |
| EVT-059 | A Voice Beyond the Beacon | First Contact | Cevap ver, gözlemle veya sessiz kal |
| EVT-060 | The Border Garden | First Contact | NPC sınır protokolünü müzakere et |
| EVT-061 | The Untranslated Treaty | First Contact | Dil çözümleme için ortak araştırma başlat |
| EVT-062 | The Watcher Station | First Contact | İstasyonun niyetini anlamaya çalış |
| EVT-063 | The Distress Frequency | Rescue & Ethics | Kurtarma kapasitesi ayır |
| EVT-064 | The Quarantine Choice | Rescue & Ethics | Karantina veya tahliye protokolü |
| EVT-065 | The Refugee Fleet | Rescue & Ethics | Güvenli liman veya yönlendirme sağla |
| EVT-066 | The Unclaimed Cargo | Rescue & Ethics | Sahip bulma veya yasal kurtarma |
| EVT-067 | The Surveyor's Mark | Living Galaxy | Başka oyuncunun keşif verisini değerlendir |
| EVT-068 | The Opened Corridor | Living Galaxy | Yeni rota paylaş veya özel tut |
| EVT-069 | The Shifting Border | Living Galaxy | NPC göçünü diplomasiyle çöz |
| EVT-070 | The Chronicle Fragment | Living Galaxy | Buluntuyu galaktik arşive bağışla veya özel koleksiyonda tut |

## 45.3 Olay veri şeması

Her olay aşağıdaki alanları içermelidir:

```json
{
  "id": "EVT-051",
  "titleKey": "event.repeating_minute.title",
  "category": "cosmic_anomaly",
  "minTech": { "anomaly_detection": 1 },
  "riskBand": "medium",
  "durationSeconds": { "min": 900, "max": 3600 },
  "requiresChoice": false,
  "choices": [],
  "outcomePool": ["data", "route_clue", "minor_damage"],
  "chainId": null,
  "cooldownDays": 14,
  "chronicleEligible": false,
  "contentVersion": 1
}
```

Olay sonucu yalnızca metin değişimi değildir. Her seçenek somut sonuç tiplerine bağlanmalıdır: kaynak, veri, koordinat, modül, ilişki, hasar, gecikme, görev kilidi veya Chronicle kaydı.

## 45.4 Keşif zinciri yazım standardı

Her zincir için:

- 3–8 görev aşaması.
- En az iki farklı oyun sistemiyle etkileşim.
- En az bir oyuncu kararı.
- En az bir başarısızlık/alternatif ilerleme yolu.
- Kaynak ve teknoloji maliyeti.
- Ödülün ekonomi üzerindeki etkisi.
- Tekrar oynanabilirlik veya zincir sonrasında devam eden kullanım.
- Chronicle'a kaydedilip kaydedilmeyeceği.

Hikâye ödülü sadece ham kaynak olmamalıdır. Bilgi, yeni koordinat, NPC ilişkisi, modül tasarımı veya farklı bir oyun yolu da anlamlı ödüldür.

---

# 46. Galaksi üretim algoritması ve dünya kuralları

## 46.1 İlk evrenin ölçeği

İlk canlı evrenin çok büyük görünmesi, gerçek oyuncu yoğunluğu düşükken boş bir harita yaratmamalıdır. Başlangıç için önerilen hedef:

- 1 ana galaksi.
- 8–12 sektör.
- Sektör başına 8–14 yıldız sistemi.
- Sistem başına 2–8 gezegen/uydu/özel nesne.
- Başlangıç yerleşim kuşağında yeterli sayıda güvenli koloni adayı.
- Derin uzayda daha seyrek, daha riskli ve daha az bilinen bölgeler.

Bu sayılar launch kapasitesine göre ayarlanır. Harita oyuncu sayısını yapay biçimde şişirmek için kullanılmamalıdır.

## 46.2 Deterministik üretim

Galaksi bir `universeSeed` ile oluşturulur. Aynı seed ve aynı generator sürümü aynı yıldız haritasını üretmelidir. Üretim sonucu bir kez oluşturulduktan sonra kalıcı veri tabanına yazılır; oyuncu keşifleri ve siyasi değişimler bu temel haritanın üzerine işlenir.

Generator sürümü saklanır. Yeni sürüm eski yıldız koordinatlarını sessizce değiştiremez.

## 46.3 Yıldız sistemi üretim adımları

1. Galaksi kolları ve sektör sınırları oluşturulur.
2. Her sektöre yıldız düğümleri dağıtılır.
3. Yıldız türü ve temel fiziksel profil atanır.
4. Gezegen ve uydu sayısı belirlenir.
5. Gezegen türü, kaynak vektörü ve çevresel değerler üretilir.
6. Bazı sistemlere anomali, antik kalıntı, NPC varlığı veya özel kaynak atanır.
7. Yıldız sistemleri arasındaki seyahat bağlantıları hesaplanır.
8. Başlangıç oyuncu kümeleri ve güvenli bölgeler belirlenir.
9. Erişilebilir kaynak yoğunluğu ve oyuncu dağılımı denetlenir.
10. Harita doğrulama testleri çalıştırılır.

## 46.4 Gezegen kaynak dağılımı

Her gezegenin toplam kaynak avantajı sınırlı olmalıdır. Bir gezegen aynı anda bütün kaynaklarda üst düzey olamaz.

- Volcanic: Metal ve jeotermal enerji olasılığı yüksek.
- Oceanic: Biyolojik araştırma ve yaşam kapasitesi yüksek.
- Glacial: Isotope ve belirli nadir mineraller için elverişli.
- Arid: Crystal ve mineral rezervi yüksek.
- Terran: Dengeli yaşam ve kolonileşme.
- Exotic: Quantum Data/anomali bağlantılı özel potansiyel; yüksek altyapı maliyeti.

Rastgelelik sınırlandırılır. Başlangıç gezegenleri kaynak ve toplam ekonomi potansiyeli bakımından denge aralığında kalmalıdır.

## 46.5 Başlangıç yerleşim güvenliği

- Yeni oyuncular başlangıç güvenlik bölgesinde başlar.
- Başlangıç sistemleri temel üretim ve keşif kaynaklarına erişim sağlar.
- Yeni oyuncu koruması gelişim ve güç eşiğine bağlıdır; yalnızca hesap yaşına bakılmaz.
- Oyuncular ilk koloniye ulaşmadan zorunlu PvP kaybına maruz kalmaz.
- Güvenli bölgeden dışarı çıkış oyuncuya açıkça anlatılır.

## 46.6 Keşfedilmemiş ve bilinen harita

Harita verisi üç durumda tutulur:

- **Unknown:** Oyuncu sistem hakkında bilgi sahibi değil.
- **Detected:** Sensör sinyali veya yaklaşık konum biliniyor.
- **Surveyed:** Yıldız, gezegen ve rota bilgisi doğrulandı.

Harita paylaşımı ittifak veya pazar üzerinden yapılabilir. Ancak sahiplik, keşif tarihi ve veri kaynağı korunur.

---

# 47. Oyuncu pazarı, ticaret ve ekonomik güvenlik

## 47.1 Emir türleri

İlk pazar sürümünde:

- Sabit fiyatlı satış emri.
- Sabit fiyatlı alış emri.
- Oyuncudan oyuncuya doğrudan teklif.
- İttifak içi transfer.

İleri sürümde:

- Süreli sözleşme.
- Teslimat rotası.
- Seri üretim siparişi.
- Bölgesel ticaret lisansı.
- NPC ile sınırlı alım/satım.

## 47.2 Pazar ücreti

İlk prototipte her işlem için küçük, açıkça gösterilen bir pazar ücreti uygulanabilir. Başlangıç test değeri işlem tutarının %2'sidir. Bu oran kesin değildir; pazar hacmi ve kaynak enflasyonu simülasyonuyla ayarlanır.

## 47.3 Ekonomik istismar korumaları

- Bütün kaynak hareketleri ledger kaydına yazılır.
- Oyuncu ve hesap ilişkileri suistimal analizi için izlenir; gizlilik ve veri minimizasyonu uygulanır.
- Aynı işlem isteği idempotency key ile yalnızca bir kez işlenir.
- Negatif kaynak bakiyesi oluşamaz.
- İttifak kasası için rol bazlı yetki ve çift onay kullanılabilir.
- Pazar fiyatları, işlem hacmi ve yoğunlaşma izlenir.
- NPC market müdahalesi görünür, sınırlı ve öngörülebilir olmalıdır.
- Hile tespitinde otomatik ağır ceza yerine önce kanıt ve inceleme süreçleri işletilir.

---

# 48. Veri modeli ve sunucu sözleşmeleri

## 48.1 Temel veri varlıkları

| Varlık | Sorumluluk | Temel ilişkiler |
|---|---|---|
| User | Hesap ve erişim | PlayerProfile |
| PlayerProfile | Oyuncu ilerlemesi | Empire, Chronicle |
| Empire | Medeniyet kimliği | Planet, Fleet, Alliance |
| Planet | Gezegen özellikleri ve ekonomi | Building, ResourceLedger |
| Building | Seviye, üretim ve kuyruk | Planet, ConstructionJob |
| Research | Teknoloji durumu | Empire, ResearchJob |
| ShipDesign | Gemi gövde/modül tasarımı | Shipyard, Fleet |
| Fleet | Gemi grubu ve görev | Ship, FleetMission |
| FleetMission | Yolculuk ve görev çözümü | Event, Discovery |
| Discovery | Bulgular ve zincir ilerlemesi | Chronicle, Artifact |
| StarSystem | Galaktik koordinat ve nesneler | Planet, NPC, Route |
| TradeOrder | Pazar emri | Player, ResourceLedger |
| Alliance | Oyuncu grubu | Member, Project, Treaty |
| ChronicleEntry | Tarih kaydı | Player, Alliance, Universe |
| EventDefinition | İçerik şablonu | EventInstance |
| EventInstance | Oyuncuya özel olay durumu | FleetMission, Discovery |
| ResourceLedger | Kaynak giriş/çıkış kaydı | Player, Planet, Transaction |

## 48.2 Zamanlanmış görev modeli

İnşaat, araştırma, filo yolculuğu, keşif, üretim ve sözleşme gibi işler ortak bir zamanlanmış görev modeli kullanır.

Gerekli alanlar:

- `jobId`
- `jobType`
- `ownerId`
- `entityId`
- `createdAt`
- `startedAt`
- `completesAt`
- `status`
- `payloadVersion`
- `idempotencyKey`
- `simulationVersion`
- `resolvedAt`

Zamanlanmış görev tamamlanması tekrar denenebilir olmalıdır. Aynı görev iki kez çalışsa bile ödül veya kaynak iki kez verilmemelidir.

## 48.3 Sunucu tarafı işlem ilkeleri

- İstemci yalnızca komut gönderir; oyun sonucunu hesaplamaz.
- Kaynak kontrolü, maliyet düşümü ve iş oluşturma tek atomik işlemde yapılır.
- Görev tamamlama ve ödül verme aynı idempotent çözümleme akışına bağlıdır.
- Zamanlanmış işler için tekrar deneme ve dead-letter kuyruğu bulunur.
- Büyük galaktik işlemler olay mesajlarıyla diğer modüllere yayılır.
- İşlem geçmişi ve değişiklik sürümü denetlenebilir olmalıdır.

## 48.4 Örnek API komutları

| Komut | Amaç | Sunucu doğrulaması |
|---|---|---|
| `POST /buildings/upgrade` | Bina yükseltme | Sahiplik, ön koşul, kaynak, boş kuyruk |
| `POST /research/start` | Araştırma başlatma | Ön koşul, laboratuvar, kaynak |
| `POST /fleets/dispatch` | Filo gönderme | Gemi sahipliği, yakıt, hedef, görev uyumu |
| `POST /missions/protocol` | Otomatik protokol belirleme | Görev sahipliği, geçerli protokol |
| `POST /market/orders` | Pazar emri oluşturma | Kaynak rezervasyonu, fiyat sınırı |
| `POST /alliances/projects/contribute` | Ortak projeye katkı | Üyelik rolü, kaynak, proje durumu |
| `GET /galaxy/systems` | Harita verisi | Oyuncu erişim seviyesi, harita görünürlüğü |

Bu rotalar örnek sözleşmedir; API tasarımı implementasyon sırasında versiyonlanmalıdır.

---

# 49. Oyuncu deneyimi ve öğretici akış

## 49.1 İlk 30 dakika hedefi

Oyuncu ilk yarım saatte oyunun temel döngüsünü anlamalıdır:

1. Gezegen türünü seçer ve doğal özelliğini öğrenir.
2. Kaynak üretim ekranını görür.
3. İlk binayı yükseltir.
4. İnşaat kuyruğunu ve zamanlayıcıyı anlar.
5. İlk araştırmayı başlatır.
6. İlk keşif gemisi veya tarama görevi için hedef görür.
7. Bir sonraki anlamlı hedefini kendisi seçer.

Öğretici oyuncuyu metin duvarıyla boğmaz. Bağlama göre küçük yönlendirme ve isteğe bağlı ayrıntı paneli kullanır.

## 49.2 İlk yedi günün görev akışı

Bu bir zorunlu günlük giriş takvimi değildir. İçerik erişim sırası ve oyuncuya önerilen hedeflerdir.

| Aşama | Açılan sistem | Öğrenme hedefi |
|---|---|---|
| Başlangıç | Gezegen, kaynak, ilk bina | Üretim ve geliştirme |
| İlk genişleme | Araştırma ve enerji | Kaynaklar arasındaki ilişki |
| İlk filo | Uzay limanı ve gemi | Gemi üretimi ve görev |
| İlk keşif | Expedition raporu | Sinyal, bulgu, karar |
| İlk uzmanlaşma | Bina modülü | Gezegen kimliği ve seçim |
| İlk koloni hedefi | Yıldız haritası | Keşif ve genişleme |
| Sosyal katman | İttifak ve ticaret | Oyuncu ekonomisi ve iş birliği |

## 49.3 Ana ekran bilgi önceliği

Ana ekranda oyuncuya her şeyi göstermek yerine şu beş bilgi önceliklendirilir:

1. Kaynak ve enerji durumu.
2. Devam eden inşaat/araştırma/görevler.
3. Yeni keşif ve kritik raporlar.
4. Gezegen/koloni uyarıları.
5. İttifak veya pazar kararları.

Bildirimler kategorilere ayrılır ve oyuncu tarafından kontrol edilir. Tekrarlı pazarlama bildirimi, sahte aciliyet veya kayıp korkusu üreten tasarım kullanılmaz.

---

# 50. Arayüz ekranları ve işlev gereksinimleri

## 50.1 Genel gezinme

Ana gezinme:

- Overview
- Planets
- Buildings
- Research
- Shipyard
- Fleet Command
- Exploration
- Galaxy
- Market
- Alliance
- Intelligence
- Chronicle

Masaüstünde sol/üst gezinme; mobilde alt sekme ve bağlama duyarlı menü kullanılabilir. Kaynak çubuğu her ekranın üst kısmında erişilebilir olmalıdır.

## 50.2 Ekran gereksinimleri

| Ekran | Zorunlu bileşen | Temel kullanıcı eylemi |
|---|---|---|
| Empire Overview | Kaynak, üretim, aktif işler, rapor | Öncelik belirleme |
| Planet Management | Gezegen profili, yapı alanı, enerji | Koloni yönetimi |
| Building Center | Bina kartı, maliyet, süre, seviye | Yükseltme kuyruğu |
| Research Center | Teknoloji ağacı, ön koşul, maliyet | Araştırma başlatma |
| Shipyard | Gemi kataloğu, modül, üretim kuyruğu | Gemi siparişi |
| Fleet Command | Filo listesi, hedef, rota, yakıt | Görev gönderme |
| Exploration Center | Görev hazırlığı, risk, protokol | Keşif başlatma |
| Galaxy Map | Sistemler, keşif durumu, rota | Sistem inceleme |
| Market | Alış/satış emirleri, sözleşmeler | Ticaret yapma |
| Alliance | Üye, rol, proje, anlaşma | Katılım ve katkı |
| Intelligence | Rapor, tarama, tehdit | Bilgi edinme |
| Chronicle | Keşif ve tarih kayıtları | Geçmişi inceleme |

## 50.3 Görsel sistem

- Ana arka plan: Deep Navy / Dark Space Blue.
- Ana vurgu: Cyan ve Electric Blue.
- Nadir keşif: kontrollü Gold.
- Tehlike: düşük doygunluklu Red.
- Pozitif durum: Soft Green.
- Bileşenler: ince sınır, yüksek kontrast, tutarlı spacing ve okunabilir tipografi.
- Görseller: küçük 2D illüstrasyon, SVG ikon ve statik gezegen/gemi görselleri.
- Animasyon: yalnızca bilgi veren kısa CSS animasyonları; performans ve hareket azaltma ayarları desteklenir.

3D zorunlu değildir. Galaksi haritası için SVG veya Canvas yeterlidir. Harita yakınlaştırma ve seçim performansı gerçek cihazlarda test edilmelidir.

---

# 51. Üretim altyapısı, gözlemlenebilirlik ve güvenilirlik

## 51.1 Temel altyapı bileşenleri

- Web uygulaması ve CDN.
- Kimlik doğrulama ve oturum servisi.
- Oyun API katmanı.
- PostgreSQL ana veri deposu.
- Redis önbellek ve zamanlanmış iş kuyruğu.
- Worker süreçleri: ekonomi, inşaat, araştırma, filo, keşif ve olay çözümleme.
- Log, metric ve distributed tracing.
- Otomatik yedekleme ve geri yükleme testleri.
- Yönetim ve içerik editörü.

## 51.2 İlk hedef SLO'lar

Bunlar launch öncesi hedeflerdir; altyapı kapasitesi yük testleriyle belirlenir.

| Alan | İlk hedef |
|---|---|
| API istekleri p95 | < 400 ms (oyun komutları hariç ağır raporlar) |
| Basit okuma istekleri p95 | < 250 ms |
| Zamanlanmış görev gecikmesi p95 | < 10 saniye |
| Kritik oyun işlemi hatası | < %0.1 hedefi |
| Aylık servis erişilebilirliği | İlk public hedef ≥ %99.5 |
| Yedekleme | Otomatik ve düzenli doğrulama |
| Felaket kurtarma | RPO/RTO testleri tanımlanmış olmalı |

Bu hedefler bütçeye, oyuncu sayısına ve altyapıya göre yeniden değerlendirilmelidir.

## 51.3 Performans ve ölçekleme

- Her oyuncu için saniyede sürekli kaynak güncellemesi yapılmaz; üretim zaman farkıyla hesaplanır.
- Sık okunan özetler cache'lenebilir; gerçek bakiye ledger ve ana veri tabanından doğrulanır.
- Galaksi haritası görünür alan ve oyuncu erişim seviyesine göre parça parça yüklenir.
- Ağır raporlar sayfalanır.
- Büyük savaşlar ve olaylar iş kuyruğuna alınır.
- Oyuncu yoğunluğu arttıkça worker yatay ölçeklenebilir.
- Kaynak ve görev güncellemeleri tekrar çalıştırılabilir/idempotent olmalıdır.

## 51.4 Güvenlik ve gizlilik

- Güvenli parola saklama ve çok faktörlü giriş seçeneği.
- Session hijacking, CSRF, XSS, SQL injection ve rate-limit kontrolleri.
- Sunucu otoriter oyun mantığı.
- İşlem ve kaynak ledger denetimi.
- Admin eylemleri için audit log.
- Oyuncu mesajları ve raporları için kötüye kullanım moderasyonu.
- Veri minimizasyonu ve saklama politikası.
- Kullanıcı hesabı silme ve veri talepleri için süreç.

---

# 52. Test planı ve otomatik dengeleme simülasyonları

## 52.1 Test katmanları

1. Unit tests: kaynak formülleri, maliyetler, ön koşullar, savaş hesapları.
2. Integration tests: bina kuyruğu, kaynak düşümü, görev tamamlama, ödül verme.
3. Property tests: negatif kaynak oluşmaması, aynı görevin iki kez ödül vermemesi.
4. Simulation tests: yüzlerce/sayısal olarak yüksek sayıda yapay imparatorlukla ekonomi ve savaş denemesi.
5. Load tests: yoğun giriş, harita ve görev zamanlayıcı yükü.
6. Security tests: istemci manipülasyonu, çoklu işlem, API kötüye kullanımı.
7. UX tests: yeni oyuncu ilk oturum, mobil kullanılabilirlik ve erişilebilirlik.

## 52.2 Ekonomi simülasyonu

Simülasyon farklı oyuncu arketiplerini karşılaştırmalıdır:

- Endüstriyel uzman.
- Araştırma uzmanı.
- Keşif uzmanı.
- Askerî uzman.
- Ticaret uzmanı.
- Dengeli oyuncu.
- Düşük oturum sıklığına sahip oyuncu.

Ölçümler:

- 1., 7., 30. ve 90. günde kaynak bakiyesi.
- Bina yatırım geri ödeme süresi.
- Teknolojiye erişim süresi.
- İlk koloniye ulaşma zamanı.
- Filo üretim maliyeti ve kayıp telafisi.
- Kaynak fazlası ve darboğazı.
- Oyuncu arketipleri arasındaki güç farkı.

## 52.3 Savaş simülasyonu

Her gemi sınıfı diğerlerine karşı farklı filo oranlarıyla test edilir. Yalnızca 1v1 gemi değil, küçük/orta/büyük filo kombinasyonları da denenir.

Test çıktıları:

- Kazanma oranı.
- Kayıp değeri.
- Yakıt maliyeti.
- Savaş süresi.
- Gemi sınıfı aşırı kullanımı.
- Tek stratejinin dominant hâle gelmesi.
- Savunma maliyeti ile saldırı getirisi.
Hiçbir filo kompozisyonu bütün karşılaşmalarda üstün olmamalıdır. Karşı oyun seçenekleri bulunmalıdır.

## 52.4 Keşif simülasyonu

- Olay tekrar oranı.
- Oyuncu başına nadir eser akışı.
- Görev başına ortalama kaynak değeri.
- Keşif riskinden kaynaklanan filo kaybı.
- Hikâye zinciri tamamlama oranı.
- Aynı olay ailesinin aşırı sık görünmesi.
- Keşif uzmanı ile diğer oyuncu arketipleri arasındaki fark.

Keşif uzmanı daha fazla ve daha iyi bilgiye erişebilir; ancak nadir içeriğin tek sahibi olmamalıdır.

## 52.5 Yayın öncesi zorunlu kabul kriterleri

- Kaynak çoğaltma açığı bulunmamalı.
- Aynı görevin iki kez ödül vermesi engellenmeli.
- İstemci tarafında savaş sonucu manipüle edilememeli.
- Zamanlanmış görevler sunucu yeniden başladığında kaybolmamalı.
- Yedekten geri dönüş test edilmiş olmalı.
- Başlangıç ekonomisi hiçbir gezegen türünü zorunlu meta hâline getirmemeli.
- Mobil tarayıcıda temel oyun döngüsü tamamlanabilmeli.
- Yeni oyuncu öğreticiyi yardım almadan tamamlayabilmeli.
- Oyuncu bildirimleri kapattığında temel oyun ilerleyişi bozulmamalı.
- Kritik ekonomi ve savaş formülleri sürümlenmiş olmalı.

---

# 53. İlk sürüm kapsamı: dikey dilim ve MVP ayrımı

## 53.1 Dikey dilim (Vertical Slice)

Dikey dilim, tüm oyunun küçük ama uçtan uca çalışan örneğidir.

Mutlaka içermesi gerekenler:

- Hesap oluşturma ve giriş.
- Altı gezegen sınıfından seçim (ilk prototipte sınırlı sayıda seçim de kabul edilebilir).
- Kaynak üretim ve enerji.
- 6–8 temel bina.
- 8–10 temel araştırma.
- 4–6 gemi.
- Filo hareketi.
- En az 8 keşif olayı ve 1 kısa keşif zinciri.
- Basit savaş simülasyonu.
- Galaksi haritasının küçük bir bölümü.
- Rapor ve Chronicle kaydı.

Dikey dilim sonunda ekip oyunun ana vaadinin gerçekten eğlenceli olup olmadığını ölçebilmelidir.

## 53.2 MVP

Dikey dilim olumlu sonuç verirse MVP kapsamı genişletilir:

- 20–25 bina.
- 20–30 teknoloji.
- 8–10 gemi.
- 25–40 keşif olayı.
- 2–3 keşif zinciri.
- Birden fazla koloni.
- Temel NPC medeniyetleri.
- Basit ittifak ve ticaret.
- Güvenlik, analitik ve moderasyon araçları.

## 53.3 İlk büyük genişleme

- 40 bina kataloğunun tamamı.
- 50 teknoloji ağacı.
- 17 gemi ve gelişmiş modüller.
- Gelişmiş NPC siyaseti.
- Bölgesel pazarlar.
- Galaktik mega projeler.
- 100+ keşif olayı ve daha uzun uygarlık zincirleri.
- Sezon ve canlı içerik operasyonları.

Böylece ilk sürüm içerik şişkinliği yüzünden gecikmez; sistemler doğrulandıkça evren genişler.

---

# 54. Üretim ekibi ve sorumluluk matrisi

| İş alanı | Sorumlu rol | Teslimat |
|---|---|---|
| Ürün vizyonu ve kapsam | Product Owner / Game Director | Öncelik ve karar kaydı |
| Oyun mekaniği | Lead Game Designer | GDD, kurallar ve akışlar |
| Ekonomi dengesi | Economy Designer | Maliyet, üretim ve simülasyon |
| Savaş dengesi | Systems Designer | Gemiler, modüller ve savaş testleri |
| Keşif ve hikâye | Narrative / Content Designer | Olaylar, zincirler, NPC hikâyeleri |
| Backend | Backend Lead | API, veri modeli, görev motoru |
| Frontend | Frontend Lead | Browser UI ve harita |
| UI/UX | Product Designer | Akış, tasarım sistemi, kullanılabilirlik |
| Teknik operasyon | DevOps/SRE | Yayın, izleme, yedekleme |
| Kalite | QA Lead | Test planı ve yayın kapısı |
| Güvenlik | Security Engineer | Tehdit modeli ve güvenlik testleri |

Küçük ekipte bir kişi birden fazla rol üstlenebilir. Ancak tasarım, ekonomi, yazılım ve QA sorumlulukları isimlendirilmiş olmalıdır.

---

# 55. Geliştirme kararları ve açık sorular

Aşağıdaki kararlar prototip öncesinde kapatılmalıdır:

1. İlk sunucuda hedeflenen eşzamanlı oyuncu aralığı.
2. Başlangıç galaksisi ve sektör sayısı.
3. Kaynak üretimi ve bina maliyeti eğrilerinin simülasyon sonucu.
4. PvP'nin hangi bölgelerde ve hangi koşullarda mümkün olduğu.
5. Yeni oyuncu korumasının güç/yaş eşikleri.
6. İlk keşif içeriğinin kanonik hikâye akışı.
7. Pazarın global mi bölgesel mi başlayacağı.
8. İttifak üye limitleri ve ortak proje oy hakkı.
9. Sezonların tam süresi ve ödül yapısı.
10. Ürün adı ORVANTA için marka, alan adı ve ticari kullanım kontrolü.
11. İçerik moderasyonu ve topluluk kuralları.
12. Hedef platformlarda desteklenecek tarayıcı sürümleri.

Bu soruların hiçbiri tasarım belgesinde varsayımla gizlenmemelidir. Karar kaydında sahibi, tarihi, gerekçesi ve test yöntemi bulunmalıdır.

---

# 56. ORVANTA GDD v3.0 — Önceki sürümün ürün kararı

ORVANTA, OGame'in tarayıcı tabanlı strateji sadeliğini koruyan; ancak gezegen uzmanlaşması, modüler binalar, araştırma dalları, filo tasarımı, derin keşif zincirleri, oyuncu ekonomisi, diplomasi ve yaşayan galaksiyle genişleyen 2D bir strateji MMO'sudur.

Oyunun temel değeri pahalı 3D grafik veya sürekli çevrimiçi kalma zorunluluğu değildir. Temel değer; oyuncunun gezegenini inşa etmesi, gelişimini görmesi, filosunu bilinmeyene göndermesi, keşif raporunu merak etmesi, diğer oyuncularla anlamlı ilişkiler kurması ve galaksinin tarihine katkıda bulunmasıdır.

## Üretim sırası — değişmez öncelik

1. Ekonomi ve zamanlayıcıların doğruluğu.
2. Gezegen, bina ve araştırma döngüsü.
3. Filo, seyahat ve keşif.
4. Keşif zincirleri ve Chronicle.
5. Savaş, enkaz ve savunma adaleti.
6. Galaksi üretimi ve NPC medeniyetleri.
7. Ticaret, ittifak ve diplomasi.
8. Canlı dünya ve uzun vadeli içerik.
9. Ölçek, güvenlik, moderasyon ve operasyon.

**Nihai ürün vaadi:** Bir gezegenle başla. Kendi medeniyetini kur. Bilinmeyeni keşfet. Galaksinin tarihine iz bırak.

---

**v3.0 ana gövde sonu — v4.0 genişletmeleri aşağıdadır.**

---

# 57. Ek tasarım kararı: Kanonik ekonomi ve kaynak sözlüğü

Bu bölüm, önceki bölümlerde farklı aşamalarda geçen kaynak adlarını tek bir uygulama standardında birleştirir. Kod, arayüz, analitik ve içerik dosyalarında bu sözlük esas alınır.

## 57.1 Kanonik kaynak listesi

| Kaynak | Kod anahtarı | Depolanır mı? | Üretim yolu | Ana kullanım |
|---|---|---|---|---|
| Metal | `metal` | Evet | Madenler, geri dönüşüm, ticaret | Bina gövdeleri, gemi gövdeleri, istasyonlar |
| Crystal | `crystal` | Evet | Kristal tesisleri, rafinaj, ticaret | Elektronik, hassas modüller, araştırma altyapısı |
| Isotope | `isotope` | Evet | İzotop tesisleri, özel gezegenler, ticaret | Filo yakıtı, füzyon, ileri üretim |
| Quantum Data | `quantum_data` | Evet; veri kapasitesi sınırına tabi | Tarama, araştırma, veri arşivi, keşif | Araştırmalar, analiz, AI operasyonları |
| Exotic Matter | `exotic_matter` | Evet; düşük kapasite ve kontrollü akış | Anomali araştırması, ileri tesisler, özel görevler | Geç oyun teknolojileri ve mega projeler |
| Credits | `credits` | Evet | Sözleşmeler, ticaret, NPC görevleri, hizmetler | Pazar ücretleri, lojistik lisanslar ve oyuncular arası değer aktarımı |
| Ancient Relics | `ancient_relics` | Evet; koleksiyon/hesap defteri olarak | Antik keşifler ve sınırlı hikâye ödülleri | Benzersiz araştırma açılımları ve Chronicle koleksiyonları |

**Energy bir envanter kaynağı değildir.** Her gezegende anlık üretim ve tüketim dengesi olarak hesaplanır. Arayüzde enerji kapasitesi ve üretim/tüketim gösterilir ancak oyuncu başka gezegene enerji yığını taşımaz. Gerekirse enerji, ayrı bir bina/altyapı sistemiyle gezegenler arasında aktarılır.

**Nüfus bir harcanabilir kaynak değildir.** Nüfus; yaşam alanı kapasitesi, iş gücü ve koloni refahı değişkenleriyle modellenir. Oyuncu nüfusu bina inşaatında tüketmez.

**Credits oyun içi standart para birimidir; Orbits ise gerçek parayla alınan premium para birimidir.** Credits oyuncu ekonomisinde kullanılır. Orbits, mağaza avantajları ve hızlandırmalar için kullanılır; oyuncular arasında transfer edilemez ve Credits'e dönüştürülemez.

## 57.2 Önceki bölümlerle tutarlılık düzeltmesi

- Kaynak çubuğu sırası: `Metal → Crystal → Isotope → Quantum Data → Exotic Matter → Credits`.
- Ancient Relics ayrı bir koleksiyon/araştırma sekmesinde görünür; ana kaynak çubuğunda sürekli yer kaplamaz.
- Energy, enerji göstergesinde bulunur; kaynak deposunda bulunmaz.
- Bina maliyet tablolarında `D`, `Quantum Data` anlamına gelir.
- `Data` ifadesi API ve veritabanında tek başına kullanılmaz; `quantum_data` tercih edilir.
- Eski içeriklerde “Data” görüldüğünde geçiş katmanında `quantum_data` olarak eşlenir.

---

# 58. Oyuncu ilerleme eğrisi ve kilit açma modeli

Oyuncu gelişimi yalnızca puan ve bina seviyesinden oluşmamalı. İlerleme dört paralel eksende izlenir: **altyapı, bilim, erişim ve itibar**. Bu eksenler birbirini destekler fakat tek bir toplam seviye oyuncunun bütün gücünü temsil etmez.

## 58.1 Dört ilerleme ekseni

1. **Infrastructure:** Gezegen binaları, koloniler, tersaneler, lojistik ve nüfus kapasitesi.
2. **Science:** Araştırma seviyeleri, modüller, keşif araçları ve özel teknoloji açılımları.
3. **Reach:** Bilinen sistemler, keşfedilen rotalar, koloni erişimi ve yıldızlararası altyapı.
4. **Reputation:** NPC ilişkileri, ittifak katkısı, Chronicle başarıları ve diplomatik güven.

Bu eksenler birbiri yerine geçmez. Örneğin çok zengin bir sanayi oyuncusu otomatik olarak en iyi kâşif veya diplomat olmaz.

## 58.2 Teknoloji çağları

| Çağ | Oyuncu durumu | Açılan ana deneyim | Tasarım hedefi |
|---|---|---|---|
| T0 — Founding | Tek ana gezegen | Temel kaynak, enerji, ilk bina | Oyuncuya ekonomi mantığını öğretmek |
| T1 — Industrial | İlk üretim zinciri | Rafinaj, robotik, temel tersane | İlk anlamlı optimizasyon kararı |
| T2 — Orbital | Yörünge altyapısı | Uzay limanı, keşif gemisi, tarama | İlk filo ve ilk keşif |
| T3 — Interstellar | Yıldızlararası erişim | Koloni gemisi, uzak rotalar, ilk NPC temasları | Galaksinin büyüklüğünü açmak |
| T4 — Quantum | İleri bilim | Kuantum iletişim, anomali araştırması | Keşif ile teknoloji bağını kurmak |
| T5 — Galactic | Çoklu sistem uygarlığı | İttifak projeleri, bölgesel nüfuz | Sosyal ve ekonomik derinlik |
| T6 — Legacy | Uzun vadeli imparatorluk | Mega yapılar, tarihî keşifler, gelişmiş diplomasi | Yıllara yayılan hedefler |

Çağlar sadece toplam puanla açılmaz. Her çağ için en az bir altyapı, bir bilim ve bir keşif/erişim şartı bulunur. Bu, tek bir kaynağa yatırım yaparak bütün oyunu atlamayı önler.

## 58.3 Kilit açma ilkeleri

- Yeni özellik açıldığında oyuncuya ne işe yaradığı, maliyeti ve neden önemli olduğu açıklanır.
- Kritik sistemler aynı anda açılmaz; arayüz ve karar yükü kademeli büyür.
- Kilitler yalnızca bekleme süresiyle açılmaz; araştırma, keşif veya altyapı koşulu gerektirir.
- Oyuncu kaçırdığı bir hikâye görevi nedeniyle kalıcı teknoloji kaybetmez. Ana hikâye zincirleri tekrar erişilebilir olmalı; nadir ilk keşif unvanı ayrı tutulabilir.
- Bir uzmanlık yoluna erken yatırım yapmak diğer yolları sonsuza kadar kapatmamalı. Yeniden uzmanlaşma mümkün olmalı ancak ücretsiz ve anlık olmamalı.

## 58.4 Uzmanlaşma ve yeniden yönelme

Oyuncu medeniyet politikasında üç aktif odak seçebilir: **Industry, Science, Exploration, Military, Trade, Diplomacy**. Bir odak seçimi küçük ve açık bonuslar verir; diğer oyun alanlarını kapatmaz.

- İlk uzmanlık seçimi öğretici sonrasında ücretsizdir.
- Sonraki yön değişiklikleri bir geçiş süresi ve sınırlı Credits/oyun içi kaynak maliyeti taşır.
- Değişim sırasında binalar, gemiler veya araştırmalar silinmez.
- Aynı anda bütün odak bonuslarını biriktirmek mümkün olmaz.
- Seçim ekranı bonus ve fırsat maliyetini önceden gösterir.

---

# 59. Oyuncu yaşam döngüsü ve gerçek oturum tasarımı

ORVANTA'nın tarayıcı strateji yapısı kısa ve orta uzunlukta oturumları desteklemeli. Oyuncu beş dakikada anlamlı bir karar verebilmeli; daha uzun kaldığında ise derin yönetim, keşif ve sosyal içerik bulabilmeli.

## 59.1 Oturum tipleri

| Oturum | Süre hedefi | Örnek işler | Oyuncunun aldığı değer |
|---|---:|---|---|
| Hızlı kontrol | 2–5 dakika | Kaynak bakışı, kuyruk onayı, rapor okuma | İmparatorluğun durumunu anlama |
| Yönetim | 5–15 dakika | Bina, araştırma, üretim ve lojistik planlama | Verim ve ilerleme |
| Operasyon | 10–25 dakika | Keşif planı, filo doktrini, pazar sözleşmesi | Stratejik karar |
| Sosyal | 5–30 dakika | İttifak toplantısı, diplomasi, ortak proje | Aidiyet ve koordinasyon |
| Derin planlama | 20–45 dakika | Koloni tasarımı, teknoloji rotası, ekonomi optimizasyonu | Ustalık ve uzun vadeli hedef |

Bu süreler oyuncuya zorunlu görev veya seans hedefi olarak gösterilmez. Bunlar UX tasarım ve kullanılabilirlik testleri için hedef aralıklardır.

## 59.2 Oyuncu her girişte ne görür?

Empire Overview ekranı aşağıdaki sırayı izler:

1. **Önemli durum:** Tamamlanan inşaat, araştırma, filo dönüşü veya kritik olay.
2. **Kaynak özeti:** Üretim, tüketim, depo doluluğu ve enerji dengesi.
3. **Aktif görevler:** Filo görevleri, keşifler, ticaret sözleşmeleri ve zamanlayıcılar.
4. **Karar bekleyen işler:** Oyuncunun müdahalesi anlamlı olan, süresi dolmamış tercihler.
5. **Uzun vadeli hedef:** Bir sonraki koloni, araştırma veya ittifak projesi.
6. **Galaksi gelişmesi:** Oyuncunun takip ettiği bölgelerde önemli değişim.

Tamamlanan her işlem için oyuncuya bildirim göndermek yerine, ilgili olaylar özetlenir. Önemsiz olaylar sessizce aktivite akışına yazılır.

## 59.3 Oyuncu hedefleri

Her oyuncuya aynı görev listesi dayatılmaz. Hedef sistemi üç kaynaktan görev önerir:

- **Personal Goals:** Oyuncunun seçtiği bina, teknoloji, koloni veya filo hedefi.
- **World Opportunities:** Keşfedilen sinyal, NPC talebi veya bölgesel ekonomi fırsatı.
- **Alliance Projects:** İttifakın ortak hedefleri.

Oyuncu aynı anda en fazla üç ana hedefi sabitleyebilir. Diğer görevler arşivde bulunabilir. Bu, ekranın sürekli yapılacaklar listesine dönüşmesini önler.

## 59.4 Geri dönüş deneyimi

Oyuncu birkaç gün sonra giriş yaptığında cezalandırıcı bir kayıp listesiyle karşılaşmamalı. Bunun yerine:

- Tamamlanan işlemler kronolojik özetlenir.
- Devam eden işlerin kalan süreleri gösterilir.
- Depo doluluğu ve enerji durumu açıklanır.
- Kritik saldırı veya anlaşma olayları ayrı işaretlenir.
- Oyuncu kaçırdığı sınırlı günlük ödüller nedeniyle güç kaybetmez.
- Geri dönüş için küçük bir “nerede kalmıştın?” özeti sunulur.

---

# 60. Çevrimdışı güvenlik, filo ve PvP adaleti

ORVANTA gerçek zamanlı bir galaksi olmalı; ancak çevrimdışı kalmak tek başına cezalandırıcı bir deneyim yaratmamalıdır. PvP'nin riski bulunur, fakat riskin kapsamı anlaşılır, sınırlandırılmış ve hazırlıkla yönetilebilir olmalıdır.

## 60.1 Koruma katmanları

### Yeni oyuncu koruması

- Öğretici tamamlanana ve başlangıç koruma koşulları karşılanana kadar yeni oyuncu saldırıya hedef olamaz.
- Korumanın biteceği koşullar önceden açıklanır.
- Koruma, oyuncu kendisi saldırgan bir eylem başlattığında otomatik olarak tamamen kalkmak yerine, eylemin hedef ve bölge kapsamına göre değerlendirilir.
- Çok güçlü hesapların yeni oyuncuları dolaylı hesaplarla sömürmesini önlemek için güç ve hesap yaşı birlikte değerlendirilir.

### Kaynak koruması

- Her gezegende **Protected Storage** miktarı bulunur.
- Depoda korunan kaynaklar yağmalanamaz.
- Koruma miktarı bina ve teknolojiyle artırılır; gerçek para karşılığında doğrudan alınamaz.
- Saldırı raporu saldırı öncesi ve sonrası kaynak durumunu açıkça gösterir.

### Filo koruması

Filo durumları açıkça ayrılır:

- **Docked:** Ana uzay limanında korumalı bekleyen gemiler. Gezegen saldırısı bunları otomatik olarak yok etmez.
- **On Mission:** Görevdeki filolar, görev riskine ve önceden ayarlanmış protokole tabidir.
- **Orbit Defense:** Savunma görevindeki filolar ilgili sistemde saldırıya katılabilir.
- **Transit:** Seyahat hâlindeki filolar, rota ve tarama kurallarına göre tespit edilebilir.
- **Recovery:** Savaş sonrası kurtarma/onarım sürecindeki gemiler.

Docked filo güvende olduğu için savunma değersizleşmez: saldırgan kaynak depolarını, savunma platformlarını veya bölgesel kontrolü hedefleyebilir; ancak oyuncu çevrimdışı diye ana filosu otomatik olarak silinmez.

## 60.2 PvP bölge türleri

| Bölge | PvP davranışı | Tasarım amacı |
|---|---|---|
| Core Systems | Sınırlı/korumalı PvP | Yeni oyuncu ve temel ekonomi güvenliği |
| Frontier Systems | Açık ama kurallı PvP | Risk ve keşif ödülünü dengelemek |
| Contested Systems | İlan edilmiş çatışma ve bölgesel hedefler | İttifak rekabeti |
| Anomaly Zones | Görev bazlı tehlike ve PvE/PvP karışımı | Yüksek riskli keşif |
| Alliance Territory | Anlaşma ve savaş durumuna göre | Diplomatik sınırlar |

Bölgenin PvP kuralı haritada ve görev onayında görünür. Oyuncu hangi varlıkların risk altında olduğunu bilmeden saldırı veya keşif göndermez.

## 60.3 Savaş kaybı sınırları

- Gezegenin temel binaları kalıcı olarak yok edilemez; saldırı bazı tesisleri geçici devre dışı bırakabilir.
- Yeni oyunculara karşı kaynak yağması düşük üst sınıra tabidir.
- Savaş gemisi kayıpları gerçek risk taşır; ancak kurtarma kapsülleri, enkaz ve onarım ekonomisi kaybın tamamını anlamsızlaştırmadan geri dönüş yolu sunar.
- Aynı hedefe kısa aralıkta tekrar saldırı için azalan getiri ve koruma penceresi uygulanır.
- Saldırganın ve savunmacının savaş raporları aynı simülasyon kaydına dayanır.
- Savaş sonrası kayıp telafisi gerçek para ile satın alınamaz.

## 60.4 Saldırı uyarıları ve otomasyon

Oyuncu aşağıdaki otomasyon kurallarını seçebilir:

- Belirli filo türü için geri çekilme eşiği.
- Kargo kapasitesi dolduğunda dönüş.
- Bilinmeyen düşman gücü belirli eşiği aşarsa keşif görevini sonlandırma.
- Koloniye saldırı tespit edildiğinde ittifak savunma çağrısı.
- Docked filo için varsayılan savunma tutumu.

Otomasyon sonucu değiştiren gizli AI değildir; oyuncunun önceden tanımladığı açık kuralları uygular.

---

# 61. Keşif motoru: olasılık, adalet ve içerik tekrarını kontrol etme

Keşif merak oluşturmalı; fakat oyuncu sistemin tamamen keyfî veya manipülatif olduğunu düşünmemelidir.

## 61.1 Keşif sonucu katmanları

Her görev önce bir **encounter family** seçer, sonra uygun olay havuzundan sonuç üretir. Uygunluk; bölge tipi, araştırma seviyesi, filo kompozisyonu, önceki ipuçları, görev türü ve oyuncunun hazırlığına bağlıdır.

Örnek olay aileleri:

- Resource Discovery
- Signal Detection
- Derelict Recovery
- Ancient Site
- Scientific Anomaly
- Civilian Rescue
- First Contact
- Hostile Encounter
- Navigation Hazard
- Story Clue

## 61.2 Başlangıç ağırlık hedefleri

Aşağıdaki değerler yalnızca ilk prototipte olay ailelerinin göreli sıklığını ayarlamak için kullanılır. Tek tek nadir ödül şansı olarak yorumlanmamalıdır.

| Olay ailesi | Başlangıç ağırlığı |
|---|---:|
| Kaynak/veri bulgusu | %24 |
| Sinyal ve rota ipucu | %18 |
| Bilimsel anomali | %14 |
| Enkaz/kayıp gemi | %12 |
| Antik alan | %10 |
| Sivil kurtarma/yardım | %8 |
| NPC/ilk temas | %6 |
| Düşmanca karşılaşma | %5 |
| Navigasyon/çevresel tehlike | %3 |

Bu tablo yalnızca örnek normalleştirilmiş dağılımdır. Olay uygunluğu yoksa ağırlıklar tekrar normalize edilir. Aynı oyuncuya aynı kısa olayın art arda gelmesini azaltan bir çeşitlilik filtresi uygulanır.

## 61.3 Şansın açıklanması

- Oyuncu görev göndermeden önce risk sınıfını görür.
- Keşif modüllerinin hangi olay türlerini algılayabildiği açıklanır.
- Gizli garanti ödül yoktur.
- Çok nadir ilk keşiflerin varlığı ve ilk keşif ödülünün niteliği açıklanabilir; tam koordinat gizli kalabilir.
- Nadir olayların şansı gerçek parayla artırılamaz.
- Keşif sonucu oyuncu kimliğine göre keyfî biçimde ayarlanmaz.

## 61.4 Korunmuş rastgelelik

Her görev için sunucu tarafından bir `mission_seed` üretilir. Seed ve kullanılan kural sürümü savaş/keşif raporu ile ilişkilendirilir. Böylece destek ekibi olay sonucunu yeniden üretebilir. Oyuncuya seed'in kendisi gösterilmek zorunda değildir; ancak görev sürümü ve rapor kimliği saklanır.

İçerik çeşitliliği amacıyla yakın geçmişe bakan bir tekrar azaltma filtresi bulunur. Bu filtre ödül miktarını oyuncu harcamasına, ödeme durumuna veya günlük giriş serisine göre değiştiremez.

## 61.5 Kayıp ve geri dönüş

- Görev kaybı mümkün ama her başarısız görev tüm filonun yok olması anlamına gelmez.
- Görev risk seviyesi gönderim öncesi açıklanır.
- Kurtarma, enkaz toplama, veri kurtarma veya alternatif araştırma sonucu sunulabilir.
- Bir hikâye zincirinin ana ipucu kalıcı olarak kaybolmaz; sonraki görev veya başka bir kaynak yoluyla tekrar elde edilebilir.

---

# 62. Yaşayan galaksi olayları ve sezon tasarımı

Galaksi kalıcıdır. Sezonlar oyuncunun gezegenini, araştırmasını ve kalıcı imparatorluğunu sıfırlamaz.

## 62.1 Etkinlik ritmi

| Katman | Örnek ritim | Örnek içerik |
|---|---|---|
| Mikro olay | Birkaç günlük pencere | Bölgesel sinyal, ticaret talebi, kısa NPC olayı |
| Haftalık operasyon | Haftalık | İttifak keşfi, enkaz kurtarma, araştırma desteği |
| Aylık galaktik hikâye | Aylık | NPC hareketi, anomali, siyasi kriz |
| Büyük sezon | 10–12 hafta | Yeni sektör, ortak gizem, yeni Chronicle dönemi |
| Kalıcı içerik | Sürekli | Keşif zincirleri, koloniler, araştırmalar, mega projeler |

Bunlar canlı operasyon planı için başlangıç ritimleridir; her oyuncunun her etkinliğe katılması gerekmez.

## 62.2 Sezonun oyuncuya verdiği değer

Sezonlar şu ödülleri sunabilir:

- Kozmetik amblem ve profil çerçevesi.
- Chronicle başarı kaydı.
- İttifak tarihçesinde sezon katkısı.
- Yeni keşif hikâyesi.
- Sınırlı süreli ama güç vermeyen dekoratif yapı görünümü.
- Sezon sonunda kişisel ve ittifak özeti.

Ücretsiz Chronicle ödülleri doğrudan savaş gücü veya kalıcı kaynak üstünlüğü sağlamaz. Premium Chronicle hattı, v9.0 monetizasyon kurallarına uygun biçimde önceden açıklanmış sınırlı kaynak ve hızlandırma öğeleri içerebilir.

## 62.3 Kalıcı evren ve yeni sektörler

Yeni sektör açıldığında eski sektörler silinmez. Yeni oyuncular için farklı başlangıç kümeleri veya nüfus dengesi gözeten yeni alanlar oluşturulabilir. Sektörler arası geçiş, geç oyun teknolojisi veya galaktik kapı sistemiyle sağlanır.

Yeni sektör açılışının amacı eski oyuncuyu daha güçlü kılmak değil, yeni oyuncuların da keşif ve koloni alanı bulmasını sağlamaktır.

## 62.4 İçerik takvimi ilkeleri

- Her etkinlik için başlangıç ve bitiş tarihi önceden gösterilir.
- Gerçek hayat zorunlulukları nedeniyle kaçırılan etkinlikler kalıcı güç kaybı yaratmaz.
- Etkinlik tekrarları farklı görev varyasyonları ve hikâye sonuçları getirir.
- Etkinlik ekibi içerik kalite kontrolü, ekonomi etkisi ve sunucu yükünü yayından önce değerlendirir.

---

# 63. Para kazanma, mağaza ve ekonomik adalet

ORVANTA'nın mağazası kozmetik ürünleri ve doğrudan rekabet avantajı sağlayan Pay-to-Win ürünlerini birlikte sunar. Ürünlerin etkisi açık, ölçülebilir ve sunucu tarafından uygulanır.

## 63.1 Satılabilir öğeler

- Gemi kaplamaları, gezegen temaları, uzay istasyonu görünümleri ve profil/ittifak kimlik ürünleri.
- Metal, Crystal, Isotope ve sınırlı miktarda ileri oyun kaynak paketleri.
- İnşaat, araştırma ve gemi üretim hızlandırmaları.
- Süreli üretim ve araştırma güçlendirmeleri.
- Sınırlı ek yönetim/üretim yuvaları.
- Açıkça statü belirtilen prototip gemi modülleri ve tek savaşlık taktik güçlendirmeleri.
- Premium para birimi içeren üyelik ve sezon paketleri.

## 63.2 Satışa kapalı veya kısıtlı öğeler

Aşağıdakiler ilk sürümde satılmamalıdır:
- Gerçek para karşılığında oyuncular arasında serbestçe transfer edilebilen kaynak veya premium para birimi.
- Ücretli rastgele sandıklar ve açıklanmayan olasılıklarla verilen savaş gücü.
- Yeni oyuncu korumasını satın alarak aşma.
- Sınırsız ve üst üste biriken saldırı/kalkan bonusları.
- Oyuncunun hesabını veya rakiplerinin özel verilerini doğrudan ele geçiren ürünler.

## 63.3 Premium üyelik

Premium üyelik hem kozmetik hem de önceden açıklanan gelişim avantajları içerebilir. Üyelik avantajlarının tamamı mağaza ekranında listelenmeli; üyelik sona erdiğinde kalıcı satın alınmış kozmetikler korunmalı, dönemsel güçlendirmeler dönem sonunda bitmelidir.

## 63.4 Rekabet adaleti

Pay-to-Win bir ürün kararıdır; fakat oyun ekonomisini veya oyuncu topluluğunu kontrolsüz biçimde bozmasına izin verilmez. Satın alan ve almayan oyuncuların başarı farkları; hesap yaşı, oyun süresi, ittifak, deneyim ve bölge gibi değişkenler kontrol edilerek izlenir. Açık turnuvalarda ve prestij liglerinde ücretli savaş güçlendirmeleri kapatılabilir.

## 63.5 Mağaza güveni

- Fiyat, ürünün etkisi, süresi ve limitleri satın almadan önce açıklanır.
- Satın alma geçmişi ve makbuz oyuncu tarafından görüntülenebilir.
- İade ve ödeme itirazları için destek akışı bulunur.
- Harcama panosu ve isteğe bağlı kişisel limitler sağlanır.
- Çocuk ve genç oyuncular için yerel mevzuata uygun koruma uygulanır.


# 64. Topluluk, diplomasi, moderasyon ve oyuncu güvenliği

Bir galaktik MMO'nun sosyal sistemleri yalnızca sohbet kutusundan ibaret değildir. İttifaklar, ticaret ve diplomasi gerçek kişiler arasında etkileşim oluşturduğu için güvenlik ve moderasyon ilk günden tasarlanmalıdır.

## 64.1 İletişim alanları

- Global duyuru kanalı.
- Sektör kanalları.
- İttifak sohbeti.
- Özel mesaj.
- Ticaret teklifleri.
- Diplomatik anlaşma kayıtları.
- Savaş/operasyon koordinasyonu.

Her kanal için ayrı izin, engelleme, raporlama ve moderasyon araçları bulunur.

## 64.2 Moderasyon araçları

- Oyuncuyu sessize alma ve engelleme.
- Mesajı raporlama.
- İttifak yöneticisine bildirme.
- Spam ve otomatik mesaj sınırları.
- Hakaret, tehdit ve kişisel bilgi paylaşımı için kural uygulaması.
- Moderasyon kararları için denetim kaydı.
- İtiraz/inceleme süreci.

Otomatik filtreler yalnızca ilk sinyal ve önceliklendirme amacıyla kullanılmalı; ağır yaptırımlar için insan incelemesi ve itiraz yolu bulunmalıdır.

## 64.3 İttifak güvenliği

- İttifak kasasından büyük çekimler çoklu onay gerektirir.
- Lider transferi kayıt altına alınır.
- Yeni üye için hassas yetkiler bekleme süresiyle açılır.
- Yönetici rolleri en az ayrıcalık ilkesiyle atanır.
- İttifak içi sözleşmeler ve kaynak transferleri sonradan denetlenebilir.

## 64.4 Taciz ve hedefli saldırı önlemleri

- Aynı oyuncuya sürekli saldırı azalan getiri veya geçici koruma penceresi oluşturur.
- Sohbet engelleme, saldırı ve mesaj engellemeden bağımsız çalışır.
- Oyuncu gerçek kimlik, adres, telefon veya benzeri kişisel bilgileri paylaşmaya teşvik edilmez.
- Tehdit, doxxing, hedefli taciz ve hesap çalma girişimleri için hızlı moderasyon hattı bulunur.

---

# 65. Analitik, ürün metrikleri ve deneme sistemi

Analitik sistemi yalnızca oyuncunun ne kadar süre çevrimiçi kaldığını ölçmemelidir. Oyuncunun sistemleri anlayıp anlamadığı, kararların eğlenceli olup olmadığı ve oyunun adil algılanıp algılanmadığı ölçülmelidir.

## 65.1 Kuzey yıldızı metriği

Önerilen North Star Metric:

**Haftalık Anlamlı Medeniyet Eylemi (WMEA):** Bir oyuncunun haftada tamamladığı veya başlattığı anlamlı, oyuncu kararı içeren eylemlerin sayısı ve çeşitliliği.

Anlamlı eylem örnekleri:
- Bir bina yatırımı yapmak.
- Bir araştırma seçmek.
- Keşif görevi hazırlamak veya raporunu incelemek.
- Koloni kurmak veya geliştirmek.
- Ticaret sözleşmesi yapmak.
- İttifak projesine katkı vermek.
- Diplomatik karar almak.

Sadece giriş yapmak, sayfa yenilemek veya bildirim açmak anlamlı eylem sayılmaz.

## 65.2 Zorunlu metrik grupları

| Grup | Metrik örnekleri | Kullanım |
|---|---|---|
| Edinim | Kayıt, kanal, kurulum dönüşümü | Oyuncunun nasıl geldiğini anlamak |
| Aktivasyon | İlk bina, ilk araştırma, ilk keşif | Öğreticinin çalışıp çalışmadığını görmek |
| Retention | D1/D7/D30 geri dönüş | Uzun vadeli değeri ölçmek |
| Ekonomi | Kaynak arz/talep, depo doluluğu, fiyat | Enflasyon ve kıtlık riskini bulmak |
| Keşif | Görev tamamlama, olay çeşitliliği, zincir ilerleme | Keşif tasarımını geliştirmek |
| Sosyal | İttifak katılımı, ticaret, ortak proje | Topluluk değerini anlamak |
| Adalet | PvP kayıp oranı, güç farkı, şikâyet | Rekabet güvenini ölçmek |
| Sağlık | Bildirim kapatma, oturum aşırılığı, memnuniyet | Zorlayıcı tasarımdan kaçınmak |
| Teknik | Hata, gecikme, görev gecikmesi | Hizmet kalitesini izlemek |

## 65.3 A/B testi kuralları

- Deneyler savaş adaleti veya oyuncu kaynaklarını gizlice değiştiremez.
- Deney grubuna göre ekonomi kuralı değişiyorsa açık denetim ve kontrollü test ortamı gerekir.
- Önceden belirlenmiş hipotez, başarı metriği ve durdurma kriteri bulunur.
- Küçük örneklemden kesin sonuç çıkarılmaz.
- Test bitince karar ve sonuç tasarım günlüğüne kaydedilir.
- Etik ve gizlilik gereksinimleri deney tasarımından önce incelenir.

## 65.4 Başlangıç hedefleri

D1/D7/D30 için sektör ortalaması gibi doğrulanmamış sayılar kesin başarı kriteri olarak yazılmamalıdır. İlk kapalı testte başlangıç tabanı ölçülür, sonra ürünün kendi kohortları üzerinden hedefler belirlenir. Her hedef oyuncu memnuniyeti ve adalet metrikleriyle birlikte değerlendirilir.

---

# 66. Gizlilik, güvenlik ve hile önleme

## 66.1 Güven sınırı

İstemci hiçbir zaman oyun sonucunun otoritesi değildir. Kaynak, bina, araştırma, hareket, keşif, pazar ve savaş işlemleri sunucu tarafından doğrulanır.

## 66.2 Kritik kontroller

- Güvenli parola saklama ve oturum yönetimi.
- Çok faktörlü doğrulama seçeneği.
- Rate limiting ve bot/otomasyon tespiti.
- CSRF, XSS, SQL injection ve yetki yükseltme korumaları.
- İstek idempotency anahtarları.
- Pazar işlemlerinde atomik kaynak kilidi.
- Görev ödüllerinde tek seferlik işlem kimliği.
- Yönetici işlemlerinde audit log.
- Şüpheli kaynak akışında anomali tespiti.
- Yedekleme ve geri yükleme tatbikatı.

## 66.3 Bot politikası

Erişilebilirlik için makul arayüz otomasyonu ile oyunu insan olmadan oynayan, kaynak çoğaltan, pazar manipüle eden veya sunucuya aşırı yük bindiren botlar birbirinden ayrılmalıdır. Resmî API veya otomasyon özelliği ileride sunulursa hız ve izin sınırları açıkça belgelenmelidir.

## 66.4 Gizlilik

- Yalnızca ürün için gerekli veriler toplanır.
- Analitik verileri mümkün olduğunda takma kimlikli tutulur.
- Sohbet ve güvenlik kayıtlarına erişim yetki ve süreyle sınırlandırılır.
- Veri saklama ve silme politikası hazırlanır.
- Kullanıcı hesap güvenliği ve gizlilik ayarlarına erişebilir.
- Türkiye, AB ve hedef pazarlardaki ilgili veri koruma yükümlülükleri hukuk incelemesinden geçirilir; bu belge tek başına hukuki uygunluk onayı değildir.

---

# 67. Erişilebilirlik, yerelleştirme ve web performansı

## 67.1 Erişilebilirlik

- Renk tek başına durum anlatmak için kullanılmaz; ikon ve metin de bulunur.
- Klavye ile navigasyon desteklenir.
- Görünür odak göstergesi bulunur.
- Metin ve arka plan kontrastı okunabilir olmalıdır.
- Hareket azaltma tercihine saygı duyulur.
- Zamanlayıcılar yalnızca renk değişimiyle anlatılmaz.
- Ekran okuyucu için anlamlı etiketler kullanılır.
- Mobil dokunma alanları yeterli büyüklükte tasarlanır.

## 67.2 Yerelleştirme

İlk dil Türkçe veya İngilizce olarak seçilebilir; ancak içerik sistemi çok dilli çalışacak şekilde kurulmalıdır. Metinler kod içine gömülmez; locale dosyaları ve içerik kimlikleriyle yönetilir.

- Tarih ve saat kullanıcı yerel ayarına göre gösterilir.
- Sunucu zamanı UTC tutulur.
- Sayı ve kaynak biçimleri yerelleştirilir.
- İsimler, koordinatlar ve özel kodlar yerelleştirmeden etkilenmez.
- Hikâye diyalogları bağlamı korunarak çevrilir.
- Çeviri değişiklikleri içerik sürümüne bağlanır.

## 67.3 Performans bütçesi

İlk web sürümü için başlangıç hedefleri:

- Ana oyun ekranı düşük/orta donanımlı cihazlarda hızlı yüklenmeli.
- Galaksi haritası binlerce nesneyi aynı anda DOM düğümü olarak çizmemeli; Canvas/WebGL gerekmeden Canvas 2D veya kümelenmiş SVG kullanılabilir.
- Büyük tablolar sanallaştırılmalı.
- Görseller WebP/AVIF ve uygun boyutlarla sunulmalı.
- Kritik yönetim işlemleri düşük bant genişliğinde çalışmalı.
- Mobil tarayıcıda yatay taşma ve çok küçük kontrol alanı olmamalı.
- Ağ kesintisinde oyuncunun son onaylı durumu korunmalı ve işlem sonucu belirsiz bırakılmamalı.

## 67.4 Görsel sistem

- Ana arka plan: deep navy / dark space blue.
- Birincil vurgu: cyan ve electric blue.
- Nadirlik vurgusu: ölçülü gold.
- Uyarı: kontrollü amber/red.
- Arayüz: kart, tablo, kaynak çubuğu, sekme ve ilerleme çubuğu ağırlıklı.
- Gezegen ve gemi görselleri: statik 2D illüstrasyonlar ve hafif CSS durum animasyonları.
- 3D model, gerçek zamanlı ışıklandırma veya sinematik sahne MVP gereksinimi değildir.

---

# 68. İçerik operasyonu ve araçlar

Canlı bir galaksi, her yeni olay için kod dağıtımı gerektirmemelidir. İçerik ekibi görev, NPC diyalogu, keşif olayı ve galaktik etkinliği kontrollü bir editör üzerinden hazırlayabilmelidir.

## 68.1 İçerik editörü gereksinimleri

- Olay kimliği ve sürüm numarası.
- Başlık, özet ve çok dilli metin alanı.
- Olay ailesi ve uygunluk koşulları.
- Ön koşullar ve sonraki olay bağlantıları.
- Ödül, risk ve kayıp tanımları.
- Görsel/ikon referansı.
- Yayın başlangıç/bitiş tarihi.
- Test simülasyonu ve önizleme.
- Yayın onayı ve geri alma.
- İçerik değişiklik geçmişi.

## 68.2 Yayın öncesi içerik kontrolü

- Ödülün ekonomi üzerindeki etkisi simüle edilir.
- Görevin yeni oyuncuya uygunluğu kontrol edilir.
- Bir hikâye zincirinin erişilemez düğümü kalmadığı doğrulanır.
- Çeviri ana dillerde gözden geçirilir.
- Erişilebilirlik metinleri ve ikonları bulunur.
- Etkinliğin bitişinde oyuncu ödülünün kaybolmadığı test edilir.
- Aynı oyuncuya tekrar sıklığı ve içerik çeşitliliği ölçülür.

---

# 69. Yatırım ve ekip planı: grafik yerine sistem derinliği

Bu bölüm bütçe teklifi değildir; yatırım önceliği ve kaynak tahsis çerçevesidir. Gerçek maliyet; ekip lokasyonu, ücret seviyesi, hizmet sağlayıcı, oyuncu sayısı ve destek kapsamına göre hesaplanmalıdır.

## 69.1 Geliştirme emeği dağılımı

| Alan | İlk prototipte emek payı önerisi | Neden |
|---|---:|---|
| Backend ve oyun simülasyonu | %25 | Ekonomi, zamanlayıcı, savaş ve keşif güvenilirliği |
| Game design ve dengeleme | %18 | Sistemlerin birlikte çalışması |
| Frontend ve UX | %18 | Tarayıcı deneyimi ve hızlı yönetim |
| Keşif/hikâye/içerik | %12 | Ürünün farklılaştırıcı keşif kimliği |
| QA, güvenlik ve otomasyon | %12 | Ekonomi açığı ve veri kaybını önleme |
| DevOps ve gözlemlenebilirlik | %8 | Yayın ve operasyon güvenilirliği |
| 2D görsel varlıklar | %7 | Tutarlı marka ve okunabilir arayüz |

Bu yüzdeler başlangıç planlama varsayımıdır; gerçek ekip ve takvim analizinden sonra revize edilir.

## 69.2 Küçük ekip seçeneği

İlk prototip için 4–6 kişilik çekirdek ekip yeterli olabilir:

- 1 lead/full-stack developer.
- 1 backend/game systems developer.
- 1 frontend developer.
- 1 game designer/economy designer.
- 1 UI/UX ve 2D görsel tasarımcı (tam veya yarı zamanlı).
- QA/DevOps desteği gerektiğinde uzman katkısıyla sağlanır.

Bu yapı ilk dikey dilimi üretmek içindir; tam ölçekli canlı MMO operasyonu için daha geniş ekip ve destek gerekir.

## 69.3 Genişleme ekibi

Kapalı beta ve ilk genişleme öncesi şu roller eklenebilir:

- Dedicated QA automation.
- Data/balance analyst.
- Narrative/content designer.
- Community and moderation lead.
- SRE/DevOps.
- Localization QA.
- Customer support.

## 69.4 Önce para harcanacak yerler

1. Çalışan dikey dilim ve oyun döngüsü doğrulaması.
2. Sunucu tarafı ekonomi ve görev motoru.
3. Ekonomi simülatörü ve QA otomasyonu.
4. Keşif içerik sistemi ve editör.
5. Kullanılabilir arayüz ve mobil web performansı.
6. Güvenlik, yedekleme ve operasyon.
7. Görsel varlıkların tutarlı ama ekonomik üretimi.

Pahalı 3D sahneler, özel animasyon motorları ve büyük sinematik videolar ilk yatırım önceliği değildir.

---

# 70. Ekonomi simülatörü: üretim öncesi zorunlu doğrulama

Ekonomi sadece tasarım tablosunda dengeli görünerek onaylanamaz. Oyuncuların farklı davranışlarını simüle eden, oyun istemcisinden bağımsız bir **headless economy simulator** geliştirilmelidir.

## 70.1 Simülasyon profilleri

En az altı ajan profili kullanılmalıdır:

1. **Industrialist:** Kaynak ve üretim binalarına öncelik verir.
2. **Researcher:** Araştırma ve Quantum Data üretimini optimize eder.
3. **Explorer:** Keşif gemisi, tarama ve hikâye zincirlerine yatırım yapar.
4. **Military:** Tersane, filo ve savunmaya yatırım yapar.
5. **Trader:** Pazar, lojistik ve üretim uzmanlaşmasına odaklanır.
6. **Balanced:** Bütün alanlarda dengeli ilerler.

Ajanlar kusursuz oyuncu gibi davranmamalı. Bazı kaynakları yanlış zamanda harcama, kuyrukları boş bırakma veya fırsatları kaçırma gibi gerçekçi davranış varyasyonları bulunmalıdır.

## 70.2 Simülasyon kapsamı

- 1, 7, 30, 90 ve 180 günlük ilerleme.
- Farklı başlangıç gezegenleri.
- Tek ve çok kolonili hesaplar.
- Farklı aktif oturum sıklıkları.
- Pazar bulunan ve bulunmayan senaryolar.
- İttifak desteği olan ve olmayan senaryolar.
- Kaynak bolluğu, kıtlık ve fiyat şokları.
- Filo kaybı ve onarım senaryoları.
- Keşif ödülü dağılımı.
- Yeni oyuncu ve eski oyuncu arasındaki güç farkı.

## 70.3 Çıktı metrikleri

| Metrik | Kontrol sorusu |
|---|---|
| Resource stock distribution | Kaynaklar birkaç oyuncuda aşırı mı birikiyor? |
| Building payback | Yatırım geri dönüşleri mantıklı mı? |
| Research unlock time | Teknoloji açılımları çok erken/geç mi? |
| Fleet replacement cost | Savaş kaybı telafi edilebilir mi? |
| Market liquidity | Her kaynak için alıcı/satıcı bulunuyor mu? |
| New/old player gap | Yeni oyuncunun rekabete katılma yolu var mı? |
| Exploration reward variance | Keşif şansı aşırı uçlara kaçıyor mu? |
| Resource sink/faucet ratio | Ekonomiye giren/çıkan kaynak dengeli mi? |

## 70.4 Denge alarmı

Simülatör aşağıdaki durumlarda alarm üretmelidir:

- Bir kaynak sürekli depolama tavanında birikiyorsa.
- Bir temel bina başka bütün yatırımları domine ediyorsa.
- Bir teknoloji yolu bütün diğer yolları açık ara geçiyorsa.
- Bir gemi sınıfı karşılıksız biçimde en iyi tercih hâline geliyorsa.
- Yeni oyuncu beklenen sürede ilk keşif/koloni erişimini alamıyorsa.
- Kaynakların büyük çoğunluğu çok küçük hesap grubunda toplanıyorsa.
- Pazar hacmi bir veya iki oyuncunun işlemlerine bağımlıysa.

Alarm tek başına otomatik denge değişikliği yapmaz. Tasarımcıya hangi parametrenin hangi sonuçları doğurduğunu gösterir.

---

# 71. Prototip senaryosu: ilk oynanabilir 60 dakika

İlk test prototipi için kapsam çok net olmalıdır. Bütün galaksi, 40 bina veya 17 gemi gerekmez. Aşağıdaki uçtan uca akış çalışıyorsa ORVANTA'nın temel fikri doğrulanabilir.

## 71.1 Prototip içeriği

- 2 başlangıç gezegeni seçeneği: Terran ve Volcanic.
- 6 bina: Metal Extraction, Crystal Synthesizer, Solar Array, Science Laboratory, Shipyard, Sensor Observatory.
- 5 teknoloji: Advanced Metallurgy, Solar Conversion, Machine Learning, Deep Space Scanning, Advanced Navigation.
- 3 gemi: Scout, Explorer, Interceptor.
- 1 yıldız sistemi ve 8 komşu sistem.
- 10 keşif olayı.
- 1 kısa antik hikâye zinciri.
- 1 NPC keşif istasyonu.
- Tek oyunculu test evreni ve sunucu kayıtları.

## 71.2 60 dakikalık test akışı

| Zaman aralığı | Oyuncu eylemi | Sistem kanıtı |
|---|---|---|
| 0–5 dk | Kayıt, isim, gezegen seçimi | Onboarding ve gezegen üretimi |
| 5–12 dk | İlk kaynak binaları | Kaynak üretimi ve enerji |
| 12–20 dk | İlk araştırma ve bina kuyruğu | Zamanlayıcı ve ön koşullar |
| 20–30 dk | İlk Scout üretimi | Tersane ve üretim kuyruğu |
| 30–40 dk | İlk keşif görevi | Filo hareketi ve görev motoru |
| 40–50 dk | Keşif raporu ve karar | Olay sistemi, ödül ve kayıt |
| 50–60 dk | İlk yeni hedef | Oyuncu hedef sistemi ve geri dönüş motivasyonu |

Süreler test senaryosunu düzenlemek içindir; canlı oyunda keşif veya bina tamamlanması bu dakikalara zorlanmamalıdır.

## 71.3 Dikey dilim kabul kriterleri

- Kaynak üretimi sunucu tarafında doğru hesaplanır.
- Oyuncu aynı kaynakla iki kez işlem yapamaz.
- Bina inşaatı sayfa kapansa da tamamlanır.
- Keşif görevi sunucu yeniden başlatılsa da tutarlı kalır.
- Aynı görev ödülü iki kez verilemez.
- Keşif raporu tekrar açıldığında aynı sonucu gösterir.
- Oyuncu ilk bir saat içinde temel döngüyü yardım almadan anlayabilir.
- Mobil tarayıcıda ana akış tamamlanabilir.

---

# 72. MVP, beta ve yayın kapıları

Her aşamanın geçişi bir takvim tarihine değil, ölçülebilir kabul kriterlerine bağlı olmalıdır.

## 72.1 Vertical Slice Gate

- Bir gezegen, altı bina, beş teknoloji, üç gemi ve keşif zinciri uçtan uca çalışır.
- Ekonomi işlemlerinde veri tutarsızlığı yoktur.
- Zamanlayıcılar restart ve gecikme testlerinden geçer.
- Ana UI desktop ve mobil webde kullanılabilir.

## 72.2 Closed Alpha Gate

- Çoklu oyuncu hesapları aynı test galaksisinde bulunur.
- Temel ticaret ve filo etkileşimi çalışır.
- Loglama ve hata izleme vardır.
- Admin araçları oyuncu kaynaklarına doğrudan müdahaleyi audit log'a kaydeder.
- Kritik güvenlik açıkları kapatılmıştır.

## 72.3 Closed Beta Gate

- Ekonomi simülasyonu en az 180 oyun gününü kapsar.
- Yeni ve eski oyuncu farkları ölçülmüştür.
- Keşif içerik tekrar oranı incelenmiştir.
- PvP kayıp ve koruma kuralları gerçek oyuncuyla test edilmiştir.
- Moderasyon, raporlama ve itiraz araçları hazırdır.
- Yedekleme ve geri yükleme tatbikatı başarılıdır.

## 72.4 Public Launch Gate

- Yük testi hedefleri karşılanır.
- Kritik/ yüksek öncelikli hata yoktur.
- Veri kaybı ve çift ödül senaryoları test edilmiştir.
- Hizmet durumu ve destek sayfası hazırdır.
- Gizlilik, kullanım koşulları ve mağaza kuralları hukuk incelemesinden geçmiştir.
- Canlı operasyon nöbeti, olay yönetimi ve rollback planı hazırlanmıştır.

---

# 73. Açık karar kayıt defteri

Bu belge bazı sistemleri netleştirir; ancak yayın öncesi karar gerektiren konuların görünür kalması gerekir.

| Karar ID | Konu | Varsayılan öneri | Karar sahibi | Ne zaman kesinleşir? |
|---|---|---|---|---|
| ADR-001 | İlk pazar kapsamı | Bölgesel pazar | Game Design + Backend | Multiplayer alpha öncesi |
| ADR-002 | İlk sunucu ölçeği | Tek shard, sektör tabanlı harita | Tech Lead | Kapalı alpha öncesi |
| ADR-003 | İlk dil | Türkçe ve İngilizce kaynak metin; çok dilli mimari | Product | İçerik üretimi öncesi |
| ADR-004 | Premium üyelik | MVP'de mağaza yok; kozmetik sonrası | Product + Ethics | Public beta öncesi |
| ADR-005 | PvP bölgeleri | Core/Frontier/Contested ayrımı | Game Design | Savaş beta öncesi |
| ADR-006 | Koloni sınırı | Teknoloji ve lojistik kapasitesine bağlı | Economy Design | Ekonomi simülasyonu sonrası |
| ADR-007 | NPC davranışı | Kural tabanlı simülasyon | Game/AI Design | NPC prototipi öncesi |
| ADR-008 | Sezon ritmi | 10–12 hafta, kalıcı ilerleme | LiveOps | İlk sezon öncesi |
| ADR-009 | Mobil uygulama | İlk etap responsive web/PWA | Product/Tech | MVP sonrası tekrar değerlendirme |
| ADR-010 | Marka ve alan adı | ORVANTA geçici çalışma adı | Brand/Legal | Dış duyuru öncesi |

Her karar değiştiğinde karar kaydı güncellenir. Eski kararlar silinmez; neden değiştirildikleri korunur.

---

# 74. ORVANTA GDD v4.0 — Güncellenmiş ürün kararı

ORVANTA; OGame gibi tarayıcı üzerinden oynanan, 2D ağırlıklı, kalıcı bir galaktik strateji MMO'sudur. Oyun; gezegen seçimi, kaynak üretimi, bina geliştirme, teknoloji, filo tasarımı, gerçek zamanlı seyahat, keşif, savaş, ticaret, diplomasi ve yaşayan galaksi sistemlerinden oluşur.

Bu sürümle birlikte tasarım yalnızca içerik kataloğunu değil, oyuncu yaşam döngüsünü, çevrimdışı güvenliği, PvP adaletini, ekonomi simülasyonunu, para kazanma ilkelerini, moderasyonu, analitiği, erişilebilirliği, içerik operasyonunu ve yayın kapılarını da kapsar.

## Değişmez ürün ilkeleri

1. Tarayıcı tabanlı ve hızlı 2D deneyim; pahalı 3D grafik zorunlu değildir.
2. İlk gezegen seçimi önemlidir ama oyuncuyu tek bir oyun tarzına kilitlemez.
3. İnşaat ve yolculuk bekleyişleri anlamlı ilerleme sağlar; zorunlu çevrimiçi kalma talep etmez.
4. Keşif, oyunun ayırt edici ana sistemlerinden biridir.
5. PvP risk taşır ama çevrimdışı kalmayı veya yılların emeğini ölçüsüz biçimde cezalandırmaz.
6. Gerçek para sınırlı rekabet gücü satın alabilir; ürün etkileri, üst limitleri ve geçerli oyun modları açıkça tanımlanır.
7. Ekonomi, savaş ve keşif sistemleri canlı oyundan önce simülatör ve gerçek oyuncu testlerinden geçer.
8. Sezonlar kalıcı imparatorluk ilerlemesini silmez.
9. Galaktik Chronicle oyuncu eylemlerinin tarihini korur.
10. Başarı yalnızca oturum süresiyle değil, anlamlı oyuncu eylemi, memnuniyet, adalet ve güvenilirlikle ölçülür.

**Nihai ürün vaadi:** Bir gezegenle başla. Kendi medeniyetini kur. Bilinmeyeni keşfet. Galaksinin tarihine iz bırak.

---

**Belge sonu — ORVANTA Master Game Design Document v4.0**
---

# 75. v5.0 — Üretim ve uygulama spesifikasyonu

**Sürüm amacı:** v4.0'da tanımlanan ürün ve oyun sistemlerini, yazılım ekibinin görevlere bölebileceği uygulanabilir teknik sözleşmelere dönüştürmek.

Bu bölüm önceki tasarım kararlarını geçersiz kılmaz; onları daha kesin hâle getirir. Önceki bölümlerde örnek olarak verilen maliyet, süre, hasar ve üretim sayıları prototip parametresidir. v5.0'ın yeni kuralı şudur: **oyun dengesi kodun içine sabit gömülmez; sürümlenmiş ve test edilebilir oyun kuralları olarak yönetilir.**

## 75.1 Kanonik kararlar

| Alan | v5.0 kararı | Gerekçe |
|---|---|---|
| Oyun istemcisi | Responsive web uygulaması | OGame benzeri erişim, düşük donanım ihtiyacı |
| Görsel yaklaşım | 2D, SVG/Canvas, statik görsel, CSS | Grafik maliyetini düşük tutmak |
| Backend | İlk sürümde modüler monolith | Erken mikroservis karmaşasını önlemek |
| Oyun kuralları | Sunucu otoriter | Hile ve veri tutarsızlığını önlemek |
| Veritabanı | PostgreSQL | İşlemsel bütünlük ve ilişkisel veri |
| Önbellek/kuyruk | Redis tabanlı katman | Geçici veri ve iş dağıtımı |
| Zaman | UTC, sunucu saati | Saat dilimi ve istemci saati manipülasyonunu önlemek |
| Görev tamamlama | At-least-once teslim + idempotent sonuç çözümü | Kuyruk tekrarlarında çift ödülü önlemek |
| Kaynak bakiyesi | Snapshot + değişmez ledger | Hızlı okuma ve denetlenebilir geçmiş |
| Savaş | Sürümlenmiş deterministik simülasyon | Sonuçları yeniden üretme ve inceleme |
| İçerik | Veritabanı/JSON tabanlı sürümlü tanımlar | Yeni olay eklemek için kod dağıtımını azaltmak |
| Dağıtım | Önce tek evren/shard | Operasyonel karmaşıklığı sınırlamak |

## 75.2 v5.0 kapsam dışı kararlar

İlk üretim sürümünde şunlar yapılmayacaktır:

- Gerçek zamanlı 3D uzay savaşı.
- Her oyuncu için sürekli çalışan üretken yapay zekâ ajanı.
- Blockchain, NFT veya gerçek para ile oyuncudan oyuncuya varlık satışı.
- Oyuncunun kendi kodunu çalıştırabildiği mod sistemi.
- İlk günden çoklu shard ve karmaşık bölgeler arası karakter transferi.
- Mobil native uygulama; responsive web/PWA önce gelir.
- P2W mağaza sistemi ilk oynanabilir prototip kapsamı dışındadır; ödeme ve premium avantajlar kapalı beta sonrasında ayrı özellik bayraklarıyla etkinleştirilir.

Bu sınırlar ilk ürünün maliyetini ve hata yüzeyini azaltır.

---

# 76. Alan modeli ve veri sahipliği

## 76.1 Modül sınırları

Modüler monolith içinde aşağıdaki alanlar ayrı paketler olarak geliştirilir. Bir modül başka modülün tablolarına doğrudan yazmaz; tanımlı servis/komut arayüzünü kullanır.

| Modül | Sahip olduğu gerçekler | Dışarıya sunduğu komutlar |
|---|---|---|
| Identity | Hesap, oturum, doğrulama | Register, login, logout, recovery |
| Player | Profil, ayarlar, başlangıç durumu | Create profile, update preferences |
| Universe | Evren, sektör, yıldız sistemi, koordinatlar | Get map, reveal system, route query |
| Empire | Medeniyet, politika, ilerleme | Create empire, set policy |
| Planet | Gezegen özellikleri, koloniler | Found colony, rename planet |
| Economy | Kaynak, enerji, depolama, ledger | Produce, spend, transfer, reserve |
| Construction | Bina seviyesi ve inşaat kuyruğu | Start upgrade, cancel if allowed |
| Research | Teknoloji seviyesi ve araştırma | Start research, complete research || Shipyard | Tasarım, gemi siparişi | Queue ship production |
| Fleet | Filo ve gemi sahipliği | Create fleet, dispatch, recall |
| Mission | Seyahat ve görev yaşam döngüsü | Resolve mission, apply protocol |
| Exploration | Olay seçimi, keşif ve zincir | Generate encounter, choose outcome |
| Combat | Savaş simülasyonu ve raporu | Resolve battle, replay battle |
| Market | Emirler, rezervasyon ve işlemler | Place, cancel, fill order |
| Alliance | Üyelik, rol, ortak projeler | Invite, contribute, approve |
| Chronicle | Kalıcı tarih kayıtları | Publish chronicle entry |
| LiveOps | Etkinlik, sezon, duyuru | Schedule and activate event |
| Moderation | Raporlar, yaptırım, itiraz | Review, restrict, appeal |
| Admin | İçerik ve operasyon araçları | Publish content, adjust with audit |
| Analytics | Olay toplama ve ürün metrikleri | Ingest event, report aggregate |

## 76.2 Veri sahipliği ilkeleri

1. Bir verinin tek sahibi olur. Örneğin kaynak bakiyesini Economy, gemi konumunu Fleet/Mission yönetir.
2. Başka modüller sahip modüle komut gönderir; tabloya doğrudan yazmaz.
3. Modüller arası asenkron bildirimler event/outbox ile yapılır.
4. Oyuncuya gösterilen özetler cache veya materialized view olabilir; yetkili gerçek kaynak kayıtlarıdır.
5. Admin müdahalesi normal oyun komutu gibi kaydedilir ve audit log'a yazılır.
6. İçerik ve denge kuralları `ruleset_version` ile ilişkilendirilir.

## 76.3 Temel varlık ilişkileri

```text
User 1 ── 1 PlayerProfile
PlayerProfile 1 ── 1 Empire
Empire 1 ── N Planet
Planet 1 ── N PlanetBuilding
Planet 1 ── N ResourceBalance
Empire 1 ── N ResearchState
Empire 1 ── N Fleet
Fleet 1 ── N FleetShip
Fleet 1 ── N FleetMission (history)
FleetMission 1 ── 0..N MissionEncounter
MissionEncounter 1 ── 0..N EncounterChoice
Empire 1 ── N DiscoveryRecord
Alliance 1 ── N AllianceMember
Alliance 1 ── N AllianceProject
MarketOrder N ── 1 PlayerProfile
ScheduledJob 1 ── 1 DomainJobReference
ResourceLedger N ── 1 EconomyAccount
```

---

# 77. PostgreSQL veri modeli — ilk üretim şeması

Aşağıdaki tablo listesi mantıksal şemadır. Gerçek migration dosyalarında UUID, foreign key, check constraint, index, partition ve veri saklama politikaları ayrıca tanımlanmalıdır.

## 77.1 Kimlik ve oyuncu

| Tablo | Ana alanlar | Kritik kural |
|---|---|---|
| `users` | `id`, `email`, `password_hash`, `status`, `created_at` | E-posta normalize edilir; parola düz metin tutulmaz |
| `player_profiles` | `id`, `user_id`, `display_name`, `locale`, `timezone`, `created_at` | `user_id` unique |
| `player_sessions` | `id`, `user_id`, `expires_at`, `revoked_at` | Oturum iptali desteklenir |
| `player_preferences` | `player_id`, `notification_settings`, `ui_settings` | Kullanıcı tercihleri oyun kuralını değiştirmez |

## 77.2 Evren, imparatorluk ve gezegen

| Tablo | Ana alanlar | Kritik kural |
|---|---|---|
| `universes` | `id`, `name`, `seed`, `generator_version`, `ruleset_version`, `status` | Seed ve üretim sürümü değişmez |
| `sectors` | `id`, `universe_id`, `coord_x`, `coord_y`, `sector_type` | Evren içinde koordinat unique |
| `star_systems` | `id`, `sector_id`, `coord_x`, `coord_y`, `star_type`, `visibility_class` | Sektör koordinatı unique |
| `planets` | `id`, `system_id`, `orbit_index`, `planet_type`, `profile_json`, `owner_empire_id` | Sistem içinde yörünge indeksi unique |
| `empires` | `id`, `player_id`, `universe_id`, `name`, `home_planet_id`, `created_at` | İlk sürümde evren başına oyuncu başına tek imparatorluk |
| `planet_discoveries` | `planet_id`, `discovering_empire_id`, `survey_level`, `discovered_at` | Oyuncunun bilgi seviyesi sahiplikten ayrıdır |

## 77.3 Ekonomi ve üretim

| Tablo | Ana alanlar | Kritik kural |
|---|---|---|
| `economy_accounts` | `id`, `owner_type`, `owner_id`, `scope`, `created_at` | Oyuncu/gezegen/ittifak kapsamı açıkça ayrılır |
| `resource_balances` | `account_id`, `resource_type`, `amount`, `capacity`, `last_accrued_at` | `amount >= 0`, `capacity >= amount` |
| `resource_ledger` | `id`, `account_id`, `resource_type`, `delta`, `reason`, `reference_id`, `created_at` | Append-only; geçmiş satır değiştirilmez |
| `production_snapshots` | `planet_id`, `calculated_at`, `rates_json`, `ruleset_version` | Gözlem ve dengeleme için snapshot |
| `resource_reservations` | `id`, `account_id`, `resource_type`, `amount`, `purpose`, `expires_at`, `status` | Emir/işlem sırasında kaynak ayırma |

## 77.4 Bina ve araştırma

| Tablo | Ana alanlar | Kritik kural |
|---|---|---|
| `planet_buildings` | `planet_id`, `building_type`, `level`, `specialization`, `module_json` | `(planet_id, building_type)` unique |
| `construction_jobs` | `id`, `planet_id`, `building_type`, `target_level`, `started_at`, `completes_at`, `status` | Aynı slot için geçerli kuyruk kuralı |
| `empire_research` | `empire_id`, `technology_id`, `level`, `unlocked_at` | `(empire_id, technology_id)` unique |
| `research_jobs` | `id`, `empire_id`, `technology_id`, `target_level`, `started_at`, `completes_at`, `status` | Aynı araştırma için çift aktif iş engellenir |

## 77.5 Gemi, filo ve görev

| Tablo | Ana alanlar | Kritik kural |
|---|---|---|
| `ship_designs` | `id`, `empire_id`, `hull_type`, `module_config`, `design_hash` | Tasarım sürümü ve sahibi korunur |
| `ships` | `id`, `empire_id`, `ship_type`, `design_id`, `status`, `current_location_id` | Bir gemi aynı anda tek filoda olur |
| `fleets` | `id`, `empire_id`, `name`, `location_id`, `status` | Filo sahipliği sunucu tarafından doğrulanır |
| `fleet_ships` | `fleet_id`, `ship_id`, `quantity` | Aynı gemi kaydı iki filoda bulunamaz |
| `fleet_missions` | `id`, `fleet_id`, `mission_type`, `target_id`, `depart_at`, `arrive_at`, `return_at`, `status`, `protocol_json` | Durum geçişleri izinli state machine ile yapılır |
| `mission_encounters` | `id`, `mission_id`, `event_definition_id`, `seed`, `status`, `payload_json` | Sonuç seed ve sürümle yeniden üretilebilir |
| `mission_results` | `id`, `mission_id`, `result_json`, `resolved_at`, `simulation_version` | Bir görev için tek nihai sonuç |
| `battle_reports` | `id`, `mission_id`, `battle_seed`, `ruleset_version`, `report_json` | Tekrar oynatılabilir simülasyon girdisi saklanır |

## 77.6 Keşif ve Chronicle

| Tablo | Ana alanlar | Kritik kural |
|---|---|---|
| `event_definitions` | `id`, `content_version`, `category`, `requirements_json`, `outcomes_json`, `enabled` | Yayınlanmış sürüm değiştirilemez; yeni sürüm açılır |
| `discovery_chains` | `id`, `chain_version`, `stages_json`, `visibility_rule` | Zincir sürümlenir |
| `discovery_progress` | `empire_id`, `chain_id`, `stage`, `state_json`, `updated_at` | İmparatorluk başına tek aktif ilerleme kaydı |
| `artifacts` | `id`, `artifact_type`, `rarity`, `origin_event_id`, `metadata_json` | Eser üretimi benzersiz olay kaydıyla bağlanır |
| `chronicle_entries` | `id`, `universe_id`, `subject_type`, `subject_id`, `entry_type`, `payload_json`, `published_at` | Yayınlanmış kayıt değişmez; düzeltme yeni kayıtla yapılır |

## 77.7 Pazar, ittifak ve yönetim

| Tablo | Ana alanlar | Kritik kural |
|---|---|---|
| `market_orders` | `id`, `player_id`, `resource_type`, `side`, `price`, `quantity`, `remaining`, `status`, `expires_at` | Kaynak veya Credits emir oluşturulurken rezerve edilir |
| `market_trades` | `id`, `buy_order_id`, `sell_order_id`, `quantity`, `price`, `fee`, `created_at` | Her iki bakiye ve emir tek işlemde güncellenir |
| `alliances` | `id`, `universe_id`, `name`, `tag`, `founder_player_id` | Evren içinde ad/tag benzersizliği |
| `alliance_members` | `alliance_id`, `player_id`, `role`, `joined_at`, `status` | Oyuncunun aynı evrende aktif ittifak üyeliği sınırı |
| `alliance_projects` | `id`, `alliance_id`, `project_type`, `progress_json`, `status` | Katkılar ledger ile ilişkilidir |
| `admin_audit_logs` | `id`, `admin_id`, `action`, `target_type`, `target_id`, `reason`, `before_json`, `after_json`, `created_at` | Değiştirilemez denetim izi |
| `idempotency_records` | `scope`, `key`, `request_hash`, `response_json`, `created_at` | `(scope, key)` unique |

## 77.8 İndeksleme ilkeleri

- Bütün foreign key'lerde uygun indeks bulunur.
- `scheduled_jobs` benzeri iş tablolarında `(status, due_at)` indekslenir.
- Pazar emirlerinde `(universe_id, resource_type, side, status, price)` sorgu desenine göre bileşik indeks kullanılır.
- Chronicle ve raporlarda `(universe_id, published_at)` indekslenir.
- Ledger tabloları büyüdükçe zamana veya evrene göre partition değerlendirilir.
- Harita sorguları koordinat ve sektör anahtarlarıyla sınırlandırılır.
- JSON alanları yalnızca esnek içerik/metadata için kullanılır; sık sorgulanan oyun kuralları normal sütunlarda tutulur.

---

# 78. Kaynak üretimi ve ledger işlem akışı

## 78.1 Sürekli tick yerine zaman farkıyla üretim

Her gezegen için saniyede bir üretim kaydı yazmak gereksiz veri ve işlem yükü yaratır. Bunun yerine üretim `last_accrued_at` zamanından istek anına kadar hesaplanır.

Önerilen işlem:

1. Oyuncu gezegenini açar veya kaynak harcayan komut gönderir.
2. Sunucu ilgili gezegenin ekonomi kaydını kilitler.
3. `now_utc - last_accrued_at` farkını hesaplar.
4. İlgili ruleset sürümündeki bina/teknoloji/enerji formülünü kullanır.
5. Depolama kapasitesini aşmayacak üretimi hesaplar.
6. Bakiye ve `last_accrued_at` değerini günceller.
7. Gerekliyse ledger'a üretim kaydı yazar.
8. İşlemi commit eder.

Üretim formülünün parametreleri değiştiğinde eski zaman aralığı yeni formülle geriye dönük hesaplanmamalıdır. Denge yaması için geçiş zamanı ve kural sürümü uygulanır.

## 78.2 Kaynak harcama akışı

1. İstek kimliği ve idempotency key doğrulanır.
2. Oyuncunun yetkisi ve varlık sahipliği doğrulanır.
3. Üretim önce güncellenir.
4. Kaynak bakiyesi satırları sabit sırayla kilitlenir.
5. Bütün kaynakların yeterli olduğu doğrulanır.
6. Kaynaklar düşülür ve ledger satırları yazılır.
7. İlgili iş/komut kaydı aynı transaction içinde açılır.
8. Sonuç idempotency kaydına yazılır ve commit edilir.

Kaynaklardan biri eksikse hiçbir kaynak harcanmış olmamalıdır.

## 78.3 Kaynak rezervasyonu

Pazar emri, ittifak katkısı veya uzun görev için kaynak önce rezerve edilebilir. Rezervasyon toplam bakiyeden ayrı izlenir; harcanabilir bakiye `amount - active_reservations` olur. Emir iptal edilince rezervasyon serbest bırakılır. Emir eşleşince rezervasyon gerçek harcamaya dönüşür. Süresi dolan rezervasyonlar güvenli ve idempotent worker tarafından kapatılır.

## 78.4 Ekonomi uzlaştırma işi

Günlük olarak:

- Snapshot bakiyesi ledger toplamıyla karşılaştırılır.
- Negatif veya kapasite üstü bakiye aranır.
- Yetim rezervasyonlar bulunur.
- Tamamlanmış fakat çözülmemiş iş kayıtları aranır.
- Farklar otomatik gizlice düzeltilmez; alarm ve açıklanabilir düzeltme işlemi üretilir.

---

# 79. Zamanlanmış iş ve görev motoru

## 79.1 Ortak iş yaşam döngüsü

```text
CREATED → QUEUED → RUNNING → COMPLETED
                  ↘ RETRY_WAIT → RUNNING
                  ↘ FAILED
                  ↘ CANCELLED
```

`COMPLETED`, `FAILED` ve `CANCELLED` terminal durumlarıdır. Terminal duruma geçmiş iş normal akışta yeniden açılmaz; düzeltme yeni iş veya audit'li telafi işlemiyle yapılır.

## 79.2 İş türleri

- `BUILDING_COMPLETE`
- `RESEARCH_COMPLETE`
- `SHIP_PRODUCTION_COMPLETE`
- `FLEET_ARRIVAL`
- `FLEET_RETURN`
- `MISSION_ENCOUNTER`
- `MISSION_RESOLVE`
- `MARKET_ORDER_EXPIRE`
- `ALLIANCE_PROJECT_MILESTONE`
- `GALACTIC_EVENT_START`
- `GALACTIC_EVENT_END`
- `RESOURCE_RESERVATION_EXPIRE`

## 79.3 Worker davranışı

- Worker due job kayıtlarını küçük batch'ler halinde alır.
- Satır sahiplenmek için `FOR UPDATE SKIP LOCKED` benzeri güvenli mekanizma kullanılır.
- Bir iş yalnızca tek worker tarafından aktif sahiplenilir; lease timeout ile takılan işler geri alınabilir.
- İş handler'ı idempotent olmalıdır.
- Hata sınıfına göre sınırlı retry ve exponential backoff uygulanır.
- Tekrarlanan başarısız işler dead-letter kuyruğuna gider ve operasyon alarmı üretir.
- Worker saatine değil veritabanı/sunucu UTC zamanına dayanır.

## 79.4 Exactly-once varsayımı yapılmamalı

Mesaj kuyruğunda gerçek exactly-once teslim garantisine güvenilmez. Teslimat tekrar edebilir. Güvenilirlik şu üç unsurla sağlanır:

1. Tekil `job_id`.
2. Handler seviyesinde idempotency.
3. Sonuç ve işin terminal durumu için atomik veri tabanı işlemi.

## 79.5 Outbox pattern

Bir işlem hem veri tabanını hem mesaj kuyruğunu değiştirecekse, aynı transaction içinde outbox kaydı oluşturulur. Ayrı publisher outbox kayıtlarını kuyruğa iletir. Böylece veri tabanında görev oluşup kuyruğa mesaj gönderilememesi gibi çift sistem tutarsızlıkları azaltılır.

---

# 80. API sözleşmeleri ve örnek komutlar

API REST/JSON ile başlar. Gerçek zamanlı güncellemeler için WebSocket veya SSE yalnızca bildirim/özet iletiminde kullanılır; oyun kuralları yine API komutlarında sunucuda doğrulanır.

## 80.1 Genel API ilkeleri

- API yolu `/api/v1` ile versiyonlanır.
- Bütün komutlar authenticated session gerektirir.
- Komutlar `Idempotency-Key` başlığı destekler.
- Hata yanıtlarında sabit `code`, insan tarafından okunabilir `message` ve `requestId` bulunur.
- Kaynak miktarları integer veya güvenli decimal string olarak taşınır; JavaScript number hassasiyetine güvenilmez.
- Tarihler ISO 8601 UTC formatında sunulur.
- İstemciden gelen maliyet, süre, hasar ve ödül alanları kabul edilmez; sunucu kendisi hesaplar.

## 80.2 Bina yükseltme

`POST /api/v1/planets/{planetId}/buildings/{buildingType}/upgrade`

Örnek istek:

```json
{
  "targetLevel": 4,
  "queuePolicy": "append"
}
```

Örnek başarılı yanıt:

```json
{
  "jobId": "job_01H...",
  "buildingType": "metal_extraction_complex",
  "currentLevel": 3,
  "targetLevel": 4,
  "startedAt": "2030-04-11T10:00:00Z",
  "completesAt": "2030-04-11T10:18:00Z",
  "cost": {
    "metal": "1200",
    "crystal": "300",
    "isotope": "80"
  },
  "rulesetVersion": "economy-0.1.3"
}
```

Yanıt maliyeti ve süreyi bilgilendirme amacıyla gösterir; istemci bunları değiştiremez.

## 80.3 Filo gönderme

`POST /api/v1/fleets/{fleetId}/missions`

```json
{
  "missionType": "explore",
  "targetSystemId": "sys_...",
  "protocol": {
    "onHostileContact": "avoid",
    "onDiscovery": "investigate_if_safe",
    "retreatHullThresholdPercent": 45
  }
}
```

Sunucu filo sahipliğini, gemi durumlarını, yakıtı, hedef erişimini, görev uygunluğunu ve koruma kurallarını doğrular. Ardından varlıkları kilitler, yakıtı düşer, görevi kaydeder ve arrival job oluşturur.

## 80.4 Pazar emri oluşturma

`POST /api/v1/market/orders`

```json
{
  "resourceType": "metal",
  "side": "sell",
  "quantity": "10000",
  "unitPriceCredits": "3",
  "expiresInHours": 24
}
```

Sunucu miktar ve fiyat limitlerini doğrular; satıcı kaynaklarını emir açık kaldığı sürece rezerve eder.

## 80.5 Keşif kararı

`POST /api/v1/missions/{missionId}/encounters/{encounterId}/choices`

```json
{
  "choiceId": "analyze_signal",
  "expectedEncounterVersion": 2
}
```

`expectedEncounterVersion` eski ekran üzerinden gelen tekrar/yarış durumlarını engeller. Seçim, görev sahibine ve geçerli karar penceresine bağlıdır.

## 80.6 Hata kodları

| Kod | Anlam |
|---|---|
| `INSUFFICIENT_RESOURCES` | Harcanabilir kaynak yetersiz |
| `PREREQUISITE_NOT_MET` | Ön koşul sağlanmadı |
| `QUEUE_FULL` | Üretim/inşaat kuyruğu dolu |
| `ENTITY_NOT_OWNED` | İlgili varlık oyuncuya ait değil |
| `MISSION_STATE_INVALID` | Görev bu durumda değiştirilemez |
| `TARGET_NOT_DISCOVERED` | Hedef erişilebilir bilgi seviyesinde değil |
| `IDEMPOTENCY_CONFLICT` | Aynı key farklı istek için kullanıldı |
| `RATE_LIMITED` | İstek sınırı aşıldı |
| `VERSION_CONFLICT` | Ekrandaki durum eskimiş |

---

# 81. Sunucu otoritesi, hile önleme ve tehdit modeli

## 81.1 Güvenilmeyen istemci

İstemci hiçbir zaman aşağıdaki verilerin otoritesi değildir:

- Kaynak bakiyesi.
- Bina maliyeti ve tamamlanma sonucu.
- Araştırma süresi ve açılım.
- Gemi saldırı/hasar değeri.
- Filo varış zamanı.
- Keşif olasılığı ve ödül.
- Pazar eşleşmesi.
- NPC hareketi.

İstemci yalnızca istenen eylemi ve oyuncu tercihlerini iletir.

## 81.2 Tehdit senaryoları

| Tehdit | Örnek saldırı | Kontrol |
|---|---|---|
| İstemci manipülasyonu | İstek içinde sahte maliyet | Sunucuda tekrar hesaplama |
| Replay | Aynı görev komutunu tekrar gönderme | Idempotency key ve state version |
| Double spend | Aynı kaynağı iki işlemde harcama | Transaction + row lock |
| Race condition | İki gemiyi aynı anda iki göreve gönderme | Varlık kilidi ve unique durum |
| Clock tampering | İstemci saatini ileri alma | Sunucu UTC zamanı |
| Queue duplication | Worker işi iki defa çalıştırır | Idempotent resolver |
| Market collusion | Sahte hesaplarla fiyat yönlendirme | İşlem analizi ve limitler |
| Botting | Otomatik komut spam'i | Rate limits, davranış analizi, inceleme |
| Privilege abuse | İttifak yöneticisi kasayı boşaltır | Rol, limit ve çoklu onay |
| Admin abuse | Yönetici kaynak ekler | Audit, yetki ayrımı, ikinci onay |

## 81.3 Hile tespitinde adil süreç

- Tek bir anormal davranış otomatik kalıcı ban nedeni olmaz.
- Risk skoru, olay kaydı ve insan incelemesi kullanılır.
- Oyuncuya itiraz/inceleme kanalı sağlanır.
- Güvenlik sistemleri saldırganlara ayrıntılı tespit eşiği ifşa etmez.
- Yanlış pozitif oranı ve itiraz sonuçları ölçülür.

---

# 82. Frontend uygulama yapısı ve bileşen sistemi

## 82.1 Önerilen uygulama yapısı

```text
apps/
  web/
    app/
      (auth)/
      (game)/
        overview/
        planets/
        buildings/
        research/
        shipyard/
        fleets/
        exploration/
        galaxy/
        market/
        alliance/
        chronicle/
      api/
    components/
      layout/
      navigation/
      resources/
      tables/
      progress/
      dialogs/
      galaxy-map/
      planet/
      fleet/
    features/
      economy/
      construction/
      research/
      fleet/
      exploration/
      diplomacy/
    styles/
    tests/

services/
  game-api/
    modules/
      identity/
      player/
      universe/
      economy/
      planet/
      construction/
      research/
      shipyard/
      fleet/
      mission/
      exploration/
      combat/
      market/
      alliance/
      chronicle/
      liveops/
      moderation/
    shared/
    migrations/
    tests/

workers/
  scheduler/
  mission-resolver/
  economy-reconciliation/
  event-publisher/

packages/
  game-rules/
  api-contracts/
  content-schemas/
  shared-types/
  simulation/

ops/
  docker/
  deployment/
  monitoring/
  runbooks/
```

Bu klasör yapısı öneridir. Takımın seçtiği framework ve monorepo aracına göre sadeleştirilebilir; modül sınırları korunmalıdır.

## 82.2 Tasarım sistemi bileşenleri

- `ResourceBar`: kaynağı, üretim/saat ve kapasiteyi gösterir.
- `PlanetCard`: gezegen türü, koordinat, durum ve kısa ekonomi.
- `BuildingRow`: seviye, üretim, maliyet, ön koşul ve yükseltme.
- `JobTimer`: sunucudan gelen tamamlanma zamanını gösterir; istemci yalnızca kalan zamanı görselleştirir.
- `QueuePanel`: aktif ve sıradaki işleri gösterir.
- `FleetCard`: filo, görev, hedef, tahmini varış ve durum.
- `MissionReport`: sonuç, olay, seçenek ve ödül.
- `DiscoveryCard`: bulgu, nadirlik, hikâye zinciri ve kaynak.
- `GalaxyMapCanvas`: erişilebilir yıldız sistemi düğümleri ve bağlantılar.
- `CombatReport`: savaş turu ve kayıpların açıklaması.
- `MarketOrderBook`: alış/satış, spread, emir ve işlem.

## 82.3 UI durum kuralları

Her komut ekranında şu durumlar tasarlanmalıdır:

- Initial loading.
- Empty state.
- Success state.
- Validation error.
- Network error/retry.
- Permission error.
- Stale data/version conflict.
- Disabled/prerequisite explanation.

Sadece mutlu yol arayüzü kabul edilmez. Mobil kullanımda tablo yatay kaydırma veya kart görünümüne uyum sağlamalıdır.

---

# 83. İçerik üretim hattı ve Admin Studio

## 83.1 İçerik şablonları

Aşağıdaki içerikler koddan ayrı, sürümlenmiş veri olarak saklanır:

- Bina tanımları.
- Teknoloji tanımları.
- Gemi gövdeleri ve modüller.
- Keşif olayları.
- Hikâye zincirleri.
- NPC medeniyet profilleri.
- Galaktik etkinlikler.
- Görev şablonları.
- Yerelleştirme metinleri.

Her içerik kaydı `id`, `version`, `status`, `created_by`, `reviewed_by`, `published_at` alanlarını taşır.

## 83.2 İçerik yayın durumları

`DRAFT → REVIEW → APPROVED → SCHEDULED → PUBLISHED → RETIRED`

Yayınlanmış içerik doğrudan düzenlenmez; yeni sürüm oluşturulur. Aktif görev örnekleri başladıkları içerik sürümüne bağlı kalır.

## 83.3 Admin Studio gereksinimleri

- Keşif olayı editörü.
- Zincir görsel akış editörü.
- Bina/teknoloji parametre editörü.
- Gemi ve modül tanımları.
- NPC diplomasi parametreleri.
- Galaktik etkinlik takvimi.
- Yerelleştirme kontrolü.
- Simülasyon önizlemesi.
- Yayın öncesi şema/doğrulama.
- İki kişi onayı gerektiren kritik ekonomi değişiklikleri.

## 83.4 İçerik kalite kapısı

- Eksik metin anahtarı bulunmamalı.
- Olmayan ön koşul referansı bulunmamalı.
- Ulaşılamayan keşif zinciri düğümü bulunmamalı.
- Döngüsel ön koşul bulunmamalı.
- Ödül toplamı ekonomi sınırları içinde olmalı.
- Yerelleştirme metni taşma ve değişken hatası testinden geçmeli.
- Olay seçeneği en az bir geçerli sonuca bağlanmalı.

---

# 84. Geliştirme backlog'u: Epic ve kabul kriterleri

Aşağıdaki backlog geliştirme aracına (GitHub Projects, Linear veya Jira) aktarılabilecek şekilde yazılmıştır. Her iş için teknik task, tasarım, test ve kabul kriteri ayrılmalıdır.

## EPIC A — Hesap ve ilk oturum

**A-01 Kayıt/giriş**
- E-posta ve güvenli parola akışı çalışır.
- Tekrarlanan kayıt ve brute-force koruması bulunur.
- Session iptali ve parola yenileme test edilir.

**A-02 Oyuncu profili**
- Takma ad benzersizliği kurala göre doğrulanır.
- Dil ve saat dilimi tercihi saklanır.
- Profil başka oyunculara gösterilen ve özel alanlar olarak ayrılır.

**A-03 Gezegen seçimi**
- Altı gezegen türü tanıtılır.
- Seçim etkileri açıkça gösterilir.
- Başlangıç gezegeni kurallar setinden üretilir.
- Aynı oyuncu onboarding'i tekrar ederek ikinci başlangıç gezegeni alamaz.

## EPIC B — Ekonomi ve üretim

**B-01 Kaynak bakiyesi**
- Altı kaynak ve Credits tiplenir.
- Negatif bakiye veritabanı ve servis katmanında engellenir.
- Her değişim ledger'a yazılır.

**B-02 Üretim hesaplama**
- Zaman farkı doğru hesaplanır.
- Depolama kapasitesi aşılmaz.
- Bina/teknoloji bonusları ruleset sürümüne bağlıdır.
- İstemci saatinin değiştirilmesi üretimi etkilemez.

**B-03 Enerji yönetimi**
- Üretim ve tüketim hesaplanır.
- Öncelik sırası uygulanır.
- Enerji yetersizliğinde hangi sistemin kısıldığı oyuncuya açıklanır.

**B-04 Rezervasyon ve harcama**
- Aynı kaynakla eşzamanlı iki işlem double-spend üretemez.
- Başarısız komutta hiçbir kısmi harcama kalmaz.
- Rezervasyon süresi dolunca kaynak güvenli biçimde serbest bırakılır.

## EPIC C — Bina ve araştırma

**C-01 Bina kataloğu**
- Bina tanımı, maliyet, ön koşul ve üretim parametreleri veri olarak yüklenir.
- Eksik ön koşul referansı build pipeline'da hata verir.

**C-02 İnşaat kuyruğu**
- Oyuncu geçerli yükseltme başlatabilir.
- Kaynak düşümü ve iş oluşturma atomiktir.
- İş tamamlanınca bina seviyesi bir kez artar.
- İstemci kapanıp açılsa da doğru kalan süre görünür.

**C-03 Araştırma**
- Ön koşullar sunucuda doğrulanır.
- Aktif araştırma slotu sınırı uygulanır.
- Teknoloji açılımı ilgili sistemlere yansır.

## EPIC D — Tersane ve filo

**D-01 Gemi siparişi**
- Gemi tasarımına göre maliyet hesaplanır.
- Üretim kuyruğu ve paralel hat kuralları uygulanır.
- Tamamlanan gemi yalnızca bir kez envantere eklenir.

**D-02 Filo oluşturma**
- Oyuncu sahip olduğu gemileri filoya atar.
- Gemi aynı anda iki filoda bulunamaz.
- Filo kapasitesi/komuta limiti doğrulanır.

**D-03 Filo görevi**
- Hedef ve görev tipi uygunluğu kontrol edilir.
- Yakıt ve seyahat süresi sunucuda hesaplanır.
- Filo konumu görev aşamalarına göre güncellenir.

## EPIC E — Keşif ve hikâye

**E-01 Olay motoru**
- Olay gereksinimleri ve sonuçları sürümlü içerikten okunur.
- Olay seçimi kaydedilen seed ile tekrar üretilebilir.
- Geçersiz/tekrar seçim ödül üretemez.

**E-02 Keşif zinciri**
- Oyuncu zincire başlar, karar verir ve aşamaları ilerletir.
- Zincir sürümü başlangıç anında sabitlenir.
- Alternatif sonuçlar test edilir.

**E-03 Chronicle**
- Chronicle'a yalnızca uygun olaylar yazılır.
- Aynı keşif iki kez ayrı ilk keşif kaydı üretmez.
- Düzeltme kayıtları önceki kaydı silmez.

## EPIC F — Harita ve NPC

**F-01 Galaksi generator**
- Aynı seed ve generator sürümü aynı harita çekirdeğini üretir.
- Koordinat çakışmaları önlenir.
- Başlangıç bölgeleri erişilebilirlik testinden geçer.

**F-02 Harita görünürlüğü**
- Unknown/Detected/Surveyed ayrımı uygulanır.
- Oyuncu görmediği sistemin gizli verisini API'den alamaz.

**F-03 NPC simülasyonu**
- NPC hareket ve ticaret kararları kurala dayalıdır.
- NPC eylemleri loglanır ve yeniden üretilebilir.
- Oyuncu ile NPC etkileşimleri aynı ekonomik doğrulamadan geçer.

## EPIC G — Multiplayer ve sosyal

**G-01 İttifak**
- Davet, kabul, ayrılma ve rol değişimi çalışır.
- İttifak yöneticisi keyfi kaynak transferi yapamaz.

**G-02 Pazar**
- Emir açılışında kaynak rezerve edilir.
- Emir eşleşmesinde iki tarafın işlemi atomik gerçekleşir.
- İptal, dolum ve sona erme yarış koşulları test edilir.

**G-03 Diplomasi**
- Anlaşmaların sahibi, süresi ve kapsamı vardır.
- Aynı anlaşmanın çelişkili aktif kopyaları engellenir.

## EPIC H — Kalite ve işletim

**H-01 Admin Studio**
- İçerik taslak, review ve publish durumlarından geçer.
- Kritik parametre değişikliği audit log üretir.

**H-02 Telemetri**
- Oyuncu kişisel mesaj içeriği toplam analitik sistemine gereksiz taşınmaz.
- Oyun komutları ve hata oranları izlenir.

**H-03 Yedekleme**
- Yedekten geri yükleme gerçek ortam benzeri testte doğrulanır.
- RPO/RTO sonuçları runbook'a yazılır.

---

# 85. Uygulama sırası ve sprint planı

Takvim ekip büyüklüğüne, deneyime ve seçilen altyapıya bağlıdır. Aşağıdaki plan bir örnek sıralamadır; kesin teslim tarihi veya maliyet taahhüdü değildir. İki haftalık sprint varsayılmıştır.

| Sprint | Ana hedef | Somut çıktı | Geçiş koşulu |
|---|---|---|---|
| 0 | Teknik iskelet | Repo, CI, dev ortam, auth taslağı | Uygulama test ortamında ayağa kalkar |
| 1 | Oyuncu ve gezegen | Profil, evren, başlangıç gezegeni | Aynı hesap tek başlangıç alır |
| 2 | Kaynak ve ledger | Bakiye, üretim, harcama | Double-spend testi geçer |
| 3 | Bina ve zamanlayıcı | İnşaat kuyruğu, worker | Restart sonrası iş tamamlanır |
| 4 | Araştırma ve UI | Ön koşul, teknoloji, ekranlar | Açılım doğru hesaplanır |
| 5 | Tersane ve filo | Gemi üretimi ve hareket | Gemi çakışması oluşmaz |
| 6 | Keşif motoru | Encounter, karar, rapor | Çift ödül yok, sonuç tekrarlanabilir |
| 7 | Harita | Yıldız sistemleri ve tarama | Seed testleri geçer |
| 8 | NPC ve içerik araçları | İlk NPC, Admin Studio taslağı | İçerik sürümleme çalışır |
| 9 | Multiplayer temel | İttifak, sınırlı pazar | İşlem bütünlüğü korunur |
| 10 | QA ve performans | Load, güvenlik ve ekonomi testleri | Kritik hata kalmaz |
| 11 | Kapalı test hazırlığı | Analitik, moderasyon, runbook | Alpha gate karşılanır |

## 85.1 Her sprintin zorunlu tamamlanma tanımı

- Kod gözden geçirilmiş olmalı.
- Unit ve ilgili entegrasyon testleri geçmeli.
- Migration ileri ve geri etkileri incelenmeli.
- Telemetri ve hata logları eklenmeli.
- UI hata/boş/yükleniyor durumlarını içermeli.
- Oyuncu etkisi ve denge varsayımı GDD'ye işlenmeli.
- Admin müdahale ve rollback ihtiyacı değerlendirilmelidir.

---

# 86. Test senaryosu matrisi — kritik uçtan uca kontroller

| ID | Senaryo | Beklenen sonuç |
|---|---|---|
| E2E-001 | Oyuncu Terran gezegen seçer | Tek ana gezegen oluşturulur |
| E2E-002 | Oyuncu aynı isteği iki kez yollar | Tek gezegen/tek işlem |
| E2E-003 | Kaynak yetmiyorken bina başlatır | Hiç kaynak harcanmaz |
| E2E-004 | Bina sürerken tarayıcı kapanır | İş sunucuda devam eder |
| E2E-005 | Worker aynı işi iki kez alır | Bina bir kez tamamlanır |
| E2E-006 | Oyuncu istemci saatini değiştirir | Üretim/tamamlanma etkilenmez |
| E2E-007 | İki komut aynı gemiyi seçer | Yalnızca biri başarılı olur |
| E2E-008 | Filo yakıtı yetersiz | Görev başlamaz, filo korunur |
| E2E-009 | Keşif encounter kararı tekrar gönderilir | Tek seçim ve tek ödül |
| E2E-010 | Keşif görevi sırasında sunucu yeniden başlar | Görev doğru aşamadan sürer |
| E2E-011 | Pazar emri açılır ve iptal edilir | Kaynak rezervasyonu çözülür |
| E2E-012 | İki pazar emri aynı anda eşleşir | Çift harcama olmaz |
| E2E-013 | Oyuncu görülmeyen sistemi sorgular | Gizli bilgi dönmez |
| E2E-014 | NPC oyuncuyla ticaret yapar | Aynı ekonomi kuralları uygulanır |
| E2E-015 | Admin içerik yayınlar | Sürüm, kişi ve zaman audit edilir |
| E2E-016 | Eski içerik zinciri devam eder | Başladığı sürümle tamamlanır |
| E2E-017 | Oyuncu 7 gün sonra geri döner | Üretim kapasiteyle sınırlı hesaplanır |
| E2E-018 | Oyuncu mobil webden görev gönderir | Desktop ile aynı sunucu sonucu |
| E2E-019 | Savaş tekrar oynatılır | Aynı simülasyon sürümünde aynı sonuç |
| E2E-020 | Yedekten evren geri yüklenir | Ledger ve görev tutarlılığı doğrulanır |

---

# 87. Operasyon, destek ve canlı oyun runbook'ları

## 87.1 Zorunlu runbook listesi

- API tamamen erişilemez.
- Veritabanı bağlantısı kesildi.
- Redis/kuyruk gecikmesi arttı.
- Zamanlanmış görevler birikti.
- Kaynak uzlaştırma farkı bulundu.
- Pazar işlemleri durdurulmalı.
- Savaş çözümleyici hatalı sonuç üretiyor.
- Bir içerik sürümü hatalı yayınlandı.
- Oyuncu verisi güvenlik olayı yaşandı.
- Hile dalgası veya bot saldırısı görüldü.
- Yedekten geri dönme gerekiyor.

## 87.2 Acil durdurma anahtarları

Aşağıdaki sistemler gerektiğinde bağımsız olarak kapatılabilmelidir:

- Pazar emirleri.
- Yeni filo gönderimi.
- Savaş çözümleme.
- Belirli keşif olay ailesi.
- NPC ekonomik işlemleri.
- Etkinlik başlangıcı.

Bir sistemi kapatmak oyuncunun mevcut varlıklarını kaybettirmemelidir. Bekleyen işler için açık telafi ve yeniden başlatma prosedürü olmalıdır.

## 87.3 Bakım modu

- Oyuncuya önceden haber verilir.
- Devam eden görevlerin hangi durumda olduğu gösterilir.
- Yeni riskli komutlar kontrollü biçimde durdurulur.
- Kaynak ve görev kayıtları korunur.
- Bakım bitiminde durum uzlaştırması çalıştırılır.

---

# 88. Ekonomik ve ürün risk kaydı

| Risk | Etki | Erken sinyal | Azaltma |
|---|---|---|---|
| Kaynak enflasyonu | Pazar ve ilerleme anlamsızlaşır | Depolama sürekli dolu | Sink/faucet dengelemesi |
| Eski oyuncu üstünlüğü | Yeni oyuncu ayrılır | Yeni hesap rekabete katılamaz | Güvenli bölgeler, catch-up, eşleştirme |
| Tek zorunlu meta | Uzmanlaşma kaybolur | Bir bina/gemi her zaman optimal | Simülasyon ve periyodik tasarım testi |
| Keşif tekrarları | Merak azalır | Aynı sonuçlar sık görülür | İçerik havuzu, zincir ve bağlamsal ağırlık |
| PvP tacizi | Oyuncu güveni düşer | Hedefli saldırı şikâyetleri | Bölge, saldırı ve koruma kuralları |
| Aşırı karmaşıklık | İlk oturum başarısız | Öğretici terk oranı | Kademeli açılım ve sade arayüz |
| İçerik maliyeti | LiveOps yavaşlar | Yeni olay üretimi yetişmez | Tekrar kullanılabilir olay şablonu |
| Teknik tek nokta | Evren durur | Kuyruk/DB darboğazı | Yedek, izleme, yük testi |
| Pay-to-win dengesizliği | Ücretsiz oyuncu terk eder, savaş yoğunlaşır | Payer/non-payer kazanma farkı ve D30 ayrışması | Ürün limitleri, yeni oyuncu koruması, prestij ligi normalizasyonu ve fairness audit |
| Hile/çoklu hesap | Ekonomi bozulur | Anormal transfer kümeleri | Ledger, analiz, manuel inceleme |

## 88.1 Öncelik puanlama

Yeni özellikler şu dört başlıkla değerlendirilir:

- Oyuncuya verdiği anlamlı değer.
- Ana oyun döngüsüne katkısı.
- Geliştirme ve bakım maliyeti.
- Ekonomi, güvenlik ve operasyon riski.

Sırf etkileyici göründüğü için bir özellik MVP'ye alınmaz. Ana döngüyü doğrulamayan yüksek maliyetli özellik ertelenir.

---

# 89. Yatırım ve kaynak tahsisi — uygulama aşaması

## 89.1 İlk yatırımın hedefi

İlk yatırımın amacı büyük bir evreni bir kerede doldurmak değil, şu dört hipotezi doğrulamaktır:

1. Oyuncular gezegen kurma ve geliştirme döngüsünü anlıyor ve seviyor.
2. İnşaat/araştırma/filo zamanlamaları oyuncuya anlamlı hedefler veriyor.
3. Keşif görevleri tekrar oynanabilir merak ve hikâye yaratıyor.
4. Ekonomi ve sunucu altyapısı birden fazla oyuncuyla güvenilir çalışıyor.

## 89.2 Yatırım önceliği

İlk prototip için önerilen emek dağılımı, nakit bütçe veya fiyat teklifi değildir:

| Alan | Emek payı önerisi |
|---|---:|
| Backend ve oyun simülasyonu | %25 |
| Game design ve ekonomi dengeleme | %20 |
| Frontend ve UI/UX | %18 |
| Keşif içeriği ve narrative | %12 |
| QA ve güvenlik | %12 |
| DevOps ve gözlemlenebilirlik | %8 |
| 2D görsel varlıklar | %5 |
| **Toplam** | **%100** |

Gerçek bütçe; ülke, ekip kıdemi, dış kaynak, barındırma, hukuk, lokalizasyon ve pazarlama tercihlerine göre ayrı hesaplanmalıdır. Bu GDD belirli bir maliyet veya yatırım getirisi taahhüt etmez.

## 89.3 İlk prototip için gerekli çekirdek roller

- Game/Product Lead: ürün kapsamı ve kararlar.
- Backend/Gameplay Engineer: ekonomi, görev, savaş ve veri bütünlüğü.
- Frontend Engineer: web arayüzü, harita ve etkileşim.
- Game/Economy Designer: formül ve denge.
- QA Engineer: kabul testleri ve regresyon.
- UI/UX Designer: görsel sistem ve ilk oturum.

Küçük ekipte bazı roller birleştirilebilir; ancak QA, güvenlik ve oyun dengeleme sorumlulukları tamamen kaybolmamalıdır.

## 89.4 Paranın erken harcanmaması gereken alanlar

- 3D modelleme ve animasyon stüdyosu.
- Büyük bir evren için yüzlerce hikâye yazdırma.
- Native mobil uygulamaları aynı anda geliştirme.
- Erken aşamada çoklu shard mimarisi.
- Büyük ölçekli reklam satın alımı.
- Oyuncu sayısı doğrulanmadan yüksek kapasiteli altyapı.

İlk önce oynanabilir prototip ve kapalı test kanıtı gerekir.

---

# 90. Son üretim kararı: v5.0'dan sonra yapılacak gerçek işler

Bu belge tek başına çalışan oyun değildir. v5.0, tasarım ve uygulama ekibine daha somut iş tanımları verir. Bir sonraki gerçek çıktı daha fazla metin değil, çalışan bir repository ve test edilebilir prototip olmalıdır.

## 90.1 İlk 10 somut teslimat

1. Git repository, branch ve code review düzeni.
2. Web uygulaması ve backend'in dev ortamında çalışması.
3. Auth ve oyuncu profili.
4. Evren seed'i ve başlangıç gezegeninin oluşturulması.
5. Kaynak ledger ve zaman farkıyla üretim.
6. Altı temel bina ve inşaat kuyruğu.
7. Beş temel araştırma.
8. Üç başlangıç gemisi ve tersane kuyruğu.
9. Bir keşif görevi, üç olay ve rapor ekranı.
10. Ekonomi/worker uzlaştırma testleri ve ilk kapalı prototip.

## 90.2 İlk sürümün başarı koşulu

ORVANTA'nın ilk sürümü aşağıdaki tek uçtan uca döngüyü güvenilir biçimde tamamlamalıdır:

**Gezegen seç → kaynak üret → bina geliştir → araştırma başlat → keşif gemisi üret → filo gönder → olayla karşılaş → karar ver → rapor al → yeni hedef aç.**

Bu döngü oyuncu için anlaşılır, ekonomik olarak tutarlı, teknik olarak güvenilir ve mobil tarayıcıda kullanılabilir değilse daha büyük sistemler eklenmemelidir.

## 90.3 Nihai ürün vaadi

**ORVANTA — The Galaxy Remembers.**

Bir gezegenle başla. Kendi medeniyetini kur. Bilinmeyeni keşfet. Galaksinin tarihine iz bırak.

---

# 91. Sürüm geçmişi ve belge yönetimi

| Sürüm | Kapsam |
|---|---|
| v1.0 | Ürün fikri, evren, ana oyun sistemleri |
| v2.0 | Keşif, gezegen, kolonileşme ve dünya sistemleri genişletmesi |
| v3.0 | Bina, teknoloji, gemi, savaş ve galaksi katalogları |
| v4.0 | Oyuncu yaşam döngüsü, adalet, ekonomi simülatörü, canlı operasyon ve yayın kapıları |
| v5.0 | Uygulama spesifikasyonu, veri modeli, API, worker, backlog, sprint, QA ve operasyon |

## 91.1 Değişiklik yönetimi

- Her yeni sürümde değişen sistem ve gerekçe yazılır.
- Denge parametreleri `ruleset_version` ile sürümlenir.
- Aktif görev ve savaşlar başladıkları kurallar sürümünü saklar.
- Yayınlanmış hikâye içerikleri üzerine yazılmaz; yeni içerik sürümü oluşturulur.
- Büyük ekonomi değişiklikleri simülatör sonuçları olmadan canlıya alınmaz.
- Oyuncu varlıklarını etkileyen migration için yedek, test ve geri dönüş planı gerekir.

---

**Belge sonu — ORVANTA Master Game Design Document v5.0**


---

# 92. v6.0 — Ürün deneyimi ve canlı evren uygulama paketi

Bu sürüm, v5.0'da tanımlanan teknik mimariyi oyuncunun gerçekten gördüğü ve kullandığı ürün davranışına bağlar. Yeni sistemler eklemekten çok, mevcut sistemlerin ekranlarda nasıl davranacağını, oyuncuya nasıl öğretileceğini, içeriklerin nasıl üretileceğini ve yayın kararlarının hangi ölçülebilir koşullara dayanacağını tanımlar.

## 92.1 v6.0'ın ana hedefi

Bir geliştirici, tasarımcı ve QA mühendisi aşağıdaki sorulara bu belge üzerinden cevap verebilmelidir:

- Oyuncu belirli bir ekranda ne görür?
- Hangi eylemi yapabilir ve hangi koşulda yapamaz?
- Başarılı veya başarısız işlemden sonra hangi durum güncellenir?
- İşlem çevrimdışıyken tamamlanırsa oyuncuya nasıl sunulur?
- Aynı komut iki kez gönderilirse ne olur?
- Hangi analitik olay kaydedilir?
- Özelliğin bittiği hangi kabul kriteriyle anlaşılır?

## 92.2 v6.0 kapsamı

Dahil:

1. Ekran bazlı etkileşim sözleşmeleri.
2. İlk üç oturum için rehberli onboarding.
3. Görev, keşif ve olay içeriklerinin veri şeması.
4. İlk örnek keşif zincirlerinin oynanabilir akışları.
5. NPC ilk temas ve diplomasi durum makinesi.
6. Bölgesel nüfuz ve kontrol sistemi.
7. İttifak operasyonlarının rol, katkı ve onay davranışları.
8. Canlı operasyon ritmi ve etkinlik yayın süreci.
9. Ürün metriklerinin karar alma süreçlerine bağlanması.
10. Yayın öncesi son ürün kabul paketi.

Hariç:

- 3D gerçek zamanlı savaş veya gezegen simülasyonu.
- Native iOS/Android uygulaması.
- Blockchain, NFT veya gerçek parayla oyuncudan oyuncuya varlık satışı.
- Pay-to-win ürünleri ilk prototipte kapalıdır; mağaza ve avantaj sistemi kapalı beta sonrasında ayrı bayraklarla açılır.
- Üretim ortamında sınanmamış kesin sunucu maliyeti veya gelir tahmini.

---

# 93. Ekran bazlı kullanıcı deneyimi sözleşmeleri

## 93.1 Global oyun kabuğu

Bütün ekranlarda ortak kalan bileşenler:

| Bileşen | Davranış | Kabul kriteri |
|---|---|---|
| Üst kaynak çubuğu | Aktif gezegen kaynaklarını ve enerji durumunu gösterir | Kaynak değerleri sunucu yanıtıyla tutarlı; eski veri yaşı gerektiğinde belirtilir |
| Gezegen seçici | Oyuncunun sahip olduğu gezegenler arasında geçiş sağlar | Geçişte açık görev veya inşaat iptal olmaz |
| Ana navigasyon | Overview, Planets, Research, Fleet, Explore, Galaxy, Market, Alliance, Chronicle | Klavye ve dokunmatik kullanım desteklenir |
| Bildirim merkezi | Tamamlanan işler, raporlar ve sosyal bildirimleri toplar | Aynı olay tekrar gösterilse bile ikinci ödül üretmez |
| Görev özeti | Devam eden inşaat, araştırma, filo ve keşifleri listeler | Sunucu zamanı esas alınır; istemci sayacı yalnızca görseldir |
| Hesap menüsü | Ayarlar, güvenlik, yardım, oturumu kapatma | Kritik hesap işlemleri doğrulama ister |

### Global durum kuralları

- Her ekran `loading`, `ready`, `empty`, `error`, `stale` ve gerekiyorsa `restricted` durumlarını tanımlamalıdır.
- İşlem başlatan düğme, istek sürerken tekrarlı tıklamaya karşı korunur.
- Başarısız işlemde oyuncunun kaynakları veya kuyruk durumu istemci tarafında değiştirilmiş gibi gösterilmez.
- Sunucu hatası insan tarafından anlaşılabilir bir mesajla sunulur; teknik ayrıntı yalnızca hata kimliği ile loglanır.
- Kaynak, süre ve oranlar yerelleştirilmiş biçimde gösterilir; ham veri ve yuvarlama sunucu sözleşmesinde tanımlanır.
- Ekran yenilendiğinde aktif görevlerin durumu kaybolmaz.
## 93.2 Empire Overview

Amaç: Oyuncunun giriş yaptığında imparatorluğunda neler olduğunu tek bakışta anlaması.

Bölümler:

1. Aktif gezegen ve kısa durum özeti.
2. Kaynak üretim/tüketim göstergeleri.
3. Aktif inşaat ve araştırma kuyrukları.
4. Giden ve dönen filolar.
5. Yeni keşif ve savaş raporları.
6. İttifak duyuruları ve önemli galaktik olaylar.
7. Bir sonraki önerilen stratejik hedef.

Öneri sistemi zorlayıcı görev atamaz. Sadece oyuncunun kilit açtığı ve mevcut kaynaklarıyla yapabileceği seçenekleri açıklar. Öneriler kişiselleştirilebilir ve kapatılabilir.

Kabul kriterleri:

- İlk anlamlı özet, ana veri hazır olduğunda gösterilir; düşük öncelikli modüller ekranı bloke etmez.
- Tamamlanan bir görev, en az bir kez okunabilir rapor olarak bulunur.
- Oyuncu tek tıklamayla ilgili detay ekranına gidebilir.
- Hiçbir öneri doğrudan ücretli mağazaya yönlendirme baskısı yapmaz.

## 93.3 Planet Management

Gezegen ekranı şu bilgileri sağlar:

- Gezegen türü, koordinat, biyom ve doğal özellikler.
- Nüfus, yaşam desteği ve yapı kapasitesi.
- Saatlik kaynak üretimi ve tüketimi.
- Enerji dengesi ve öncelik sırası.
- Aktif binalar, yükseltmeler ve modüller.
- Gezegen olayları ve keşfedilmemiş özellikler.

Gezegen özeti oyuncuya yalnızca olumlu bonusları değil, maliyet ve kısıtları da gösterir. Örneğin düşük enerji, üretim kaybı veya dolu depolama açıkça belirtilir.

Kabul kriterleri:

- Kaynak üretim önizlemesi, mevcut seviye ve seçilen hedef seviye için ayrı gösterilir.
- Bir binanın gereksinimleri tamamlanmamışsa eksik gereksinim listelenir.
- Gezegen değişiminde geçerli gezegen kimliği tüm komutlarda doğrulanır.

## 93.4 Building Center

Bina kartı asgari olarak şunları içerir:

- Ad, kısa açıklama ve kategori.
- Mevcut seviye ve sonraki seviye.
- Maliyetlerin kaynak bazında dökümü.
- İnşaat süresi ve kullanılan inşaat hattı.
- Üretime veya kapasiteye etkisi.
- Ön koşullar.
- Enerji tüketimi.
- Modül ve uzmanlaşma seçenekleri.

İnşaata başlama onayı, harcanacak kaynak ve kuyruk yeri açıkça gösterildikten sonra alınır. Kaynak yetersizse satın alma ekranına otomatik yönlendirme yapılmaz; hangi kaynağın eksik olduğu açıklanır.

Kabul kriterleri:

- Başlatma isteği idempotency key taşır.
- Sunucu maliyeti yeniden hesaplar; istemcinin yolladığı maliyete güvenmez.
- Başarılı komut yeni inşaat işini ve ledger kaydını aynı mantıksal işlemde oluşturur.
- İptal/iade politikası bina türüne göre açıkça tanımlanır.

## 93.5 Research Center

Araştırma ekranı dallı bir teknoloji ağacı sunar. Kilitli teknolojiler tamamen gizlenmek zorunda değildir; keşfedilmemiş teknoloji için yalnızca genel bir “bilinmeyen alan” görünümü sunulabilir. Bu, keşif hissini korurken gereksinimleri anlaşılır kılar.

Her teknoloji kartı:

- Ön koşullar.
- Veri ve kaynak maliyeti.
- Süre.
- Laboratuvar kapasitesi.
- Açacağı içerik.
- Mevcut bonus ve etkiler.
- İptal ve devam davranışı.

Araştırma tek merkezden ilerleyebilir veya ileride laboratuvar ağlarıyla ortak araştırma kapasitesi kullanılabilir. İlk sürümde tek oyuncu için aynı anda bir ana araştırma işi tercih edilir; gelişmiş ek kuyruklar ancak denge simülasyonuyla doğrulanır.

## 93.6 Shipyard ve Fleet Command

Shipyard ekranı taslak, üretim sırası, maliyet, modüller ve tamamlanma tahminini gösterir. Fleet Command ise filoları görev türüne göre filtreler:

- Idle.
- Outbound.
- In mission.
- Returning.
- Docked.
- Damaged / repair required.

Filo gönderme sihirbazı:

1. Kaynak gezegeni seç.
2. Hedef koordinatı seç veya haritadan işaretle.
3. Görev türünü seç.
4. Gemi ve miktarları seç.
5. Modül, doktrin ve protokol belirle.
6. Tahmini süre ve yakıtı gör.
7. Risk ve geri çekilme politikasını kontrol et.
8. Son onay.

Gönderimden sonra görev kartı oluşturulur. Filo hareketi ve görev sonucu sunucu tarafında yönetilir.

Kabul kriterleri:

- Gönderim anında gemi miktarları kaynak filoda yeterli olmalıdır.
- Aynı gemiler başka görevde rezerve ise yeniden gönderilemez.
- Yakıt ve gemi rezervasyonu atomik olarak yapılır.
- Geçersiz hedef veya rota için kaynak harcanmaz.

## 93.7 Exploration Center

Keşif ekranı üç sekme içerir:

- **Missions:** Hazırlanan, devam eden ve tamamlanan görevler.
- **Discoveries:** Bulunan sinyaller, eserler, koordinatlar ve hikâye izleri.
- **Archive:** Oyuncunun kişisel keşif koleksiyonu ve galaktik olarak paylaşılan kayıtlar.

Keşif raporu olayın önemine göre katmanlı sunulur:

1. Kısa sonuç.
2. Bulunan nesne veya sinyal.
3. Bilimsel analiz.
4. Seçimlerin etkisi.
5. Açılan yeni görev veya teknoloji.
6. Chronicle kaydı.

Rapor yalnızca dramatik metin olmamalıdır. Oyuncunun kazandığı veya kaybettiği kaynaklar, kalıcı kilit açmalar ve bir sonraki eylem net biçimde gösterilir.

## 93.8 Galaxy Map

Harita 2D SVG/Canvas tabanlıdır. Yakınlaştırma seviyelerine göre bilgi yoğunluğu değişir:

- Galaxy: sektörler ve büyük bölgeler.
- Sector: yıldız sistemleri ve nüfuz alanları.
- System: yıldız, gezegenler, istasyonlar ve nesneler.
- Object: hedef detay kartı.

Haritada renk tek başına anlam taşımaz; ikon, etiket veya desen de kullanılır. Renk körlüğü olan kullanıcılar için durumlar yalnızca renkle aktarılmaz.

Sahip olunmayan gezegenlerin ayrıntıları keşif seviyesine bağlı olarak gizlenebilir. Bilgi seviyesi ve gerçek sahiplik ayrı alanlardır.

## 93.9 Market, Alliance ve Chronicle

Market:
- Emir defteri veya liste görünümü.
- Ürün türü ve bölge filtresi.
- Ücret, miktar, toplam ve teslim koşulu.
- Emir iptali ve işlem geçmişi.
- Fiyat geçmişi yalnızca güvenilir verilerden üretilir.

Alliance:
- Üye listesi ve roller.
- Ortak hedefler.
- Proje katkıları.
- Diplomatik ilişkiler.
- Askerî operasyonlar.
- Yetki ve onay kayıtları.

Chronicle:
- Kişisel başarılar.
- İttifak tarihçesi.
- Sektör olayları.
- İlk keşifler.
- Savaşlar ve mega yapıların tamamlanması.

Chronicle kayıtları geriye dönük sessizce değiştirilmemelidir. Hatalı kayıt düzeltmesi denetim iziyle yapılır.

---

# 94. İlk üç oturum için onboarding ve öğrenme tasarımı

Onboarding, oyuncuya uzun bir metin okutmak yerine küçük ve güvenli eylemler yaptırır. Rehberlik kapatılabilir; tekrar açılabilir ve oyuncunun oyun dünyasındaki kaynaklarını gereksiz harcamaz.

## 94.1 Oturum 1 — İlk koloni (yaklaşık 15–25 dakika hedef)

| Adım | Oyuncu eylemi | Öğretilen kavram | Tamamlandı koşulu |
|---|---|---|---|
| 1 | Hesap ve isim oluşturur | Kimlik ve evren | Başlangıç kolonisi atanır |
| 2 | Gezegen sınıfı seçer | Uzmanlık | Seçim kaydedilir |
| 3 | Planet Overview ekranını açar | Kaynaklar ve enerji | Üretim özeti görüntülenir |
| 4 | İlk Metal Extraction yükseltmesini başlatır | İnşaat ve zaman | Build job oluşturulur |
| 5 | İlk enerji yapısını inceler | Enerji dengesi | Enerji gereksinimi anlaşılır |
| 6 | Araştırma merkezini açar | Teknoloji | İlk araştırma ön koşulu gösterilir |
| 7 | Oturum özetini görür | Görev takibi | Devam eden işler listelenir |

İlk oturumda PvP saldırısı, pazar kaybı veya kalıcı filo riski bulunmamalıdır.

## 94.2 Oturum 2 — İlk teknoloji ve gemi (yaklaşık 15–30 dakika hedef)

Oyuncu:

1. İlk araştırmasını başlatır.
2. Tersane gereksinimini görür.
3. Scout veya Probe üretir.
4. Yakındaki bir sistemde tarama görevi hazırlar.
5. Görev süresi ve yakıt tahminini inceler.
6. Gönderim sonrası filo durumunu takip eder.

İkinci oturumun hedefi, oyuncuya “kaynak → araştırma → gemi → görev” bağlantısını öğretmektir.

## 94.3 Oturum 3 — İlk keşif ve anlamlı karar (yaklaşık 20–35 dakika hedef)

Oyuncu bir sinyal veya güvenli keşif sonucu alır. Sonuçta şu seçeneklerden biri bulunur:

- Veriyi güvenli biçimde analiz et.
- Ek bir bilim modülüyle daha derin inceleme yap.
- Kaynakları kurtar.
- Görevi tamamlayıp dön.

İlk keşif zinciri oyuncunun tek bir seçimle geri dönüşü olmayan kayıpla karşılaşmasına neden olmamalıdır. Daha riskli tercihler, risk ve muhtemel kazançlarını önceden açıklar.

## 94.4 Onboarding ölçümü

- İlk kaynak ekranına erişim oranı.
- İlk bina başlatma oranı.
- İlk araştırma başlatma oranı.
- İlk gemi üretme oranı.
- İlk keşif gönderme oranı.
- İlk keşif raporunu okuma oranı.
- Rehberin kapatıldığı adımlar.
- Oyuncunun takıldığı veya yardım istediği ekranlar.

Onboarding'in başarısı oyuncuyu hızlıca oyundan çıkarmak değil, oyunun temel döngüsünü kendi başına sürdürebilecek hâle getirmektir.

---

# 95. Keşif içerik şeması ve anlatı üretim standardı

## 95.1 İçerik nesnesi

Her keşif olayı veri tabanında yapılandırılmış bir içerik nesnesi olarak saklanır. Örnek JSON şeması aşağıdaki mantığı temsil eder; gerçek API sözleşmesi v5'teki ortak API ilkeleriyle uyumlu tutulmalıdır.

```json
{
  "event_id": "EXP_ANCIENT_SIGNAL_001",
  "version": 1,
  "category": "ancient_signal",
  "rarity": "uncommon",
  "min_research_tier": 1,
  "tags": ["signal", "archaeology", "chain_starter"],
  "eligible_biomes": ["any"],
  "repeat_policy": "once_per_empire",
  "requires": {
    "ship_sensor": 2,
    "science_crew": 1
  },
  "presentation": {
    "title_key": "exp.ancient_signal_001.title",
    "body_key": "exp.ancient_signal_001.body",
    "art_key": "exp.ancient_signal_001.art"
  },
  "choices": [
    {
      "choice_id": "analyze",
      "label_key": "exp.ancient_signal_001.choice.analyze",
      "cost": {"data": 15},
      "risk": "low",
      "outcomes": ["signal_decoded", "chain_clue_01"]
    },
    {
      "choice_id": "recover",
      "label_key": "exp.ancient_signal_001.choice.recover",
      "cost": {"isotope": 8},
      "risk": "medium",
      "outcomes": ["artifact_fragment", "possible_damage"]
    }
  ],
  "chain_id": "CHAIN_SILENT_CIVILIZATION",
  "chronicle_policy": "first_discovery_and_personal_log"
}
```

İçerik dosyaları doğrudan üretim veritabanına serbest metin olarak yüklenmez. Schema validation, referans kontrolü, ekonomik sınır kontrolü, çeviri kontrolü ve yayın onayı gereklidir.

## 95.2 Nadirlik ve tekrar politikası

Nadirlik yalnızca ödül büyüklüğünü değil, olayın bulunma ağırlığını ve içerik tekrar politikasını ifade eder.

| Sınıf | Kullanım | Tekrar kuralı örneği |
|---|---|---|
| Common | Temel kaynak, küçük sinyal, rutin olay | Kontrollü tekrar |
| Uncommon | Araştırma ipucu, terk edilmiş kargo | Bekleme süresi veya havuz rotasyonu |
| Rare | Özel eser, yeni koordinat, benzersiz karşılaşma | Hesap/evren bazlı sınırlı |
| Epic | Hikâye zinciri, özel teknoloji izi | Zincir koşulu ve sezon/evren kuralı |
| Mythic | Galaktik ölçekte ilk keşif | Çok sıkı tekillik ve Chronicle kaydı |

Ödül olasılıkları gerçek parayla satılan bir şans ürününe bağlanmaz. Oyuncu keşif hazırlığının hangi parametreleri etkilediğini anlayabilmelidir.

## 95.3 Örnek keşif zinciri: The Silent Civilization

Zincir beş ana adımdan oluşur. Oyuncu ilerledikçe yeni veriler önceki bulgularla ilişkilendirilir.

### Aşama 1 — The Repeating Signal

- Tetikleyici: Deep Space Scanning seviyesi ve uygun sensör kapasitesi.
- Bulgu: Düzenli tekrar eden, bilinen hiçbir iletişim protokolüne uymayan sinyal.
- Seçenek: Frekansları kaydet veya kaynağı üçgensel olarak belirle.
- Sonuç: Bir sonraki görev için koordinat aralığı açılır.

### Aşama 2 — The Silent Station

- Tetikleyici: Aşama 1 veri anahtarı ve keşif filosu.
- Bulgu: Enerjisi kesilmiş, fakat yapısal bütünlüğü korunmuş istasyon.
- Seçenek: Dış yüzeyi tara, güvenli giriş bul veya uzaktan drone gönder.
- Sonuç: İstasyonun insanlık öncesi değil, insanlık sonrası kayıp bir koloniyle ilişkili olduğu anlaşılır.

### Aşama 3 — The Archive Vault

- Tetikleyici: Aşama 2'de elde edilen erişim anahtarı.
- Bulgu: Bozulmuş dijital arşiv ve eksik tarih kayıtları.
- Seçenek: Veri kurtarma, dil çözümleme veya güç sistemini geçici olarak çalıştırma.
- Sonuç: Uygarlığın göç ettiği yıldız sistemine dair ipucu.

### Aşama 4 — The Last Transit

- Tetikleyici: Harita verisi ve yeterli navigasyon kapasitesi.
- Bulgu: Eski bir geçiş rotası ve terk edilmiş filo izi.
- Seçenek: Filo enkazını kurtar, rotayı doğrula veya sinyali yayınla.
- Sonuç: Kayıp uygarlığın son yolculuğuna ilişkin önemli kanıt.

### Aşama 5 — The Memory of Stars

- Tetikleyici: Önceki dört aşamanın tamamlanması ve analiz kapasitesi.
- Bulgu: Uygarlığın kaybolmadığı; galaktik bir felaketten kaçınmak için bilinçli biçimde iletişimini kapattığına dair kayıt.
- Sonuç: Chronicle kaydı, özel araştırma dalı için veri ve galaktik ölçekte yeni bir hikâye ipucu.

Bu zincir tek seferlik bir “çok büyük kaynak ödülü” vermek zorunda değildir. Asıl ödül yeni bir araştırma yolu, keşif bilgisi, koleksiyon kaydı ve oyuncunun galaktik tarihteki yeridir.

## 95.4 İçerik yazım standardı

Her keşif metni:

- 1–3 kısa paragrafla ana durumu anlatmalı.
- Oyuncuya bilmediği sonucu önceden söylememeli.
- Riskli seçeneğin genel risk seviyesini açıklamalı.
- Kararların etkisini daha sonra raporda göstermeli.
- Gerçek dünyadaki kültürleri karikatürleştirmemeli.
- Çeviride anlam kaybetmeyecek şekilde içerik anahtarlarıyla yönetilmeli.
- Ödül miktarını metin içine sabitlememeli; denge parametreleri ayrı konfigürasyonda tutulmalı.

---

# 96. NPC ilk temas ve diplomasi durum makinesi

## 96.1 İlişki durumları

Her NPC medeniyetle ilişki şu durumlardan biriyle temsil edilir:

1. Unknown — Henüz temas yok.
2. Detected — Varlığı tespit edildi, kimliği net değil.
3. Contacted — İlk iletişim kuruldu.
4. Cautious — Karşılıklı temkinli ilişki.
5. Neutral — Tarafsız ilişki.
6. Cooperative — Belirli iş birliği var.
7. Allied — Resmî ittifak veya savunma anlaşması.
8. Hostile — Açık düşmanlık.
9. At War — Aktif savaş.
10. Ceasefire — Geçici ateşkes.

Durum geçişi tek bir diyalog düğmesine bağlı olmamalıdır. Önceki eylemler, itibar, anlaşma ihlalleri ve karşı tarafın çıkarları dikkate alınır.

## 96.2 İtibar boyutları

Tek bir genel itibar puanı yerine en az üç boyut kullanılır:

- **Trust:** Anlaşmalara uyma ve verilen sözleri yerine getirme.
- **Influence:** Ekonomik, bilimsel veya diplomatik katkı.
- **Threat:** Askerî baskı ve saldırgan faaliyet algısı.

Bu değerler oyuncuya tam sayı olarak açıklanmak zorunda değildir; ancak ilişki ekranında “güven artıyor”, “askerî tehdit algısı yüksek” gibi anlaşılır durumlar gösterilir.

## 96.3 Diplomatik eylemler

- İlk temas mesajı.
- Bilgi paylaşımı.
- Ticaret anlaşması.
- Bilimsel değişim.
- Sınır geçiş izni.
- Ortak keşif.
- Savunma anlaşması.
- Saldırmazlık anlaşması.
- Ültimatom.
- Ateşkes.

Her anlaşmanın süresi, tarafları, yükümlülükleri, sona erme koşulu ve ihlal sonucu bulunur. İlk sürümde karmaşık çok taraflı anlaşmalar yerine iki taraflı ve sınırlı süreli anlaşmalarla başlanır.

## 96.4 Diplomasi suistimalleri

- Yeni hesaplar üzerinden anlaşma spam'i engellenir.
- Aynı oyuncu/ittifak üzerinde tekrar eden diplomasi eylemlerine bekleme süresi uygulanır.
- Anlaşma ihlalleri Chronicle ve diplomatik geçmişe kaydedilir.
- Yeni oyuncuların yanlışlıkla ağır ve geri alınamaz anlaşmalara girmesi önlenir.
- NPC'nin oyuncuyu sınırsız görev döngüsüne sokması engellenir.

---

# 97. Bölgesel nüfuz, yıldız sistemi kontrolü ve sınırlar

Bölge kontrolü sadece bir oyuncunun bir gezegeni işgal etmesiyle belirlenmemelidir. Ekonomi, lojistik, keşif, diplomasi ve savunma birlikte nüfuz oluşturur.

## 97.1 Nüfuz kaynakları

- Kalıcı koloni varlığı.
- Yörünge istasyonu.
- Ticaret hacmi.
- Keşif ve harita katkısı.
- İttifak ortak projeleri.
- Diplomatik anlaşmalar.
- Lojistik ağ ve geçit erişimi.

## 97.2 Nüfuzun işlevi

Nüfuz şu faydaları sağlayabilir:

- Bölgesel pazar bilgisi.
- Daha güvenilir lojistik rotaları.
- NPC diplomasi seçenekleri.
- Ortak savunma ve keşif projelerine erişim.
- Bölgesel etkinliklerde karar hakkı.

Nüfuz doğrudan bütün kaynak üretimini katlayan, en güçlü oyuncunun daha da güçlenmesini sağlayan bir çarpan olmamalıdır. Özellikle erken oyunda bölgesel kontrol avantajları sınırlı tutulur.

## 97.3 Kontrol tipleri

- **Presence:** Bölgede varlık bulunur.
- **Influence:** Ekonomik veya diplomatik ağırlık vardır.
- **Contested:** Birden fazla güç benzer nüfuza sahiptir.
- **Dominant:** Bir taraf belirgin çoğunluğa sahiptir.
- **Federated:** Birden fazla oyuncu/ittifak tarafından ortak yönetilir.

Bu durumların her biri haritada ikon ve metinle belirtilir. Sadece renk farklılığına güvenilmez.

## 97.4 Yeni oyuncu ve küçük ittifak koruması

Bölgesel kontrol sistemi yeni oyuncuların bütün erişilebilir alanlardan dışlanmasına yol açmamalıdır. Başlangıç sektörlerinde korumalı kolonileşme alanları, alternatif rota ve rekabetçi olmayan keşif hedefleri bulunur. Büyük ittifakların tüm haritayı kilitlemesini engellemek için lojistik maliyet, diplomatik yükümlülük ve kontrol bakım giderleri tasarlanır.

---

# 98. İttifak operasyonları ve ortak proje yönetimi

## 98.1 Operasyon türleri

- Ortak keşif.
- Savunma görevi.
- Kaynak kurtarma.
- Antik yapı araştırması.
- Mega yapı inşaatı.
- NPC diplomatik heyeti.
- Bölgesel afet müdahalesi.

## 98.2 Katkı türleri

Katkı sadece kaynak bağışı değildir:

- Kaynak.
- Araştırma verisi.
- Filo lojistiği.
- Keşif bilgisi.
- Üretim kapasitesi.
- Diplomatik etki.
- Görev tamamlama.

Her projenin katkı bütçesi önceden açıklanır. Oyuncu katkı verdiğinde bunun hangi aşamaya gittiğini görür.

## 98.3 Ödül dağıtımı

Ödüller katkı tipine göre paylaştırılır ancak sadece en zengin üyelere yoğunlaşmamalıdır. Proje türüne göre katkı puanları belirlenir. Yönetici elle pay dağıtıyorsa karar kayda geçer ve üyeler tarafından incelenebilir.

## 98.4 Proje emniyeti

- Büyük kaynak çekimi çoklu onay gerektirir.
- Proje fonu ile ittifak hazinesi ayrıdır.
- Proje iptalinde iade politikası baştan gösterilir.
- Üye ayrılırsa katkı ve hak ediş kaydı korunur.
- Proje yöneticisi değişse de operasyon kaybolmaz.

---

# 99. Canlı operasyon ve etkinlik takvimi

Canlı operasyon, oyuncuyu sürekli giriş yapmaya zorlayan bir takvim olmamalıdır. Etkinlikler oyuncunun uygun olduğu zamanlarda katılabileceği, aşamaları ve bitiş koşulları belli içerikler sunar.

## 99.1 Önerilen içerik ritmi

| Sıklık | İçerik | Tasarım hedefi |
|---|---|---|
| Haftalık | Küçük keşif rotasyonu veya ticaret kontratı | Kısa vadeli yeni hedef |
| 2–4 haftada bir | Bölgesel olay veya NPC gelişmesi | Topluluk etkileşimi |
| 8–12 haftada bir | Büyük hikâye bölümü/sezon | Yeni anlatı ve sistem genişlemesi |
| Yılda 1–2 kez | Büyük evren genişlemesi | Uzun vadeli yeni alanlar |

Etkinliğin tam süresi, saat dilimi ve katılım koşulu açıkça gösterilir. Kritik görevlerin tamamı yalnızca birkaç saatlik dar bir pencereye bağlanmaz.

## 99.2 Etkinlik şablonu

Her etkinlik şu alanları içermelidir:

- Etkinlik kimliği ve sürümü.
- Başlangıç/bitiş zamanı ve saat dilimi.
- Hedef oyuncu/ittifak/evren segmenti.
- Hikâye özeti.
- Katılım koşulları.
- Aşamalar ve görevler.
- Ödül havuzu ve dağıtım yöntemi.
- Başarısızlık ve kısmi başarı koşulları.
- Etkinlik sonrası galaksi değişimi.
- Analitik olaylar.
- Moderasyon ve destek planı.

## 99.3 Etkinlik yayın kontrol listesi

- Staging evreninde test edildi.
- Ekonomi ödülleri simüle edildi.
- Aynı oyuncunun birden fazla ödül alması engellendi.
- Zaman dilimleri doğrulandı.
- Çeviriler tamamlandı.
- Mobil web ekranı test edildi.
- Destek ekibi bilgilendirildi.
- Geri alma veya durdurma planı hazır.
- Etkinlik bitişinde ödül dağıtımı uzlaştırma raporuyla doğrulanır.

---

# 100. Ürün analitiği: olay sözlüğü ve karar bağları

Analitik olaylar kişisel veri toplamayı en aza indirerek ürün davranışını anlamak için kullanılır. Oyun içi olaylar, hesap güvenliği ve ürün analitiği amaçlarıyla açıkça ayrıştırılmalıdır.

## 100.1 Temel olay adlandırması

Olay adları `domain.action` biçiminde tutulur.

Örnekler:

- `onboarding.planet_selected`
- `building.upgrade_started`
- `building.upgrade_completed`
- `research.started`
- `research.completed`
- `fleet.dispatched`
- `fleet.returned`
- `expedition.signal_found`
- `expedition.choice_made`
- `expedition.chain_completed`
- `market.order_created`
- `market.trade_completed`
- `alliance.joined`
- `alliance.project_contributed`
- `combat.report_opened`
- `chronicle.entry_unlocked`

## 100.2 Olay veri alanları

Her olayda mümkün olduğunca şu ortak alanlar bulunur:

- `event_id`: Tekil olay kimliği.
- `event_name`: Sözlükte tanımlı olay adı.
- `event_version`: Şema sürümü.
- `occurred_at`: Sunucu zamanı.
- `player_id`: İç analitik kimliği; raporlama katmanında takma adlandırılır.
- `universe_id`: Evren kimliği.
- `session_id`: Oturum kimliği.
- `entity_id`: İlgili bina, filo veya görev.
- `correlation_id`: İlişkili işlemleri birleştirmek için.
- `properties`: Sınırlı ve belgelenmiş olay alanları.

Analitik olaylarına parola, ödeme kimlik bilgisi, özel mesaj içeriği veya gereksiz hassas veri eklenmez.

## 100.3 Ürün karar tablosu

| Sinyal | Olası sorun | İncelenecek alan |
|---|---|---|
| Gezegen seçimi var, ilk bina yok | İlk hedef anlaşılmıyor | Onboarding ve bina gereksinimleri |
| Bina başlatma yüksek, araştırma düşük | Sistem bağlantısı anlaşılmıyor | Araştırma keşfedilebilirliği |
| Filo üretimi var, keşif gönderimi düşük | Görev riski veya maliyeti belirsiz | Filo gönderim sihirbazı |
| Keşif gönderimi yüksek, rapor açma düşük | Yolculuk sonrası içerik zayıf | Rapor kalitesi ve bildirim |
| Pazar emirleri var, eşleşme az | Arz-talep/likidite sorunu | Bölgesel pazar ve kaynak dağılımı |
| İttifak üyeliği yüksek, katılım düşük | Ortak hedefler zayıf | Proje tasarımı ve rol sistemi |

Tek bir metrik düşüşü doğrudan oyun dengesi değişikliğine yol açmaz. Önce segment, sürüm, platform, evren yaşı ve olası teknik sorunlar incelenir.

---

# 101. Üretim kalitesi: Definition of Ready ve Definition of Done

## 101.1 Definition of Ready

Bir iş geliştirmeye hazır sayılmak için:

- Kullanıcı amacı açıklanmış olmalı.
- Başlangıç ve bitiş durumları tanımlanmalı.
- Veri sahibi modül belirlenmeli.
- Başarılı ve başarısız akışlar yazılmalı.
- Yetki ve kaynak kontrolü belirtilmeli.
- Analitik olayları tanımlanmalı.
- Test kabul kriterleri yazılmalı.
- UI durumu ve responsive davranış belirtilmeli.
- İçerik ve çeviri gereksinimleri belirlenmeli.
- Bağımlılıklar ve riskler kaydedilmeli.

## 101.2 Definition of Done

Bir özellik yalnızca kod yazıldığı için tamamlanmış sayılmaz. Aşağıdaki koşullar karşılanmalıdır:

1. Kod gözden geçirilmiş ve ana dala alınmış.
2. Unit ve integration testleri geçiyor.
3. İlgili E2E senaryosu geçiyor.
4. Yetki ve kaynak kontrolleri sunucu tarafında.
5. Idempotency ve tekrar istek davranışı test edilmiş.
6. Hata, timeout ve geri deneme davranışı belirlenmiş.
7. Log, metric ve trace eklenmiş.
8. Mobil ve masaüstü görünüm doğrulanmış.
9. Erişilebilirlik kontrolleri yapılmış.
10. İçerik/çeviri anahtarları tamamlanmış.
11. Admin araçları gerekiyorsa bağlanmış.
12. Runbook ve destek notları güncellenmiş.
13. Feature flag veya rollback planı hazır.
14. QA kabulü alınmış.

---

# 102. İlk üretim dikey dilimi için ayrıntılı teslimatlar

Dikey dilim, oyunun tamamı değildir. Ürün vaadini uçtan uca kanıtlayan küçük ama gerçek çalışan bir parçadır.

## 102.1 Dikey dilimin kapsamı

- Kayıt ve oturum açma.
- Tek evren ve bir başlangıç sektörü.
- Altı gezegen türünden en az üçü görsel/ekonomik olarak seçilebilir; veri modeli altısını da destekler.
- Bir ana gezegen.
- 8–10 temel bina.
- 8–12 temel teknoloji.
- 5 temel gemi.
- Basit filo hareketi.
- 8–12 keşif olayı.
- Tek bir 3 aşamalı keşif zinciri.
- Basit NPC keşif hedefi.
- Galaksi haritası.
- Kaynak ledger ve zamanlanmış iş motoru.
- Admin panelinden bina/teknoloji/keşif içeriği düzenleme.

## 102.2 Dikey dilim dışı

- Geniş oyuncu pazarı.
- Büyük ölçekli ittifak savaşları.
- Titan ve mega yapı üretimi.
- Çok taraflı diplomatik anlaşmalar.
- 1000 oyunculuk canlı evren iddiası.
- Native mobil uygulama.
- Geniş sezon sistemi.

## 102.3 Dikey dilim E2E senaryosu

1. Oyuncu kayıt olur.
2. Başlangıç gezegenini seçer.
3. Kaynak üretimini görür.
4. Metal binasını yükseltir.
5. İnşaat görevi veritabanına yazılır.
6. Oyuncu oturumu kapatır.
7. Test saati ilerletilir.
8. Worker inşaatı tamamlar.
9. Oyuncu tekrar giriş yapar.
10. Yeni bina seviyesi ve rapor görünür.
11. Oyuncu araştırma başlatır.
12. Scout üretir.
13. Filo keşfe gönderilir.
14. Keşif olayı oluşur.
15. Oyuncu bir seçim yapar.
16. Ödül ve görev zinciri güncellenir.
17. Chronicle kaydı oluşur.
18. Aynı komut tekrarlanır; ikinci ödül veya ikinci harcama oluşmaz.

Bu senaryo baştan sona otomatik test edilmeden dikey dilim tamamlandı sayılmaz.

---

# 103. Alfa ve beta oyuncu araştırma planı

## 103.1 Kapalı alfa

Amaç: Temel döngü anlaşılır mı, teknik altyapı doğru mu, ekonomik açık var mı?

Örnek kapsam:

- 30–100 davetli test kullanıcısı.
- Tek test evreni.
- Sınırlı içerik havuzu.
- Ekonomi ve görev raporlarının yoğun izlenmesi.
- Düzenli oyuncu görüşmeleri.

Bu sayılar istatistiksel başarı garantisi değildir; ilk kullanılabilirlik ve sistem hatası bulma ölçeğidir.

## 103.2 Kapalı beta

Amaç: Gerçek çok oyunculu davranışı, ekonomi akışını ve sosyal sistemleri test etmek.

- Daha geniş oyuncu grubu.
- Gerçek zamanlı pazar denemeleri.
- İttifak ve ortak proje testleri.
- Saldırı/koruma kurallarının doğrulanması.
- Çoklu cihaz ve tarayıcı testi.
- Oyuncu destek süreçlerinin denenmesi.

## 103.3 Oyuncu görüşmesi soruları

- İlk girişte ne yapman gerektiğini anladın mı?
- Hangi ekran seni en çok düşündürdü?
- İlk inşaatın bitmesini beklerken ne yaptın?
- Keşif raporunda seni şaşırtan veya hayal kırıklığına uğratan ne oldu?
- Bir sonraki oturum için kendi hedefini belirleyebildin mi?
- Kaybettiğinde sonucu adil buldun mu?
- Oyun seni gereksiz yere sürekli kontrol etmeye zorluyor mu?
- Hangi sistemi kaldırırsak oyun daha anlaşılır olur?
- Hangi sistemi derinleştirirsek oyun daha anlamlı olur?

Test görüşmeleri oyuncuyu yönlendirmeyen, açık uçlu biçimde yapılmalıdır.

---

# 104. Yayın kapıları — v6.0 güncellemesi

## Gate A — UX Prototype

- [ ] Global navigasyon çalışır.
- [ ] Ana ekran ve gezegen ekranı tamamdır.
- [ ] Bina ve araştırma kartları gereksinimleri doğru gösterir.
- [ ] Mobil web kullanılabilirliği doğrulanmıştır.
- [ ] Empty, loading, stale ve error durumları tasarlanmıştır.

## Gate B — Gameplay Vertical Slice

- [ ] Kaynak üretimi sunucu tarafından hesaplanır.
- [ ] İnşaat çevrimdışıyken tamamlanır.
- [ ] Araştırma kilit açmaları tutarlıdır.
- [ ] Gemi üretimi ve filo rezervasyonu çalışır.
- [ ] Keşif sonucu ve karar akışı tamamlanır.
- [ ] Tekrarlı istek çift ödül/harcama yaratmaz.

## Gate C — Content Pipeline

- [ ] Admin Studio içerik şeması doğrular.
- [ ] Taslak ve yayınlanmış içerik ayrıdır.
- [ ] İçerik sürümü ve geri alma bulunur.
- [ ] Çeviri eksikleri yayın öncesi yakalanır.
- [ ] Keşif olayları tekrar ve ödül sınırlarına uyar.

## Gate D — Multiplayer Alpha

- [ ] Oyuncular birbirlerini haritada görebilir.
- [ ] Temel ticaret veya güvenli kaynak transferi test edilmiştir.
- [ ] NPC ve oyuncu sahipliği karışmaz.
- [ ] Yeni oyuncu koruması doğrulanmıştır.
- [ ] Moderasyon ve raporlama araçları vardır.

## Gate E — Public Beta / Launch Readiness

- [ ] Yük testi hedefleri karşılanır.
- [ ] Kritik güvenlik açıkları kapatılmıştır.
- [ ] Backup/restore denemesi başarıyla yapılmıştır.
- [ ] Destek ve olay müdahale runbook'ları hazırdır.
- [ ] Oyuncu gizlilik ve kullanım şartları yayımlanmıştır.
- [ ] Ödeme varsa mağaza, iade ve vergi süreçleri test edilmiştir.
- [ ] Geri alma ve bakım modu tatbikatı yapılmıştır.
- [ ] Ekonomi simülasyonu ve gerçek oyuncu testi birlikte değerlendirilmiştir.

---

# 105. v6.0 karar kaydı

Aşağıdaki kararlar sonraki tasarım değişikliklerinde korunacak temel yönü gösterir:

1. ORVANTA tarayıcı tabanlı ve 2D ağırlıklı kalır.
2. Görsel kimlik koyu lacivert galaksi, turkuaz/mavi ışık ve ölçülü altın vurgudur.
3. Oyunun ana döngüsü gezegen → ekonomi → bina/araştırma → filo → keşif → galaktik etkileşim biçimindedir.
4. Keşif sistemi temel farklılaştırıcıdır; ödül kutusu veya ücretli şans sistemi değildir.
5. Oyuncu çevrimdışı kaldığı için sırf zaman geçti diye ağır kayba uğramaz.
6. Rekabetçi güç v9.0 ile sınırlı ve şeffaf biçimde satılabilir; güç ürünleri denge denetimine tabidir.
7. Temel oyun sonuçları server-authoritative ve denetlenebilir olmalıdır.
8. Büyük özellikler dikey dilim ve simülasyonla doğrulanmadan geniş kapsamlı canlı sürüme taşınmaz.
9. İçerik admin aracı üzerinden sürümlenebilir olmalıdır.
10. Başarı yalnızca oturum süresiyle değil oyuncu memnuniyeti, adalet algısı, ilerleme ve sağlıklı geri dönüş ile ölçülür.

## 105.1 Hâlâ doğrulanması gereken konular

- Başlangıç kaynak miktarları ve bina maliyetlerinin nihai dengesi.
- Evren başına oyuncu yoğunluğu ve sektör boyutu.
- Bölgesel pazarın ilk sürümde gerekli olup olmadığı.
- PvP koruma süresi ve saldırı limitleri.
- NPC medeniyetlerinin oyuncu sayısına göre ölçeklenmesi.
- İttifak proje katkı puanlarının ağırlıkları.
- Uzun vadeli kaynak enflasyonu ve kaynak sink'leri.
- İçerik üretim maliyeti ve yeni keşif zinciri yayın ritmi.
- Gerçek trafik altında altyapı maliyeti.

Bu kararlar varsayımla kesinleştirilmemeli; prototip ve test verisiyle kapatılmalıdır.

---

# 106. Sürüm geçmişi ve belge yönetimi — v6.0

| Sürüm | Kapsam |
|---|---|
| v1.0 | Temel ürün fikri, evren, oyun döngüleri |
| v2.0 | Gezegen ve keşif sistemlerinin genişletilmesi |
| v3.0 | Bina, teknoloji, gemi ve savaş katalogları |
| v4.0 | Uzun vadeli ilerleme, canlı galaksi, ekonomi ve ürün sağlığı |
| v5.0 | Veri modeli, API, görev motoru, frontend mimarisi, backlog ve operasyon |
| v6.0 | Ekran bazlı UX, onboarding, içerik sözleşmeleri, diplomasi, bölgesel nüfuz, canlı operasyon ve yayın kapıları |

## Belge kullanım kuralı

- Bu ana belge ürün ve sistem tasarımının referansıdır.
- Uygulama kararları ADR (Architecture Decision Record) ile kaydedilir.
- Denge parametreleri kod içinde dağınık sabitler olarak tutulmaz; sürümlenmiş konfigürasyondan yönetilir.
- Bir tasarım değişikliği ekonomi, savaş, UI, veri modeli veya canlı operasyonu etkiliyorsa ilgili bölümler birlikte güncellenir.
- Eski sürüm dosyaları arşivlenir; ana dosyanın üzerine sessizce yazılmaz.

---

# 107. Sonraki üretim adımı: Tasarımdan çalışan ürüne

v6.0 sonrasında en yüksek değerli çalışma yeni bir geniş konsept belgesi yazmak değil, dikey dilimi geliştirmektir. Sıradaki teknik teslimatlar:

1. Repository bootstrap ve CI pipeline.
2. Authentication ve player profile.
3. Universe/planet seed data.
4. Resource ledger ve offline accrual.
5. Building job lifecycle.
6. Research job lifecycle.
7. Shipyard queue.
8. Fleet mission lifecycle.
9. Expedition event resolver.
10. Overview, Planet, Building, Research, Fleet ve Explore ekranları.
11. Admin content editor için ilk şemalar.
12. E2E vertical slice ve test raporu.

İlk çalışan sürüm için hedef, geniş içerik miktarı değil, bu on iki teslimatın güvenilir biçimde uçtan uca işlemesidir.

**ORVANTA'nın ilk başarı kanıtı:** Oyuncu tarayıcıdan girer, gezegenini seçer, kaynak üretir, bir yapı geliştirir, araştırma yapar, gemi üretir, keşif görevi gönderir, raporu okur ve bütün bu süreçleri yeniden giriş yaptığında tutarlı bulur. Bu döngü sağlam çalışmadan daha büyük galaktik özellikler eklenmez.


---

# 108. v0.1 oynanabilir prototip — uygulama kaydı

## 108.1 Teslimat

ORVANTA'nın ilk tarayıcı prototipi `ORVANTA_Playable_Prototype_v0_1.html` olarak oluşturulmuştur. Tek HTML dosyasıdır; arayüz, stil ve oyun mantığı aynı dosyada bulunur. Harici görsel/CDN veya oyun motoru gerektirmez. `ORVANTA_Playable_Prototype_v0_1_README.md` çalıştırma ve sınırları açıklar.

Bu prototip, üretim sürümü değil; temel döngüyü hızlıca deneyimlemek ve kullanıcı geri bildirimi toplamak için hazırlanmış dikey dilimdir.

## 108.2 Uygulanan oynanış

- Altı başlangıç gezegeni: Volcanic, Oceanic, Glacial, Arid, Terran, Exotic.
- Her başlangıç gezegenine bir doğal bonus ve kısa gezegen profili.
- Metal, Crystal, Isotope, Energy, Data ve Credits kaynak paneli.
- Saatlik üretim, enerji dengesi ve basit kapasite sınırı.
- Tek aktif inşaat kuyruğu ve gerçek zamanlı bina tamamlanması.
- Bina kataloğunda yedi prototip yapı.
- Araştırma kuyruğu, altı başlangıç araştırması ve ön koşul ilişkileri.
- Dört prototip gemi ve tersane üretim kuyruğu.
- Filo envanteri ve keşif görevi gönderme.
- İlk keşif için garantili sinyal olayı; sonraki görevlerde olay havuzu.
- Kaynak/veri ödülleri ve keşif koleksiyonu.
- Altı yıldız sisteminden oluşan örnek sektör haritası.
- Galaktik olay günlüğü ve kilometre taşları.
- `localStorage` ile yerel kayıt; JSON dışa aktarma ve sıfırlama.
- Responsive arayüz; koyu lacivert, turkuaz/mavi ve ölçülü altın renk yönü.

## 108.3 Prototipte kullanılan kısa test süreleri

İnşaat, araştırma, gemi üretimi ve keşif süreleri prototipin aynı oturumda denenebilmesi için kısaltılmıştır. Bu değerler canlı oyun dengesi olarak kabul edilmemelidir. Üretim oyununda süreler ekonomi simülatörü, oyuncu testleri ve görev sıklığına göre ayrı konfigürasyondan belirlenmelidir.

## 108.4 Yerel kayıt modeli

Prototipin oyun durumu tarayıcı `localStorage` alanında saklanır. Bu, tek cihazlı test için yeterlidir; ancak güvenilir veya rekabetçi bir MMO için kabul edilemez.

Üretim sürümünde:

1. Kaynak bakiyeleri sunucu tarafında ledger/transaction kayıtlarıyla yönetilir.
2. Bina, araştırma, gemi ve keşif işleri sunucu tarafındaki job tablosuna yazılır.
3. İstemci yalnızca komut gönderir ve sunucunun doğrulanmış durumunu görüntüler.
4. Tamamlanma işlemleri idempotent olmalıdır; aynı job ikinci kez ödül veremez.
5. Offline üretim sunucu zaman damgaları ve doğrulanmış elapsed-time kurallarıyla hesaplanır.
6. Kullanıcı oturumu, hesap kurtarma ve cihazlar arası senkronizasyon eklenir.

## 108.5 Prototip sınırları — henüz uygulanmayanlar

Aşağıdakiler bu teslimatta bulunmaz ve varmış gibi değerlendirilmemelidir:

- Gerçek kullanıcı hesabı ve kimlik doğrulama.
- Çok oyunculu galaksi ve ortak sunucu durumu.
- Sunucu tarafı ekonomi, savaş ve zamanlayıcı doğrulaması.
- Gerçek PvP savaş çözümleyicisi ve savaş raporu.
- Gerçek pazar, ticaret sözleşmeleri ve diplomasi.
- NPC uygarlıklarının bağımsız ekonomi/askerî simülasyonu.
- Keşif filosu hasarı, kurtarma veya eskort gibi tam görev zincirleri.
- Terraforming, koloni yerleşimi ve gezegenler arası yönetim.
- Admin Studio ve içerik sürümleme aracı.
- Anti-cheat, bot tespiti, moderasyon ve canlı operasyon araçları.
- Gerçek yük testi, yedekleme/geri yükleme ve felaket kurtarma.

## 108.6 v0.1 doğrulama kontrol listesi

- [ ] Altı gezegen seçeneğinin tamamı seçilebilir.
- [ ] Yeni oyun başlatıldıktan sonra ana ekran açılır.
- [ ] Kaynaklar zaman içinde artar.
- [ ] Enerji yetersizliğinde üretim verimliliği düşer; arayüz bunu gösterir.
- [ ] Kaynak yeterliyken bina geliştirme başlar.
- [ ] İnşaat tamamlandığında seviye bir kez artar.
- [ ] Araştırma ön koşulları uygulanır.
- [ ] Araştırma tamamlandığında teknoloji seviyesi bir kez artar.
- [ ] Gemi üretimi tamamlandığında envanter artar.
- [ ] İlk keşif görevi sinyal olayı üretir.
- [ ] Keşif ödülü yalnızca görev tamamlandığında verilir.
- [ ] Keşfedilen sistem haritada işaretlenir.
- [ ] Sayfa yenilendiğinde durum korunur.
- [ ] JSON kayıt dışa aktarma işlemi çalışır.
- [ ] Mobil genişliklerde ana kontroller erişilebilir kalır.

## 108.7 v0.2 teknik çalışma sırası

### P0 — Prototip doğrulama

1. Gerçek oyuncularla 5–10 kullanılabilirlik oturumu.
2. İlk 15 dakikalık oyuncu yolculuğu ölçümü.
3. Kaynak akışlarında beklenmedik tıkanma ve taşma kontrolü.
4. Job tamamlanma, yenileme ve offline dönüş senaryoları.
5. Klavye, mobil ve erişilebilirlik kontrolleri.

### P1 — Uygulama iskeleti

1. Tek dosyalı prototipi React/TypeScript bileşenlerine böl.
2. Tasarım token'larını merkezi hale getir.
3. Oyun kurallarını UI kodundan ayır.
4. Kaynak, bina, araştırma, gemi ve keşif kataloglarını sürümlü JSON/veri dosyalarına taşı.
5. Domain model ve saf hesaplama fonksiyonları için unit test yaz.

### P2 — Backend dikey dilimi

1. PostgreSQL şeması ve migration sistemi.
2. Kullanıcı hesabı ve güvenli oturum.
3. Planet, resource ledger ve building job modelleri.
4. İdempotent job processor.
5. Sunucu tarafı offline accrual.
6. Keşif görevi ve ödül çözümleyicisi.
7. İstemci-server senkronizasyonu.

### P3 — Multiplayer temeli

1. Universe ve sector seed verisi.
2. Oyuncu/gezegen sahipliği.
3. Keşif edilmiş koordinatlar ve görünürlük kuralları.
4. Güvenli kaynak transferi.
5. İttifak davetleri ve üyelik.
6. Audit log ve moderasyon temelleri.

## 108.8 v0.1 sürüm kararı

ORVANTA'nın görsel ve ürün yönü değişmemiştir: tarayıcı tabanlı, 2D ağırlıklı, sade ve hızlı; koyu lacivert galaksi, turkuaz/mavi ışık ve ölçülü altın vurgular. 3D grafik veya gerçek zamanlı 3D savaş, çekirdek ürünün ön koşulu değildir.

**Bir sonraki başarı kapısı:** Oyuncunun gezegen seçimi → kaynak üretimi → bina/araştırma → gemi üretimi → keşif → keşif raporu döngüsünü aynı tarayıcı oturumunda ve sayfa yenilemesinden sonra sorunsuz tamamlaması. Çok oyunculu üretim altyapısı bu dikey dilim doğrulandıktan sonra geliştirilir.

---

# 109. Sürüm geçmişi — v7.0

| Sürüm | Kapsam |
|---|---|
| v1.0 | Temel ürün fikri, evren ve ana oyun döngüleri |
| v2.0 | Gezegen ve keşif sistemlerinin genişletilmesi |
| v3.0 | Bina, teknoloji, gemi, savaş ve galaksi katalogları |
| v4.0 | Uzun vadeli ilerleme, canlı galaksi, ekonomi ve ürün sağlığı |
| v5.0 | Veri modeli, API, görev motoru, frontend mimarisi ve geliştirme backlog'u |
| v6.0 | Ekran bazlı UX, onboarding, içerik sözleşmeleri ve yayın kapıları |
| v7.0 | İlk oynanabilir tarayıcı prototipi, kapsamı, sınırları ve v0.2 teknik planı |


---

# 110. Monetizasyon stratejisi — ORVANTA Pay-to-Win Commerce v2.0

## 110.1 Ticari karar

**Ana karar: ORVANTA Free-to-Play + Pay-to-Win olacaktır.** Oyuncular gerçek para harcayarak oyun içi premium para birimi olan **Orbits** satın alabilir. Orbits; kaynak paketleri, süre hızlandırmaları, üretim bonusları, sınırlı ek kuyruk/komuta kapasitesi ve belirli askeri avantajlar için kullanılabilir.

Bu model kozmetik satışından daha yüksek ödeme motivasyonu yaratabilir; aynı zamanda oyuncular arasında güç farkı, kaynak enflasyonu ve güven kaybı riski taşır. Bu nedenle ORVANTA'nın P2W kararı gizli veya sınırsız değil; açıkça tanımlanmış ürünler, limitler ve performans ölçümleriyle uygulanacaktır.

**Kapsam:** P2W ürünleri oyunun açık galaksisinde gerçek ekonomik/askeri avantaj sağlar. Ancak özel turnuva, prestij ligi veya sezon finallerinde ücretli savaş güçlendirmeleri kapatılabilir ya da normalize edilebilir. Bu modlar ayrı kurallarla duyurulur.

## 110.2 Premium para birimi — Orbits

- Kod: `orbits`
- Tür: Premium, satın alınabilir, hesap bazlı para birimi.
- Oyuncular arasında transfer: Yasak.
- Pazar üzerinden satılabilirlik: Yasak.
- Credits'e dönüşüm: Yasak.- Negatif bakiye: Yasak.
- İade/chargeback: Ödeme sağlayıcısı ve mağaza kurallarına göre işlenir.
- Bakiye defteri: Her yükleme ve harcama değişmez ledger kaydı üretir.

İlk mağaza sürümünde gereksiz para birimi dönüşüm karmaşası yaratmamak için doğrudan ürün satın alımı da sunulabilir. Orbits paketleri gösterilirken her paketin gerçek para bedeli açıkça belirtilmelidir.

## 110.3 Pay-to-Win ürün kategorileri

### A. Kaynak paketleri

Oyuncu metal, crystal, isotope ve ileri safhada sınırlı quantum data paketleri satın alabilir.

Kurallar:
- Paketler oyuncunun hesap/çağ seviyesine göre tanımlanır.
- Satın alınan kaynaklar hesaba bağlıdır; diğer oyunculara veya pazara devredilemez.
- Kaynak paketi satın alma limiti ürün ve dönem bazında tanımlanır.
- Paket miktarı, oyuncunun mevcut üretim kapasitesi ve hesap ilerlemesiyle birlikte gösterilir.
- Exotic Matter ve Ancient Relics ilk sürümde doğrudan satılmaz; bu kaynaklar keşif/oyun içi başarıyla kazanılır.
- Kaynak paketleri sunucu tarafında ledger üzerinden eklenir; istemci kendi bakiyesini değiştiremez.

Başlangıç ürün taslağı:

| Ürün | İçerik | Tasarım notu |
|---|---|---|
| Starter Supply | Erken oyun metal + crystal | Yeni bina/araştırma adımlarını hızlandırır |
| Industrial Supply | Metal ağırlıklı paket | Orta oyun bina ve gemi üretimi |
| Research Supply | Crystal + Quantum Data (data miktarı sınırlı) | Araştırma ilerlemesi |
| Fleet Supply | Metal + crystal + isotope | Filo üretimi ve operasyon hazırlığı |
| Strategic Reserve | Büyük kaynak paketi | Yalnızca olgun hesaplar; dönemsel satın alma limiti |

Paket miktarları ekonomi simülatöründe belirlenmeden canlı mağazaya konmaz.

### B. Süre hızlandırmaları

Satılabilir hızlandırmalar:
- Construction Boost: Aktif inşaatın kalan süresini azaltır.
- Research Boost: Aktif araştırmanın kalan süresini azaltır.
- Shipyard Boost: Aktif gemi üretim kuyruğunu hızlandırır.
- Instant Completion: Belirli bir işin kalan süresini sıfırlayabilir; yüksek Orbits bedeli ve günlük/haftalık limit uygulanır.

Kurallar:
- Hızlandırma satın alma öncesinde kalan süreyi ve yeni bitiş saatini gösterir.
- Kuyruk sırası ve ön koşullar hızlandırma ile atlanamaz.
- Bir iş tamamlandıktan sonra ikinci kez ödül veya kaynak üretemez.
- Aynı iş üzerinde hızlandırmaların uygulanma sırası deterministik olmalıdır.
- Başlangıç onboarding görevleri ve ilk oyuncu koruması satın alma gerektiren bekleme duvarına dönüştürülemez.

### C. Üretim ve araştırma güçlendirmeleri

Önerilen ilk prototip ürünleri:

| Booster | Etki | Süre | Birikim kuralı |
|---|---:|---:|---|
| Industrial Surge | Kaynak üretimi +%20 | 24 saat | Aynı kategoride tek aktif |
| Research Focus | Araştırma hızı +%20 | 24 saat | Aynı kategoride tek aktif |
| Shipyard Overdrive | Gemi üretim hızı +%20 | 24 saat | Aynı kategoride tek aktif |
| Logistics Window | Kargo operasyonu verimliliği +%10 | 24 saat | Aynı kategoride tek aktif |

Bu değerler prototip hipotezidir. Ekonomi simülasyonu, kaynak enflasyonu ve uzun vadeli güç farkı ölçülmeden sabitlenemez. Booster etkileri çevrimdışı sürede de gerçek zamanlı işler; oyuncuyu aktif kalmaya zorlamaz.

### D. Ek kapasite ve kuyruk ürünleri

P2W modelinde sınırlı kapasite avantajları satılabilir:
- Bir ek inşaat kuyruğu lisansı.
- Bir ek araştırma kuyruğu lisansı.
- Bir ek filo görev planlama yuvası.
- Ek kayıtlı filo preset yuvaları.

İlk prototip üst limitleri:
- İnşaat kuyruğu: Ücretsiz temel 1 + ücretli en fazla 1 ek.
- Araştırma kuyruğu: Ücretsiz temel 1 + ücretli en fazla 1 ek.
- Eşzamanlı filo görevi: Ücretsiz temel kapasitenin üzerine en fazla 1 ücretli yuva.
- Savaşta kullanılabilir filo sayısı, ücretli yuva nedeniyle sınırsız artamaz; açık saldırı ve savunma limitleri aynen uygulanır.

Kalıcı lisans ve abonelik süresince aktif olan lisans birbirinden ayrılmalı; oyuncu satın almadan önce hangisini aldığını görmelidir.

### E. Sınırlı savaş avantajları

ORVANTA'nın açık Pay-to-Win kararı gereği doğrudan savaş avantajı da satılabilir. Ancak bunlar sayısal, sınırlı ve denetlenebilir olmalıdır.

Önerilen ilk ürünler:

| Ürün | Etki | Kapsam | Limit |
|---|---:|---|---|
| Tactical Overcharge | Saldırı gücü +%5 | Tek filo savaşı | Savaş başına 1 saldırı güçlendirmesi |
| Shield Matrix | Kalkan dayanımı +%5 | Tek filo savaşı | Savaş başına 1 savunma güçlendirmesi |
| Emergency Repair | Savaş sonrası onarım kaynak maliyetini -%10 | Tek onarım işlemi | Aynı onarımda 1 kullanım |
| Prototype Weapon Module | İlgili gemide silah gücü +%3 | Takılı olduğu gemi | Gemi başına 1 ücretli prototip modül |
| Prototype Shield Module | İlgili gemide kalkan +%3 | Takılı olduğu gemi | Gemi başına 1 ücretli prototip modül |

Sınırlar:
- Aynı kategorideki güçlendirmeler üst üste eklenemez.
- Savaş başladıktan sonra yeni güçlendirme satın alınamaz veya takılamaz.
- Savaş simülasyonu başladığında kullanılan ürünler savaş kaydına yazılır.
- Tek savaşlık ürünün aktif olacağı savaş önceden belirlenir ve oyuncuya gösterilir.
- Ücretli prototip modüller aynı gemide birden fazla ücretli modül yuvasını dolduramaz.
- Denge testleri sonucunda ücretli bonusların toplam etkisi için ek üst sınır uygulanabilir.
- Prestij ligi, turnuva ve özel rekabet etkinliklerinde bu ürünler devre dışı bırakılabilir.

Bu avantajlar gerçek P2W'dir: ödeme yapan oyuncu aynı şartlardaki ücretsiz oyuncuya karşı ölçülebilir bir güç avantajı elde edebilir. Mağaza bunu gizlememelidir.

### F. Üyelik ve sezon bileti

**ORVANTA Frontier** üyeliği aşağıdakileri birleştirebilir:
- Aylık Orbits tahsisi.
- Üyelik süresince +1 inşaat veya araştırma kuyruğu lisansı (belirlenmiş üst limit dahilinde).
- Dönemsel kaynak paketi.
- Sınırlı süre hızlandırma öğeleri.
- Kozmetik set ve gelişmiş rapor/panel özellikleri.

**Chronicle Pass**:
- Ücretsiz ödül hattı.
- Premium ödül hattı.
- Premium hatta önceden açıklanan Orbits, hızlandırma, kaynak paketi ve kozmetik ödüller bulunabilir.
- Premium ödüllerin toplam güç etkisi sezon başında yayımlanır.
- Ücretsiz oyuncu sezon hikâyesinin temel içeriğine erişebilir.
- Sezon ilerlemesi yalnızca günlük giriş serisine bağlanmaz.

## 110.4 Güç farkının yönetimi

P2W ürünleri gerçek avantaj sağlarken oyun tek bir ödeme yarışına dönüşmemelidir.

### Açık galaksi
- Satın alınan kaynak ve hız avantajları geçerlidir.
- Satın alınan savaş modülleri ve tek savaşlık güçlendirmeler geçerlidir.
- Yeni oyuncu koruması, bölge sınırları ve saldırı limitleri ödeme ile aşılamaz.
- Büyük ittifakların yeni oyuncu bölgelerini sürekli ezmesini önlemek için bölge, hesap yaşı ve güç farkı kuralları uygulanır.

### Prestij ligi ve resmi turnuvalar
- Tek savaşlık ücretli güçlendirmeler devre dışı bırakılır.
- Ücretli prototip modüller standart turnuva konfigürasyonuyla normalize edilir veya yasaklanır.
- Oyuncuların gerçek oyun becerisi ve stratejisi ölçülür.
- Kurallar etkinlik kaydında ve kayıt ekranında gösterilir.

Bu ayrım ana oyunun P2W modelini iptal etmez; turnuvaların ayrı bir rekabet standardı olmasını sağlar.

## 110.5 Güç satışının ekonomi etkisi

Kaynak paketi ve hızlandırmalar kaynak enflasyonu yaratabilir. Bu nedenle canlıya çıkmadan önce 180/365 günlük simülasyonlar yapılmalıdır.

İzlenecek etkiler:
- Kaynak üretimi ile harcama arasındaki fark.
- Hesap başına stok birikimi.
- Kaynak başına pazar fiyatı ve işlem hacmi.
- Satın alınan kaynakların toplam sunucu ekonomisindeki payı.
- Payer ve non-payer hesaplarının bina/araştırma/filo gelişim farkı.
- Büyük oyuncuların bölge ve ittifak kontrolü yoğunlaşması.

Başlangıç denge korkulukları (hipotez; simülasyonda doğrulanmalı):
- Satın alınan kaynakların toplam sunucu kaynağı arzındaki payı sürekli izlenir; %15'i aşan kalıcı trend ekonomi incelemesi başlatır.
- Ücretli savaş bonusu bir savaşta tek kaynak kategorisi başına +%5 ile sınırlandırılır.
- Ücretli üretim hızlandırmaları aynı kategoride birikmez.
- Kaynak paketleri hesabın çağ/seviye segmentine göre limitlenir.
- Ancient Relics ve nadir keşiflerin doğrudan satışına izin verilmez.

## 110.6 Fiyat hipotezleri ve paketler

Aşağıdaki değerler test edilecek varsayımlardır; kesin fiyat, oyuncu araştırması, ülke bazlı satın alma gücü, vergi ve ödeme sağlayıcısı maliyetleriyle belirlenir.

| Ürün | Örnek USD fiyatı | Amaç |
|---|---:|---|
| 500 Orbits | $4.99 | Düşük giriş paketi |
| 1,200 Orbits | $9.99 | Standart paket |
| 2,600 Orbits | $19.99 | Orta paket |
| 5,800 Orbits | $39.99 | Büyük paket |
| 12,500 Orbits | $79.99 | Yüksek paket |
| Frontier Monthly | $7.99–$12.99/ay | Abonelik ve dönemsel avantaj |
| Chronicle Pass | $8.99–$12.99/sezon | Sezon ödülleri |

Büyük paketlerde birim başına daha fazla Orbits verilmesi mümkün; ancak oyuncuya gerçek para maliyeti açıkça görünmelidir. Sahte indirim, geri sayım veya sınırlı stok kullanılmaz.

### Örnek mağaza kategorileri
- Starter Development: başlangıç kaynakları ve kısa hızlandırma.
- Industrial Growth: metal/crystal ve üretim bonusu.
- Research Acceleration: araştırma hızlandırması ve data paketi.
- Fleet Expansion: gemi üretim hızlandırması ve isotope.
- Tactical Arsenal: tek savaşlık sınırlı güçlendirme ve prototip modül.
- Frontier Membership: dönemsel premium paket.

## 110.7 Gelir senaryoları

Temel hesap:

`Aylık brüt satış = MAU × payer conversion × aylık ARPPU`

Aşağıdaki tablo gelir tahmini veya sektör ortalaması değildir; ticari senaryo modelidir:

| MAU | Ödeme oranı | Ödeyen oyuncu | ARPPU | Aylık brüt satış |
|---:|---:|---:|---:|---:|
| 5.000 | %3 | 150 | $12 | $1.800 |
| 10.000 | %4 | 400 | $15 | $6.000 |
| 50.000 | %5 | 2.500 | $18 | $45.000 |
| 100.000 | %6 | 6.000 | $20 | $120.000 |

Bu tutarlar ödeme kesintisi, vergi, iadeler, chargeback, sunucu, personel, pazarlama, içerik ve destek maliyetlerinden önceki brüt satış örnekleridir. P2W modelinin bu dönüşüm oranlarına ulaşacağı garanti edilmez.

## 110.8 Harcama güvenliği ve tüketici koruması

Pay-to-Win modelinde harcama güvenliği daha da önemlidir.
- Oyuncu harcama geçmişini, aylık toplamını ve Orbits bakiyesini görebilir.
- İsteğe bağlı aylık/haftalık harcama limiti tanımlayabilir.
- Limit artırımı için gecikmeli onay uygulanabilir.
- Yüksek tutarlı satın almalarda ek onay ve hesap güvenliği uygulanır.
- Çocuk hesapları ve yaşa uygun kullanıcılar için ebeveyn kontrolleri ve yerel mevzuat uygulanır.
- Ürün etkisi, süresi, limitleri ve savaşta geçerli olup olmadığı satın almadan önce görünür.
- Satın alma ekranı savaş yenilgisi, saldırı veya kaynak açığı anında zorla açılmaz.
- Rastgele ücretli sandık, gacha veya açıklanmayan oranlarla güç satışı yapılmaz.
- Üyelik yenileme, iptal ve iade koşulları açık biçimde gösterilir.

## 110.9 Ödeme ve premium ledger mimarisi

Ödeme sağlayıcısı ülke desteği, yerel ödeme yöntemleri, vergi/makbuz, chargeback, güvenlik ve operasyon maliyetine göre seçilir. Backend `PaymentProviderAdapter` arayüzü kullanır.

Önerilen akış:
1. İstemci katalog ve fiyatı sunucudan alır.
2. Backend siparişi `PENDING` oluşturur.
3. Ödeme sağlayıcısı checkout işlemini yürütür.
4. İmzalı webhook doğrulanır.
5. Sipariş tutarı, para birimi ve provider transaction ID kontrol edilir.
6. Sipariş idempotent biçimde `PAID` olur.
7. Premium ledger'a Orbits yükleme kaydedilir.
8. Oyuncu Orbits harcadığında yeni ledger satırı yazılır.
9. Ürün etkisi sunucu tarafında entitlement/boost olarak tanımlanır.
10. İade/chargeback durumunda ilgili bakiye ve ürün hakları kurallı biçimde ele alınır.

### Asgari tablolar

| Tablo | Sorumluluk |
|---|---|
| `store_products` | Ürün, kategori, etki, süre, limit ve katalog durumu |
| `store_prices` | Bölge, para birimi ve fiyat |
| `orders` | Sipariş durumu ve idempotency |
| `payment_transactions` | Sağlayıcı işlem doğrulaması |
| `payment_webhook_events` | Webhook tekrar engelleme |
| `premium_wallets` | Oyuncu Orbits bakiyesi |
| `premium_ledger` | Değişmez yükleme/harcama defteri |
| `player_boosts` | Aktif ve geçmiş hız/üretim/savaş güçlendirmeleri |
| `resource_grants` | Satın alınan kaynakların provenance kaydı |
| `queue_entitlements` | Ek kuyruk lisansları ve süreleri |
| `combat_modifiers` | Savaşta kullanılan ücretli modüller/güçlendirmeler |
| `purchase_limits` | Hesap ve ürün bazında dönem limitleri |
| `refunds` | İade/chargeback kayıtları |
| `commerce_audit_log` | Sistem ve yönetici denetim izi |

### Zorunlu güvenlik
- İstemci premium bakiyeyi veya ürün etkisini belirleyemez.
- Her ödeme ve harcama idempotent olmalıdır.
- Aynı webhook ikinci kez Orbits yükleyemez.
- Aynı ürün etkisi aynı işlemden iki defa uygulanamaz.
- Savaş sonucu hesaplanırken modifier snapshot'ı sunucu tarafında kaydedilir.
- Ürün etkilerinin süresi sunucu saatine bağlıdır.
- Yöneticinin premium bakiye müdahalesi audit log'a yazılır ve yetki ayrılığı uygulanır.
- Ödeme kartı bilgileri ORVANTA veritabanında saklanmaz.

## 110.10 Pay-to-Win denge denetimi

P2W ürünleri gelir yaratırken oyunun oynanabilirliğini yok etmemelidir. Fairness Audit her sürümde yapılır.

Takip edilecek göstergeler:
- Benzer hesap yaşı, oyun süresi, ittifak gücü ve deneyimde payer/non-payer PvP galibiyet farkı.
- Payer/non-payer D7 ve D30 retention farkı.
- Satın alınan kaynakların toplam sunucu arzındaki payı.
- İlk %1 ve %5 harcama grubunun galaktik kaynak, filo ve bölge kontrolündeki payı.
- Savaşta ücretli modifier kullanılan saldırıların kazanma oranı.
- Ücretli avantaj kullanan oyuncuların rakipleri tarafından terk edilme/ittifaktan ayrılma oranı.
- İade, chargeback, şikâyet ve destek çözüm süresi.

Başlangıç uyarı eşikleri (tasarım hipotezi; veri ile kalibre edilecek):
- Kontrollü karşılaştırmada payer grubunun PvP galibiyet oranı benzer non-payer grubundan 8 yüzde puandan fazla yüksekse ürün denetimi başlat.
- Payer olmayan oyuncuların D30 retention'ı iki ölçüm kohortunda payer grubuna kıyasla 10 yüzde puandan fazla düşerse güç ekonomisini incele.
- Satın alınan kaynaklar toplam kaynak arzının %15'ini iki ardışık ölçüm döneminde aşarsa kaynak paketlerini/limitleri yeniden dengele.
- Tek bir ittifakın galaktik kritik bölgelerin %35'inden fazlasını uzun süre kontrol etmesi durumunda bölgesel sistem ve ittifak yoğunlaşması denetimi başlat.

Bu eşikler otomatik ceza veya satın alma yasağı değildir; ürün, ekonomi ve PvP tasarım ekibi için inceleme tetikleyicisidir. Korelasyon tek başına nedensellik sayılmaz; hesap yaşı, aktivite, deneyim, ittifak ve oyuncu becerisi kontrol edilmelidir.

## 110.11 Yayın takvimi

| Aşama | Monetizasyon kararı |
|---|---|
| Internal Prototype | Satış yok; premium ledger ve ürün etkileri mock data ile test |
| Closed Alpha | Gerçek para satışı yok; ürün ekonomisi simüle edilir |
| Closed Beta | Sınırlı test grubu, test ödeme ortamı; gerçek ücret tahsilatı yok veya ayrı açık onaylı kontrollü test |
| Open Beta | Yerel mevzuat ve ödeme altyapısı hazırsa sınırlı P2W paketi testi; oyunculara beta sıfırlama/kalıcılık kuralı açıklanır |
| 1.0 Launch | Kaynak, hızlandırma, üretim, sınırlı savaş güçlendirmesi ve kozmetik mağazası |
| Live Operations | Frontier üyeliği, Chronicle Pass ve dönemsel ürün kataloğu |

## 110.12 Monetizasyon yayın kabul kriterleri

- [ ] Her ücretli ürünün güç etkisi ve süresi açıkça gösteriliyor.
- [ ] Orbits oyuncular arasında transfer edilemiyor.
- [ ] Credits ve Orbits birbirinden ayrılmış.
- [ ] Kaynak paketleri hesap bağlı ve provenance kayıtlı.
- [ ] Hızlandırma aynı işi iki defa tamamlayamıyor.
- [ ] Booster yığılması ürün kurallarına göre engelleniyor.
- [ ] Savaş bonusu savaş başlamadan belirleniyor ve loglanıyor.
- [ ] Prestij ligi/turnuva kuralları ücretli savaş avantajlarını tanımlıyor.
- [ ] Harcama limiti, geçmiş ve makbuz erişilebilir.
- [ ] İade ve chargeback akışı test edilmiş.
- [ ] Payer/non-payer denge panosu mevcut.
- [ ] Yeni oyuncu koruması satın alınamıyor veya ödeme ile aşılamıyor.
- [ ] Ürün limitleri backend tarafından uygulanıyor.
- [ ] P2W ürünleri ekonomi simülatöründe test edilmiş.

## 110.13 Nihai ticari karar

**ORVANTA: Free-to-Play. Pay-to-Progress. Pay-to-Compete. Transparent Power.**

Oyuncular ücretsiz başlayabilir ve bütün temel sistemleri oynayabilir. Para harcayanlar daha hızlı gelişebilir, daha çok kaynak elde edebilir ve sınırlı ölçüde daha güçlü filo/üretim seçenekleri açabilir. Bu avantajlar gerçek ve ölçülebilir olacaktır; ürünün ticari modeli bunu saklamaz.

ORVANTA'nın uzun ömürlü kalması için P2W gücü; ürün limiti, ekonomi simülasyonu, yeni oyuncu koruması ve payer/non-payer denge ölçümleriyle yönetilir. Başarı yalnızca kısa vadeli ARPPU veya brüt satışla değerlendirilmez.


# 111. v9.0 sürüm notları

| Sürüm | Yeni kapsam |
|---|---|
| v8.0 | Kozmetik mağazası, destekçi paketi, üyelik, sezon bileti, ödeme altyapısı ve P2W'siz monetizasyon varsayımı |
| v9.0 | Ticari karar Pay-to-Win olarak değiştirildi; Orbits premium para birimi, kaynak paketleri, hızlandırmalar, üretim bonusları, ek kuyruklar, sınırlı savaş güçlendirmeleri, üyelik/season pass güç içeriği, fiyat hipotezleri, premium ledger, harcama güvenliği, turnuva normalizasyonu ve payer/non-payer fairness audit eklendi |

**v9.0 ürün kararı:** ORVANTA artık Pay-to-Win modelini benimser. Gerçek para karşılığında gelişim, ekonomi ve sınırlı savaş avantajları satın alınabilir. Bu karar açık biçimde oyuncuya gösterilir; güç limitleri, yeni oyuncu koruması, satın alma güvenliği ve ölçülebilir denge eşikleriyle yönetilir. Önceki sürümlerdeki “No Pay-to-Win” hükümleri bu sürümle geçersiz kılınmıştır.


# 112. v0.2 ORBIT mağazası — uygulanmış prototip davranışı

## 112.1 Sürümün amacı

v0.2, ORVANTA'nın Pay-to-Win ticari kararını çalışan bir tarayıcı prototipinde göstermeyi amaçlar. Bu sürüm gerçek ödeme almaz; Orbits yükleme düğmeleri simüle edilmiş test bakiyesi ekler. Ürün satın alımları mevcut bina, araştırma, kaynak üretimi ve mağaza durumuna etkide bulunur.

## 112.2 Uygulanan ürünler

| Ürün | Demo fiyatı | Prototipteki etki |
|---|---:|---|
| Industrial Reserve | 180 Orbits | +1.800 Metal, +850 Crystal, +250 Isotope |
| Research Cache | 155 Orbits | +800 Crystal, +350 Data, +100 Isotope |
| Fleet Fuel Reserve | 145 Orbits | +900 Metal, +350 Crystal, +700 Isotope |
| Construction Overdrive | 90 Orbits | Aktif inşaattan en fazla 15 dakika düşürür |
| Quantum Research Burst | 90 Orbits | Aktif araştırmadan en fazla 15 dakika düşürür |
| Industrial Overdrive | 260 Orbits | 24 saat boyunca metal, crystal, isotope ve data üretimine +%20 |
| Frontier Membership · 7 gün | 550 Orbits | 7 gün boyunca aynı kaynak üretimine +%5 |

Üretim bonusları aynı kategori içinde çarpanları üst üste çarpmak yerine toplanır. Aynı tür Industrial Overdrive satın alınırsa mevcut etkinin gücü artmaz; süresi uzar. Üyelik süresi de mevcut sürenin sonuna eklenir.

## 112.3 Demo Orbits paketleri

| Paket | Orbits | Örnek vitrin fiyatı |
|---|---:|---:|
| Scout | 100 | 49,90 TL |
| Frontier | 550 (500 + 50 bonus) | 199,90 TL |
| Dominion | 1.250 (1.100 + 150 bonus) | 399,90 TL |

Bu etiketler pazar araştırmasıyla doğrulanmış gerçek fiyatlar değildir. Prototip ekranında açıkça örnek fiyat olarak gösterilir. Butona basmak gerçek tahsilat yapmaz.

## 112.4 Yerel demo cüzdanı

Yeni prototip kaydı 400 demo Orbits ile başlar. v0.1 kayıtları yüklenirken eski oyun durumu korunur; `commerce` nesnesi eksikse demo cüzdanı ve boş işlem geçmişi eklenir. v0.2 kayıt anahtarı `orvanta_proto_v02`, v0.1 geçiş anahtarı `orvanta_proto_v01` olarak tanımlanmıştır.

Demo cüzdan alanları:
- `orbits`: mevcut demo bakiye.
- `transactions`: son 80 test yükleme/harcama kaydı.
- `boosts`: geçici üretim avantajları.
- `membershipUntil`: üyeliğin sona ereceği istemci zamanı.
- `topupTotal`: simüle yüklenmiş toplam Orbits.
- `spentTotal`: simüle harcanmış toplam Orbits.

## 112.5 Arayüz davranışı

Yeni `ORBIT Mağazası` sayfası aşağıdaki panelleri içerir:
1. Premium wallet ve toplam demo bakiyesi.
2. Aktif avantajlar ve kalan süreleri.
3. Üç adet test top-up paketi.
4. Kaynak, hızlandırma ve üretim avantajı filtreleri.
5. Ürün kartları, Orbits fiyatı ve satın alma eylemi.
6. İşlem geçmişi.
7. Gerçek tahsilat yapılmadığını açıklayan sabit uyarı.

Ürün satın alımında yeterli Orbits yoksa işlem reddedilir. Hızlandırma ürünleri için ilgili aktif kuyruk yoksa satın alma reddedilir. Satın alma tamamlandığında kaynak veya zaman etkisi uygulanır, işlem günlüğüne kayıt yazılır ve tarayıcı yerel kaydı güncellenir.

## 112.6 Güvenlik ve prototip sınırları

v0.2 istemci taraflı bir simülasyondur. Kullanıcı `localStorage` veya JavaScript durumunu değiştirebilir. Bu nedenle:
- Gerçek ödeme aracı gibi sunulamaz.
- Canlı multiplayer ekonomisine bağlanamaz.
- Gerçek oyuncu hesap bakiyesi olarak kullanılamaz.
- Gerçek ürün, fatura, vergi veya iade kaydı oluşturmaz.

Üretim sisteminde Orbits ve satın alınan bütün ürün hakları sunucu tarafından doğrulanmalı; imzalı ödeme webhook'u, idempotency anahtarı, immutable ledger, kaynak provenance kaydı ve audit log kullanılmalıdır.

## 112.7 v0.2 kabul kriterleri

- [ ] Yeni kayıt mağazada 400 demo Orbits görür.
- [ ] v0.1 kayıtları yüklenince gezegen, kaynak, bina ve araştırma ilerlemesi korunur.
- [ ] Üç demo top-up seçeneği doğru miktarda Orbits ekler.
- [ ] Demo top-up eylemi gerçek ödeme yapılmadığını açıkça bildirir.
- [ ] Yeterli Orbits yoksa ürün satın alınamaz.
- [ ] Kaynak paketleri tanımlı kaynakları ekler.
- [ ] İnşaat hızlandırma yalnızca aktif inşaat varsa kullanılabilir.
- [ ] Araştırma hızlandırma yalnızca aktif araştırma varsa kullanılabilir.
- [ ] Üretim bonusu aktif olduğu sürece kaynak üretim hesabına yansır.
- [ ] Aynı tür üretim bonusu gücü katlamaz; süresini uzatır.
- [ ] Üyelik bonusu sona erdiğinde üretim normal katsayıya döner.
- [ ] İşlem geçmişi yenileme sonrası korunur.
- [ ] Oyun kaydı JSON dışa aktarımına mağaza verisi dahil edilir.
- [ ] Reset işlemi v0.1 ve v0.2 yerel kayıtlarını temizler.

# 113. Gerçek ödeme entegrasyonuna geçiş planı

## 113.1 Ön koşul

Gerçek para tahsilatı v0.2'nin parçası değildir. Gerçek ödeme geliştirmesi ancak sunucu kimliği, kullanıcı hesabı, ürün kataloğu, vergi/makbuz değerlendirmesi, ödeme sağlayıcısı ve ülke bazlı tüketici kuralları seçildikten sonra başlatılmalıdır.

## 113.2 Sunucu uçları — hedef sözleşme

| Method | Endpoint | Amaç |
|---|---|---|
| GET | `/api/store/catalog` | Aktif ürün ve bölgesel fiyat listesi |
| GET | `/api/wallet` | Doğrulanmış Orbits bakiyesi |
| GET | `/api/wallet/ledger` | Sayfalanmış cüzdan geçmişi |
| POST | `/api/orders` | Sunucu tarafında sipariş oluşturma |
| POST | `/api/orders/{id}/checkout` | Ödeme sağlayıcısı oturumu başlatma |
| POST | `/api/webhooks/{provider}` | İmzalı ödeme olayını doğrulama |
| POST | `/api/store/purchases` | Orbits ile oyun içi ürün satın alma |
| GET | `/api/store/entitlements` | Aktif satın alınan haklar ve boost'lar |
| POST | `/api/orders/{id}/refund-request` | İade talebi başlatma |

İstemci katalogdan fiyat ve ürün bilgisi okuyabilir; ödeme tutarını veya ürün etkisini istemciden gelen serbest bir alana göre belirleyemez. Sipariş oluşturma sırasında ürün kimliği ve katalog sürümü alınır; geçerli fiyat sunucudan belirlenir.

## 113.3 Sipariş durum makinesi

`CREATED → PENDING_PAYMENT → PAID → GRANTED`

Alternatif son durumlar: `FAILED`, `EXPIRED`, `CANCELLED`, `REFUND_PENDING`, `REFUNDED`, `CHARGEBACK`. Her durum geçişi denetlenebilir olay kaydı oluşturur. `PAID` ve `GRANTED` geçişleri idempotent olmalıdır.

## 113.4 Ürün entitlement modeli

Satın alınan ürünün etkisi Orbits bakiyesinden ayrı bir entitlement olarak kaydedilir. Kaynak grant'leri tek kullanımlık, boost'lar başlangıç/bitiş zamanlı, üyelikler yenileme ve iptal durumlu, savaş modifier'ları ise savaş kimliğine bağlı olmalıdır. Böylece iade, destek ve denetim süreçleri yalnızca cüzdan bakiyesini değil ürünün uygulanmış etkisini de izleyebilir.

## 113.5 Gerçek para yayın kapısı

- [ ] Ödeme sağlayıcısı ve desteklenen ülkeler hukuki/operasyonel incelemeden geçti.
- [ ] Vergi, fiyat gösterimi, makbuz ve tüketici bilgilendirmesi hazır.
- [ ] Checkout fiyatı sunucudan geliyor; istemci fiyat değiştiremiyor.
- [ ] İmzalı webhook doğrulaması ve replay koruması test edildi.
- [ ] Chargeback ve iade için ürün entitlement tersine çevirme politikası tanımlandı.
- [ ] Hesap ele geçirme ve ödeme suistimali izleme kuralları hazır.
- [ ] Harcama geçmişi, satın alma onayı ve destek kanalı hazır.
- [ ] Canlı ödeme öncesi internal/staging testleri tamamlandı.
- [ ] Payer/non-payer denge panosu ve uyarı eşikleri aktif.

# 114. v0.2 sürüm notları

| Sürüm | Değişiklik |
|---|---|
| v0.1 | Gezegen, kaynak, bina, araştırma, gemi, keşif ve galaksi tek oyunculu tarayıcı prototipi |
| v0.2 | ORBIT mağazası, demo premium cüzdanı, test top-up paketleri, kaynak ürünleri, kuyruk hızlandırmaları, geçici üretim bonusu, 7 günlük üyelik denemesi, işlem geçmişi ve v0.1 yerel kayıt migrasyonu |

**v0.2 ticari kararı:** Pay-to-Win ürün etkileri arayüzde ve tek oyunculu prototipte simüle edilir. Gerçek ödeme entegrasyonu ve güvenli multiplayer premium ledger sonraki backend sürümünün kapsamıdır.


# 115. ORVANTA GDD v10.0 — sürüm özeti

Bu doküman v9.0 ana tasarımını ve v0.2 mağaza uygulama kaydını birleştirir. v0.2, gerçek ödeme değil yerel sandbox prototipidir. Üretim ortamına geçmeden önce 113. bölümdeki server-side commerce sözleşmeleri uygulanmalıdır.


# 116. v0.2 doğruluk düzeltmeleri ve test notları

## 116.1 Üst kaynak çubuğu

Orbits bakiyesi artık tüm oyun sayfalarında temel kaynaklarla birlikte görünür. Böylece mağaza bakiyesi, satın alma kararları ve mevcut premium durum oyuncu için her zaman izlenebilir olur.

## 116.2 Kaynak paketlerinde depo sınırı

Kaynak paketi satın alımı öncesinde her grant'in mevcut kaynak bakiyesi ve gezegen deposu kapasitesi kontrol edilir. Paket bütün kaynaklarıyla sığmıyorsa satın alma engellenir; kısmi ve belirsiz teslimat yapılmaz. Oyuncu depoyu geliştirip yeniden deneyebilir.

## 116.3 Üretim avantajlarının zaman muhasebesi

Üretim bonuslarında başlangıç ve bitiş zamanları saklanır. Offline üretim hesabı, ölçülen zaman aralığını bonus başlangıç/bitiş sınırlarında segmentlere ayırır. Böylece oyuncu bonus satın almadan önceki çevrimdışı üretim süresine geriye dönük bonus uygulanmaz. Aynı tür bonusun gücü katlanmaz; süresi uzar.

## 116.4 Yerel kayıt migrasyonu

v0.2, v0.1 localStorage kaydını okuyabilir. Eski kayıttaki ekonomi, binalar, teknoloji, gemi, görev ve keşif verileri korunur; eksik commerce alanı varsayılan demo cüzdanı ve boş ledger ile eklenir. Yeni kayıtlar v0.2 anahtarına yazılır.

## 116.5 Test edilen statik kalite kapıları

- Inline JavaScript `node --check` ile sözdizimi kontrolünden geçirilir.
- HTML içindeki statik DOM ID referansları taranır; eksik literal ID bulunmamalıdır.
- Navigasyon sayfalarının `data-page` değerleri ile `page-*` bölüm kimlikleri eşleşmelidir.
- ZIP paketi `unzip -t` ile doğrulanmalıdır.

Bu kontroller tarayıcılar arası gerçek kullanıcı testi, ödeme sağlayıcısı doğrulaması veya sunucu güvenlik testi yerine geçmez.

# 117. v10.1 çalışma kaydı — commerce sandbox düzeltmeleri

- Üst kaynak çubuğunda Orbits gösterimi eklendi.
- Kaynak paketi grant'leri depoda yer yoksa satın alınamaz.
- Üretim bonuslarının başlangıç/bitiş zamanlarına göre çevrimdışı üretim hesabı düzeltildi.
- Üyelik bonusu için başlangıç zamanı tutuldu.
- v0.1 kayıt geçişinde eski kayıt verisi korunurken commerce state varsayılan değerlerle eklenir.

---

# 118. v0.3 — Server-authoritative backend vertical slice

## 118.1 Sürüm amacı ve ürün kararı

v0.3, v0.2'deki tarayıcı `localStorage` simülasyonunun yerine sunucu tarafından doğrulanan ilk oynanabilir backend dikey dilimini koyar. Oyun hâlâ OGame benzeri, web tabanlı, 2D ağırlıklı bir strateji MMO olarak kalır. Bu sürümde amaç grafik motoru veya büyük içerik hacmi değil; hesap, gezegen, kaynak üretimi, inşaat, araştırma, gemi üretimi, keşif ve ORBIT mağazası işlemlerinin istemcinin güvenine ihtiyaç duymadan çalıştığını göstermektir.

Bu sürüm **tamamlanmış çok oyunculu MMO veya production-ready ödeme sistemi değildir**. PostgreSQL tabanlı backend başlangıcı ve aynı API'yi kullanan küçük tarayıcı istemcisi sunar. Gerçek ödeme tahsilatı yapılmaz. Çok oyunculu PvP, ittifaklar, ortak galaksi yazma işlemleri, gerçek ödeme sağlayıcısı ve üretim ölçeğinde operasyon araçları sonraki sürümlerin kapsamıdır.

## 118.2 Teslimat paketi

Kaynak paketi: `ORVANTA_v0_3_Backend.zip`

Ana klasör: `ORVANTA_v0_3_Backend/`

İçerik:

- `src/server.js`: Node.js HTTP API sunucusu ve statik istemci sunumu.
- `src/security.js`: Scrypt parola özeti, oturum token'ı özeti, HttpOnly cookie ve oturum doğrulama.
- `src/db.js`: PostgreSQL bağlantı havuzu ve transaction yardımcısı.
- `src/game.js`: İmparatorluk, gezegen, ekonomi tahakkuku, bina, araştırma, gemi üretimi ve keşif komutları.
- `src/economy.js`: Üretim, maliyet, süre, depo kapasitesi ve üretim bonusu zaman penceresi formülleri.
- `src/store.js`: ORBITS cüzdanı, ledger, ürün satın alma, entitlement ve yalnızca geliştirme ortamında demo top-up.
- `src/worker.js`: Tamamlanma zamanı gelen bina, araştırma, gemi üretimi ve keşif işlerini sunucu tarafında sonuçlandıran işçi döngüsü.
- `src/catalog.js`: Sunucu kaynaklı gezegen, bina, teknoloji, gemi, mağaza ürünü ve keşif kataloğu.
- `migrations/001_init.sql`: PostgreSQL şeması.
- `public/index.html`: Koyu lacivert–turkuaz ORVANTA temasına sahip API kullanan geliştirme istemcisi.
- `tests/economy.test.js`: Veritabanından bağımsız ekonomi formül testleri.
- `docs/API.md`: API uç noktaları ve sınırlamalar.
- `docker-compose.yml`: Yerel PostgreSQL 16 geliştirme servisi.
- `.env.example`: Yerel ortam değişkenleri.

## 118.3 v0.3 teknik yığını

| Katman | v0.3 seçimi | Not |
|---|---|---|
| Runtime | Node.js 22+ | ESM ve yerleşik HTTP/crypto modülleri |
| API | Node.js HTTP server | Bilinçli olarak az bağımlılık; sonraki sürümde framework'e geçiş değerlendirilebilir |
| Database | PostgreSQL 16 | Kalıcı oyun durumu ve transaction |
| Driver | `pg` | Connection pool ve parametreli sorgular |
| Authentication | Scrypt + DB session | Parola özeti, rastgele session token ve token hash saklama |
| Client | HTML/CSS/JavaScript | v0.3 için hafif, API'ye bağlı tarayıcı arayüzü |
| Worker | Node.js background loop | Tek örnekli geliştirme işçisi; ölçeklemede ayrı servis olmalı |
| Local infrastructure | Docker Compose | PostgreSQL geliştirme konteyneri |

## 118.4 Kalıcı veri modeli

v0.3 migration'ı aşağıdaki ana tabloları oluşturur:

| Tablo | Sorumluluk |
|---|---|
| `users` | Hesap, e-posta, kullanıcı adı, parola özeti, durum |
| `sessions` | Hash'lenmiş oturum token'ları ve son kullanma zamanı |
| `empires` | Hesaba bağlı tek imparatorluk ve ana gezegen referansı |
| `planets` | Gezegen türü, koordinatlar, kaynaklar, depolama, nüfus ve ekonomi zamanı |
| `buildings` | Gezegen başına bina seviyeleri |
| `building_jobs` | Aktif/tamamlanmış inşaat işleri |
| `technologies` | İmparatorluk araştırma seviyeleri |
| `research_jobs` | Aktif/tamamlanmış araştırma işleri |
| `ship_inventory` | Gezegen başına gemi envanteri |
| `ship_jobs` | Tersane üretim işleri |
| `expeditions` | Keşif görevi, hedef, seed, zaman ve sonuç |
| `wallets` | Orbits bakiyesi ve DEMO/LIVE modu |
| `wallet_ledger` | Bakiye hareketlerinin değiştirilemez amaçlı kayıt defteri |
| `store_purchases` | İdempotent ürün satın alma kayıtları |
| `entitlements` | Süreli üretim/üyelik hakları ve ürün etkileri |
| `audit_events` | Denetlenebilir oyun ve ticaret olayları |
| `schema_migrations` | Uygulanan şema sürümleri |

Kaynak sütunları `BIGINT` olarak tutulur. Kesirli üretim `production_remainders` JSON alanında saklanır. Kaynaklar istemci tarafından yazılamaz; istemci yalnızca komut gönderir ve sunucunun döndürdüğü yeni durumu görüntüler.

## 118.5 v0.3 API yüzeyi

| Method | Endpoint | Sorumluluk |
|---|---|---|
| GET | `/api/health` | API ve database bağlantı kontrolü |
| POST | `/api/auth/register` | Hesap oluşturma ve session |
| POST | `/api/auth/login` | Giriş ve session |
| POST | `/api/auth/logout` | Session iptali |
| GET | `/api/me` | Oturumdaki oyuncu |
| POST | `/api/empire` | Bir defalık ana gezegen seçimi ve imparatorluk oluşturma |
| GET | `/api/empire` | İmparatorluk özeti ve ekonomi tahakkuku |
| POST | `/api/planets/{id}/buildings` | Bina yükseltme işi başlatma |
| POST | `/api/research` | Araştırma işi başlatma |
| POST | `/api/planets/{id}/ship-jobs` | Gemi üretim işi başlatma |
| POST | `/api/expeditions` | Keşif filosu gönderme |
| GET | `/api/store/catalog` | Sunucu taraflı mağaza kataloğu |
| GET | `/api/wallet` | Orbits bakiyesi, ledger ve entitlement |
| POST | `/api/store/purchases` | Orbits ile ürün satın alma |
| POST | `/api/dev/topups/{packageId}` | Geliştirme ortamında demo bakiye ekleme |
| POST | `/api/checkout/session` | Şimdilik 503; gerçek ödeme sağlayıcısı bağlı değil |

Mutasyon uç noktalarında mümkün olduğunda `Idempotency-Key` zorunludur. Hata yanıtları `error`, `message` ve gerektiğinde `details` alanları taşır.

## 118.6 Sunucu otoritesi ve işlem güvenliği

- Parola özeti Node.js `scrypt` ile üretilir; açık parola saklanmaz.
- Oturum token'ı yüksek entropili rastgele değerdir; veritabanında token'ın SHA-256 özeti saklanır.
- Oturum tarayıcıya `HttpOnly`, `SameSite=Lax` cookie olarak verilir; production'da `COOKIE_SECURE=true` olmalıdır.
- Mutasyon isteklerinde gönderilmiş `Origin`, `APP_ORIGIN` ile eşleşmelidir.
- Kaynak, maliyet, ürün fiyatı, ürün etkisi, bina süresi, araştırma süresi ve keşif sonucu sunucu kataloğundan hesaplanır.
- Bina başlatma gezegen satırını kilitler; araştırma başlatma imparatorluk kuyruğunu kilitler; gemi ve keşif işlemleri ilgili envanter/gezegen satırlarını kilitler.
- Cüzdan satın alma ve demo top-up işlemlerinde cüzdan satırı kilitlenmeden idempotency kontrolü tamamlanmaz. Aynı kullanıcıya ait eşzamanlı tekrarlar böylece bakiye üzerinde çift harcama üretmez.
- Cüzdan değişimleri pozitif veya negatif delta, işlem türü, referans ve idempotency key ile ledger'a yazılır.
- Mağaza ürün etkisi ve Orbits düşümü tek veritabanı transaction'ında gerçekleşir. Ürün etkisi başarısız olursa transaction rollback olur.
- Kaynak paketi depoya sığmıyorsa işlem tamamen reddedilir; sessiz/kısmi grant yapılmaz.

Bu mekanizmalar temel geliştirme korumalarıdır; bağımsız güvenlik denetimi, dağıtık rate limiting, MFA, e-posta doğrulama ve operasyon araçları yerine geçmez.

## 118.7 Ekonomi doğruluğu: kesirli üretim ve bonus pencereleri

v0.3'te önemli iki muhasebe kuralı uygulanır.

### A. Kesirli kaynak üretimi

Worker kısa aralıklarla (varsayılan 5 saniye) çalışır. Kaynak üretimi her turda tam sayı aşağı yuvarlansaydı her turdaki kesirli üretim kaybolur ve oyuncu neredeyse hiç kaynak kazanamazdı. Bu nedenle her gezegende `production_remainders` alanı tutulur. Yeni üretim önceki kesirle birleştirilir; tam kaynak birimi üretildiğinde kaynak hanesine aktarılır. Depo dolduğunda ilgili kesir sıfırlanır.

### B. Üretim bonusunun doğru zaman aralığı

Üretim bonusları `starts_at` ve `expires_at` zamanlarıyla saklanır. Ekonomi tahakkuku son hesaplama zamanı, bonus başlangıçları, bonus bitişleri ve şimdiki zaman sınırlarında segmentlere ayrılır. Her segmentte yalnızca o aralıkta aktif olan bonus uygulanır. Böylece satın alınan bonus geçmiş zamana uygulanmaz; süresi dolmuş bonus da sonraki zamana taşmaz.

### C. Depolama ve offline üretim

Üretim sunucu zamanı üzerinden hesaplanır ve her kaynak kendi kapasitesinde sınırlandırılır. Prototipte uzun çevrimdışı aralığı için 365 günlük bir hesaplama tavanı vardır; gerçek canlı oyunda uzun offline politikası, depolama, koruma ve anti-abuse simülasyonuyla ayrıca kararlaştırılmalıdır.

## 118.8 Zamanlanmış işler

v0.3 worker'ı varsayılan olarak beş saniyede bir:

1. Süresi gelen bina işlerini tamamlar ve bina seviyesini upsert eder.
2. Süresi gelen araştırmaları tamamlar ve teknoloji seviyesini upsert eder.
3. Süresi gelen gemi üretim işlerini tamamlar ve envantere gemi ekler.
4. Süresi gelen keşifleri sunucu seed'iyle sonuçlandırır, ödülü depo sınırları içinde verir ve gemileri geri döndürür.
5. Üretim zamanı gelen gezegenlerin kaynaklarını tahakkuk ettirir.

Due job sorguları `FOR UPDATE SKIP LOCKED` kullanır. v0.3 worker'ı geliştirme kolaylığı için API prosesinin içinde çalışır. Birden fazla API replica açılmadan önce worker ayrı bir proses/servise taşınmalı, tek işleme sahiplik/lease mekanizması ve worker health monitoring eklenmelidir.

## 118.9 v0.3 mağaza ve Pay-to-Win

v0.3 sunucu kataloğunda v0.2'nin temel ürünleri bulunur: kaynak paketleri, bina hızlandırma, araştırma hızlandırma, süreli üretim bonusu ve yedi günlük Frontier üyeliği. Orbits bakiyesi `DEMO` veya `LIVE` moduyla ayrılır.

- Yerel geliştirme ortamında ve açıkça etkinleştirilmiş `PAYMENT_MODE=simulated` ayarında yeni imparatorluğa 400 demo Orbits verilir.
- Demo top-up uç noktası yalnızca `NODE_ENV !== production` ve `ALLOW_SIMULATED_PAYMENTS=true` iken açıktır.
- Production'da demo top-up kapalıdır; wallet modu `LIVE` olur.
- Gerçek checkout sağlayıcısı uygulanmamıştır. `/api/checkout/session` bilinçli olarak `503 PAYMENT_PROVIDER_NOT_CONFIGURED` döndürür.
- Gerçek para, kart numarası veya ödeme kimlik bilgisi toplanmaz.
- Mağaza fiyatı ve ürün etkisi istemciden alınmaz; yalnızca sunucu kataloğu kullanılır.
- Bu sürümde gerçek savaş API'si henüz bulunmadığı için battle modifier satın alımı ve savaşta tüketim akışı uygulanmamıştır.

Gerçek ödeme yayını için imzalı webhook, replay koruması, sipariş state machine, refund/chargeback, vergi ve tüketici bilgilendirmesi, ödeme sağlayıcısı ülke desteği ve entitlement reversal ayrıca tamamlanmalıdır.

## 118.10 Geliştirme istemcisi

`public/index.html` API'ye same-origin `fetch` çağrıları yapan hafif bir tarayıcı ekranıdır. Koyu lacivert, mavi ve turkuaz ORVANTA temasını sürdürür. Ekranlar: hesap, ana gezegen seçimi, overview, buildings, research, fleet, exploration ve ORBIT store.

Bu istemci tam ürün UI/UX tasarımı değildir. Amaç API davranışını gerçek tarayıcı akışında sınamak ve v0.2 yerel prototipinden sunucuya geçişi göstermek. Dinamik metinler HTML'e basılmadan önce escape edilir. Gerçek multiplayer harita veya oyuncular arası etkileşim henüz yoktur.

## 118.11 Yerel çalıştırma

1. Node.js 22+ yükle.
2. `.env.example` dosyasını `.env` olarak kopyala.
3. `docker compose up -d postgres` komutuyla PostgreSQL 16 başlat.
4. `npm install` çalıştır.
5. `npm run db:migrate` ile `001_init` migration'ını uygula.
6. `npm run dev` ile API ve geliştirme tarayıcı istemcisini başlat.
7. `http://localhost:3000` adresini aç.
8. `npm test` ile veritabanından bağımsız ekonomi testlerini çalıştır.

## 118.12 Doğrulama kaydı

Bu çalışma ortamında gerçekleştirilen statik kontroller:

- Tüm `src/*.js` ve `tests/*.js` dosyaları `node --check` ile sözdizimi kontrolünden geçirildi.
- Tarayıcı istemcisinin inline JavaScript'i ayrı dosyaya çıkarılarak `node --check` ile kontrol edildi.
- İstemci kodundaki 41 literal DOM ID referansı ile HTML'deki 43 ID karşılaştırıldı; eksik ID bulunmadı.
- `package.json` JSON olarak parse edildi.
- `npm test` sonucu: **9 test geçti, 0 test başarısız**.
- Kesirli üretim, bonus başlangıç/bitiş sınırları, depo limiti, maliyet formülleri ve gezegen uzmanlık bonusları birim testleriyle kontrol edildi.

Bu ortamda PostgreSQL sunucusu ve `pg` npm paketi hazır olmadığı için gerçek veritabanı migration'ı, API uçtan uca testi, gerçek tarayıcı testi ve yük testi çalıştırılmadı. Bu nedenle v0.3'ün veritabanı/HTTP entegrasyonu çalışıyor diye doğrulanmış sayılmaz; ilk yerel kurulumda migration ve API smoke testleri zorunludur.

## 118.13 v0.3'te henüz bulunmayanlar

- Gerçek ödeme sağlayıcısı ve kart tahsilatı.
- E-posta doğrulama, parola sıfırlama ve MFA.
- Çoklu gezegen kolonileşme ve paylaşılan global yıldız sistemi kayıtları.
- PvP savaş API'si, filo muharebesi ve savaş modifier tüketimi.
- İttifak, diplomasi, oyuncu pazarı ve ortak mega proje API'leri.
- NPC medeniyetleri ve galaktik event scheduler.
- Redis tabanlı rate limiting ve dağıtık job queue.
- Ayrı worker deployment, dead-letter queue ve operasyon panelleri.
- Tam entegrasyon, yük, penetrasyon, yedekleme/geri yükleme ve felaket kurtarma testleri.

## 118.14 v0.3 kabul kriterleri

- [x] Node.js API ve PostgreSQL geliştirme şablonu oluşturuldu.
- [x] Hesap, oturum ve tek imparatorluk oluşturma akışı yazıldı.
- [x] Sunucu taraflı kaynak formülleri, kesirli üretim ve bonus zaman pencereleri yazıldı.
- [x] Bina, araştırma, gemi ve keşif iş kuyruğu iş akışları yazıldı.
- [x] Orbits cüzdanı, ledger, idempotent satın alma ve demo top-up akışları yazıldı.
- [x] Gerçek checkout devre dışı bırakıldı; yanıltıcı tahsilat başarı mesajı yok.
- [x] Hafif tarayıcı geliştirme istemcisi eklendi.
- [x] 9 adet veritabanından bağımsız birim testi geçti.
- [ ] Yerel PostgreSQL migration ve API smoke testi.
- [ ] Gerçek browser E2E testi.
- [ ] Çoklu kullanıcı concurrency testi.
- [ ] Security review ve load test.

## 118.15 v0.4 önerilen sonraki teslimat

v0.4'ün ilk hedefi daha fazla oyun içeriği değil, v0.3 backend'in yerel ortamda çalıştırılması ve doğrulanması olmalıdır. Sonrasında:

1. Gerçek PostgreSQL entegrasyon testleri ve test fixture'ları.
2. Worker'ı ayrı komut/proses hâline ayırma; API replica sayısından bağımsız tek işleme/lease kontrolü.
3. Refresh/session iptali, e-posta doğrulama ve parola sıfırlama.
4. Gerçek gezegen/galaksi sistem kayıtları ve tarama/keşif haritası.
5. Gerçek filo/koloni görevleri ve savaş motorunun sunucu API'si.
6. İttifak üyeliği, davet ve yetki matrisi.
7. Redis tabanlı rate limiting, metrikler, trace ve alarm.
8. Ödeme sağlayıcısı seçimi ve hukuki/operasyonel ön inceleme; tahsilat ancak gerçek ödeme gate'leri tamamlanınca açılır.

# 119. v11.0 sürüm geçmişi

| Sürüm | Kapsam |
|---|---|
| v10.0 | ORBIT mağazası ve commerce sandbox doğruluk güncellemeleri |
| v11.0 | Node.js 22 + PostgreSQL server-authoritative backend başlangıcı, auth/session, tek imparatorluk, kaynak tahakkuku, bina/araştırma/gemi/keşif worker'ı, Orbits wallet/ledger, idempotent demo commerce, API istemcisi, kurulum ve test kaydı |

**v11.0 ürün kararı:** ORVANTA gerçek MMO mimarisine geçişe başladı. İstemci artık oyun sonucunun kaynağı değildir; sunucu kataloğu ve veritabanı işlemleri yetkilidir. Ancak bu sürüm hâlâ geliştirme vertical slice'ıdır; çok oyunculu canlı sunucu veya gerçek ödeme yayını olarak sunulamaz.


---

# 120. v0.4.1 — Paylaşılan galaksi ve NPC medeniyetleri uygulama kaydı

Bu bölüm, önceki ana tasarıma eklenen uygulanabilir v0.4.1 dikey dilimini kaydeder. Bu sürüm yeni bir grafik motoru veya 3D istemci eklemez. ORVANTA'nın tarayıcı tabanlı 2D yaklaşımı korunur; yıldız sistemleri, gezegenler, imparatorluklar ve NPC etkinlikleri aynı PostgreSQL tabanlı ortak dünya üzerinde gösterilir.

## 120.1 Teslimat özeti

| Alan | v0.4.1 uygulaması |
|---|---|
| Galaksi başlangıç alanı | Haven Reach, 27 × 27 = 729 yıldız sistemi |
| NPC medeniyetleri | 12 açıkça etiketlenmiş NPC imparatorluğu |
| Yeni oyuncu yerleşimi | Haven Reach içindeki uygun gezegen yuvalarına yakın yerleşim |
| NPC davranışları | Zamanlanmış bina, araştırma, gemi üretimi ve keşif kararları |
| NPC diplomasisi | Dört etkileşim tipi, ilişki skoru ve bekleme sınırları |
| NPC ticareti | Escrow ile ayrılmış sınırlı takas lotları |
| İlk temas | En yakın üç NPC'den kişiselleştirilmiş karşılama iletisi |
| Oyuncu dizini | Yalnızca herkese açık imparatorluk bilgileri |
| Arayüz | Overview gelen kutusu ve Galaxy sekmesi |
| Veritabanı geçişleri | `002_galaxy_npc_multiplayer.sql`, `003_npc_onboarding_inbox.sql` |

Bu paket gerçek çok oyunculu altyapı başlangıcıdır; henüz tam kapsamlı PvP MMO, ittifak sistemi veya gerçek ödeme üretimi değildir.

## 120.2 NPC sahiplik modeli: sahte insan hesabı yok

NPC'ler gerçek oyuncular gibi gizlenmez. Bunlar `empires` tablosunda birinci sınıf imparatorluk kayıtlarıdır:

- `owner_type='npc'`
- `user_id IS NULL`
- `npc_profiles` içinde handle, arketip, tanıtım yazısı, davranış konfigürasyonu ve sonraki karar zamanı
- API yanıtlarında `isNpc: true`, `speakerType: 'NPC'` ve `ownerLabel: 'NPC · AI CONTROLLED'`
- Arayüzde `NPC · AI` veya `NPC · AI CONTROLLED` etiketi

NPC'ler giriş yapmaz, oyuncu kimlik bilgisi taşımaz ve insan oyuncu gibi davranmak üzere tasarlanmamıştır. Bu karar hem ürün güveni hem de moderasyon ve analitik doğruluğu için zorunludur.

## 120.3 Haven Reach başlangıç sektörü

İlk ortak sektör 27 × 27 koordinat ızgarasından oluşur. Koordinat aralığı `x=9987..10013`, `y=9987..10013`; merkez yaklaşık `(10000,10000)` değeridir. Böylece 729 sistem başlangıçta haritada bulunur. Sistemler `galaxy_systems` tablosunda saklanır; ad, sektör, yıldız sınıfı, bölge ve tehlike seviyesi alanları taşır.

Yeni oyuncu imparatorluğu oluşturulurken:

1. Uygun `starter` bölgesi sistemleri seçilir.
2. Sistem başına azami sekiz gezegen/koloni yuvası hedeflenir.
3. Uygun sistem satırı `FOR UPDATE ... SKIP LOCKED` ile kilitlenir.
4. Bir sonraki boş `planet_slot` hesaplanır.
5. Oyuncunun ana gezegeni bu koordinatta oluşturulur.
6. Tam dolulukta güvenli bir yeni sistem kaydı oluşturma fallback'i vardır.

Önceki v0.3 oyuncularının mevcut koordinatları migration sırasında `Outer Reach` bölgesinde sistem kayıtlarına dönüştürülür; mevcut gezegenleri taşınmaz.

## 120.4 NPC medeniyet kadrosu

| NPC imparatorluğu | Arketip | Davranış kimliği |
|---|---|---|
| Asterion Compact | Industrialist | Üretim, metal ve altyapı |
| Helion Exchange | Trader | Görünür kaynak takası ve stok |
| Veyra Survey Union | Explorer | Derin uzay keşfi ve anomali |
| Iron Meridian | Militarist | Gemi üretimi ve savunma |
| Nacre Archivists | Archivist | Veri, araştırma ve eski kayıtlar |
| Frontier Syndicate | Frontier | Sınır araştırması ve kaynak taraması |
| Solace Assembly | Diplomat | Temas ve barışçıl ilişki |
| Kestrel Combine | Industrialist | Mineral üretimi ve üretim zinciri |
| Pelagic Concord | Diplomat | Veri ve araştırma iş birliği |
| Obsidian Watch | Militarist | Koruma ve askeri hazırlık |
| Eon Cartographers | Explorer | Haritalama ve anomali taraması |
| Quiet Remnant | Archivist | Antik kayıt ve keşif izleri |

Her NPC'nin kendi ana gezegeni, başlangıç binaları ve gemi envanteri vardır. Aynı başlangıç sektörü içinde farklı koordinatlara yerleşirler.

## 120.5 NPC karar motoru

NPC profillerinin karar aralığı yaklaşık 80–165 saniye arasında yapılandırılır. Worker, her due NPC için bir karar üretir ve aynı worker işlemi içinde uygular. Davranış konfigürasyonu `behavior_config` JSONB alanından okunur; bina, araştırma, gemi ve görev tercihleri NPC kimliğine göre değişebilir.

Desteklenen karar tipleri:

1. **Build:** Bir sonraki uygun bina seviyesini başlatır.
2. **Research:** Ön koşulları sağlanan teknoloji araştırmasını başlatır.
3. **Ship:** Tersane kapasitesi ve kaynak uygunsa gemi üretir.
4. **Expedition:** Mevcut scout/explorer gemisiyle kaynak taraması, derin uzay keşfi veya anomali araştırması başlatır.
5. **Idle:** Uygun işlem bulunmadığında kaynakları korur ve sonraki karar aralığını bekler.

Her karar `npc_activity_events` akışına yazılır. NPC keşifleri normal sunucu worker'ı tarafından sonuçlandırılır ve gemi envanterine geri döner. Bu sürümde NPC'ler henüz başka gezegenleri kolonileştirmez, oyunculara savaş ilan etmez veya tam otonom stratejik planlama yapmaz.

## 120.6 İlk oyuncu deneyimi: üç NPC'den ilk temas

Yeni bir oyuncu imparatorluğunu kurduğunda, sunucu ana gezegenin koordinatlarına göre en yakın üç aktif NPC medeniyetini bulur. Her medeniyet kendi arketipine uygun bir ilk temas mesajı oluşturur:

- Industrialist: üretim ve tedarik yolları hakkında ipucu.
- Explorer: yakındaki rotalar ve ilk kaynak taraması hakkında ipucu.
- Trader: görünür pazar lotları ve takas koşulları.
- Militarist: bölgesel tehlike ve filo rezervi.
- Diplomat: ilk temas ve açık sınırlar.
- Archivist: arşiv ve keşif verisi.
- Frontier: yakın sistemler ve bilinmeyen dış rotalar.

Mesajlar `npc_inbox_messages` tablosunda oyuncu imparatorluğuna bağlı tutulur. Benzersiz `dedupe_key` alanı `(player_empire_id, dedupe_key)` üzerinde indekslidir; böylece aynı ilk temas iletisi çoğalmaz ama gelecekte aynı NPC aynı türde farklı olay iletileri gönderebilir. Overview ekranında son üç ileti, gönderen adı, NPC etiketi, tarih ve okunma durumu görünür. Oyuncu mesajı okundu olarak işaretleyebilir.

Yeni API uçları:

- `GET /api/npcs/inbox`
- `POST /api/npcs/inbox/:messageId/read`

Her iletinin API yanıtında `isNpc: true`, `speakerType: 'NPC'` ve açık bir sahip etiketi bulunur. İlk temas, oyuncuyu insanmış gibi kandıran bir sohbet değildir; medeniyet tanıtım ve onboarding sistemidir.

## 120.7 NPC diplomasisi

Desteklenen etkileşimler:

- `greeting`
- `trade_inquiry`
- `research_inquiry`
- `non_aggression`

Yanıt dili NPC arketipine göre belirlenir. İlişki puanı `-100..100` aralığında tutulur; status eşikleri hostile, wary, unknown, contacted, friendly, trusted ve allied durumlarını üretir. Aynı etkileşim tipi 24 saat içinde yeniden puan kazandırmaz; aynı oyuncu/NPC çifti için 20 saniyelik ek API cooldown uygulanır. `Idempotency-Key` aynı isteğin iki kez uygulanmasını önler.

Bu sürümde diplomasi henüz sınır anlaşması, gerçek savaş ateşkesi veya pazar indirimi gibi karmaşık sonuçlar uygulamaz; ilişki ve konuşma altyapısını kurar.

## 120.8 NPC Galactic Exchange ve escrow

NPC pazar teklifleri sabit lotlar hâlindedir. Her lotun veren kaynağı, istenen kaynağı, birim miktarları, kalan stok ve son kullanma zamanı gösterilir. İlk stok, NPC gezegeninden `escrow_remaining` alanına ayrılır; NPC ekonomi motoru bu kaynağı başka işlemde harcayamaz.

Alım işlemi tek veritabanı transaction'ında:

1. Oyuncu imparatorluğu kilitlenir.
2. Teklif satırı kilitlenir.
3. NPC satıcı ve oyuncu alıcı gezegenleri kilitlenir.
4. Her iki gezegenin ekonomisi tahakkuk ettirilir.
5. Oyuncu kaynağı, NPC escrow miktarı ve iki tarafın depo kapasitesi kontrol edilir.
6. Takas iki gezegene atomik olarak uygulanır.
7. Teklif stoğu/escrow azaltılır ve receipt yazılır.
8. `Idempotency-Key` aynı ticaretin iki kez uygulanmasını engeller.

Teklif süresi dolduğunda escrow NPC gezegenine geri döner. Depoda yer yoksa kaynak kaybolmaz; kalan miktar escrow'da tutulur ve bir saat sonra yeniden iade denenir. Başlangıç migration'ında escrow ayırımı `UPDATE ... RETURNING` ile yalnızca yeni rezerve edilen lotları gezegenden düşer. Böylece migration çalışıp commit ettikten sonra versiyon işaretlemesi yazılamadan süreç kesilirse yeniden çalıştırma kaynakları iki kez düşmez.

## 120.9 Yeni ve genişletilmiş API yüzeyi

- `GET /api/galaxy/nearby?radius=12`
- `GET /api/galaxy/npcs`
- `GET /api/galaxy/players`
- `GET /api/galaxy/feed?limit=25`
- `GET /api/npcs/inbox`
- `POST /api/npcs/inbox/:messageId/read`
- `POST /api/npcs/:empireId/interactions`
- `GET /api/market/npc-offers`
- `POST /api/market/npc-offers/:offerId/accept`

Oyuncu dizini yalnızca açık imparatorluk bilgilerini döndürür; e-posta, parola hash'i, session token'ı veya hesap kimlik bilgileri paylaşılmaz. Yeni NPC uçları UUID doğrulaması ve hız sınırı uygular.

## 120.10 Migration ve kurulum sırası

Yeni kurulumda migration runner şu sırayı uygular:

1. `001_init.sql` — kullanıcı, oturum, imparatorluk, gezegen, ekonomi, işler ve mağaza altyapısı.
2. `002_galaxy_npc_multiplayer.sql` — sahiplik tipi, 729 sistem, 12 NPC, NPC profilleri, ilişkiler, etkinlikler ve NPC pazarı.
3. `003_npc_onboarding_inbox.sql` — NPC ad bütünlüğü, pazar expiry indeksi ve oyuncuya özel ilk temas gelen kutusu.

Var olan v0.3/veri tabanında `001_init` zaten uygulanmışsa 002 ve 003; önceki v0.4 paketinde 002 uygulanmışsa yalnızca 003 çalışır. Migration'lar tek bir migration runner örneğiyle uygulanmalıdır; production deployment'ta API proseslerinin aynı anda migration çalıştırmasına izin verilmemelidir.

## 120.11 v0.4.1 doğrulama kaydı

Bu çalışma ortamında gerçekleştirilen kontroller:

- `npm test`: **20 test geçti, 0 test başarısız**.
- `src/*.js` ve `tests/*.js` dosyaları `node --check` ile kontrol edildi.
- Tarayıcı istemcisinin inline JavaScript'i ayrılarak ayrıca `node --check` kontrolünden geçirildi.
- HTML'de 52 ID, JavaScript'te 50 `$()` ID referansı doğrulandı; eksik DOM ID bulunmadı.
- `package.json` JSON olarak doğrulandı.
- 3 migration dosyasının sıralaması kontrol edildi.
- NPC seed sayısı ve escrow kaynak rezervleri statik olarak gözden geçirildi.

Bu ortamda Docker, PostgreSQL sunucusu ve `psql` aracı bulunmadığı için gerçek migration uygulaması, API uçtan uca testi, transaction concurrency, browser E2E, worker stress testi ve yük testi çalıştırılamadı. Bu nedenle migration ve HTTP entegrasyonunun canlı veritabanında çalıştığı iddia edilmez. Kurulum sonrasında `npm run db:migrate`, `npm test`, API smoke testleri ve iki eşzamanlı NPC pazar alımı testi zorunludur.

## 120.12 v0.4.1 sınırları ve sonraki işler

Henüz bulunmayan veya prototip seviyesinde olan özellikler:

- Oyuncular arası PvP savaş API'si ve tam savaş simülatörü.
- İttifaklar, oyuncudan oyuncuya mesajlaşma ve oyuncu pazarı.
- NPC'lerin oyuncularla savaşması, koloni kurması ve ileri stratejik planlama yapması.
- Serbest metin LLM sohbeti; mevcut NPC konuşmaları kural tabanlı ve deterministiktir.
- Çoklu API replica için ayrı worker deployment, lease/leader election ve dağıtık job altyapısı.
- Gerçek ödeme sağlayıcısı, imzalı webhook ve refund/chargeback akışı; mağaza ödemeleri hâlâ simülasyondur.
- Gerçek tarayıcı E2E, veritabanı entegrasyon, yük ve güvenlik testleri.

Öncelikli v0.5 işleri: yerel PostgreSQL ile migration ve API doğrulaması; gerçek yıldız haritası render/pan-zoom; oyuncu dizininde arama; NPC inbox ve diplomasi testleri; NPC davranış telemetrisi; ayrı worker prosesi; oyuncular arası ittifak daveti ve temel sosyal sistem.

**v12.0 ürün kararı:** ORVANTA'nın başlangıç galaksisi boş değildir. Yeni oyuncu yakın bir ortak sektöre yerleşir, 12 farklı rolü olan açık NPC medeniyetini görür, ilk imparatorluğunu kurduğunda en yakın üç NPC'den mesaj alır, bu medeniyetlerle konuşabilir ve sınırlı takas yapabilir. NPC'ler gerçek oyuncu gibi gösterilmez; oyun dünyasını yaşayan, şeffaf biçimde otomatikleştirilmiş medeniyetlerdir.


---

# 121. v0.4.2 — Sade ve betik tabanlı NPC komşuları

## 121.1 Ürün kararı

ORVANTA'da NPC'lerin amacı gerçek oyuncu sayısını taklit etmek veya insan oyuncu izlenimi yaratmak değildir. Amaç, yeni oyuncunun boş bir galaksiye düşmesini önlemek; ilk gelişim aşamasında yakın komşular, temel ticaret, kısa yönlendirme ve keşif ipuçları sunmaktır.

**Kesin karar: Harici AI/LLM bağlantısı yoktur.** NPC davranışları veritabanındaki sabit profiller, önceden yazılmış diyaloglar, basit kurallar ve zamanlanmış pazar bakımıyla sınırlıdır. Üretken model API'si, AI servisi, NPC başına karar ajanı veya dinamik hikâye üretimi kullanılmaz.

## 121.2 Aktif NPC sayısı

Başlangıç bölgesinde yalnızca üç aktif NPC bulunur:

| NPC | Rol | Oyuncuya faydası | Davranış kapsamı |
|---|---|---|---|
| Asterion Compact | Komşu / rehber | İlk bina, enerji ve kaynak tavsiyesi | Sabit hoş geldin mesajı ve dört sabit etkileşim yanıtı |
| Helion Exchange | Tüccar | Küçük kaynak takasları | Az sayıda sabit fiyatlı, sınırlı stoklu market teklifi |
| Veyra Survey Union | Keşif komşusu | İlk keşif ve navigasyon tavsiyesi | Sabit hoş geldin mesajı ve keşif ipuçları |

Önceki v0.4.1 sürümündeki diğer dokuz NPC kaydı silinmez; geçmiş ilişkiler, gelen kutusu ve ticaret kayıtlarının bozulmaması için devre dışı bırakılır ve haritada gösterilmez. Yeni oyuncu ekranında yalnızca üç aktif NPC görünür.

## 121.3 NPC'lerin yapmadıkları

- Bina yükseltme kararı almazlar.
- Araştırma kuyruğu yönetmezler.
- Sürekli gemi üretmezler.
- Kendi başlarına keşif filosu göndermeye çalışmazlar.
- Oyuncu gibi kayıt/giriş yapmazlar.
- İnsanmış gibi sohbet etmezler.
- Harici AI, LLM veya üçüncü taraf üretken servis çağırmazlar.
- Oyuncuların önünde sahte çevrimiçi kişi sayısı oluşturmazlar.

NPC'lerin gezegen, bina ve filo kayıtları başlangıç bölgesini görsel ve mekanik olarak dolduran sabit oyun nesneleridir. Bu kayıtlar bağımsız bir strateji simülasyonu çalıştırmaz.

## 121.4 Yeni oyuncu ilk teması

İmparatorluk kurulduğunda üç aktif NPC'nin her birinden bir sabit mesaj gelir:

1. Asterion: metal/kristal üretimi ve enerji dengesini açıklar.
2. Helion: pazarın sabit fiyatlı ve sınırlı stoklu olduğunu belirtir.
3. Veyra: kısa kaynak araştırmasıyla başlamayı önerir.

Mesajlar kişi taklidi yapmaz. Arayüzde `NPC · SCRIPTED` etiketi kullanılır. API yanıtı `speakerType: NPC`, `isNpc: true`, `behaviorMode: scripted` alanlarını taşır.

## 121.5 Basit etkileşimler

İlk sürümde dört etkileşim yeterlidir:

- Selam ver.
- Ticaret hakkında bilgi al.
- Araştırma hakkında bilgi al.
- Saldırmazlık protokolünü incele.

Yanıtlar `src/npc-policy.js` içinde elle yazılmış sabit metinlerdir. Oyuncuyla her etkileşim ilişki puanına küçük, üst sınırı olan bir katkı yapabilir. Aynı etkileşim türü 24 saat içinde tekrar puan kazandırmaz; endpoint cooldown ve idempotency koruması sürer.

## 121.6 Helion pazarı

Helion başlangıçta yalnızca iki veya üç açık takas teklifi sunar. Her teklifte:

- Verilen kaynak ve miktarı,
- İstenen kaynak ve miktarı,
- Kalan lot sayısı,
- Teklifin son tarihi,
- Depolama gereksinimi

önceden görünür. Dinamik fiyat, pazarlık botu veya gizli arz-talep müdahalesi yoktur. Stok escrow'da tutulur; oyuncu kabul ettiğinde iki tarafın kaynağı tek veritabanı transaction'ında güncellenir.

## 121.7 Keşif rehberliği

Veyra'nın görevi oyuncunun yerine keşif yapmak değil, keşif sistemini anlaşılır kılmaktır. İlk mesajı kısa bir kaynak taraması önerir. İleride içerik güncellemesiyle en fazla birkaç sabit başlangıç sinyali eklenebilir; bu sinyaller deterministik görev şablonlarından gelir.

## 121.8 Arayüz ve sunum

Kullanılacak etiket:

`NPC · SCRIPTED`

Kaçınılacak ifadeler:

- NPC · AI CONTROLLED- AI civilization
- AI player online
- Human-like chat

NPC dizini yalnızca üç aktif komşuyu listeler. Galaxy feed yalnızca bu üç NPC'nin authored olaylarını gösterir. İnsan oyuncular ayrı `PLAYER EMPIRE` etiketiyle listelenir.

## 121.9 Teknik uygulama

Migration: `004_lite_scripted_npcs.sql`

Yeni alanlar:

- `npc_profiles.behavior_mode`: mevcut sürümde yalnızca `scripted`.
- `npc_profiles.is_starter_npc`: başlangıç bölgesinde görünmesi gereken üç profili belirtir.

Worker:

- NPC strateji karar motoru çağrılmaz.
- Yalnızca Helion market lotlarının süresi ve escrow restock bakımı yürütülür.
- NPC ekonomisi/bina/filo büyümesi simüle edilmez.

API:

- Mevcut NPC directory, inbox, interaction ve market endpoint'leri korunur.
- Directory/feed/market/inbox sorguları yalnızca `enabled=true AND is_starter_npc=true` kayıtlarını döndürür.
- NPC sunum etiketi `NPC · SCRIPTED` olarak değiştirilir.
- `/api/health` `npcMode: scripted` ve `externalAiConnected: false` alanlarını döndürür.

## 121.10 Kabul kriterleri

- [ ] Yeni veritabanı migrasyonundan sonra tam üç NPC görünür.
- [ ] Eski dokuz NPC harita, dizin, feed ve markette görünmez.
- [ ] Eski dokuz NPC'nin ilişkileri ve tarihî kayıtları silinmez.
- [ ] Yeni oyuncu üç sabit hoş geldin mesajı alır.
- [ ] Her mesaj `NPC · SCRIPTED` olarak gösterilir.
- [ ] NPC etkileşimleri sabit authored yanıt döndürür.
- [ ] Helion dışındaki NPC'lerin market teklifleri görünmez.
- [ ] Worker NPC bina/araştırma/gemi/keşif kararı üretmez.
- [ ] Harici AI/LLM SDK'sı veya API anahtarı gerektirilmez.
- [ ] `npm test` başarıyla çalışır.
- [ ] PostgreSQL migration ve API E2E testleri gerçek PostgreSQL üzerinde ayrıca yapılır.

## 121.11 Gelecekte yeni NPC ekleme kuralı

Başlangıç sürümüne yeni NPC eklemek varsayılan karar değildir. Üç NPC oyuncu başlangıç deneyimini karşılamıyorsa önce mesaj okunma oranı, ilk ticaret kullanımı, ilk keşif tamamlama oranı ve yeni oyuncu geri bildirimi incelenir. Gerekirse dördüncü NPC tek bir net iş için eklenir. NPC sayısı galaksiyi kalabalık göstermek amacıyla artırılmaz.


# 122. Oyuncu topluluğu ve sosyal katman — v0.5.0

## 122.1 Ürün amacı

ORVANTA'nın galaksisi yeni oyuncu için boş görünmemeli; ancak NPC'ler gerçek oyuncu sayısını taklit etmemeli veya insanmış gibi davranmamalıdır. Üç sabit NPC başlangıçta rehberlik sağlar. Uzun vadeli topluluk ise gerçek oyuncu profilleri, arkadaşlık, mesajlaşma, ittifaklar, oyuncu pazarı ve sıralama üzerinden oluşur.

Sosyal katmanın amacı oyuncuyu zorunlu sohbet veya sürekli çevrimiçi olma baskısına sokmak değildir. Oyuncu isterse yalnızca kendi imparatorluğunu yönetebilir; isterse komşularıyla arkadaşlık kurar, ittifaka katılır ve ticaret yapar.

## 122.2 Oyuncu profili

Her oyuncu için `player_profiles` tablosunda aşağıdaki alanlar tutulur:

| Alan | Açıklama | Kural |
|---|---|---|
| `display_name` | Görünen ad | 2–32 karakter |
| `bio` | Kısa biyografi | En fazla 280 karakter |
| `avatar_key` | Hazır avatar türü | Yalnızca izin verilen anahtarlar |
| `is_public` | Profil görünürlüğü | Varsayılan açık |
| `updated_at` | Son güncelleme | Sunucu saati |

Avatar ilk sürümde yüklenen görsel değil, statik anahtar/ikon seçimi olmalıdır. Böylece dosya yükleme, EXIF, zararlı içerik ve depolama güvenliği ilk sürüm kapsamına girmez.

Profilde gösterilebilecek veriler:

- Kullanıcı adı ve görünen ad.
- İmparatorluk adı.
- Ana gezegen adı ve türü.
- Koloni sayısı.
- Toplam bina seviyesi.
- Toplam araştırma seviyesi.
- Prestige puanı.
- Kısa biyografi ve avatar.

E-posta, parola özeti, oturum tokenı, cüzdan iç bilgisi, ödeme bilgisi ve özel hesap alanları asla genel profile eklenmez.

## 122.3 Gizlilik kuralları

- Public profil herkes tarafından görüntülenebilir.
- Private profil yalnızca sahibi ve kabul edilmiş arkadaşları tarafından görülebilir.
- Private profiller yakındaki oyuncu dizininde ve genel sıralama listesinde görünmez.
- İttifak üye listesinde private profillerin görünen adı yerine kullanıcı adı gösterilir.
- Profil gizliliği kullanıcı tarafından değiştirilebilir.
- İstemcide HTML'e yazılan bütün oyuncu girdileri escape edilmelidir; metin uzunluğu sunucuda tekrar doğrulanır.

## 122.4 Yakındaki oyuncuları bulma

Galaxy ekranı, mevcut oyuncunun ana gezegenine göre 20 koordinatlık bir çevrede public imparatorlukları listeler. Bu ilk sürüm keşif aralığıdır; kesin dünya haritası sınırı değildir.

Oyuncu kartında:

- İmparatorluk adı.
- Display name ve `@username`.
- Ana gezegen.
- Gezegen türü.
- Yıldız sistemi koordinatları.
- Koloni sayısı.
- `View profile` ve `Add friend` aksiyonları bulunur.

Dizin yalnızca `owner_type='player'`, `public_visibility=TRUE` ve `player_profiles.is_public=TRUE` olan imparatorlukları gösterir. NPC'ler ayrı dizinde `NPC · SCRIPTED` etiketiyle görünür.

## 122.5 Arkadaşlık sistemi

Arkadaşlık tek taraflı takip değil, karşılıklı onay mekanizmasıdır.

Durumlar:

| Durum | Anlam |
|---|---|
| `pending` | Bir oyuncu istek gönderdi, karşı taraf yanıt bekliyor |
| `accepted` | İki oyuncu arkadaş |
| `declined` | İstek reddedildi |
| `blocked` | Bir taraf diğerini engelledi |

Her oyuncu çifti için tek ilişki satırı tutulur. UUID'lerin sıralı tutulması aynı iki kişi için iki ayrı ilişki kaydı oluşmasını engeller.

Akış:

1. Oyuncu kullanıcı adıyla veya yakın oyuncu kartından istek gönderir.
2. Karşı taraf Community ekranında gelen isteği görür.
3. Kabul edilirse durum `accepted` olur.
4. Reddedilirse `declined` olur; istek tekrar gönderilebilir.
5. Mevcut bekleyen istekler çift yönlü kontrol edilir; iki taraf aynı anda istek gönderirse otomatik kabul edilebilir.
6. Arkadaş silme, ilişki kaydını kabul edilmiş durumdan kaldırır.

Kendi kendine arkadaşlık isteği gönderilemez. İmparatorluğu olmayan hesaplara arkadaşlık isteği gönderilemez.

## 122.6 Engelleme ve topluluk güvenliği

Engelleme, arkadaşlık ve mesajlaşmadan ayrı olarak bir güvenlik kontrolüdür.

- Oyuncu başka bir kullanıcıyı engelleyebilir.
- Engelleme, bekleyen veya kabul edilmiş arkadaşlığı `blocked` durumuna geçirir.
- Engellenen oyuncu yeni arkadaşlık isteği gönderemez.
- Engellenen oyuncuyla özel mesaj gönderimi mümkün olmaz.
- Engelleyen kişi kendi engellediği oyuncuların listesini görebilir ve engeli kaldırabilir.
- Engeli kaldırmak otomatik arkadaşlık kurmaz; yeni istek gerekir.

v0.5.1'de topluluk moderasyonu için temel block/unblock vardır. Genel şikâyet kuyruğu, yönetici moderasyon paneli, itiraz süreci, sohbet saklama politikası ve otomatik spam tespiti geniş ölçekli açık beta öncesi ayrıca geliştirilmelidir.

## 122.7 Özel mesajlaşma

Özel mesajlar yalnızca kabul edilmiş arkadaşlar arasında çalışır. Genel galaktik chat bu sürümde yoktur.

Kurallar:

- Mesaj uzunluğu 1–2.000 karakter.
- Gönderim `Idempotency-Key` gerektirir.
- Aynı idempotency anahtarı aynı gövdeyle tekrar gelirse önceki sonuç döner.
- Aynı anahtar farklı mesaj gövdesiyle kullanılırsa `409 IDEMPOTENCY_CONFLICT` döner.
- Mesaj gönderme endpoint'i istek limitiyle korunur.
- Gelen kutusu son mesajı ve okunmamış sayısını gösterir.
- Sohbet açılınca karşı taraftan gelen okunmamış mesajlar okunmuş işaretlenir.
- Engelleme veya arkadaşlığın kaldırılması yeni mesajlaşmayı durdurur.

Mesaj içeriği arayüzde `textContent` veya eşdeğer güvenli escape kullanımıyla gösterilmelidir. Oyuncu metni doğrudan HTML olarak çalıştırılmamalıdır.

## 122.8 İttifaklar

İttifaklar gerçek oyuncuların birlikte hedef oluşturduğu sosyal/stratejik yapılardır.

v0.5 temel kapsamı:

- İttifak adı, 2–5 karakter tag ve açıklama.
- Kurucu üye otomatik olarak `founder` olur.
- Bir oyuncu aynı anda yalnızca bir ittifakta olabilir.
- Varsayılan üye limiti 30'dur.
- Kurucu ve officer üyeleri davet gönderebilir.
- Davet 7 gün geçerli olur.
- Davet alan oyuncu kabul veya ret verebilir.
- Public ittifak, kapasite olduğu sürece doğrudan katılıma izin verir.
- Üye listesi ve rol bilgileri gösterilir.
- Kurucu ayrılırsa önce en eski officer, officer yoksa en eski üye liderliğe geçer.
- Üye limiti ve kullanıcı başına tek ittifak veritabanı constraint ve transaction ile korunur.

v0.5.1 kapsam dışı:

- İttifak kasası ve ortak kaynak havuzu.
- Rol yetkisi özelleştirme.
- İttifak savaşı/war declaration.
- Galaktik diplomatik paktlar.
- İttifak mega yapıları için ortak inşaat.
- Gelişmiş başvuru ve moderasyon paneli.

Bu özellikler gerçek üyelik kullanımına göre daha sonraki sürümlere taşınır.

## 122.9 Oyuncu pazarı ve escrow

Oyuncu pazarı doğrudan takas (barter) modelidir. Oyuncu bir kaynak verir, karşılığında başka bir kaynak ister. Orbits veya gerçek para bu takasın parçası değildir.

İzin verilen takas kaynakları: `metal`, `crystal`, `isotope`, `data`. Enerji doğrudan takas edilemez.

İlan oluşturma:

1. Oyuncu kaynak ve miktarları seçer.
2. Sunucu gezegen sahipliğini, miktarları ve depolama verisini doğrular.
3. Satıcının vereceği kaynak gezegenden düşülür ve teklif kaydında escrow olarak tutulur.
4. Teklif 1–72 saatlik süreyle açılır.
5. Aynı idempotency key farklı içerikle kullanılamaz.

Teklif kabulü tek veritabanı transaction'ında gerçekleşir:

1. Teklif `FOR UPDATE` ile kilitlenir.
2. Alıcının teklif edilen karşı kaynak için yeterli bakiyesi doğrulanır.
3. Alıcının vereceği kaynağı alacak depolama alanı doğrulanır.
4. Satıcının alacağı kaynak için depolama alanı doğrulanır.
5. İki tarafın bakiyesi güncellenir.
6. Teklif `accepted` yapılır ve receipt oluşturulur.

Teklif iptal veya süre aşımına uğrarsa escrow otomatik olarak oyuncunun bakiyesine zorla eklenmez; claimable refund kaydı oluşturulur. Depolama doluysa iade bekler. Oyuncu depolama alanı açtığında kısmi veya tam iade alabilir. Bu yaklaşım kaynak kaybını engeller.

Takas, gerçek ürün/para transferi değildir ve Pay-to-Win ORBITS mağazasından ayrı tutulur.

## 122.10 Sıralamalar

Sıralamalar yalnızca görünürlüğü açık gerçek oyuncu imparatorluklarını içerir. NPC imparatorlukları ve private profiller listelenmez.

İlk kategoriler:

- Empire score.
- Colony count.
- Research levels.
- Industry/building levels.

İlk prototip puanı:

`score = prestige_points + colony_count × 250 + building_levels × 20 + research_levels × 50`

Bu formül oyuncuların ödeme harcamasını doğrudan puana çevirmemelidir. Monetizasyon ürünleri sıralama puanına doğrudan katkı sağlamaz. Formül denge testleri sonrası güncellenebilir.

## 122.11 Community arayüzü

Yeni ana sekme `Community` olur. Alt bölümler:

1. Player profile: görünen ad, biyografi, avatar, public/private.
2. Friends & requests: gelen istek, arkadaş listesi, istek gönderme.
3. Direct messages: yalnızca arkadaşlarla sohbet ve okunmamış sayaç.
4. Blocked players: engelli hesaplar ve unblock kontrolü.
5. Alliance command: ittifak kurma, davet, kabul/ret, public katılım ve ayrılma.
6. Player Exchange: ilan yayınlama, teklif kabulü, kendi ilanlarını iptal etme ve escrow refund claim.
7. Rankings: dört basit sıralama kategorisi.

Galaxy dizininde gerçek oyuncular `PLAYER EMPIRE` olarak görünür. Profil önizlemesi Community sekmesinde açılır. Üç NPC `NPC · SCRIPTED` etiketiyle ayrı gösterilir.

Görsel tema mevcut ORVANTA Dark Galaxy sistemine bağlıdır: deep navy, cyan, electric blue ve sınırlı gold. Yeni 3D grafik motoru gerekmez.

## 122.12 Backend ve migration

Yeni migration: `migrations/005_player_community.sql`.

Tablolar:

- `player_profiles`
- `player_relationships`
- `player_messages`
- `alliances`
- `alliance_members`
- `alliance_invites`
- `player_trade_offers`
- `player_trade_receipts`
- `player_trade_refunds`

Yeni ana servis modülü: `src/social.js`.

Doğrulama yardımcıları: `src/social-utils.js`.

Background worker, süresi geçen oyuncu takas ilanlarını `FOR UPDATE SKIP LOCKED` ile partiler halinde ele alır; escrow refund claim üretir.

API yüzeyi:

- `GET/PATCH /api/social/me`
- `GET /api/social/profile/:username`
- `GET /api/social/friends`
- `POST /api/social/friends/requests`
- `POST /api/social/friends/respond`
- `DELETE /api/social/friends/:username`
- `GET/POST /api/social/blocks`
- `DELETE /api/social/blocks/:username`
- `GET /api/social/inbox`
- `GET/POST /api/social/messages/:username`
- `POST /api/social/messages`
- `GET/POST /api/alliances`
- `GET /api/alliances/me`
- `GET /api/alliances/invitations`
- `POST /api/alliances/:id/invites`
- `POST /api/alliances/invitations/:id/respond`
- `POST /api/alliances/:id/join`
- `POST /api/alliances/leave`
- `GET/POST /api/market/player-offers`
- `GET /api/market/player-offers/mine`
- `POST /api/market/player-offers/:id/accept`
- `POST /api/market/player-offers/:id/cancel`
- `GET /api/market/player-refunds`
- `POST /api/market/player-refunds/:id/claim`
- `GET /api/rankings`

## 122.13 v0.5.1 UX ve güvenlik düzeltmeleri

v0.5.1 sürümünde:

- Galaxy directory kartına `View profile` eylemi eklenir.
- Profil önizlemesi public profile endpoint'ini kullanır.
- Profil önizlemesinden arkadaş isteği gönderilebilir.
- Profil önizlemesinden engelleme yapılabilir; kullanıcıdan onay istenir.
- Community ekranında engellenen oyuncular listelenir ve engel kaldırılabilir.
- Community sekmesi veri yükleme kodundaki çift Promise.all/destructure hatası temizlenir.
- İttifak katılımı, davet yanıtı ve trade iptal/iade işlemlerine rate limit eklenir.
- İttifak üye limitini aşmaya çalışan eşzamanlı katılım/yanıt, veritabanı unique hatası yerine kontrollü 409 conflict döndürür.

Migration 005 yeterlidir; v0.5.1 için yeni şema migration'ı gerekmez.

## 122.14 NPC sadeleştirme kuralının korunması

Sosyal sistem gerçek oyuncu ilişkileri için geliştirilir. NPC kapsamı büyütülmez:

- Yalnızca Asterion Compact, Helion Exchange ve Veyra Survey Union aktif kalır.
- Diyaloglar sabit ve önceden yazılmıştır.
- Harici AI/LLM servisi, model API anahtarı veya ajan orkestrasyonu yoktur.
- NPC'ler oyuncu hesabı gibi gösterilmez ve gerçek oyuncu sıralamasına girmez.
- NPC'ler oyuncu yerine ittifak kurmaz, oyuncu mesajı göndermez veya oyuncu pazarını manipüle etmez.

## 122.15 Bu sürümde etkin olmayan sistemler

- Gerçek PvP savaş motoru bu sürümde açılmaz; v0.6 için ayrılmıştır.
- Genel galaktik chat yoktur.
- İttifak kasası ve ittifak savaşları yoktur.
- Gerçek ödeme checkout'u yoktur; ORBITS sistemi geliştirme/demo modundadır.
- Gerçek PostgreSQL E2E ve çoklu istemci tarayıcı testi staging ortamında çalıştırılmalıdır.

## 122.16 v0.5.1 kabul kriterleri

- [ ] Public profili olan yakındaki oyuncu Galaxy directory'de görünür.
- [ ] Oyuncu kartından profil önizlemesi açılır.
- [ ] Private profil, sahibi veya kabul edilmiş arkadaşı olmayan kullanıcıya açıklanmaz.
- [ ] Arkadaşlık isteği gönderme ve kabul etme çalışır.
- [ ] Arkadaş olmayan iki oyuncu arasında doğrudan mesaj reddedilir.
- [ ] Arkadaşlık kabul edildiğinde sohbet açılır ve okunmamış mesajlar işaretlenir.
- [ ] Engelleme yeni arkadaşlık isteğini ve mesajı durdurur.
- [ ] Kullanıcı engel listesini görüntüler ve kaldırabilir.
- [ ] Bir kullanıcı yalnızca bir ittifakta olabilir.
- [ ] İttifak üye limiti eşzamanlı işlemde aşılmaz.
- [ ] Oyuncu pazarı teklif kaynağını escrow'a alır.
- [ ] Aynı ilan iki alıcı tarafından aynı anda kabul edilirse yalnızca biri başarılı olur.
- [ ] İptal/süre aşımı escrow'u kaybolmaz; iade claim olarak bekler.
- [ ] Sıralama private profil ve NPC hesaplarını göstermez.
- [ ] NPC sayısı üç olarak kalır ve harici AI bağlantısı yoktur.
- [ ] Gerçek ödeme ve PvP v0.5.1'de etkin değildir.

## 122.17 Test ve dağıtım sınırı

v0.5.1 kaynak paketinde Node test suite ve JavaScript syntax kontrolü çalıştırılır. Bunlar unit/static doğrulamalardır; PostgreSQL migration çalıştırmasının veya canlı API E2E'nin kanıtı değildir.

Staging kabul testleri:

1. PostgreSQL boş veritabanına 001–005 migration zinciri uygulanır.
2. İki test hesabı kaydedilir ve iki imparatorluk kurulur.
3. Public/private profil görünürlüğü kontrol edilir.
4. Arkadaş isteği, kabul, mesaj, okundu işareti ve block/unblock test edilir.
5. Bir ittifak kurulur, üye davet edilir, kabul ve ayrılma test edilir.
6. İki oyuncu arasında oyuncu pazarı teklifi kabul/iptal/süre aşımı senaryoları çalıştırılır.
7. Aynı trade offer'a eşzamanlı iki kabul isteği gönderilir; yalnızca bir transaction başarılı olur.
8. Depolama doluyken refund claim denenir; kalan tutar kaybolmadan bekler.
9. İki farklı tarayıcı oturumuyla test yapılır.
10. API loglarında parola, session token, ödeme ve özel mesaj gövdesi gereksiz yere yazılmaz.

## 122.18 Bir sonraki sürüm — v0.6 hazırlığı

v0.6 ana teması PvP ve savaş operasyonlarıdır. Tasarım başlamadan önce:

- Yeni oyuncu koruma sınırları.
- Saldırı cooldown ve hedef seçimi.
- Filo yakıt ve seyahat süreleri.
- Savaş simülasyonu deterministikliği.
- Savaş raporu ve enkaz kurtarma.
- Çevrimdışı savunma ve filo güvenliği.
- Pay-to-Win saldırı/güç bonuslarının limitleri.
- İttifak savunma ve savaş izinleri.
- Bot/çoklu hesap istismarı.
- Gerçek PvP staging test planı

belirlenmeden gerçek oyuncular arası savaş açılmamalıdır.


---

# 150. v0.6.0 — Combat & PvP Uygulama Spesifikasyonu

> **Bu bölüm, önceki sürümlerdeki PvP taslaklarının güncel ve bağlayıcı uygulama karşılığıdır.** ORVANTA tarayıcı tabanlı, 2D ağırlıklı strateji MMO'su olarak kalır. NPC mimarisi üç sabit, kolay, script tabanlı komşudan ibarettir; PvP yalnızca gerçek oyuncular arasında çalışır. Harici AI/LLM entegrasyonu yoktur.

## 150.1 Sürümün amacı

v0.6.0, gerçek oyuncular arasında ilk sunucu otoriteli filo saldırısı döngüsünü ekler. İstemci yalnızca komut gönderir ve sonuçları görüntüler. Filo sayıları, yakıt, hedef uygunluğu, seyahat zamanı, savaş tohumu, kayıplar, ganimet ve dönüş işlemleri backend tarafından belirlenir.

Ana döngü:

1. Oyuncu uygun bir gerçek oyuncu gezegeni seçer.
2. Kendi gezegenindeki gemi envanterinden filo oluşturur.
3. Sunucu gemileri ve izotop yakıtını transaction içinde rezerve eder.
4. Filo gerçek zamanlı seyahat görevine dönüşür.
5. Ulaşım anında hedefin güncel koruma, gizlilik, ittifak ve güç uygunluğu tekrar kontrol edilir.
6. Uygunsa sunucu belirli seed ile savaşı çözer.
7. Savaş raporu, ganimet, enkaz değeri ve bildirimler oluşturulur.
8. Hayatta kalan gemiler ve taşınan yük ana gezegene döner.
9. Depolamaya sığmayan yük kaybolmaz; claim olarak saklanır.

## 150.2 Kesin PvP koruma kuralları

| Kural | v0.6 değeri | Uygulama |
|---|---:|---|
| Yeni imparatorluk koruması | 72 saat | Empire oluşturulurken DB varsayılanı ve server kontrolü |
| Koruma altındaki oyuncunun saldırı yapması | Yasak | Saldırı endpoint'i reddeder |
| Güç aralığı | 3:1 | Attacker/defender power score karşılaştırması |
| İttifak içi saldırı | Yasak | Aynı alliance üyeleri hedef olamaz |
| Tekrar hedef cooldown | 30 dakika | Aynı attacker–defender çifti |
| Hedef başına gelen saldırı limiti | 24 saatte 12 launch | Ulaşımda olan görevler de sayılır |
| Saldıran oyuncu aktif saldırı filosu | En fazla 5 | outbound + returning görevleri |
| Filo büyüklüğü | 1–1.000 gemi | Sunucu doğrulaması |
| Tek gemi türü | En fazla 500 | Sunucu doğrulaması |
| Savunmacı başına savaşa katılan filo | En fazla 1.000 | Fazlası rezervde kalır |
| Menzil | 40 Manhattan koordinat adımı | Sunucu hesaplar |

Günlük saldırı limiti yalnızca tamamlanan savaşları değil, saldırı başlatma denemelerini kapsar. Böylece çok sayıda saldırganın aynı anda uçuşa çıkıp tamamı varışta çözülmeden savunmacının limitini aşması engellenir. Aynı hedefe yönelik limit kontrolü PostgreSQL transaction advisory lock ile serileştirilir. Hedef empire satırının ters yönde kilitlenmesi önlenerek karşılıklı saldırılarda deadlock riski azaltılır.

## 150.3 Power score hesaplaması

Power score ilk sürümde aşağıdaki bileşenlerle hesaplanır:

- İmparatorluk prestij puanı.
- İmparatorluğa ait tüm gezegenlerdeki bina seviyeleri.
- İmparatorluğun teknoloji seviyeleri.
- Gezegenlerde bekleyen gemiler.
- Giden veya dönen aktif filolardaki gemiler.

Aktif filo gemileri de puana dahil edilmelidir. Aksi durumda oyuncu gemilerini saldırıya gönderdiğinde kendi puanı düşer ve filo hedefe vardığında 3:1 kontrolünden yanlışlıkla geçemeyebilir. `empirePowerScore()` ve hedef listesi aynı mantığı kullanır. Savaş çözülürken saldıran filonun aktif görev kaydı, gemileri puanda tutar; kayıplar görev manifestine yansıyınca puan doğru biçimde güncellenir.

Power score formülü prototip dengeleme aracıdır; oyuncu sayısı ve ekonomi verileri toplandıkça yeniden ölçülmelidir. Skorun oyuncuya hangi alt bileşenlerle gösterileceği ileride şeffaflaştırılmalıdır.

## 150.4 Filo ve seyahat kuralları

- Filo yalnızca oyuncunun sahip olduğu gezegenden çıkar.
- Seçilen en yavaş gemi türü filonun hızını belirler.
- Seyahat mesafesi sunucu tarafından koordinatlardan hesaplanır.
- En kısa seyahat de minimum süreye sahiptir.
- İzotop yakıtı saldırı başlamadan rezerve edilir ve recall sırasında iade edilmez.
- Bir filo yalnızca hedefe giderken ve varış görevi henüz işlenmemişken recall edilebilir.
- Recall dönüş süresi, uçuşta geçen süreye göre hesaplanır.
- Varıştan önce hedef gizli hale gelirse, hesap pasifleştirilirse, koruma açılırsa veya ittifak ilişkisi saldırıyı yasaklarsa saldırı iptal edilir; filo geri döner.

Filo manifesti API'ye gönderildiğinde gemi tipleri alfabetik olarak normalize edilerek idempotency request hash üretilir. Aynı idempotency anahtarı ve aynı semantik istek tekrar gönderilirse ilk sonuç döndürülür. Aynı anahtar farklı istekle kullanılırsa `409 IDEMPOTENCY_CONFLICT` üretilir.

## 150.5 Combat Protocol — P2W savaş ürünü

ORVANTA'nın ticari kararı Pay-to-Win'dir. v0.6'da bu kararı sınırlı ve ölçülebilir bir tek-savaş ürünüyle uygularız:

- Ürün anahtarı: `combat_protocol_charge`.
- Etki: Bir savaş için en fazla +%5 saldırı hasarı.
- Bir şarj yalnızca bir savaşta kullanılır.
- Bonus +%5'i aşamaz ve başka bonuslarla sınırsız biçimde katlanmaz.
- Şarj saldırı gönderilirken transaction içinde tüketilir.
- Filo recall edilirse veya varış öncesi hedef artık saldırılabilir değilse, şarjın son kullanma tarihi geçmemiş olması koşuluyla iade edilir.
- Şarj; korumayı, ittifak korumasını, güç aralığını, günlük limiti veya filo limitini aşamaz.

DB'de entitlement miktarı bir kullanımda sıfıra düşebilir. Bu nedenle `entitlements.quantity` sıfıra izin verecek şekilde genişletilmiştir; böylece kullanılan entitlement satırı silinmeden referans olarak kalır ve savaş gerçekleşmeden iptal edilen görevde geri yüklenebilir. Diğer entitlement sorguları ilgili ürünü ve geçerlilik zamanını ayrıca kontrol etmelidir.

Bu ürünün fiyatı (`220 Orbits`) katalog için mevcut prototip hipotezidir; canlı mağaza fiyatı değildir. Gerçek para tahsilatı ve mağaza açılışı bu paket kapsamında yapılmamıştır.

## 150.6 Savaş simülasyonu

### Girdi

- Saldıran gemi manifesti.
- Savunmacı gemi manifesti.
- Sunucu tarafından üretilen integer seed.
- En fazla +%5 saldıran bonusu.
- Sunucu taraflı gemi stat kataloğu.

### Gemi istatistikleri

| Gemi | Hull | Shield | Attack | Speed | Cargo | Fuel / mesafe |
|---|---:|---:|---:|---:|---:|---:|
| Scout | 120 | 25 | 12 | 180 | 50 | 2 |
| Interceptor | 180 | 60 | 58 | 160 | 20 | 3 |
| Fighter | 250 | 90 | 78 | 120 | 30 | 4 |
| Frigate | 760 | 260 | 158 | 90 | 100 | 9 |
| Explorer | 230 | 120 | 15 | 100 | 200 | 7 |

Gemi kargo kapasiteleri shipyard kataloğu ve combat engine arasında aynı olmalıdır. Yeni gemi türü eklenirken iki katalog için regression test zorunludur.

### Round sırası

1. Tur başında her iki tarafın hayatta olan gemileri snapshot olarak alınır.
2. Saldıran ve savunan tarafın bütün atış hedefleri aynı snapshot üzerinden atanır.
3. İki tarafın hasarları ayrı ayrı toplanır.
4. İki salvo da karşı tarafa aynı turda uygulanır.
5. Hayatta kalan gemilerin kalkanı sınırlı oranda yenilenir.
6. En fazla 6 tur sürer.

Böylece kodun önce hangi tarafı işlediğine bağlı bir ilk saldırı avantajı yaratılmaz. Atış seçimi ve varyans seed'e bağlıdır; aynı girişler aynı seed ile aynı sonucu üretir. Maksimum 1.000'e 1.000 filo için atış ataması doğrusal işlem sayısında kalır; her atışta hedef listesini yeniden filtreleyen kare karmaşıklıklı işlem kullanılmaz.

### Savunmacı filo seçimi

Savunmacının gemi sayısı 1.000'i aşıyorsa gemi türlerini alfabetik sırayla doldurmak yerine round-robin/proportional dağıtım kullanılır. Her tür için 500 gemi üst sınırı geçerlidir. Savaşa seçilmeyen gemiler rezerv olarak kalır ve kayıp hesabına dahil edilmez.

## 150.7 Plunder, wreckage ve dönüş

- Saldıran taraf yalnızca savaşı kazandığında kaynak yağmalayabilir.
- Her kaynak türünde hedef gezegenin savaş anındaki mevcut stokunun en fazla %10'u alınabilir.
- Toplam yağma, hayatta kalan filonun kargo kapasitesini geçemez.
- Savaş anında savunmacı gezegen ekonomisi önce settle edilir; üretim ve depolama güncellenmeden plunder hesaplanmaz.
- İmha edilen gemilerin metal/kristal üretim değerinin %20'si battle report'ta wreckage değeri olarak kaydedilir.
- Hayatta kalan Explorer gemileri, kalan kargo kapasiteleri ve gemi başına 200 salvage limitine göre enkazın bir kısmını geri kazanabilir.
- v0.6'da henüz kalıcı, bağımsız galaxy salvage field tablosu bulunmaz. Toplanmayan enkaz değeri battle report'ta kayıtlıdır; başka oyuncuların daha sonra enkaz sahasına gitmesi sonraki sürüm kapsamıdır.
- Ganimet dönüşte ana gezegene eklenir. Depolama limitini aşan miktar `fleet_cargo_claims` kaydına aktarılır; hiçbir kaynak sessizce silinmez.

## 150.8 Hedef gizliliği ve varış öncesi tekrar kontrol

Bir saldırı başlatıldığı anda hedefin açık olması tek başına yeterli değildir. Varış anında da aşağıdakiler tekrar kontrol edilir:

- Hedef hâlâ player empire mı?
- Hesap aktif mi?
- Empire genel görünürlüğü açık mı?
- Oyuncu profil görünürlüğü açık mı?
- Yeni oyuncu koruması başlamış mı?
- Oyuncular aynı ittifaka girmiş mi?
- Güncel power score hâlâ izin verilen aralıkta mı?

Bu şartlardan biri saldırıyı geçersiz kılarsa filo savaş yapmadan geri döner. Böyle bir görevde kullanılmamış ve henüz süresi geçmemiş Combat Protocol şarjı iade edilir. Saldıran oyuncuya iptal bildirimi gönderilir.

## 150.9 API sözleşmesi

| Method | Endpoint | İşlev |
|---|---|---|
| GET | `/api/combat/targets` | Yakındaki gerçek oyuncu gezegenleri ve uygunluk durumu |
| GET | `/api/combat/fleets` | Aktif ve son filolar |
| POST | `/api/combat/attacks` | Saldırı görevi oluşturma; `Idempotency-Key` zorunlu |
| POST | `/api/combat/fleets/:id/recall` | Giden filoyu geri çağırma |
| GET | `/api/combat/reports` | Katıldığı savaş raporları |
| GET | `/api/combat/reports/:id` | Yetkili savaş raporunun detayı |
| GET | `/api/combat/cargo-claims` | Depolamaya sığmayan filo yükleri |
| POST | `/api/combat/cargo-claims/:id/claim` | Sahip olunan gezegene kargo alma |
| GET | `/api/combat/notifications` | Gelen saldırı, savaş ve dönüş mesajları |
| POST | `/api/combat/notifications/:id/read` | Bildirim okundu işaretleme |

Saldırı isteği:

```json
{
  "originPlanetId": "<owned-planet-uuid>",
  "targetPlanetId": "<public-player-planet-uuid>",
  "ships": {
    "scout": 2,
    "interceptor": 0,
    "fighter": 3,
    "frigate": 0,
    "explorer": 0
  },
  "useCombatBoost": false
}
```

İstemci yakıt maliyeti, varış saati, gemi envanteri, hedef uygunluğu, hasar, ganimet veya savaş sonucunu gönderemez. Bu değerlerin tamamı backend tarafından tekrar hesaplanır.

## 150.10 Veritabanı ekleri — migration 006

`006_pvp_combat.sql` aşağıdaki ekleri içerir:

- `empires.pvp_protection_until`.
- `fleet_missions`: sahip, origin/target, manifest, görev durumu, mesafe, süre, yakıt, savaş bonusu, seed, idempotency hash, entitlement referansı, next event zamanı.
- `battle_reports`: sonuç, tur sayısı, kayıplar, hayatta kalanlar, plunder, wreckage, salvage ve özet.
- `pvp_attack_history`: hedefe saldırı launch kaydı ve günlük limit sorgusu.
- `fleet_cargo_claims`: depolamaya sığmayan yükler.
- `player_notifications`: saldırı, savaş ve filo dönüş bildirimleri.
- `entitlements.quantity >= 0`: tek kullanımlık savaş şarjının referansını koruyabilmek için.

Migration runner dosyaları alfabetik sırayla uyguladığı için 006, 001–005'in ardından uygulanır. Paylaşılan/staging veritabanına uygulanmadan önce snapshot/backup alınmalıdır.

## 150.11 UI kapsamı

Ana navigasyonda `Combat` ekranı bulunur. Ekranda:

- Uygun hedef seçimi ve hedef listesi.
- Hedef gezegen, koordinat, mesafe, güç skoru ve koruma durumu.
- Scout, Interceptor, Fighter, Frigate ve Explorer adet girişleri.
- Combat Protocol şarjını kullanma checkbox'ı.
- Saldırı gönderme işlemi.
- Aktif/giden/dönen filo görünümü.
- Giden filoyu recall etme.
- Savaş raporu listesi ve detay paneli.
- Bildirimler ve okundu işaretleme.
- Kargo claim listesi ve ana gezegene alma.

Arayüz mevcut koyu lacivert, cyan/turkuaz ve sınırlı altın vurgulu 2D browser UI tasarım sistemini korur. 3D savaş sahnesi gerekli değildir; raporlar, sayısal filo bilgileri, küçük gemi ikonları ve hafif animasyonlar yeterlidir.

## 150.12 v0.6 test kapsamı ve doğrulama durumu

### Bu pakette çalıştırılan kontroller

- Gemi manifest doğrulama.
- Bilinmeyen, negatif olmayan integer dışı, aşırı ve boş filo kontrolleri.
- Seyahat süresi ve yakıt hesabı.
- Aynı seed ile deterministik savaş.
- +%5 Combat Protocol bonus cap'i.
- Boş savunma filosu senaryosu.
- Kargo kapasitesi ve %10 plunder sınırı.
- Explorer salvage koşulu.
- 72 saat koruma, ittifak ve 3:1 güç bandı.
- Savunma filo deployment/reserve hesabı.
- 1.000'e 1.000 maksimum filo simülasyonu.
- Shipyard ile combat kargo kapasitesinin tutarlılığı.
- Migration, API route, worker, UI ve monetizasyon statik kontrolleri.

Son paket doğrulamasında `npm test`: **54 geçti, 0 başarısız**. Tüm `src/*.js` ve `tests/*.js` dosyaları `node --check` ile geçti; HTML içindeki tek inline JavaScript bloğu da syntax kontrolünden geçti. Arayüzde 113 benzersiz DOM ID, 111 benzersiz doğrudan `$()` referansı ve 0 çözülemeyen referans bulundu; yinelenen ID yok. Ayrıntılar `TEST_REPORT_v0.6.0.md` dosyasındadır.

### Henüz staging'de yapılması gerekenler

- PostgreSQL 15+ üzerinde migration 006'yı temiz DB'ye uygulama.
- v0.5.1 veritabanı kopyasından upgrade testi.
- İki gerçek hesapla tam HTTP saldırı akışı.
- Karşılıklı eşzamanlı saldırı ve advisory lock testi.
- Worker yeniden başlatma ve due mission recovery testi.
- Recall'ın uçuş başı/ortası/varış öncesi yarış koşulları.
- Varış anında privacy, protection ve alliance değişimi.
- Storage overflow claim ve partial claim.
- Gerçek tarayıcı uçtan uca testleri.
- Canlı oyuncu grubuyla savaş dengesi ve P2W ürün değerlendirmesi.

PostgreSQL servisi bulunmayan bu çalışma ortamında migration/API entegrasyon testi yapılmış sayılmaz. 54 otomatik unit/static testin geçmesi, üretim veritabanında sorunsuz çalışma garantisi değildir.

## 150.13 Sonraki sürüm için açık işler

1. Kalıcı galaktik wreckage/salvage fields ve bunlara görev gönderimi.
2. Gezegen savunma yapıları ve otomatik savunma doktrinleri.
3. Filo formasyonları, hedef öncelikleri ve taktik modüller.
4. İttifak savunma çağrısı ve ortak savunma operasyonu.
5. Battle replay veya rapor görselleştirmesi.
6. Savaş gücü ve 3:1 aralığı için simülasyon tabanlı dengeleme.
7. Worker'ı API'den ayırma, lease/advisory lock ile tekil worker garantisi.
8. İki oyuncu ve çoklu oyuncu eşzamanlılık testleri.

---

# 151. Güncel ürün kararlarının öncelik sırası

Çelişen eski taslaklar olduğunda aşağıdaki kararlar esas alınır:

1. ORVANTA bir browser-first, 2D ağırlıklı, OGame benzeri kalıcı strateji MMO'sudur.
2. Görsel tema deep navy, cyan/turquoise ve ölçülü gold'dur. Süper 3D grafik hedefi yoktur.
3. Evren MS 3000'de geçer; günümüz kültürü ve uygarlık mirası geleceğe taşınır.
4. Yeni oyuncu altı başlangıç gezegeninden birini seçer; gezegen tercihi uzmanlık sağlar fakat oyuncuyu tek bir role hapsetmez.
5. Binalar, araştırmalar, gemiler, keşif ve filo yolculukları gerçek zamanlı server timer kullanır.
6. Keşif oyunun ana farklılaştırıcı döngülerinden biridir; keşif zincirleri ve galaktik tarih içerir.
7. NPC'ler sadece Asterion Compact, Helion Exchange ve Veyra Survey Union olmak üzere üç basit, sabit script karakteridir. Harici AI/LLM yoktur.
8. Monetizasyon Pay-to-Win olabilir; ürün etkileri açıkça gösterilir ve server-side denetlenir. v0.6 Combat Protocol tek savaşta en fazla +%5 saldırı verir.
9. Oyuncular arası topluluk, arkadaşlık, mesajlaşma, ittifak, ticaret ve PvP sistemleri oyunun uzun vadeli sosyal omurgasını oluşturur.
10. Üretim yayını öncesi PostgreSQL staging, gerçek iki hesapla E2E, güvenlik, performans ve ekonomi testleri zorunludur.

**GDD v15.0 notu:** Bu sürüm v0.6.0 Combat & PvP uygulama detaylarını ve güncel ürün kararlarının öncelik sırasını ekler. Kodda henüz uygulanmayan sistemler tamamlanmış gibi değerlendirilmemelidir.


---

# 152. v0.7.1 — NPC PvE Fleet Contracts

**Ürün kararı:** Üç NPC aynı kalır: Asterion Compact, Helion Exchange ve Veyra Survey Union. NPC'ler yalnızca görev sağlayıcısı ve mahalle komşusu olarak davranır. Harici AI/LLM, otonom imparatorluk planlayıcısı, kendi kendine bina/filo/araştırma geliştirme davranışı yoktur. Görevler önceden yazılmış katalog verisi ve sunucuda çalışan deterministik kurallarla çözülür.

## 152.1 Görev katalogu

| NPC | Kontrat | Tür | Minimum filo | Düşman |
|---|---|---|---|---|
| Asterion Compact | Convoy Escort | Escort | 1 Scout | Yok |
| Asterion Compact | Pirate Checkpoint | Combat | 2 Fighter | 2 Scout + 1 Fighter |
| Helion Exchange | Lost Cargo Recovery | Recovery | 1 Scout | Yok |
| Helion Exchange | Raider Interception | Combat | 1 Scout + 2 Fighter | 2 Scout + 1 Fighter |
| Veyra Survey Union | Missing Research Vessel | Survey | 1 Scout + 1 Explorer | Yok |
| Veyra Survey Union | Ancient Ruins Survey | Survey | 1 Explorer | Yok |

Tüm görevler `src/npc-contract-catalog.js` içinde sabit katalog kaydıdır. Katalog metni, gerekli gemi sayısı, düşman filosu, mesafe, operasyon süresi, ödül ve sonuç olasılıklarını içerir. Aynı seed ve aynı filo aynı sonucu verir.

## 152.2 Filo gönderimi ve sınırlar

- Her görevde en fazla 100 gemi bulunabilir. Her gemi tipi için ortak filo doğrulayıcısı kullanılır.
- Gönderim sırasında gemi miktarları envanterden rezerve edilir; aynı gemiler başka göreve veya PvP'ye gönderilemez.
- Gidiş-dönüş Isotope yakıtı görev başlatma işlemiyle birlikte tahsil edilir.
- Süre = gidiş uçuşu + katalog operasyon süresi + dönüş uçuşu. Görev, filo geri dönmeye hazır olduğunda çözülür ve hayatta kalan gemiler başlangıç gezegeninin envanterine eklenir.
- İmparatorluk başına en fazla iki aktif NPC kontratı ve her kontrat anahtarı için kayan 24 saatte en fazla üç başlatma.
- NPC görevinde bulunan gemiler PvP güç skoruna dahil edilmeye devam eder.
- Görev başlatma idempotency anahtarı ve payload hash'i ile korunur. Aynı anahtar aynı payload için önceki sonucu döndürür; farklı payload için `409 IDEMPOTENCY_CONFLICT` üretir.

## 152.3 Görev çözümü

Worker, tamamlanma zamanı geçmiş görevleri `FOR UPDATE SKIP LOCKED` ile alır. Çatışma içeren görevler ortak savaş simülatörünü ve sunucuda saklanan seed'i kullanır. Escort, recovery ve survey görevleri ağırlıklı sabit olay tablolarıyla çözülür. Görev sonucu; tam ödül, kısmi ödül veya ödülsüz sonuç, hayatta kalan gemiler, kaybedilen gemiler, ilişki puanı, bildirim, NPC etkinlik kaydı ve audit kaydı içerir.

## 152.4 Ödül kapasitesi ve claim kasası

Görev ödülü ilk olarak görevin çıktığı gezegene depolama kapasitesi kadar uygulanır. Kapasiteyi aşan metal, crystal, isotope veya data `npc_pve_reward_claims` tablosunda görev başına tek kayıt olarak saklanır. Oyuncu `/api/npc/contracts/reward-claims` üzerinden claim listesini görür ve `/api/npc/contracts/reward-claims/:claimId/claim` ile kendi gezegenlerinden birine aktarır. Kısmi aktarım kalan miktarı claim satırında tutar. Gezegenin hiçbir kaynak için kapasitesi yoksa işlem `STORAGE_FULL` döndürür ve claim değişmeden kalır.

## 152.5 NPC PvE API

- `GET /api/npc/contracts` — görev kataloğu, NPC uygunluğu, limitler, süre tahmini ve son görevler.
- `POST /api/npc/contracts/:contractKey/launch` — `{ originPlanetId, ships }`, `Idempotency-Key` zorunlu.
- `GET /api/npc/contracts/missions?limit=30` — oyuncunun görev geçmişi.
- `GET /api/npc/contracts/missions/:missionId` — oyuncunun tek görev ayrıntısı.
- `GET /api/npc/contracts/reward-claims` — kapasite aşımı ödül kasası.
- `POST /api/npc/contracts/reward-claims/:claimId/claim` — `{ planetId }`, kısmi claim destekler.

## 152.6 v0.7.1 balance sample

Minimum filoların her biri seed 1–1.000 ile 1.000 defa test edilmiştir. Escort tam ödül %78/kısmi %22; Lost Cargo tam %68/kısmi %32; Missing Research Vessel tam %62/kısmi %38; Ancient Ruins tam %28/kısmi %72 sonuç vermiştir. İki başlangıç çatışması minimum filo ile örneklemde %100 zafer göstermiş; Asterion görevinde ortalama 0,140, Helion görevinde ortalama 0,547 oyuncu gemisi kaybı oluşmuştur. Bu değerler canlı oyuncu davranışı değil, deterministik prototip örneklemidir. İleride daha yüksek riskli gelişmiş kontratlar açılmalı; başlangıç görevleri cezalandırıcı hâle getirilmemelidir.

## 152.7 Uygulama ve doğrulama kapsamı

- Migration `007_npc_pve_contracts.sql`: görev, rezerv filo, seed, idempotency ve görev durumu.
- Migration `008_npc_pve_reward_claims.sql`: görev ödül taşması için claim kasası.
- Worker: `processDueNpcPveMissions`.
- Browser UI: NPC Fleet Contracts paneli, görev listesi, başlatma ve Unclaimed NPC Rewards paneli.
- Otomatik test: 67 başarılı, 0 başarısız. Kaynak/test JS syntax kontrolü başarılı. HTML: 117 benzersiz ID, 115 benzersiz doğrudan `$()` referansı, eksik referans yok.
- **Henüz doğrulanmayan:** PostgreSQL 15+ üzerinde gerçek migration, authenticated HTTP/DB entegrasyon, worker transaction, paralel görev/claim talepleri, tam browser E2E ve canlı multiplayer. Bu doğrulamalar staging ortamında yapılmadan production-ready sayılmamalıdır.

**İlgili teknik ekler:** `NPC_PVE_CONTRACTS.md`, `TEST_REPORT_v0.7.1.md`, `docs/API.md`, `PATCH_NOTES_v0.7.1.md`.

---

# 153. Güncel öncelik sırası — v0.7.1

1. NPC PvE kontratları ve kapasite aşımı ödül kasası için PostgreSQL migration/worker entegrasyon testleri.
2. Gerçek tarayıcı E2E: kontrat seçimi, filo rezervasyonu, zamanlayıcı, sonuç raporu, kısmi ödül claim.
3. İleri seviye PvE kontratları ve düşman filoları; aynı üç NPC ve aynı no-AI kuralı korunur.
4. Kalıcı enkaz alanları ve salvaging görevleri.
5. Gezegen savunma yapıları ve ittifak ortak savunma.
6. Canlı staging ortamında iki hesaplı PvP, eşzamanlılık ve ekonomi dengelemesi.

**v16.0 notu:** v15 belgesi üzerine v0.7.1 NPC PvE uygulama spesifikasyonu, ödül kasası, denge örneklemi ve doğrulama sınırları eklenmiştir.


---

# 154. v0.8.0 — Persistent Wreckage, Salvage & Planetary Defense

Bu bölüm v0.7.1 üzerine gelen v0.8.0 uygulama kapsamını tanımlar. Bu sürümün hedefi, savaşların yalnızca bir savaş raporuyla bitmemesi; galakside kalıcı ekonomik iz bırakması ve oyuncuların bu izlerle yeni filo görevleri yapabilmesidir. Ayrıca gezegenler yalnızca gemilerle değil, inşa edilebilir statik savunma yapılarıyla da korunur.

## 154.1 Kalıcı enkaz alanları

PvP savaşları ve seçili betiklenmiş NPC PvE çatışmaları tamamlandığında kaybedilen gemi ve statik savunma yapıların metal/kristal üretim maliyetinin yüzde 20'si enkaz değeri olarak hesaplanır. Enkaz, savaşın veya karşılaşmanın gerçekleştiği yıldız sistemi koordinatlarında kalıcı bir `wreckage_fields` kaydı olarak saklanır.

Enkaz alanının temel alanları:

| Alan | İşlev |
|---|---|
| `source_type` | `pvp_battle`, `npc_pve` veya `expedition` |
| `source_id` | Enkazı oluşturan benzersiz savaş/görev kimliği |
| `system_x`, `system_y` | Galaksi koordinatı |
| `metal_remaining` | Henüz rezerve edilmemiş metal |
| `crystal_remaining` | Henüz rezerve edilmemiş kristal |
| `reserved_metal` | Aktif salvage görevlerine ayrılmış metal |
| `reserved_crystal` | Aktif salvage görevlerine ayrılmış kristal |
| `status` | `active`, `depleted` veya `expired` |
| `expires_at` | Varsayılan 30 günlük son tarih |

Aynı savaş veya görev için ikinci bir enkaz alanı yaratılmasını `UNIQUE(source_type, source_id)` engeller. Enkaz herkese açık ortak bir kaynaktır; oyuncuya özel kopya değildir. Aynı malzemenin iki defa toplanmaması için görev başlatılırken kaynak miktarı transaction içinde `remaining` alanından `reserved` alanına taşınır.

Enkaz alanları varsayılan olarak 30 gün sonra sona erer. Ancak aktif salvage görevinin rezervasyonu sürüyorsa alan zaman aşımında silinmez veya sıfırlanmaz. Görev çözülünce alan `depleted` olabilir ya da kalan kaynakla `active` kalmaya devam eder.

## 154.2 Salvage görevleri

Salvage bir filo görevidir. Oyuncu bir başlangıç gezegeni, hedef enkaz alanı ve gemi manifesti seçer. En az bir Explorer gemisi bulunması zorunludur; Explorer kurtarma ekipmanı ve enkaz tarayıcılarını temsil eder.

İlk sürüm sınırları:

| Kural | Limit |
|---|---:|
| Görev başına gemi | En fazla 100 |
| İmparatorluk başına aktif salvage görevi | En fazla 2 |
| Salvage menzili | 40 Manhattan koordinat adımı |
| Gerekli gemi | En az 1 Explorer |
| Operasyon süresi | 180 saniye taban |
| Yakıt | Gidiş-dönüş Isotope |
| Kargo | Seçilen filonun toplam cargo kapasitesi |

Görev başlatma işlemi tek transaction içinde şu işlemleri gerçekleştirir:

1. Oyuncu imparatorluğu, başlangıç gezegeni ve enkaz alanı doğrulanır.
2. Aynı `Idempotency-Key` ile daha önce yapılmış istek varsa payload hash kontrol edilir. Aynı payload eski sonucu döndürür; farklı payload `409 IDEMPOTENCY_CONFLICT` olur.
3. Aktif görev limiti, menzil, Explorer gerekliliği, filo envanteri ve yakıt kontrol edilir.
4. Kargo kapasitesini aşmayacak kadar metal ve kristal seçilir. İlk prototipte metal önce, ardından kristal rezerve edilir.
5. Gemiler başlangıç gezegeninin kullanılabilir envanterinden düşülür; gidiş-dönüş yakıtı tahsil edilir.
6. Enkaz alanında kalan kaynaklar azaltılır ve aynı miktarlar rezerve alanlara eklenir.
7. Görev sonucu ve zaman damgası sunucu tarafından kaydedilir.

Görev tamamlandığında worker, hayatta kalan/korunmuş gemi manifestini oyuncunun başlangıç gezegenine geri koyar, rezerve edilen kaynakları gezegene uygular, enkaz alanındaki rezervasyonu azaltır ve görev raporu oluşturur. Depo kapasitesini aşan kaynaklar `wreckage_salvage_claims` tablosunda görev başına tek kayıt olarak saklanır. Oyuncu ödülün sığan kısmını alabilir; geri kalan tutar claim kaydında kalır. Böylece depolama doluluğu ödülün yok olmasına neden olmaz.

## 154.3 Enkaz oluşturma formülü

Her kaybedilen birim için ilgili gemi veya savunma yapısı maliyeti kullanılır:

\[
W_m = \left\lfloor 0.20 \times \sum_i (M_i \times L_i) \right\rfloor
\]

\[
W_c = \left\lfloor 0.20 \times \sum_i (C_i \times L_i) \right\rfloor
\]

Burada `M_i` metal maliyetini, `C_i` crystal maliyetini, `L_i` kaybedilen adet miktarını belirtir. Enkazın yüzde 20 oranı ilk prototip ayarıdır; savaş/ekonomi simülasyonlarında enflasyon, kurtarma getirisi ve toplam kaynak arzı beraber izlenmelidir.

## 154.4 Salvage kabul kriterleri

- Aynı enkaz kaynağı için iki eşzamanlı görev aynı materyali rezerve edemez.
- Görev başlatma isteği aynı idempotency anahtarıyla tekrarlandığında gemi/yakıt/enkaz ikinci kez harcanmaz.
- Explorer olmayan manifest reddedilir.
- 100 gemi sınırı ve iki aktif görev sınırı sunucu tarafında uygulanır.
- Kargo kapasitesi rezervasyon miktarını aşamaz.
- Görev tamamlanması tek transaction içinde gemileri, kaynakları, rezervasyonu, claim'i ve görev durumunu tutarlı günceller.
- Fazla ödül claim kasasında tutulur ve kısmi aktarımda kalan miktar korunur.
- Enkaz süresi dolsa bile aktif rezervasyon sessizce silinmez.

---

# 155. v0.8.0 — Planetary Defense Structures

Gezegen savunması, hareketli filolardan ayrı ve gezegene bağlı statik yapı envanteridir. Yapılar görev filosuna eklenemez, başka gezegene taşınamaz ve gemi envanterinde sayılmaz.

## 155.1 Savunma kataloğu

| Anahtar | Ad | Hull | Shield | Attack | Metal | Crystal | Isotope | Gezegen üst sınırı |
|---|---|---:|---:|---:|---:|---:|---:|---:|
| `missile_battery` | Missile Battery | 620 | 90 | 115 | 720 | 280 | 50 | 250 |
| `orbital_turret` | Orbital Turret | 1.450 | 360 | 235 | 1.550 | 680 | 160 | 100 |
| `shield_generator` | Planetary Shield Generator | 2.500 | 3.400 | 0 | 2.100 | 1.450 | 520 | 20 |
| `drone_swarm` | Automated Defense Drones | 240 | 70 | 58 | 460 | 230 | 45 | 500 |

Tablodaki maliyet tek birim başlangıç maliyetidir. Birden fazla birim için maliyet adet ve küçük toplu üretim çarpanıyla hesaplanır. Savunma inşaat süresi yapı türüne ve istenen adede göre ölçeklenir.

## 155.2 Üretim kuyruğu

Bir gezegende aynı anda yalnızca bir aktif savunma inşaat işi olabilir. Oyuncu başlatırken kaynak maliyeti düşülür ve job `completes_at` zamanına göre kaydedilir. Yapılar tamamlanma anında `planetary_defense_inventory` envanterine eklenir. Savunma varlığı, tamamlanmadan önce savaşa katılamaz.

## 155.3 Savaşa katılım

Savaş sırasında savunma yapıları aynı deterministik savaş motorunda savunma tarafına eklenir. Shield Generator saldırı üretmez; yalnızca savunma kalkanı sağlar. Kaybedilen savunma yapıları savaş raporunda ayrı kayıp olarak görünür ve metal/kristal değerinin yüzde 20'si kalıcı enkaz hesabına dahil edilir.

Statik savunma adedi ayrı bir üst sınır ve gezegen başı katalog limitiyle korunur. Savunma yapıları, mobil gemi konuşlandırma limitini tüketmez. Bununla birlikte aşırı savunma birikiminin PvP'yi anlamsız hâle getirmemesi için savunma maliyeti, yapı sınırları ve saldırı/koruma kuralları birlikte simüle edilmelidir.

## 155.4 Savunma kabul kriterleri

- Yalnızca katalogda yer alan dört yapı anahtarı kabul edilir.
- Adetler pozitif tam sayı olmalı ve tür başına maksimumu geçmemelidir.
- Bir gezegende ikinci aktif savunma işi başlatılamaz.
- Kaynaklar transaction içinde tahsil edilir; job başarısızsa rollback uygulanır.
- Worker job'u bir kez tamamlar ve envantere aynı yapıları iki defa eklemez.
- Savunma birimleri hareketli gemi API'leriyle gönderilemez.
- Savaş raporu yapı kayıplarını ve hayatta kalanları ayrı gösterir.

---

# 156. v0.8.0 — Alliance Defense Support Fleets

İttifak üyeleri, kendi gemilerini başka bir üyenin gezegeninde geçici olarak konuşlandırabilir. Bu sistem ortak savunma sağlar; gemilerin ekonomik ve mülkiyet sahibi yine gönderen oyuncudur.

## 156.1 İlk sürüm sınırları

| Kural | Limit |
|---|---:|
| Gönderen başına aktif destek konuşlandırması | 3 |
| Konuşlandırma başına gemi | 100 |
| Maksimum uzaklık | 40 koordinat adımı |
| Destek durumu | outbound, active, returning, returned, depleted |
| Yakıt | Gidiş-dönüş Isotope |

Gönderen ve hedef aynı ittifakta olmalı; hedef başka bir oyuncuya ait olmalı. İki tarafın gezegenleri ve üyelikleri sunucuda doğrulanır. Aynı çıkış ve hedef gezegen çifti için birden fazla etkin konuşlandırma açılamaz.

## 156.2 Mülkiyet ve savaş

Destek filosunun `ships_remaining` manifesti konuşlandırma kaydında tutulur; gemiler gönderenin gezegen envanterinden görev başında düşülür. Filo hedefe ulaşınca `active` olur ve hedef gezegenin savunma filosuna eklenir. Aynı savaşta yerel savunma filosu ve bir veya daha fazla destek filosu birleştirilir. Savaş motoru her gemi türü için tur başı sonucu hesapladıktan sonra hayatta kalan gemileri katkı manifestlerine deterministik biçimde dağıtır.

- Hayatta kalan destek gemileri aynı konuşlandırma kaydında kalır.
- Kaybedilen destek gemileri gönderenin envanterinden kesin olarak düşmüş olur.
- Destek filosunun kayıp bildirimi gönderen oyuncuya gönderilir.
- Destek filosu, konuşlandırılmış olduğu sırada hedefin savunmasına ve güç puanına dahil edilir.
- Aynı filo hem gönderenin kullanılabilir gemi envanterinde hem hedefin savunmasında sayılmaz.

## 156.3 İttifak üyeliği değişimi

Gönderen veya hedef oyuncu ittifaktan ayrılırsa, aktif destek filosu worker tarafından `returning` durumuna geçirilir. Yolda olan bir konuşlandırmanın varış anında iki üyenin hâlâ aynı ittifakta olduğu tekrar kontrol edilir. İlişki geçerli değilse filo hedefte konuşlanmaz ve geri döner. Böylece sahipsiz veya eski ittifak adına savaşan destek filosu kalmaz.

PvP güç puanı hesaplarında konuşlandırılmış filo, hedef oyuncunun güç puanına yalnızca hem gönderen hem hedef ilgili ittifakın güncel üyesiyse dahil edilir. Gönderenin outbound/returning destek filosu ise kendi imparatorluğunun gücünde sayılmaya devam eder. Üç ayrı güç puanı sorgusu (hedef listesi, saldırı başlatma skoru ve ortak server-side score helper) bu üyelik kontrolünü uygular.

## 156.4 Destek API'si

- `GET /api/alliances/defense-eligible-planets` — diğer ittifak üyelerinin gezegen listesi.
- `GET /api/alliances/defense-deployments` — gönderen veya hedef olunan konuşlandırmalar.
- `POST /api/alliances/defense-deployments` — `Idempotency-Key` zorunlu; `{ originPlanetId, hostPlanetId, ships }`.
- `POST /api/alliances/defense-deployments/:deploymentId/recall` — gönderen oyuncu, varış sonrası konuşlandırmayı geri çağırabilir.

## 156.5 Destek filosu kabul kriterleri

- İttifak dışındaki oyuncunun gezegenine destek gönderilemez.
- Gemi ve yakıt aynı transaction içinde rezerve edilir.
- Idempotency anahtarı tekrarlandığında aynı konuşlandırma kaydı döner; farklı payload çakışma üretir.
- Aynı başlangıç/hedef çiftinde çift konuşlandırma engellenir.
- Destek varışta aynı ittifak üyeliği yeniden kontrol edilir.
- Savaşta gemiler tek bir birleşik savunma olarak çözülse de kayıp/hayatta kalan miktarları katkı sahiplerine deterministik ve kayıpsız dağıtılır.
- İttifak üyeliği bitince destek filosu geri çağrılır.
- Destek filosu hedef ve gönderen güç puanında aynı anda iki kez sayılmaz.

---

# 157. v0.8.0 — API, Worker & Data Model

## 157.1 Migration

`009_wreckage_defense.sql` şu tabloları oluşturur:

- `planetary_defense_inventory`
- `planetary_defense_jobs`
- `wreckage_fields`
- `wreckage_salvage_missions`
- `wreckage_salvage_claims`
- `alliance_defense_deployments`

İndeksler aktif job ve görevlerin worker tarafından `FOR UPDATE SKIP LOCKED` ile alınmasını, alanların koordinat ve son kullanma tarihine göre listelenmesini ve idempotency anahtarlarının kullanıcı kapsamlı benzersiz olmasını destekler.

## 157.2 API yolları

### Planetary Defense

- `GET /api/defense/catalog`
- `GET /api/defense/planet?planetId=<uuid>`
- `POST /api/defense/build` — `{ planetId, defenseKey, quantity }`

### Wreckage & Salvage

- `GET /api/wreckage?radius=20`
- `GET /api/wreckage/missions?limit=30`
- `POST /api/wreckage/salvage` — `Idempotency-Key` zorunlu; `{ wreckageId, originPlanetId, ships }`
- `GET /api/wreckage/claims`
- `POST /api/wreckage/claims/:claimId/claim` — `{ planetId }`

### Alliance Defense

- `GET /api/alliances/defense-eligible-planets`
- `GET /api/alliances/defense-deployments`
- `POST /api/alliances/defense-deployments` — `Idempotency-Key` zorunlu; `{ originPlanetId, hostPlanetId, ships }`
- `POST /api/alliances/defense-deployments/:deploymentId/recall`

## 157.3 Worker döngüsü

v0.8 worker sırasıyla savunma inşaatlarını, salvage görevlerini, enkaz süresi dolan alanları ve ittifak destek varış/geri dönüşlerini işler. Worker mevcut prototipte API sürecinde beş saniyelik periyotla çalışır. Tek instance kuralı geçerlidir. Yatay ölçeklendirme öncesinde worker ayrı prosese alınmalı ve DB advisory lock/lease eklenmelidir.

## 157.4 Operasyon ve hata kurtarma

- Bütün görev başlatma endpoint'leri idempotency anahtarı ve payload hash'i kullanır.
- Kaynak/ship/enkaz rezervasyonları transaction içinde yapılır.
- Worker görevleri `status='active'` koşulu ve satır kilidi ile çözer.
- Ödül taşması claim tablolarına yazılır; kaynak sessizce atılmaz.
- Worker retry testleri gerçek PostgreSQL staging ortamında yapılmalıdır.

---

# 158. v0.8.0 — Doğrulama, Denge ve Yayın Kapıları

## 158.1 Otomatik kontroller

v0.8.0 paketinde Node test suite **84 başarılı, 0 başarısız** test raporlamıştır. Testler ekonomi, PvP, scripted NPC/PvE, community, statik savunma, enkaz hesabı, salvage kapasite rezervasyonu, ittifak destek konuşlandırması ve API dokümantasyonu için unit/static kontroller içerir.

Ek kontroller:

- `node --check` tüm `src/*.js` ve `tests/*.js` dosyalarında başarılıdır.
- `public/index.html` içinde 137 benzersiz DOM ID bulunur.
- 174 literal `$()` kullanımı 135 benzersiz ID'ye çözülür; eksik hedef yoktur.
- API dokümantasyon kontrolü `alliance defense deployments` tanımını da doğrular.

## 158.2 Bu ortamda henüz yapılmayan doğrulamalar

Aşağıdaki işler test edilmiş veya production-ready gibi sunulmamalıdır:

1. PostgreSQL 15+ üzerinde migration 001–009'un temiz veritabanına uygulanması.
2. v0.7.1 veritabanı yedeği üzerinden migration upgrade testi.
3. İki oyuncunun aynı enkazı eşzamanlı rezerve etmeye çalışması.
4. Aynı gezegene iki eşzamanlı saldırı ve birden fazla ittifak destek filosunun savaşa katılması.
5. İttifaktan ayrılma ile saldırı/worker yarış durumu.
6. Worker restart, duplicate job ve transaction rollback.
7. İki ayrı gerçek hesapla tarayıcı uçtan uca test.
8. Maksimum filo/savunma boyutunda yük testi.

Bu çalışma ortamında psql, PostgreSQL sunucusu ve Docker yürütülebilir dosyası bulunmadığından migration ve canlı HTTP/DB testleri çalıştırılmamıştır. Bu kontroller staging yayını için zorunludur.

## 158.3 v0.8 sonrası ürün öncelikleri

1. Canlı PostgreSQL staging ve migration upgrade doğrulaması.
2. İki oyunculu E2E: saldırı → savunma → savaş raporu → enkaz alanı → salvage görevi → claim.
3. Birden fazla ittifak destek filosunun aynı gezegeni savunması için eşzamanlılık ve performans testi.
4. Enkaz/ödül oranının 90–180 günlük ekonomi simülasyonunda ölçülmesi.
5. Gezegen savunmalarının PvP saldırılarını anlamsızlaştırmadığının güç/hasar simülasyonuyla doğrulanması.
6. Gerçek ödeme entegrasyonu öncesinde ORBITS ledger, provider webhook ve iade akışının ayrı güvenlik denetimi.
**v17.0 notu:** v16.0 üzerine kalıcı enkaz, salvage, dört gezegen savunma yapısı, ittifak destek filosu, API/worker veri modeli ve v0.8 doğrulama kapıları eklenmiştir. Üç sabit NPC ve harici AI kullanmama kararı korunur.

---

# 120. v0.9.0 — Sector Control, Alliance Megastructures & Seasons

> This chapter extends the previous master design. It does not replace the established browser-based, 2D-first, dark-galaxy direction or the decision to use exactly three lightweight scripted NPC neighbors without external AI/LLM integration.

## 120.1 Product purpose

The v0.9 milestone gives alliances a reason to compete beyond individual planets: members can patrol and survey shared strategic sectors, establish influence, capture territory, and pool resources into long-term megastructures. A 90-day season creates a recurring competitive layer while the galaxy itself remains persistent.

## 120.2 Strategic map

Haven Reach is divided into nine 9×9 sectors over the 27×27 starter grid. Sector identifiers are stable API keys:

- `haven-nw`, `haven-n`, `haven-ne`
- `haven-w`, `haven-core`, `haven-e`
- `haven-sw`, `haven-s`, `haven-se`

The coordinate bounds and center points are seeded by migration `010_sector_control_megastructures_seasons.sql`. The interface should show controller, influence leaders, system/colony counts and available alliance projects. It remains an SVG/Canvas/HTML map, not a 3D scene.

## 120.3 Strategic operations

Players launch one of two operation types from an owned planet:

**Patrol** — presence and security operation. It must include at least one Interceptor, Fighter or Frigate.

**Survey** — mapping and scientific presence operation. It must include at least one Scout or Explorer.

The server validates the fleet, owned origin planet, sector key, coordinate range and isotope. It reserves ships and charges round-trip fuel at launch. The player's empire can maintain at most two active sector operations.

The operation duration is:

`duration = 2 × flightSeconds + operationSeconds`

where `operationSeconds` is 300 for Patrol and 420 for Survey. Travel speed uses the slowest selected ship. An operational Galactic Gate belonging to the player's current alliance in the target sector reduces sector-operation travel time by 20%. Maximum sector-operation range is 40 Manhattan coordinate steps to the sector center.

### Influence formulas

Patrol:

`min(240, 45 + floor(totalAttack / 12) + shipCount × 2)`

Survey:

`min(180, 55 + explorers × 24 + scouts × 8 + floor(shipCount / 2))`

The formulas are server-owned. The client may display an estimate but cannot submit its own influence award.

### Alliance membership rule

The alliance captured at launch is recorded on the operation. At completion, the worker checks whether the player still belongs to that exact alliance. If yes, influence is credited to that alliance. If the player has left or joined a different alliance, no alliance influence is granted. The operation still completes, ships return, and personal season score is awarded. This prevents delayed operations from becoming a way to boost a former alliance after leaving it.

## 120.4 Sector capture

A sector can be controlled only by an alliance. The leading alliance must have at least 1,000 influence and at least a 20% lead over the runner-up. After a capture, a 12-hour control lock prevents immediate flips. The current controller is not repeatedly recaptured while it remains the leader.

Sector influence and territory ownership persist between seasons. Seasons reset competitive score tables, not the underlying galaxy map.

## 120.5 Alliance megastructures

An alliance founder or officer can open a megastructure project only in a sector currently controlled by that alliance. A sector can host one project of each project type. All members of the project alliance can contribute from an owned planet. Contributions are atomic, idempotent and capped at the remaining cost. When all resource targets are funded, the project enters its server-side construction timer.

| Project | Metal | Crystal | Isotope | Data | Construction | Permanent sector effect while operational |
|---|---:|---:|---:|---:|---:|---|
| Galactic Gate | 250,000 | 180,000 | 90,000 | 4,000 | 48 h | Allied sector operations travel 20% faster |
| Orbital Shipyard | 180,000 | 100,000 | 60,000 | 2,500 | 24 h | Allied ship construction time is reduced by 10% for planets in the sector |
| Research Array | 120,000 | 180,000 | 35,000 | 6,000 | 36 h | Allied research time is reduced by 10% for planets in the sector |

Current prototype funding policy: contributions are not refundable after submission. The UI must disclose this before the player confirms. The server must never trust client-side project funding or completion claims.

## 120.6 Seasonal competition

Season length: 90 days. Season 1 is seeded as `Genesis · First Sectors`; subsequent seasons use a server worker to close the active season and create the next.

The scoreboards are separate:

- Personal season ranking.
- Alliance season ranking.

Sector operation influence contributes to the player's score and, if the membership rule passes, the alliance score. Megastructure contributions award one score point for every accumulated 1,000 resource units contributed by a player during the season. The cumulative threshold is calculated before and after each contribution so splitting a contribution into tiny requests does not generate extra points.

At season rotation, old score rows remain attached to the completed season for historical display. The next season starts with empty score tables. Sector influence, control and completed megastructures persist.

## 120.7 Galactic Chronicle events

The Chronicle stores:

- Sector captured.
- Megastructure project announced.
- Megastructure construction started.
- Megastructure became operational.
- Season completed.
- Season started.

Events should be readable from a compact timeline. The UI should use authored narrative text and server-sourced metadata. No generative AI is required.

## 120.8 Database model

Migration 010 adds:

- `sector_definitions`
- `sector_influence`
- `sector_control`
- `sector_operations`
- `sector_operation_events`
- `mega_projects`
- `mega_project_contributions`
- `game_seasons`
- `season_player_scores`
- `season_alliance_scores`
- `galactic_chronicle_events`

Important constraints include stable sector keys, FK ownership, non-negative influence/resources, unique operation and contribution idempotency keys, one project per sector/type, one active season, and due-work indexes for the worker.

## 120.9 API surface

- `GET /api/sectors`
- `GET /api/sectors/:sectorKey`
- `GET /api/sectors/operations?limit=30`
- `POST /api/sectors/operations` (Idempotency-Key required)
- `GET /api/megastructures?sectorKey=...`
- `POST /api/megastructures`
- `POST /api/megastructures/:projectId/contributions` (Idempotency-Key required)
- `GET /api/seasons/current`
- `GET /api/seasons/leaderboard?category=players|alliances&limit=50`

See `docs/API.md` and `README.md` in the v0.9 code package for request payloads and responses.

## 120.10 Browser interface

A `Sector Control` navigation page contains:

- Nine sector cards with controller and influence indicators.
- Selected sector detail with its systems.
- Patrol/Survey launch form.
- Active and completed sector operations.
- Megastructure project list and contribution form for alliance members.
- Player/alliance seasonal leaderboard selector.

Design stays 2D-first: dark navy panels, cyan/turquoise focus, restrained gold for rare or strategic status. The UI must explain why a project or operation action is unavailable instead of silently disabling the control.

## 120.11 Security and fairness

- All influence, control, score, resource and build-time calculations are server-authoritative.
- Idempotency keys bind a request to a stable payload hash.
- Empire row locking serializes the active operation cap for the same empire.
- Project row locks serialize contributions and prevent funding over the remaining requirement.
- Worker resolution uses row locks and `SKIP LOCKED` to avoid duplicate processing.
- A player's alliance is revalidated when an operation resolves.
- Rate limits apply to operation launch and project creation/contribution endpoints.
- Season rotation uses a PostgreSQL advisory transaction lock.
- Do not show P2W products as a hidden or automatic advantage in the sector system; monetized boosts must remain explicit and follow the game’s existing P2W disclosure and caps.

## 120.12 Acceptance criteria

1. A player can list all nine sectors and open a sector detail.
2. A player can launch a valid Patrol or Survey with an idempotency key.
3. Insufficient ships, isotope, range or active-operation capacity returns a deterministic error without consuming resources.
4. A repeated identical idempotency request returns the original operation; a changed payload using the same key returns a conflict.
5. The worker returns reserved ships once and writes one event.
6. A player who leaves the launch alliance before completion cannot grant influence to that old alliance.
7. Sector control changes only when threshold, lead and lock rules pass.
8. Only the controlling alliance’s founder/officer can open a project.
9. Only project alliance members can contribute, and no resource key can exceed its remaining target.
10. Fully funded project construction is timed and completes once.
11. Operational project effects apply only to eligible allied planets/sector operations.
12. Season rotation creates a new active season once, preserves completed season scores and leaves persistent sector control intact.
13. Browser UI lists and launches operations, creates/contributes to projects, and displays season ranking.

## 120.13 Release status and known limitations

v0.9 is a development milestone with automated unit and static integration coverage. It is not production-ready until migration 010 has been executed on PostgreSQL 15+, HTTP transactions and concurrent account operations have been tested, the worker has been validated under retries/restarts, and browser end-to-end flows have passed against staging data. The worker currently runs in the API process and must be separated/leased before multi-instance horizontal scaling.

---

# 121. Version history — v0.9.0

- Added nine Haven Reach strategic sectors.
- Added Patrol and Survey sector operations.
- Added alliance influence and sector capture rules.
- Added Galactic Gate, Orbital Shipyard and Research Array alliance projects.
- Added 90-day player and alliance seasonal rankings.
- Added Galactic Chronicle milestone records.
- Added Sector Control browser navigation and operation/project controls.
- Preserved three scripted starter NPCs and no-external-AI policy.

---

# 121. ORVANTA v1.0.0-rc.1 — Kapalı Alfa Öncesi Operasyon ve Release Hardening

Bu bölüm, v18'e kadar tanımlanmış oyun tasarımını değiştirmez. Oyun hâlâ OGame benzeri, tarayıcı tabanlı, 2D ağırlıklı ve koyu lacivert/turkuaz galaksi temasına sahip kalıcı bir uzay strateji MMO'sudur. NPC politikası da değişmez: yalnızca Asterion Compact, Helion Exchange ve Veyra Survey Union adlı üç sabit, önceden yazılmış NPC bulunur. Harici AI, LLM veya otonom NPC planlayıcısı yoktur.

v1.0.0-rc.1'in amacı yeni oyun mekaniği eklemek değil; mevcut ekonomi, PvE, PvP, sosyal, ticaret, enkaz, ittifak, sektör ve mega yapı sistemlerini staging ortamında doğrulanabilir şekilde çalıştırmaya hazırlamaktır.

## 121.1 Release adayı ile canlı sürüm arasındaki fark

v1.0.0-rc.1 bir üretim sürümü değildir. Bu sürüm, kapalı alfa öncesi staging doğrulama paketidir. Otomatik birim ve statik entegrasyon kontrollerinin geçmesi; PostgreSQL migration'larının, gerçek HTTP/DB işlemlerinin, eşzamanlı oyuncu etkileşimlerinin, tarayıcı E2E testlerinin veya yük testlerinin başarılı olduğu anlamına gelmez.

Yayın kararı kanıta dayanır. Her release kapısının sorumlusu, test ortamı, sonuç kaydı ve geri dönüş planı bulunmalıdır.

## 121.2 API ve Worker ayrımı

Önceki sürümde worker API sürecinin içinde başlatılabiliyordu. v1.0 RC'de API ve worker ayrı süreçler olarak çalışır:

- API: HTTP istekleri, oturumlar, doğrulama, yetkilendirme ve oyun komutları.
- Worker: bina, araştırma, gemi üretimi, keşif, PvP, NPC PvE, enkaz, ticaret süresi, sezon ve mega yapı zamanlayıcılarının çözülmesi.
- PostgreSQL: oyuncu kaynaklarının, gemilerin, görevlerin, cüzdanın, ittifakların ve galaktik durumun tek doğruluk kaynağı.

Yerel kolaylık için `RUN_WORKER_IN_API=true` seçeneği bulunabilir; production konfigürasyonu bu seçeneği reddeder. Production'da `npm start` API'yi, `npm run worker` ayrı worker sürecini çalıştırır.

## 121.3 Worker döngüsü ve çakışma önleme

Worker her beş saniyede bir oyun zamanlayıcılarını işler. Birden fazla yanlışlıkla başlatılmış worker'ın aynı global çözümleme döngüsünü aynı anda çalıştırmasını önlemek için her döngünün başında PostgreSQL transaction-scoped advisory lock alınır.

- Kilit alınamazsa o worker döngüyü atlar.
- Kilit transaction bitince otomatik serbest kalır.
- Worker başarılı döngü sonunda `service_heartbeats` tablosunu günceller.
- Worker hatasında son başarılı heartbeat korunur ve hata metni sınırlı uzunlukta kaydedilir.
- Worker kapatılırken mevcut döngünün tamamlanması beklenir.

Bu çözüm ilk staging ve kapalı alfa için tek global worker döngüsünü güvenceye alır. Yük büyüdüğünde iş ailelerini bağımsız kuyruklara ayırmak, her kuyruk için ayrı lease/advisory lock kullanmak ve `FOR UPDATE SKIP LOCKED` tabanlı yatay worker işleme tasarlamak gerekir. Bu sürüm henüz çoklu worker throughput ölçeklendirmesi iddiasında bulunmaz.

## 121.4 Migration güvenliği

Migration runner, migration listesini sıralı okur ve PostgreSQL session advisory lock alır. Aynı veritabanına iki migration komutunun eşzamanlı uygulanması engellenir.

v1.0 RC'nin son migration'ı `011_runtime_readiness.sql`:

- `service_heartbeats` tablosunu oluşturur.
- Worker adı, instance kimliği, başlangıç ve bitiş zamanları, başarılı döngü sayısı ve son hata bilgisini saklar.
- Audit ve wallet ledger sorguları için operasyonel indeksler ekler.

Migration'lar ileri yönlüdür. Uygulanmış migration kayıtları elle silinmemeli; üretim veritabanında otomatik downgrade çalıştırılmamalıdır. Geri dönüş, uygulama sürümü uyumluysa önceki imajı kullanmak; şema uyumsuzsa doğrulanmış yedekten ayrı bir veritabanına restore ve kontrollü cutover yapmaktır.

## 121.5 Liveness ve readiness

İki sağlık kontrolü ayrılmıştır:

- `GET /api/health/live`: Node API sürecinin yanıt verebildiğini bildirir. Veritabanı veya worker hazır olmasa da liveness başarılı olabilir.
- `GET /api/health/ready`: Veritabanı bağlantısını, `011_runtime_readiness` migration'ının varlığını ve son 30 saniye içinde başarılı worker heartbeat'ini kontrol eder.

Ready kontrolü son migration numarasının tam olarak 011 olmasına bağlı değildir. Gerekli migration'ın `schema_migrations` tablosunda bulunup bulunmadığına bakar; bu sayede gelecekte 012 ve sonraki migration'lar uygulandığında readiness kontrolü bozulmaz.

Hazır değilse endpoint HTTP 503 döndürür. Load balancer veya orchestrator bu instance'a oyuncu trafiği göndermemelidir.

## 121.6 Production konfigürasyon kapısı

Production ortamı başlarken aşağıdaki kurallar doğrulanır:

- `NODE_ENV=production`.
- `DATABASE_URL` mevcut ve PostgreSQL URL'si.
- `APP_ORIGIN` geçerli HTTPS origin; path, query, hash veya user credentials içermez.
- `COOKIE_SECURE=true`.
- `RUN_WORKER_IN_API=false`.
- `PAYMENT_MODE=disabled`.
- Simüle edilmiş Orbits yüklemesi kapalı.

Gerçek ödeme sağlayıcısı henüz bağlanmamıştır. İmzalı webhook doğrulaması, provider reconciliation, iade/chargeback süreçleri ve finansal raporlama tamamlanmadan production ödeme açılmaz. Pay-to-Win ürün kataloğu tasarımda bulunsa da gerçek tahsilat/Orbits yüklemesi olmadan canlı gelir akışı olduğu iddia edilmez.

## 121.7 Tarayıcı güvenliği

- Değişiklik yapan production HTTP istekleri `Origin` başlığı taşımak zorundadır ve başlık `APP_ORIGIN` ile tam eşleşmelidir.
- Session cookie HttpOnly, SameSite=Lax ve production'da Secure olarak ayarlanır.
- Inline uygulama JavaScript'i her HTTP cevabında oluşturulan CSP nonce ile çalışır.
- `unsafe-eval` CSP'de bulunmaz.
- Mevcut 2D arayüz çok sayıda inline style attribute kullandığından `style-src 'unsafe-inline'` geçici olarak kalır. Uzun vadede bu stiller CSS class'larına taşınmalıdır.
- JSON body boyutu sınırı korunur.
- Cookie percent-encoding bozuksa istek işleme çökmemeli; cookie geçersiz kabul edilmelidir.
- Scrypt hash parametreleri pahalı işlemden önce sınırlandırılır; veritabanına hatalı parametre yazılmış bir hash sınırsız işlem talep edemez.

## 121.8 Rate limit ve ölçek notu

Mevcut rate limiter süreç belleğinde tutulur ve süresi geçmiş kayıtlar periyodik temizlenir. Bu, tek süreçli test ve küçük staging için başlangıç korumasıdır; çoklu API replika veya geniş halka açık yayın için yeterli değildir.

Public launch öncesinde reverse proxy veya Redis gibi paylaşılan bir rate limit katmanı eklenmelidir. `X-Forwarded-For` yalnızca bilinen ve güvenilen reverse proxy tarafından üretildiğinde dikkate alınmalıdır. Login, register, mesaj gönderme, ticaret teklifi, filo başlatma ve mağaza işlemleri farklı limitlere sahip olmalıdır.

## 121.9 Container düzeni

Dockerfile Node 22 Alpine tabanlıdır ve uygulamayı root olmayan `node` kullanıcısıyla çalıştırır. Docker Compose üç hizmet tanımlar:

- `postgres`: yerel geliştirme veritabanı; port yalnızca loopback adresine bağlanır.
- `api`: tarayıcı ve API servisi.
- `worker`: oyun zamanlayıcıları.

Compose API readiness healthcheck'i `/api/health/ready` endpoint'ini kullanır. Migration önce ayrı bir komutla uygulanır; migration tamamlanmadan API ve worker trafiğe açılmamalıdır.

## 121.10 Yedekleme ve geri yükleme

Önerilen ilk staging standardı:

1. Her release öncesi PostgreSQL custom-format backup alınır.
2. Backup yaşı, süresi, boyutu ve checksum kaydedilir.
3. Backup, aktif veritabanının üzerine değil izole restore veritabanına yüklenir.
4. Restore sonrası kullanıcı, gezegen, kaynak, gemi, cüzdan ledger, görev, ittifak ve sektör tablolarından örnek tutarlılık sorguları çalıştırılır.
5. Restore sonucu doğrulanmadan yeni release public trafik almaz.

Recovery Point Objective (RPO) ve Recovery Time Objective (RTO) hedefleri trafik ve gelir beklentisi belirlendikten sonra yazılı olarak sabitlenmelidir.

## 121.11 Minimum gözlemlenebilirlik

Aşağıdaki metrik ve alarmlar kapalı alfa öncesinde kurulmalıdır:

- Worker heartbeat 30 saniyeden eski.
- API 5xx oranı beş dakika boyunca %1'den yüksek.
- DB pool bekleme ve bağlantı tükenmesi.
- En eski süresi geçmiş görevin 60 saniyeyi aşması.
- Worker döngüsünün 30 saniyeyi aşması.
- DB disk kullanımı %80'i geçmesi.
- Wallet ledger ile cüzdan bakiyesinin uyuşmaması.
- Backup'ın belirlenen RPO'dan eski olması.
- Login/register ve mesajlaşma rate limit ihlallerinin olağandışı artması.

Loglarda parola, session token, ödeme token'ı veya tam özel mesaj gövdesi bulunmamalıdır. Her oyun komutu için correlation/request ID ve idempotency anahtarı (gerekli rotalarda) takip edilebilir olmalıdır.

## 121.12 Yük ve dayanıklılık test planı

Önerilen staging profilleri; performans garantisi değil test hedefidir:

| Profil | Eşzamanlı oyuncu | Süre | Amaç |
|---|---:|---:|---|
| Smoke | 10 | 10 dk | Temel akış doğrulama |
| Alpha | 50 | 30 dk | Sorgu ve lock darboğazları |
| Beta | 200 | 60 dk | Worker backlog ve DB pool |
| Soak | 100 | 6 saat | Bellek, kuyruk ve zamanlayıcı kararlılığı |
| Burst | 500 | 5 dk | Kontrollü overload |

Yük altında şu değişmezler doğrulanır:

- Kaynak bakiyesi hiçbir zaman sıfırın altına düşmez.
- Aynı gemi aynı anda hem kullanılabilir hem görevde rezerve görünmez.
- Aynı idempotency key aynı ekonomik işlemi ikinci kez üretmez.
- Aynı görev yalnızca bir defa çözülür.
- Cüzdan bakiyesi ledger delta toplamıyla eşleşir.
- Escrow varlıkları tek seferde transfer edilir veya iade edilebilir hâle gelir.
- İttifak avantajı yalnızca kuralları karşılayan üyeye uygulanır.
- Yük azaldığında süresi geçmiş görevler tamamlanır.

## 121.13 v1.0 RC test sonucu

Bu authoring ortamında:

- 118 otomatik test başarılı, 0 başarısız.
- Tüm `src/*.js` ve `tests/*.js` dosyaları `node --check` kontrolünden geçti.
- Tarayıcı içi JavaScript ayrı çıkarılarak syntax kontrolünden geçti.
- 155 benzersiz HTML ID ve 190 literal DOM lookup kontrol edildi; eksik hedef bulunmadı.
- Docker Compose YAML parse edildi; postgres, api, worker servisleri ve API readiness healthcheck'i doğrulandı.

Bu ortamda Docker, PostgreSQL ve psql bulunmadığından container build, migration execution, authenticated HTTP/DB integration, iki hesaplı concurrency, browser E2E ve load/soak testleri çalıştırılmadı. npm registry çözümleme zaman aşımına uğradığı için package-lock dosyası da oluşturulamadı. CI'da lockfile üretilip commit edilmelidir.

## 121.14 Yayın kararı

**Durum: STAGING-ONLY RELEASE CANDIDATE.**

Aşağıdakiler kanıtlanmadan public production launch yapılmaz:

1. Dependency lockfile commit edilir ve immutable image build edilir.
2. PostgreSQL 15+ üzerinde 001–011 migration'ları uygulanır.
3. API login, registration ve tüm temel oyun komutları gerçek DB ile test edilir.
4. İki hesapla ticaret, ittifak, PvP, destek filosu, enkaz ve mega proje concurrency testleri yapılır.
5. Worker restart ve advisory-lock davranışı doğrulanır.
6. Browser E2E, yük, soak ve backup restore testleri geçer.
7. Shared edge rate limiting, merkezi log/metric/alerting kurulur.
8. Moderasyon, oyuncu desteği, gizlilik/retention ve hukuki inceleme tamamlanır.
9. Gerçek ödeme açılacaksa provider, imzalı webhook, reconciliation ve refund testleri ayrıca tamamlanır.

Bu kapılar geçilmeden sürüm, yalnızca davetli staging ve dahili kapalı alfa denemelerinde kullanılmalıdır.


---

# 123. v1.0 Release Candidate ve Kapalı Alfa Yönetişimi

Bu bölüm, önceki oyun sistemi kararlarının staging, kapalı alfa ve public launch süreçlerine nasıl taşınacağını tanımlar. Bu bölümdeki süreç dokümanları ve test planları, testlerin gerçekten tamamlandığına dair kanıt değildir. Her geçiş kapısının çıktısı build ID, test raporu, log referansı veya onay kaydıyla kanıtlanmalıdır.

## 123.1 Release candidate kapsamı

`1.0.0-rc.1` sürümü; hesap ve oturum, gezegen/ekonomi, bina ve araştırma kuyrukları, gemi üretimi, NPC PvE, oyuncu topluluğu, ticaret escrow, PvP, enkaz/salvage, gezegen savunması, ittifak destek filoları, sektör kontrolü, mega yapılar ve sezon sistemi kapsamını bir araya getirir.

Uygulama tarayıcı tabanlı ve 2D-first kalır. Görsel yön deep navy uzay arka planı, cyan/turquoise vurgular ve sınırlı gold kullanımıdır. 3D oyun motoru bu ürünün teknik gereksinimi değildir.

NPC kapsamı üç sabit, betiklenmiş karakterdir: Asterion Compact, Helion Exchange ve Veyra Survey Union. NPC konuşmaları ve görevleri önceden tanımlanmış içerik ve deterministik kurallarla çalışır. Harici AI/LLM bağlantısı yoktur. NPC'ler gerçek oyuncu gibi gösterilmez; oyuncu yoğunluğu sahte hesaplarla taklit edilmez.

## 123.2 Kapalı alfa kohortları

- İlk dalga: 20–30 davetli testçi.
- İkinci dalga: ilk dalgadaki P0/P1 bloklayıcılar kapandıktan sonra 40–60 testçi.
- Test ortamı: üretimden ayrı staging galaksisi ve staging veritabanı.
- Ödeme: gerçek tahsilat kapalı. Simüle Orbits yalnızca `TEST` etiketiyle staging'de kullanılabilir.
- PvP: ilk dalgada opt-in; yeni oyuncu koruması, güç bandı ve saldırı limitleri arayüzde açıklanır.
- Test ilerlemesi sıfırlanabilir; bu durum kayıt öncesinde oyuncuya açıklanır.

Kohortlar OGame benzeri strateji deneyimi olan, yeni strateji oyuncusu, PvE/keşif, ekonomi optimizasyonu, ittifak ve mobil tarayıcı kullanım profillerini kapsamalıdır. Testçilerden sürekli çevrimiçi kalmaları, gerçek para harcamaları veya bildirimleri açmaları istenmez.

## 123.3 Alfa senaryo matrisi

Kapalı alfa için en az 46 senaryolu test matrisi `ALPHA_TEST_CASES.md` içinde tanımlanır. Senaryolar şu alanları kapsar:

1. Kayıt, oturum ve hesap güvenliği.
2. Gezegen seçimi, üretim, enerji, depolama ve inşaat.
3. Araştırma, gemi üretimi ve filo rezervasyonu.
4. Üç NPC'den görev alma, görev çözümleme ve ödül talebi.
5. Keşif, enkaz ve salvage.
6. Arkadaşlık, mesaj, engelleme ve oyuncu raporlama.
7. İttifak daveti, rol yetkisi, ayrılma ve destek filosu.
8. Oyuncular arası ticaret, escrow ve iade.
9. PvP, yeni oyuncu koruması, saldırı limiti ve savaş sonucu.
10. Sektör operasyonu, mega yapı katkısı ve sezon.
11. Mağaza demo işlemleri ve production ödeme kilidi.
12. Worker restart, migration, backup restore ve readiness.

## 123.4 Sert veri ve ekonomi değişmezleri

Kapalı alfa boyunca aşağıdaki ihlaller için kabul edilen sayı sıfırdır:

- Negatif kaynak veya Orbits bakiyesi.
- Aynı görevden çift ödül veya çift gemi dönüşü.
- Aynı geminin aynı anda hem kullanılabilir hem rezerve olması.
- Wallet ledger toplamıyla cüzdan bakiyesi uyuşmazlığı.
- Escrow varlığının kaybolması veya iki kez aktarılması.
- Yetkisiz kullanıcı tarafından gezegen, filo, ittifak, sektör veya premium bakiye değişikliği.
- Aynı idempotency key ile birden fazla ekonomik sonuç.
- Client tarafından sağlanan savaş/keşif/ekonomi sonucunun sunucu tarafından kabul edilmesi.

Bu değişmezlerden herhangi birinin ihlali P0/P1 seviyesinde değerlendirilir; etkilenen akış durdurulmadan yeni testçi dalgası açılmaz.

## 123.5 Performans test hedefleri

| Profil | Eşzamanlı oyuncu | Süre | Amaç |
|---|---:|---:|---|
| Smoke | 10 | 10 dk | Temel API ve oturum akışı |
| Alpha | 50 | 30 dk | Query ve lock davranışı |
| Beta | 200 | 60 dk | Worker backlog ve pool |
| Soak | 100 | 6 saat | Bellek ve kuyruk kararlılığı |
| Burst | 500 | 5 dk | Kontrollü overload |

Bu değerler ölçülmüş kapasite iddiası değil, staging test hedefidir. 50 eşzamanlı oyuncu testinde read p95 < 750 ms, transactional write p95 < 1.5 sn ve due-job backlog < 30 sn hedeflenir. Sonuçlar donanım ve veri hacmiyle birlikte raporlanmalıdır.

## 123.6 Moderasyon ve destek

Açık sosyal özellikler public launch öncesinde oyuncu raporu, block/mute, mesaj izinleri, yaptırım merdiveni, itiraz akışı ve moderatör audit loguyla desteklenmelidir. Yüksek etkili yaptırımlar ikinci onay gerektirmelidir. Moderatör yetkileri least-privilege ilkesine göre verilir.

Oyuncular tehdit, taciz, nefret söylemi, kişisel veri ifşası, spam, dolandırıcılık, exploit ve resmi pazar dışı gerçek para ticareti nedeniyle raporlanabilir. Yaptırımlar uyarıdan geçici kısıtlamaya ve ağır/tekrarlanan ihlallerde kalıcı kapatmaya kadar orantılı uygulanır.

## 123.7 Veri gizliliği ve saklama

Veri envanteri, amaç, erişim ve saklama taslağı `PRIVACY_AND_DATA_RETENTION.md` içinde tutulur. Üretim öncesi KVKK ve hizmet verilen diğer ülkelerin düzenlemeleri için hukuk incelemesi zorunludur. Parola düz metin, session token, ödeme kartı verisi veya özel mesaj gövdesi loglara yazılmaz. Hesap erişim/silme, veri ihlali ve yedeklerde silme tombstone prosedürü belgelenmelidir.

## 123.8 Oyuncu geri bildirimi

Her hata raporu build, tarih, cihaz/tarayıcı, test senaryosu, tekrar adımları, beklenen/gerçek sonuç ve etki derecesini içermelidir. Hassas veri içeren ekran görüntüleri paylaşılmadan önce maskelenmelidir. `PLAYER_FEEDBACK_TEMPLATE.md` standart şablondur.

## 123.9 Staging preflight ve operasyon

`STAGING_PREFLIGHT.sql` salt-okunur veritabanı kontrolleri içerir. Migration 011, worker heartbeat, negatif kaynak, gerekli tablolar ve servis durumu staging'de doğrulanmalıdır. `DEPLOYMENT_RUNBOOK.md` migration, worker, readiness, backup/restore, rollback ve alarm süreçleri için ana operasyon belgesidir.

Worker ve migration advisory lock davranışı PostgreSQL üzerinde gerçek test edilmeden production'a geçilmez. Worker tek global cycle tasarımıyla başlamıştır; throughput ihtiyacı kanıtlanmadan worker replika sayısı artırılmaz.

## 123.10 Public launch Go/No-Go

Public launch için aşağıdaki her madde kanıtlı biçimde tamamlanmalıdır:

- [ ] npm lockfile CI'da üretilmiş ve commit edilmiştir.
- [ ] Bağımlılık ve container image taraması yapılmıştır.
- [ ] PostgreSQL 15+ üzerinde 001–011 migration'ları çalıştırılmıştır.
- [ ] Authenticated API/DB integration testleri geçmiştir.
- [ ] İki hesapla trade, alliance, PvP, salvage, sector ve megastructure E2E geçmiştir.
- [ ] Worker restart, advisory lock ve due-job retry testleri geçmiştir.
- [ ] Backup restore izole veritabanında doğrulanmıştır.
- [ ] Browser E2E, load ve soak testleri geçmiştir.
- [ ] Shared edge rate limiting ve merkezi log/metric/alert kurulmuştur.
- [ ] Moderasyon, destek, gizlilik/saklama ve hukuki inceleme tamamlanmıştır.
- [ ] Gerçek ödeme açılacaksa provider webhook imzası, reconciliation, refund/chargeback ve ledger mutabakatı test edilmiştir.

Bir madde kanıtsızsa karar **NO-GO** olarak kalır. Bu sürümün mevcut sonucu `STAGING-ONLY RELEASE CANDIDATE` durumudur; public production onayı değildir.

## 123.11 Bu sürümün teslim dosyaları

- `CLOSED_ALPHA_PLAN.md` — kohort ve test dalgaları.
- `ALPHA_TEST_CASES.md` — 46 fonksiyonel ve operasyonel senaryo.
- `MODERATION_AND_PLAYER_SUPPORT.md` — rapor, yaptırım ve destek taslağı.
- `PRIVACY_AND_DATA_RETENTION.md` — veri haritası ve saklama politikası taslağı.
- `PLAYER_FEEDBACK_TEMPLATE.md` — standart oyuncu geri bildirim formu.
- `STAGING_PREFLIGHT.sql` — read-only PostgreSQL ön kontrolü.
- `ALPHA_READINESS_REPORT.md` — mevcut test kanıtları ve açık bloklayıcılar.
- `STAGING_GO_NO_GO.md` — sahip/kanıt bazlı geçiş kapısı.
- `RELEASE_CHECKLIST_v1.0_RC2.md` ve `DEPLOYMENT_RUNBOOK.md` — release ve operasyon ana belgeleri.


---

# 124. v1.0.0-rc.2 — Staging Automation & Release Evidence

Bu bölüm, ORVANTA'nın kapalı alfa öncesindeki teknik doğrulama sürecini tekrarlanabilir hâle getirir. Yeni bir oyun mekaniği eklemez; mevcut oyun kurallarının gerçek PostgreSQL, API ve worker üzerinde doğrulanmasını otomatikleştirir.

## 124.1 Sürüm kapsamı

- Package version: `1.0.0-rc.2`.
- Browser version label: `v1.0.0-rc.2`.
- Database migrations: `001_init.sql` through `011_runtime_readiness.sql`.
- Runtime: Node.js 22+, PostgreSQL 16 CI service, API and worker as separate processes.
- NPC policy: exactly three fixed scripted neighbors; six authored PvE contracts; no external AI/LLM or autonomous NPC planner.
- Monetization: simulated ORBITS only in local/CI test mode; production payments disabled.

## 124.2 CI pipeline

`.github/workflows/ci.yml` provisions a fresh PostgreSQL 16 service for every run and performs the following sequence:

1. Checkout source and install Node.js 22.
2. Resolve the `pg` dependency and generate a runner-local `package-lock.json`.
3. Run `npm run verify` (static checks and Node test suite).
4. Execute all database migrations using `npm run db:migrate`.
5. Start the API and standalone game worker.
6. Wait for `/api/health/ready`, which requires database connectivity, migration 011 and a fresh worker heartbeat.
7. Run the two-account HTTP smoke journey.
8. Run a short authenticated read-load baseline.
9. Build a Docker image using `npm ci --omit=dev`.
10. Upload API/worker logs, JSON test reports and the generated lockfile as CI evidence.

A workflow definition is not evidence of a successful workflow. The staging gate stays open until the run succeeds and its artifact is reviewed.

## 124.3 Two-account HTTP smoke journey

`scripts/staging-smoke.mjs` requires the explicit environment flag `ORVANTA_STAGING_SMOKE_CONFIRM=YES`. It refuses remote HTTP URLs; remote staging must use HTTPS. It creates two disposable accounts with unique generated usernames and `example.test` email addresses. It intentionally does not delete these accounts, so it must only target an isolated staging database.

The smoke journey verifies:

- API liveness and readiness, including `npcMode=scripted`, three enabled NPCs and `externalAiConnected=false`.
- Two independent registrations, sessions and home empires.
- Three scripted NPC neighbors, onboarding messages and six NPC contracts.
- Launch of the Asterion Convoy Escort contract with one Scout; repeating the same idempotency key must return the same mission instead of reserving a second ship.
- Friend request and acceptance between two real accounts.
- Direct message delivery and idempotent replay without duplicate messages.
- Alliance creation, invite and second-player acceptance.
- Player-to-player resource trade through escrow. Repeating an accepted offer with the same key must return the same receipt.
- Two concurrent acceptance requests with different idempotency keys: exactly one must succeed and the other must receive HTTP 409.
- Sector, season, rankings and PvP target read paths.

Smoke tests do not prove long-term worker resolution, every possible economy invariant or a production capacity limit. They are a minimum alpha gate.

## 124.4 Authenticated read-load baseline

`scripts/staging-load.mjs` creates one disposable account and runs a bounded set of authenticated GET requests with configurable virtual users and duration. It reports request count, requests per second, error rate and p50/p95/p99/max latency. It has hard bounds of 100 VUs and 3,600 seconds, and requires `ORVANTA_STAGING_LOAD_CONFIRM=YES`. Remote load tests require HTTPS.

The CI profile is intentionally small (5 VUs for 15 seconds) to validate the harness. It is not a capacity certification. Alpha/beta testing must separately execute the 50-user, 200-user and six-hour soak profiles in `LOAD_TEST_PLAN.md`. The load script uses one account and primarily exercises read paths; it does not replace write-heavy PvP, market, worker backlog or browser-rendering tests.

## 124.5 Lockfile and container policy

The authoring environment could not resolve `registry.npmjs.org` (`EAI_AGAIN`), so a package lockfile was not fabricated. CI generates a lockfile and uploads it. Before tagging a reproducible release, the generated lockfile must be reviewed and committed. The Dockerfile copies `package.json` and `package-lock.json`, installs production dependencies with `npm ci --omit=dev`, copies the runtime source and runs as the non-root `node` user.

Local Docker build instructions begin with `npm install` so the lockfile exists. CI builds only after lockfile generation. No container image build was executed in the current authoring environment because Docker is unavailable.

## 124.6 Local verification evidence

The current authoring environment executed:

| Check | Result | Interpretation |
|---|---:|---|
| `npm run verify` | 123 passed / 0 failed | Unit/static suite only |
| Static JS checks | 53 files | `src`, `tests` and `scripts` syntax |
| Browser DOM IDs | 155 unique | No duplicate IDs |
| Literal DOM lookups | 190 / 0 unresolved | Static markup-reference audit |
| Staging scripts | 3 syntax checks passed | Does not execute the HTTP flows |
| GitHub Actions YAML | Parsed | YAML syntax only, not Actions execution |

The authoring environment does not contain Docker, PostgreSQL or `psql`. The following therefore remain unexecuted: migration 001–011 against PostgreSQL, live API/worker startup, authenticated HTTP smoke, the concurrent trade race, Docker build/startup, backup/restore, browser Playwright/Cypress E2E, vulnerability scanning and full load/soak.

## 124.7 Release gates

- A successful PostgreSQL 16 CI run and reviewable artifact are required before invited alpha.
- A successful two-account smoke journey is required before invited alpha.
- A successful isolated backup/restore is required before invited alpha.
- Browser E2E, moderation tooling, support ownership and privacy/legal review are required before public beta or launch.
- 50-user, 200-user and six-hour soak evidence is required before capacity claims or broader rollout.
- Real payment provider integration, signature-verified webhooks, reconciliation, refunds and ledger audit must be completed before real money is accepted.
- The RC2 simulated wallet is test-only; production payments stay disabled.

## 124.8 Deliverables

- `.github/workflows/ci.yml` — PostgreSQL-backed CI pipeline.
- `scripts/wait-for-ready.mjs` — health readiness waiter.
- `scripts/staging-smoke.mjs` — two-account staging journey.
- `scripts/staging-load.mjs` — bounded authenticated read-load baseline.
- `tests/staging-harness.test.js` — CI/harness contract tests.
- `STAGING_AUTOMATION_RC2.md` — operator guide.
- `TEST_REPORT_v1.0.0-rc.2.md` — local verification and non-execution record.
- `ALPHA_READINESS_REPORT.md` and `STAGING_GO_NO_GO.md` — release evidence gates.

**Release decision:** `STAGING-ONLY`. RC2 makes live validation repeatable, but it does not claim that a live staging environment has already passed.


# 125. v1.0.0-rc.2 — Release Packaging & Evidence Manifest

Bu bölüm, RC2 staging/closed-alpha hazırlık dosyalarının tek bir tekrarlanabilir kaynak paketinde toplanmasını ve hangi kontrollerin gerçekten yürütüldüğünün ayrıştırılmasını kaydeder. Paketleme, canlı staging'in başarılı olduğu anlamına gelmez.

## 125.1 Paket çıktıları

- `ORVANTA_v1_0_RC2_Alpha_Pack.zip` — uygulama kaynakları, 11 migration, CI workflow, staging betikleri, testler, operasyon belgeleri ve GDD içerir.
- `ORVANTA_Master_Game_Design_Document_TR_v22.md` — güncel ana tasarım ve release governance belgesi.
- `RELEASE_MANIFEST_v1.0.0-rc.2.md` — paket içeriği, ürün kararları ve doğrulama sınırları.
- `SHA256SUMS.txt` — önemli kaynak dosyalarının SHA-256 özetleri.
- Dışarıdaki `ORVANTA_v1_0_RC2_SHA256SUMS.txt` dosyası, ZIP ve ana GDD için bütünlük kontrolü sağlar.

## 125.2 Yerel olarak doğrulananlar

- `npm run verify`: 123 test geçti, 0 başarısız, 0 atlandı.
- 53 JavaScript dosyası statik/sözdizimi kontrolünden geçti.
- Tarayıcı UI denetimi: 155 benzersiz DOM ID, 190 literal lookup, çözümlenmemiş lookup yok.
- Staging readiness, smoke ve load betikleri ayrıca `node --check` ile doğrulandı.
- GitHub Actions YAML yerel YAML parser ile ayrıştırıldı.
- RC2 kaynak ZIP'i `unzip -t` ile bütünlük kontrolünden geçti.

## 125.3 Çalıştırılmamış entegrasyonlar

Bu authoring ortamında Docker, PostgreSQL ve `psql` bulunmadığından 001–011 migration'ları gerçek PostgreSQL'de çalıştırılmadı. API ve worker canlı veritabanına bağlanmadı. İki hesaplı HTTP smoke, eşzamanlı trade kabul testi, Docker image build, browser E2E, backup/restore ve uzun süreli yük/soak çalıştırılmadı. GitHub Actions workflow'u bunların ilk bir kısmını otomatikleştirmek üzere yapılandırılmıştır; başarılı bir CI run ve artifact incelemesi henüz yoktur.

Bağımlılık kayıt deposu DNS çözümlemesi `EAI_AGAIN` ile başarısız olduğundan `package-lock.json` üretilmedi veya uydurulmadı. CI runner kendi lockfile'ını üretip artifact olarak saklar; release mühendisliği lockfile'ı inceleyip kaynak kontrolüne commit etmelidir.

## 125.4 Release kararı

**STAGING-ONLY / NO-GO for invited alpha and public launch.** Kaynak paketi hazır ve yerel kontroller geçmiştir; fakat PostgreSQL staging kanıtı, browser E2E, backup/restore, eşzamanlılık, kapsamlı yük testi, güvenlik taraması, moderasyon uygulaması ve hukuki onay tamamlanmadan dış testçiler davet edilmemelidir. Gerçek ödeme sağlayıcısı kapalı kalır.

---

# 23. v1.0.0-rc.3 — Backup/Restore Operasyon Güvencesi

## 23.1 Amaç

Kapalı alfa öncesi en kritik operasyonel risklerden biri veritabanı kaybı veya hatalı migration sonrası geri dönüş yapamamaktır. RC3, bu risk için tekrarlanabilir ve güvenlik kontrolleri olan bir PostgreSQL yedekleme/geri yükleme tatbikatı ekler.

## 23.2 İş akışı

1. Kaynak veritabanı açıkça staging olarak işaretlenir.
2. Geri yükleme için ayrı ve silinebilir bir hedef veritabanı tanımlanır.
3. Kaynak ve hedef veritabanı adlarının farklı olduğu doğrulanır.
4. `pg_dump` custom format ile yedek alınır.
5. Yedek dosyasına kısıtlı dosya izinleri uygulanır.
6. `pg_restore` hedef veritabanındaki nesneleri temizleyip yedeği geri yükler.
7. Zorunlu migration, kaynakların negatif olmaması, cüzdan bakiyelerinin negatif olmaması ve worker heartbeat şemasının varlığı doğrulanır.
8. Tatbikat raporu oluşturulur.

## 23.3 Güvenlik kuralları

- `ORVANTA_SOURCE_IS_STAGING=YES` açıkça verilmeden işlem başlamaz.
- `ORVANTA_BACKUP_RESTORE_CONFIRM=YES` açıkça verilmeden işlem başlamaz.
- Kaynak ve hedef veritabanı isimleri aynıysa işlem reddedilir.
- Hedef veritabanı `pg_restore --clean` ile değiştirileceğinden yalnızca disposable restore ortamı kullanılabilir.
- Yedekler kaynak kod deposuna eklenmez.
- Şifreleme, off-site replikasyon, saklama süresi, anahtar yönetimi ve erişim politikaları altyapı katmanında ayrıca sağlanmalıdır.

## 23.4 Yayın kapısı

Scriptin ve testlerinin bulunması başarılı bir geri yükleme kanıtı değildir. Kapalı alfa davetlerinden önce gerçek staging üzerinde tatbikat çalıştırılmalı, rapor saklanmalı ve restore edilen veritabanından uygulama smoke testi yapılmalıdır.

## 23.5 Sürüm kararı

RC3, yeni oyun mekaniği eklemez. Önceliği veri dayanıklılığı ve operasyonel güvenilirliktir. Üç sabit scripted NPC, harici AI kullanmama kararı, 2D tarayıcı yaklaşımı, PvE/PvP, sektör kontrolü ve mevcut monetizasyon sınırları korunur.


# 24. v1.0.0-rc.4 — CI Backup/Restore Doğrulama Hattı

## 24.1 Amaç

RC3'te eklenen PostgreSQL yedekleme/geri yükleme betiği tek başına yeterli operasyon kanıtı değildir. RC4, aynı tatbikatı GitHub Actions içinde gerçek PostgreSQL 16 servisinde çalıştırılacak şekilde CI hattına bağlar. Hedef, release adayı her doğrulandığında yedekten geri dönüş yeteneğinin tekrarlanabilir biçimde sınanmasıdır.

## 24.2 CI akışı

1. GitHub Actions, PostgreSQL 16 servis veritabanını başlatır ve migration 001–011'i uygular.
2. API ve ayrı worker ayağa kaldırılır; readiness kontrol edilir.
3. İki hesaplı staging smoke yolculuğu ve kısa read-load testi çalıştırılır.
4. PostgreSQL 16 istemci araçları kurulur ve `orvanta_restore` adlı ayrı disposable hedef veritabanı yaratılır.
5. Kaynak test/staging veritabanından custom-format `pg_dump` alınır.
6. `pg_restore --clean` yalnızca disposable hedefe uygulanır.
7. Restore edilen DB'de schema/runtime invariant SQL'i yürütülür.
8. `schema_migrations`, `users`, `empires`, `planets`, `wallets` ve `wallet_ledger` satır sayıları kaynakla karşılaştırılır.
9. Tatbikat raporu CI artifact'ına eklenir. Dump dosyası ephemeral runner'ın `/tmp` alanında kalır ve artifact'a yüklenmez.

## 24.3 Determinizm ve operasyon güvenliği

- Kaynak DB, açıkça staging olarak işaretlenmeden tatbikat başlatılmaz.
- Kaynak ve restore veritabanı adları farklı olmalıdır.
- Restore hedefi `pg_restore --clean` nedeniyle silinebilir/disposable olmalıdır; üretim DB'si hiçbir koşulda hedef olamaz.
- Satır sayısı eşitliği kaynak sorgularıyla restore sonrasında karşılaştırıldığından, canlı kaynakta eşzamanlı yazmalar tatbikatı başarısız kılabilir. Gerçek staging tatbikatı bakım penceresinde veya yazmalar durdurularak yapılmalıdır.
- Başarılı CI workflow'u ve rapor incelemesi olmadan backup/restore release gate kapatılmış sayılmaz.
- Restore sonrası uygulama smoke testi ayrıca kaydedilmelidir; SQL doğrulaması tek başına uygulamanın çalıştığını kanıtlamaz.

## 24.4 Kanıt sınırı

RC4'te CI adımları ve testleri kaynak koduna eklenmiştir. Authoring ortamında PostgreSQL istemci araçları ve canlı DB bulunmadığından gerçek `pg_dump`/`pg_restore` çalıştırılmamıştır. Bu nedenle workflow henüz doğrulama kanıtı değil, çalıştırılmaya hazır otomasyondur. GitHub Actions run ID'si ve rapor artifact'ı görülmeden bu kapı OPEN kalır.

## 24.5 Sürüm kararı

RC4 yeni oyun mekaniği eklemez. Oyun tasarımı, ekonomi, PvE/PvP, NPC davranışları ve 90 günlük sezon modeli RC3 ile aynıdır. Bu sürümün kapsamı veri dayanıklılığı tatbikatının CI'ya bağlanması ve geri yüklenen temel oyun verisinin sayısal tutarlılık kontrolüdür.