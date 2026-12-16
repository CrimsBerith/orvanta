# ORVANTA — Büyük İçerik Genişletmesi ve ORBITS Ekonomisi

**Durum:** Ürün tasarımı / uygulama şartnamesi; bu belge tek başına yeni oyun mekaniği eklemez.  
**Hedef:** OGame'in uzay stratejisi temelini aşan, kendi kimliği olan, 800+ gün yaşayan içerik evreni.  
**Ana kural:** Sezon yok, evren sıfırlaması yok, ücretle rekabet gücü satışı yok.

---

## 1. Ürün hedefi

ORVANTA yalnızca mevcut binaların, gemilerin ve araştırmaların sayısını artırmamalı. Her yeni içerik oyuncuya yeni bir karar vermeli:

- Hangi gezegeni hangi ekonomik veya askeri uzmanlığa ayıracağım?
- Hangi araştırma dalına yatırım yaparsam hangi alternatif oyun tarzını açacağım?
- Keşif, ticaret, savaş, lojistik, kolonileştirme ve bilim için nasıl farklı filolar kuracağım?
- Hangi yaşam formunu veya koloni kültürünü bu gezegene yerleştireceğim?
- Nadir bir anomaliyi araştırmak mı, kaynak çıkarmak mı, güvenceye almak mı daha değerli?
- Kısa vadeli üretim ile uzun vadeli teknoloji/altyapı yatırımı arasında nasıl seçim yapacağım?

**Tasarım ilkesi:** Daha çok içerik = daha çok anlamlı tercih. Sadece aynı üretim bonusunu veren 20 yeni bina, aynı saldırı değerine sahip 10 gemi veya birbirinin kopyası gezegenler eklenmeyecek.

Mevcut kodda doğrulanan başlangıç kataloğu: 9 bina, 7 teknoloji, 6 gemi ve 6 gezegen arketipi. Yeni katalog bu temelin üzerine kademeli olarak kurulacak.

## 2. Hedef katalog büyüklüğü

İlk büyük içerik hedefi, mevcut içerik korunarak:

| İçerik | Mevcut | Hedef | Genişleme |
|---|---:|---:|---:|
| Ortak gezegen binaları | 9 | 32 | +23 |
| Yaşam formu özel binaları | 0 | 30+ | +30+ |
| **Toplam bina tasarımı** | **9** | **62+** | **+53+** |
| Genel araştırma | 7 | 36 | +29 |
| Yaşam formu araştırmaları | 0 | 40+ | +40+ |
| **Toplam teknoloji seçeneği** | **7** | **76+** | **+69+** |
| Gemi sınıfı | 6 | 24 | +18 |
| Gezegen arketipi | 6 | 14 | +8 |
| Yaşam formu / uygarlık | 0 | 5 | +5 |
| Ay / uydu altyapısı | 0 ayrı sistem | 6 yapı | Yeni katman |
| Savunma sistemi | Mevcut savunma kodu var | 14 farklı savunma türü | Genişletme |
| Filo doktrini | Sınırlı filo şablonları | 12 doktrin | Yeni katman |
| Keşif anomalisi | Mevcut görev/keşif temeli | 20+ olay/ilgi noktası ailesi | Yeni katman |
| Megayapı | Yok / tanımlı değil | 6 uzun dönem proje | Yeni katman |

Bu hedef, OGame'in dört yaşam formunda 48 özel bina ve 18 araştırma yuvasındaki yaşam formu seçeneklerinden daha geniş bir toplam katalog hedefler. ORVANTA'da 32 ortak gezegen binasına ek olarak beş özgün yaşam formunun her birine en az 6 bina ve 8 araştırma seçeneği ayrılır. Gemi hedefi de mevcut 6 gemiden 24 sınıfa çıkar; böylece yalnızca temel filonun sayısı değil, keşif/lojistik/destek rolleri de genişler.\n\nBunlar tek sürümde çıkacak vaatler değil, ürün kataloğu hedefleridir. Her dal kendi testleri, UI'ı, ekonomi simülasyonu ve API'siyle küçük sürümler halinde uygulanmalıdır.

## 3. Bina kataloğu — 32 yapı

Mevcut dokuz yapı korunur: Deep Bore, Nanite Hive, Star Siphon, Energy Core, Codex, Slipway, Memory Core, Storage Sphere, Orbital Ring.

Bunlara aşağıdaki 23 yapı eklenmesi hedeflenir:

| Yeni bina | Rol | Oyuncu kararı / takası |
|---|---|---|
| Robotics Foundry | İnşa otomasyonu | İnşa sürelerini düşürür; yüksek enerji ve nanit tüketir |
| Fusion Reactor | İleri enerji | Yakıt tüketerek istikrarlı enerji üretir |
| Solar Array | Güneş enerjisi | Yıldız sınıfı ve yörünge konumuna bağlı üretim |
| Helium-3 Harvester | Nadir yakıt girdisi | Yalnızca uygun gezegenlerde yüksek verim |
| Deep Mantle Extractor | Derin mineral | Nadir maden üretir; gezegen kararlılığı/ısı yönetimi ister |
| Crystal Lattice Mine | Kristal bileşeni | Kalkan ve ileri elektronik üretimini destekler |
| Gas Separator | Gaz ve izotop | Gaz devi ve atmosferik gezegenlerde uzmanlaşır |
| Biosphere Complex | Yaşam/koloni | Nüfus kapasitesi ve çevre dayanıklılığı |
| Atmospheric Processor | Terraforming ön koşulu | Atmosferi uygunlaştırır; uzun yatırım |
| Terraformer | Gezegen alanı ve habitability | Yeni inşa alanları açar; büyük enerji ve malzeme yatırımı |
| Robotics Assembly Line | Gemi/robot üretimi | Bazı sivil ve destek gemilerinde hız avantajı |
| Advanced Shipyard | Gemi altyapısı | Ağır ve ileri gemi sınıflarının kilidini açar |
| Orbital Dock | Yörünge filosu | Uzay istasyonu ve büyük gemi inşası |
| Fleet Command Nexus | Filo yönetimi | Filo düzeni/şablon yönetimi; doğrudan hasar bonusu vermez |
| Sensor Observatory | Keşif ve tarama | Anomali ipuçları, menzil ve tarama hassasiyeti |
| Deep-Space Relay | Haberleşme | Uzak sefer ve ittifak lojistiğini destekler |
| Planetary Shield Grid | Gezegen savunması | Saldırı hasarını katmanlı savunmaya aktarır; enerji tüketir |
| Missile Foundry | Gezegen savunması | Önleyici ve alan savunma mühimmatı üretir |
| Orbital Defense Platform | Yörünge savunması | Gezegen yörüngesini savunur; bakım maliyeti vardır |
| Trade Exchange | Ticaret | Oyuncu/ittifak pazarı ve takas komisyonu |
| Alliance Depot | İttifak lojistiği | Yakıt/ikmal ve ortak operasyon desteği |
| Xenobiology Institute | Yaşam formu araştırması | Gezegenin yerel yaşam formunu araştırır |
| Relic Analysis Vault | Antik teknoloji | Eserleri analiz ederek alternatif teknoloji yolları açar |

**Bina kuralları**

1. Her yapı tek bir ana işlev taşımalı; üretim, enerji, kapasite, bilim, lojistik veya savunma gibi tanımlı bir rolü olmalı.
2. Üretim zincirleri birbirine bağımlı olmalı fakat yeni oyuncuyu 10 farklı kaynakla boğmamalı. Temel kaynaklar mevcut Metal, Nanite, Plasma ve Data olarak kalır. Yeni ara maddeler yalnızca ileri oyun katmanlarında ve açık üretim zinciriyle eklenir.
3. Gezegen başına alan/altyapı kararı gerçek bir takas yaratmalı. Her gezegen her binada en iyi olamaz.
4. Binaların hedef seviye üst sınırı mevcut kodda 100; bu üst sınır ekonomik simülasyonla doğrulanmadan yükseltilmez.
5. Her binanın açıkça görünür maliyet, süre, ön koşul, üretim/etki, enerji ve bakım bilgisi olmalı.

## 4. Araştırma ağacı — 36 teknoloji

Mevcut yedi teknoloji korunur. Hedef 36 teknoloji, 8 uzmanlık dalına dağıtılır:

| Dal | Örnek teknoloji konuları | Açtığı kararlar |
|---|---|---|
| Endüstri ve malzeme | Alloy Science, gelişmiş alaşımlar, kristal örgü, nanit otomasyonu, geri dönüşüm | Üretim, inşa ve kurtarma uzmanlığı |
| Enerji ve fizik | Plasma Containment, füzyon, sıfır-nokta enerji, enerji dağıtımı | Enerji verimliliği ve ileri bina zincirleri |
| İtki ve navigasyon | Yanma, iyon, plazma, kuantum sıçrama, derin uzay navigasyonu | Farklı hız/yakıt/menzil profilleri |
| Savaş doktrinleri | Drydock Doctrine, hedefleme, salvo, elektronik harp, filo koordinasyonu | Farklı gemi kompozisyonları |
| Kalkan ve zırh | Katmanlı kalkan, kompozit zırh, nokta savunma, onarım nanitleri | Savunma ve hayatta kalma |
| Keşif ve bilim | Star Atlas, Far Listening, spektral tarama, anomali fiziği, relic analysis | Keşif rotaları, veri ve eser analizi |
| Koloni ve biyoloji | Xenobiology, biyosfer, atmosfer uyumu, terraform mühendisliği | Yeni gezegenlere yerleşim ve yaşam formu |
| Kuantum ve lojistik | Quantum Mind, Overseer AI, lojistik algoritmaları, iletişim ağları, otomasyon | Uzak görevlerin güvenli ve verimli yönetimi |

### Araştırma tasarım kısıtları

- Bir araştırma diğerinin yalnızca daha güçlü kopyası olmamalı.
- Bazı araştırmalar birbirini dışlayan doktrin tercihleri açmalı; oyuncu her şeyi aynı anda en iyi seviyeye getirememeli.
- Araştırma etkileri seviye başına artabilir fakat bir üst tavanı olmalı. Mevcut `research-tree.js` içindeki etki tavanı yaklaşımı korunmalı.
- Araştırmalar imparatorluk genelinde mi, gezegen özelinde mi etkili olduklarını açıkça belirtmeli.
- Teknoloji kilitleri şeffaf olmalı; gerekli bina ve teknoloji seviyeleri UI'da gösterilmeli.
- 100 seviye üst sınırı korunmalı; 100 seviyeye ulaşmak her araştırmada aynı ölçüde güçlü olmak anlamına gelmemeli.

## 5. Gemi kataloğu — 24 sınıf

Mevcut altı gemi korunur: Spark, Falcon, Lance, Bastion, Wayfarer, Seed Ark.

Hedef kataloğa 18 gemi sınıfı eklenir:

| Yeni gemi | Rol | Güçlü yanı | Zayıf yanı |
|---|---|---|---|
| Wisp Probe | Sensör keşfi | Düşük maliyetle sinyal bulur | Kargo ve savaş gücü yok denecek kadar az |
| Interceptor | Hızlı önleme | Hızlı reaksiyon ve hafif hedef avı | Ağır gemilere karşı zayıf |
| Aegis Frigate | Eskort | Konvoy ve keşif filosunu korur | Düşük doğrudan hasar |
| Meridian Cruiser | Çok amaçlı | Dengeli saldırı ve dayanıklılık | Uzman sınıflar kadar iyi değil |
| Atlas Battleship | Ağır savaş | Büyük hedeflere hasar | Yavaş ve yakıt tüketimi yüksek |
| Citadel Dreadnought | Filo amiral gemisi | Filo koordinasyon rolü ve dayanıklılık | Pahalı; tek başına etkili değil |
| Siege Barge | Kuşatma | Gezegen/istasyon savunmasına karşı rol | Filo savaşında eskort ister |
| Helios Carrier | Taşıyıcı | Destek birimlerini ve küçük araçları taşır | Tek başına savunmasız |
| Pathfinder | Derin keşif | Uzak rotalarda verimli tarama | Düşük kargo |
| Reclaimer | Kurtarma | Enkaz ve terk edilmiş modülleri toplar | Yavaş, savunma ister |
| Mendicant Tender | Onarım/ikmal | Hasarlı filoya operasyon desteği | Silah gücü zayıf |
| Nomad Ark | Koloni/lojistik | Uzun mesafe koloni ve ikmal | Çok pahalı ve yavaş |
| Torpedo Corvette | Hızlı torpido saldırısı | Ağır gemi ve istasyonlara karşı etkili | Nokta savunma ve önleyicilere açık |
| Veil E-War Craft | Elektronik harp | Sensör şaşırtma ve hedef kilidini bozma | Doğrudan savaş gücü düşük |
| Prometheus Tanker | Yakıt ikmali | Uzak filolara yakıt aktarır | Silahsız ve korunmaya muhtaç |
| Drone Tender | İnsansız araç desteği | Keşif/onarım dronları taşır | Dron stoğu ve bakım maliyeti |
| Terraform Barge | Koloni mühendisliği | Atmosfer/altyapı görevlerini hızlandırır | Savaşta kullanışsız |
| Gate Layer | Geçit lojistiği | Uzak sistemlerde geçit/relay kurulum görevi | Çok pahalı, yavaş, tek amaçlı |

**Gemi çeşitliliği yalnızca saldırı puanından gelmeyecek.** Sensör, kargo, hız, yakıt, menzil, bakım, zırh, kalkan, elektronik harp, eskort, kurtarma ve ikmal değerleri farklı görevlerde gerçek rol oynamalı.

Savaş sistemi otomatik olarak "en pahalı gemi en iyi gemi" noktasına gitmemeli. Hızlı önleme ağır bombardımanı, eskort destek gemilerini, keşif gemisi bilgi avantajını, kurtarma gemisi ise savaş sonrasını değiştirmeli. Sayaçlar ve karşı koyma ilişkileri test/simülasyon ile doğrulanmalı.

## 6. Gezegen arketipleri — 14 tür

Mevcut altı arketip korunur: volcanic, oceanic, glacial, arid, terran, exotic.

Eklenmesi önerilen sekiz arketip:

| Yeni gezegen | Avantaj | Dezavantaj / özel durum |
|---|---|---|
| Gas Giant | Gaz ve nadir yakıt toplama | Yüzey kolonisi yerine yörünge platformu gerekir |
| Crystal World | Kristal ve kalkan bileşenleri | Kırılgan tektonik yapı |
| Fungal World | Biyolojik kaynak ve araştırma | Biyolojik kontrol ve karantina ihtiyacı |
| Toxic World | Nadir kimyasal ve maden | Yaşam alanı pahalı; nüfus büyümesi yavaş |
| Storm World | Yüksek atmosferik enerji | İniş ve filo operasyonları riskli |
| Twilight World | Dengeleyici enerji/ısı kuşağı | Yerleşim alanı sınırlı |
| High-Gravity World | Ağır üretim ve dayanıklı malzeme | Gemiler ve nüfus altyapısı pahalı |
| Subterranean World | Yeraltı depolama ve güvenli habitat | İnşa ve lojistik yavaş |

Her gezegen bir arketip etiketinden fazlasına sahip olmalı. Üretim ve yerleşim modelinde şu bağımsız özellikler kullanılmalı:

- Yörünge slotu ve yıldız sınıfı.
- Çap / kullanılabilir alan.
- Yerçekimi.
- Atmosfer ve toksisite.
- Sıcaklık aralığı.
- Doğal kaynak yoğunluğu.
- Anomali/yaşam formu uyumu.
- Koloni ve özel yapı kapasitesi.

**Denge kuralı:** Tek bir gezegen türü her oyuncu için en iyi seçim olmayacak. Metal, Nanite, Plasma, Data, enerji, araştırma, filo üretimi ve koloni kapasitesi farklı gezegenlerde uzmanlaşmalı.

## 7. Yaşam formları / uygarlıklar — 5 farklı yol

Gezegenler keşfedildikçe yerel yaşam formları bulunabilir. Her gezegende bir ana yaşam formu yerleşebilir; uygarlığın uzmanlığı o gezegenin ekosistemi ve altyapısıyla etkileşir.

Önerilen beş özgün uygarlık:

1. **Terrans:** Dengeli ekonomi, adaptasyon, diplomasi ve genel altyapı.
2. **Lithari:** Mineral, kristal, ağır sanayi ve gezegen savunması.
3. **Machina:** Otomasyon, gemi bakımı, üretim ve enerji yönetimi.
4. **Psionics:** Keşif, sinyal algılama, anomali ve araştırma.
5. **Mycelials:** Biyosfer, nüfus, organik malzeme ve habitat uyumu.

Her uygarlık için:
- 6–8 özel bina hedefi;
- 6–8 özel araştırma/uzmanlık hedefi;
- bir güçlü yön ve en az bir belirgin takas;
- gezegen ölçeğinde etki;
- oyuncu/ittifak genelinde sınırlı, dengelenmiş katkı.

Bu sistem OGame Lifeforms kopyası olmayacak. ORVANTA'da keşif, biyom, ekosistem ve koloni kararıyla birleşecek. Uygarlık değiştirmek ücretsiz ve anlık güç optimizasyonu olmamalı; oyun içi süreli yerleşim/uyum maliyetiyle gerçekleşmeli, ilerleme kaybettirmemeli.

## 8. Aylar, uydular ve yörünge bölgeleri

Gezegenlerin çevresinde keşfedilebilir ay/uydu noktaları olmalı. Her oyuncu aynı ayı otomatik almaz; ay oluşumu keşif, nadir olay, asteroid yakalama veya uzun dönem proje sonucu olabilir.

Hedef 6 ay/yörünge yapısı:

- Lunar Base — ay altyapısının temeli.
- Sensor Phalanx — belirli menzil içinde hareket/enerji izi tespiti.
- Jump Gate — iki sahip olunan geçit arasında yüksek maliyetli hızlı nakil.
- Gravity Well Generator — filo rotası ve savunma etkileşimi.
- Tidal Power Station — yörüngeden enerji üretimi.
- Orbital Foundry — sınırlı gemi/modül/onarım üretimi.

Aylar ana gezegenin kopyası olmamalı. Alanı sınırlı, pahalı ama farklı işlevli ileri karakollar olmalı.

## 9. Savunma, modüller ve filo doktrinleri

Savunma kataloğu 14 farklı sistem hedefine genişletilmeli: hafif/ağır nokta savunma, füze önleyici, kalkan jeneratörü, yörünge topu, elektronik karıştırıcı, sensör ağı, dron sürüsü, mayın alanı, onarım istasyonu, savunma platformu, otomatik kurtarma ağı, yakalama/kaçınma sistemi, komuta bunkeri ve anti-siege sistemi.

Her savunma aynı saldırıyı azaltmamalı. Bazısı hafif filoya, bazısı kuşatma gemilerine, bazısı keşif/elektronik harp girişimlerine karşı çalışmalı. Savunma tek başına yenilmez bir duvar yaratmamalı.

Gemi modülleri ve 12 doktrin:
- Rapid Intercept
- Line Breaker
- Heavy Wall
- Escort Screen
- Silent Survey
- Deep Recon
- Salvage Run
- Scientific Expedition
- Convoy Logistics
- Siege Formation
- Electronic Denial
- Emergency Extraction

Doktrinler bir kez seçilen kalıcı ve mutlak bonuslar olmamalı. Filo için seçilen taktik yaklaşım olmalı; her biri belirli görevlerde avantaj, başka görevlerde dezavantaj yaratmalı.

## 10. Keşif, anomali, eser ve mega projeler

Keşif 2 genel görev tipinden daha zengin bir sisteme dönüşmeli. 20+ olay ailesi hedeflenir:

- terk edilmiş istasyon;
- uygarlık arşivi;
- karanlık madde izi;
- kuantum yarığı;
- kayıp filo;
- asteroid enkazı;
- korsan tersanesi;
- biyolojik sinyal;
- hayalet sinyal;
- enerji fırtınası;
- antik kapı;
- bozulmuş yıldız haritası;
- kayıp koloni;
- uzay-zaman anomalisi;
- yaşayan nebula;
- terk edilmiş mega yapı;
- derin uzay ticaret rotası;
- karantina bölgesi;
- yıldız çekirdeği kalıntısı;
- göçebe konvoy.

Her olayda oyuncu en az iki anlamlı sonuç arasında karar verebilmeli: araştırma, kurtarma, güvenceye alma, ticaret, savaş, geri çekilme veya ittifakla paylaşma.

Altı uzun dönem megaproje:
- Stellar Observatory — kalıcı galaktik harita/keşif.
- Dyson Seed — yıldız enerjisi altyapısı.
- Quantum Relay Network — uzak sistemler arası lojistik.
- Ark Foundry — ileri koloni/taşıyıcı üretimi.
- Ancient Archive — uygarlık teknolojileri ve kronik.
- Frontier Shield — ortak bölgesel savunma/lojistik.

Megaproje katkıları lifetime kaydedilir; sezonluk temizlenmez. Solo ve ittifak katkı yolları birlikte bulunur.

## 11. Dalga tabanlı NPC PvE karşılaşmaları

Mevcut üç sabit, betiklenmiş NPC komşusu korunur. Bunlar gerçek oyuncu gibi davranan hesaplar değildir; harici AI/LLM kullanmaz. Her NPC'nin kendine özgü filo doktrini, risk iştahı, bölgesel hedefi ve görev anlatısı bulunur.

PvE karşılaşmaları çok aşamalı filo operasyonlarına dönüşür:

1. **İz sürme:** Oyuncu sinyal, korsan hareketi veya terk edilmiş üs tespit eder.
2. **Ön safha:** Hafif keşif/önleme filoları ve savunma unsurlarıyla ilk temas kurulur.
3. **Ana dalga:** Düşman kompozisyonu önceki dalgaya göre değişir; örneğin eskort, ağır savaş, elektronik harp veya kuşatma grubu.
4. **Komutan/özel hedef:** Boss benzeri amiral gemisi, komuta istasyonu veya enerji çekirdeği ayrı taktik ister.
5. **Sonuç ve kurtarma:** Oyuncu enkazı kurtarabilir, veri alabilir, bölgeyi güvenceye alabilir veya kontrollü çekilme yapabilir.

Karşılaşma aileleri:
- Pirate Convoy: hareketli kargo ve eskort;
- Derelict Bastion: sabit üs ve savunma katmanları;
- Rogue Fleet: değişen gemi doktrinleri;
- Signal Interceptor: keşif/sensör avı;
- Ancient Guardian: antik istasyon ve özel mekanik;
- Frontier Siege: uzun süreli kuşatma ve lojistik;
- Nebula Ambush: görüş/sensör kısıtlamalı karşılaşma;
- Warlord Relay: birkaç dalganın ardından amiral gemisi.

Her dalga için oyuncuya tehdit sınıfı ve olası kayıp aralığı önceden gösterilmeli. Oyuncu otomatik görev protokolü (güvenli dönüş, hasar eşiğinde çekilme, hedefi tamamla, kurtarma önceliği) seçebilmeli; her dalga için çevrimiçi müdahale zorunlu olmamalı. Aynı PvE haritası sınırsız kaynak üretim noktasına dönüşmemeli. Ödüller görev süresi, filo riski ve imparatorluk ekonomisiyle dengelenmeli; nadir eser ve yeni koordinat gibi kalıcı ilerleme kaynakları bulunmalı.

Bu sistemin esin kaynağı, OGame'in 30 Kasım 2026 tarihli Orion duyurusunda gösterilen dalga tabanlı NPC karşılaşmalarıdır. ORVANTA farkı; mevcut üç NPC komşusunun karakterini korumak, filo protokolü/keşif/kurtarma kararlarını aynı operasyon içinde birleştirmek ve tüm sonucu kalıcı evren haritasına işlemektir.

---

## 12. 800+ gün endgame ve içerik açılımı

Yeni içerik sunucu resetiyle değil, kalıcı keşif katmanlarıyla açılır:

| Evren yaşı / gelişim | İçerik katmanı |
|---|---|
| Başlangıç–30 gün | Temel ekonomi, ilk koloniler, klasik filo ve temel araştırma |
| 30–90 gün | Uzmanlaşmış gezegenler, ilk uygarlıklar, ay altyapısı |
| 90–180 gün | Ağır gemiler, ileri araştırma, frontier istasyonları |
| 180–365 gün | Mega projeler, nadir anomaliler, filo doktrinleri |
| 365–800 gün | Uzak yıldız kümeleri, uygarlık mirası, ileri lojistik |
| 800+ gün | Yeni keşif katmanları, galaktik kronik, yatay ustalık ve oyuncu/ittifak mirası |

Bunlar zorunlu zaman kilitleri değildir. Benzer içerik oyuncu becerisi, araştırma, keşif ve kaynak yatırımıyla daha erken veya geç açılabilir. 800. gün geldiğinde içerik bitmez; aynı evren yaşamaya devam eder.

## 13. Premium para birimi — ORBITS

### Mevcut durum

ORVANTA kodunda zaten `ORBITS` adlı premium para birimi bulunuyor:
- Wallet ve wallet ledger tabloları mevcut.
- Mağaza kataloğu ORBITS fiyatlarıyla çalışıyor.
- Demo cüzdana başlangıçta 400 ORBITS tanımlanıyor.
- Top-up paketleri Scout / Frontier / Dominion olarak tanımlı.
- Top-up endpoint yalnızca DEMO wallet için kullanılabiliyor.
- Gerçek checkout şu anda `PAYMENT_PROVIDER_NOT_CONFIGURED` döndürüyor; gerçek ödeme alınmıyor.

Bu nedenle ikinci bir premium para birimi yaratmak yerine **ORBITS'i ORVANTA'nın Dark Matter eşdeğeri olarak korumak** önerilir. İsim ve ikon özgün marka kimliğiyle görselleştirilebilir.

### Mevcut mağaza riski

Şu anki katalogda kaynak paketleri, inşa/araştırma hızlandırması, geçici üretim bonusu, üyelik üretim bonusu ve +%5 saldırı şarjı bulunuyor. Bunlar özellikle kalıcı sıralama ve PvP bulunan bir oyunda para harcayan oyuncuya doğrudan güç/tempo avantajı sağlar.

**Öneri:** ORBITS satın alınabilir olsun; ancak ORBITS ile savaş gücü, kalıcı üretim üstünlüğü veya ilerleme kapısı satın alınmasın. Mevcut güç satan ürünler mağazadan çıkarılmalı veya yalnızca rekabet dışı test/demo moduyla sınırlandırılmalı.

### ORBITS ile alınabilecek ürünler

| Kategori | Ürün örnekleri | Oyun dengesine etkisi |
|---|---|---|
| Gemi kozmetiği | Gövde kaplamaları, motor izi, motor rengi, hangar animasyonu | Sıfır güç etkisi |
| Gezegen görünümü | Yörünge halkası görünümü, atmosfer efekti, yüzey teması, şehir ışıkları | Sıfır üretim/alan bonusu |
| Uzay istasyonu görünümü | İstasyon silueti, modül kaplaması, dock animasyonu | Sıfır savunma bonusu |
| Profil ve kimlik | Komutan portresi, çerçeve, unvan, arma, ittifak bayrağı | Sıfır savaş/ekonomi etkisi |
| Arayüz | Tema, harita renk paleti, rapor görünümü, ses paketi | Görsel/işitsel |
| Koleksiyon | Galaktik kronik vitrinleri, holografik eser sergisi, başarı vitrini | Sıfır güç etkisi |
| Konfor | İlave filo/koloni görünüm şablonu, rapor filtre preset'i, kaydedilmiş plan sayısı | Sadece organizasyon kolaylığı; oyun içi limit ve savaş kapasitesi artırmaz |

ORBITS ile rastgele loot box, gizli olasılıklı gemi, ücretli özel teknoloji, benzersiz savaş gemisi, kaynak paketi, kalıcı üretim yüzdesi, saldırı/kalkan bonusu, ekstra savaş filosu veya keşif şansı satılmamalı.

### Ücretsiz kazanım

ORBITS yalnızca satın alınan para olmamalı. Oyuncular küçük miktarlarda şu yollarla da kazanabilmeli:
- kalıcı keşif kilometre taşları;
- ilk uygarlık/gezegen keşfi;
- uzun dönem başarılar;
- yeni oyuncu rehberinin tamamlanması;
- tek seferlik lifetime başarıları;
- topluluk/ittifak projelerinde katkı kilometre taşları.

Günlük giriş serisi veya kaçırma baskısı yaratılmamalı. Ücretsiz ORBITS kazanımı oyunun güç ekonomisine dönüşmemeli; kozmetik seçimi yapmaya yetecek ölçekte olmalı.

### Ödeme ve güven kuralları

- Gerçek ödeme yalnızca App Store / Google Play veya uygun web ödeme sağlayıcısı üzerinden, doğrulanmış sunucu bildirimiyle cüzdana yansıtılır.
- İstemci tek başına ödeme başarılı diyemez; sunucu doğrulaması, idempotency ve ledger kaydı zorunludur.
- Fiyat, para birimi, vergi ve paket miktarı sağlayıcıdan/mağaza yapılandırmasından gelir; kod içinde kalıcı TRY fiyatı yazılmaz.
- Her satın alma için makbuz, sipariş kimliği, iade/iptal ve denetim akışı olmalı.
- Demo ORBITS gerçek cüzdana ve ödeme ortamına karışmamalı.
- ORBITS transfer edilemeyen oyun içi lisans/ürün kredisi olarak tasarlanmalı; gerçek para değeri veya oyuncular arası nakit dönüşümü vaat edilmemeli.
- Ödeme doğrulaması ve mağaza ürünleri test edilmeden gerçek checkout açılmamalı.

## 14. Teknik ve denge kapıları

Her içerik eklenmeden önce:
1. Catalog schema ve veri migrasyonu.
2. Server-side doğrulama, sahiplik, idempotency ve transaction.
3. UI/UX, mobil ve masaüstü kullanılabilirliği, yerelleştirme.
4. Ekonomi ve savaş simülasyonları.
5. 90/180/365/800 günlük uzun dönem simülasyon.
6. Eski hesap ve migration geriye dönük uyumluluğu.
7. Worker restart, aynı görevin iki kere çözülmesi ve kaynak/gemi çoğaltma testleri.
8. Görsel kalite ve performans optimizasyonu.

Her binanın/teknolojinin etkisi tanımlı tavanlara sahip olmalı. Yeni kaynak eklenirse onun üretim zinciri, tüketim noktası ve depolama dengesi aynı PR'da açıklanmalı. Yeni gemi eklenirse en az bir karşı rolü ve en az bir zayıflığı olmalı. Yeni gezegen eklenirse başka bir gezegenin uzmanlığını tamamen anlamsız kılmamalı.

## 15. Uygulama sırası

1. **ORBITS güvenli mağaza revizyonu:** mevcut gerçek ödeme yok; demo/live ayrımı ve pay-to-win ürünlerinin kaldırılması.
2. **Gezegen ve koloni derinliği:** 14 gezegen arketipi, çevre parametreleri ve biyom/uygarlık altyapısı.
3. **Bina genişlemesi:** ilk olarak 9→18, denge doğrulandıktan sonra 18→32.
4. **Araştırma genişlemesi:** 7→18, sonra 18→36; dallar ve uzmanlık seçimleri.
5. **Gemi ve filo:** 6→12, sonra 12→18; her gemiye gerçek operasyon rolü.
6. **Ay/uydu ve savunma:** ayrı altyapı ve karşılıklı etkileşimli sistemler.
7. **Anomali, eser ve megaproje:** kalıcı keşif haritası ve uzun hikâye hedefleri.
8. **800+ gün yatay ustalık:** yeni güç tavanı yerine yeni kararlar, seçenekler, koleksiyonlar ve galaktik miras.

## 16. Kabul kriterleri

- İçerik hedefleri mevcut katalogla çakışmayan, isim/etki/ön koşul/maliyet/süre tanımlı öğelerden oluşur.
- Hiçbir yeni bina, araştırma, gemi veya gezegen diğer seçenekleri otomatik olarak geçersiz kılmaz.
- En az dört geçerli oyun tarzı (ekonomi, savaş, keşif, lojistik/bilim) 90/180/365/800 gün boyunca oynanabilir kalır.
- Solo oyuncu temel araştırma, uygarlık, keşif ve megaproje ilerlemesine erişebilir.
- ORBITS mağazasında satın alınan hiçbir ürün doğrudan hasar, kalkan, üretim, kaynak, araştırma seviyesi, gemi gücü veya galaktik sıralama üstünlüğü vermez.
- Ücretsiz oyuncu ile ücretli oyuncu aynı güç tavanına, gemi istatistiklerine ve temel içeriğe erişebilir.
- Gerçek ödeme kurulana kadar hiçbir endpoint gerçek ödeme alıyor gibi davranmaz.
- Tüm yeni sistemler sezon veya sıfırlama olmadan kalıcı evren verileriyle çalışır.


## 17. Benchmark kaynakları

Bu hedef katalog, OGame'in birebir içerik kopyası değildir; türün oyunculara sunduğu derinlikten ölçülebilir bir eşik alır.

- OGame yaşam formlarının dört ayrı türde toplam 48 özel binaya sahip olduğu bilgisi: [OGame Lifeform Buildings reference](https://ogame.fandom.com/wiki/Lifeform/Buildings).
- OGame'in yaşam formu araştırmalarında 18 yuva ve türlere göre seçenekler bulunduğuna ilişkin 2026 tarihli topluluk FAQ'su: [OGame Lifeforms FAQ](https://forum.origin.ogame.gameforge.com/thread/153-lifeforms-faq/).
- OGame'in 30 Kasım 2026 tarihli Orion duyurusu, farklı görev tipleri ve düşman filolarıyla dalga tabanlı NPC karşılaşmalarının da güncel PvE genişleme alanı olduğunu gösteriyor: [Orion global release announcement](https://board.us.ogame.gameforge.com/index.php?pageNo=2&user-post-list%2F36131-admin-shinesun%2F=).

ORVANTA'nın farkı; daha çok içerik sayısının yanında kalıcı frontier haritası, offline-safe görev protokolleri, çok rollü filo kompozisyonu, gezegen ekolojisi ve 800+ günlük sıfırlamasız uygarlık ilerlemesini tek bir sistemde birleştirmek olmalı.
