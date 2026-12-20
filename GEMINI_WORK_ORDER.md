# ORVANTA — Gemini bağımsız geliştirme iş emri

**Durum:** İzole Gemini dalı oluşturuldu. Bu belge çalışma sözleşmesi ve ayrıntılı teslim planıdır; kodun tamamlandığı veya release onayı verildiği anlamına gelmez.

| Alan | Değer |
|---|---|
| Depo | CrimsBerith/orvanta |
| Gemini dalı | gemini/orvanta-parallel-workstream |
| Sabit başlangıç snapshot'ı | f7928899cd8d409ee9d24537b928c54751ed9e65 |
| Başlangıç kısa SHA | f792889 |
| Entegrasyon hedefi | feature/ogame-planets-moons-balanced |
| İlgili ChatGPT PR | https://github.com/CrimsBerith/orvanta/pull/73 |

Amaç: ChatGPT'nin mevcut OGame, ekonomi, gezegen, ay ve oyun döngüsü geliştirmelerini karıştırmadan Gemini'ye ayrı Git geçmişi, ayrı clone ve ayrı bir çalışma dalı vermek. Gemini'nin ana görevi bağımsız QA, security hardening, veri bütünlüğü, operasyonel güvenilirlik, observability ve release-readiness eksiklerini araştırmak ve yalnızca kendisine tahsis edilen alanlarda düzeltmektir.


## Güncel koordinasyon kararı — 20 Aralık 2026
**Bu bölüm aşağıdaki eski/çelişkili staging-load talimatlarından üstündür.**

- Son doğrulanan Gemini branch head'i: `f5555a7027cfe5e406b358797df184540942a4c7`. Bu head'de uygulama kodu commit'i görünmüyor; üç Gemini branch commit'i iş emri/baseline dokümantasyonu niteliğinde. Unpushed yerel Gemini çalışması GitHub'dan görülemez.
- Gemini branch'i hâlâ `f7928899cd8d409ee9d24537b928c54751ed9e65` snapshot'ına dayanır. Branch'i ChatGPT branch'leriyle otomatik eşitleme, rebase etme veya merge etme.
- PR #74 açık, draft ve merge edilmemiştir. `scripts/staging-load.mjs` route değişikliği ile `tests/staging-harness.test.js` regresyon testi bu PR'da yer alır. `verify-postgres-staging` başarılıdır; 800 günlük job iptal edilmiştir.
- `scripts/staging-load.mjs` ve `tests/staging-harness.test.js` Gemini sahipliğinin dışındadır. Bu iki dosyada değişiklik yapma; PR #74'teki patch'i kopyalama veya cherry-pick etme.
- Gemini branch'inde eski endpoint nedeniyle staging read-load CI'si başarısız görünürse bunu bilinen taban/entegrasyon bağımlılığı olarak raporla. CI eşiklerini veya testleri gevşetme. PR #74'ün hedef dala entegrasyonu ya da ayrı bir senkronizasyon kararı yalnızca koordinatör tarafından verilir.
- Yeni ilk teslimat: kod değişikliği değil; ayrı clone/head doğrulaması, mevcut baseline'ın doğru kaydı, mimari harita, tehdit modeli ve güvenlik risk matrisi. Ardından yalnızca Gemini'ye tahsis edilmiş `src/security.js`, `src/rate-limit.js`, `src/client-ip.js`, `src/validation.js`, `src/invariants.js`, `src/metrics-core.js`, `src/metrics.js` gibi izinli alanlarda, test kanıtıyla küçük ve izole düzeltmelere geç.
- PR #74 veya başka bir ChatGPT dalındaki değişiklikleri Gemini dalına alma. PR hedefi ve sıralaması bu belgedeki branch kurallarıyla aynı kalır; draft PR açılmadan önce dosya çakışması ve base SHA tekrar kontrol edilmelidir.

---

## 0. Gemini için ilk talimat — önce bu bölümü uygula

Bu depoda ChatGPT ve Gemini eş zamanlı çalışacaktır. Görevin ChatGPT'nin mevcut değişikliklerini yeniden yazmak veya onun dalına commit göndermek değildir.

1. Yalnızca gemini/orvanta-parallel-workstream dalında çalış.
2. Kendi çalışma ortamında ayrı clone klasörü oluştur. ChatGPT'nin kullandığı klasörü, worktree'yi veya branch'i kesinlikle kullanma.
3. Depoyu yalnızca aşağıdaki dalı alacak şekilde clone et:

~~~bash
git clone --branch gemini/orvanta-parallel-workstream --single-branch https://github.com/CrimsBerith/orvanta.git orvanta-gemini
cd orvanta-gemini
git status --short --branch
git rev-parse HEAD
git remote -v
~~~

4. Clone sonrasında branch HEAD'inin sabit başlangıç snapshot'ını içerdiğini doğrula. İş emri dosyası ayrı bir commit olarak eklendiğinden HEAD'in başlangıç SHA'sına eşit olması beklenmez:

~~~bash
git cat-file -e f7928899cd8d409ee9d24537b928c54751ed9e65^{commit}
git merge-base --is-ancestor f7928899cd8d409ee9d24537b928c54751ed9e65 HEAD
git log -1 --format='%H %s'
~~~

İlk iki komut hatasız tamamlanmalı; bu, başlangıç snapshot'ının mevcut Gemini dalının geçmişinde olduğunu kanıtlar. Son komut mevcut HEAD'i raporlar.

5. Başlangıç snapshot'ı HEAD'in atası değilse dosya değiştirmeden dur ve branch/head bilgisini raporla. Yanlış tabandan geliştirme yapma.
6. Yalnızca bu belgede Gemini'ye tahsis edilen dosyalarda kod yaz. Yasaklı dosyalar gerekiyorsa düzenleme; gerekçeli entegrasyon önerisi hazırla ve koordinatörden izin iste.
7. Her iş birimi için test yaz, testleri gerçekten çalıştır ve komut/sonuç raporla. Çalıştırılmamış testi geçmiş gibi sunma.
8. Testleri veya oyun denge hedeflerini geçmek için gevşetme, silme, skip etme, eşik yükseltme ya da sahte mock ekleme.
9. Kod, test ve dokümantasyon commit'lerini yalnızca bu dala push et. main, ChatGPT PR #73 head dalı veya onun alt bağımlılık dallarına push yapma.
10. Küçük, anlamlı ve geri alınabilir commit'ler üret. Büyük, denetlenmesi zor tek commit oluşturma.

Gemini'nin ilk teslimatı kod yazmak değil; clone doğrulaması, baseline test özeti, mimari harita, risk listesi ve dosya sahipliği planıdır. Sonra ajanlar paralel çalışabilir.

---

## 1. Dal mimarisi ve ayrışma garantisi

### ChatGPT hattı

ChatGPT'nin mevcut oyun/ekonomi/koloni/gezegen/ay işleri PR #73 ve onun alt bağımlılık zincirinde ilerler. PR #73 mevcut başlangıç noktası:

- Dal: feature/ogame-planets-moons-balanced
- Commit: f7928899cd8d409ee9d24537b928c54751ed9e65
- PR: https://github.com/CrimsBerith/orvanta/pull/73

PR #73'ün değişiklik kümesi 46 dosyadır. Bu iş emri, Gemini'nin o dosyalara doğrudan dokunmasını yasaklar.

### Gemini hattı

Gemini dalı, PR #73 head commit'inin tam snapshot'ından ayrılmıştır. Böylece Gemini:
- PR #73'teki oyun kodunu ve önceki bağımlı değişiklikleri okuyabilir.
- ChatGPT'nin bundan sonraki commit'lerini otomatik olarak içine almaz.
- Kendi commit geçmişini ve diff'ini bağımsız tutar.
- Çalışmasını ayrı bir PR olarak daha sonra PR #73 head dalına sunabilir.

Gemini, geliştirme boyunca ChatGPT dalıyla otomatik eşzamanlama yapmayacak. PR #73 ilerlerse güncel tabanla senkronizasyon yalnızca koordinatör onayıyla, birleştirme öncesinde yapılır. Otomatik rebase/merge yapma.

### Branch ve PR kuralları

- Gemini kod PR'ı açtığında hedef branch feature/ogame-planets-moons-balanced olmalıdır; main hedeflenmeyecektir.
- PR açıklamasında başlangıç SHA, Gemini commit'leri, değişen dosyalar, test kanıtı, riskler ve bilinen eksikler yazılmalıdır.
- Gemini PR'ı ilk açıldığında draft olmalıdır.
- PR #73 ve daha alt OGame bağımlılık PR'ları ana dala girmeden Gemini kodu main'e doğrudan taşınamaz.
- Hiçbir dalı force-push ile yeniden yazma. Rebase gerekiyorsa önce commit kaybı olmadığını doğrula ve koordinatör onayı al.
- GitHub'da mergeable görünmek, testlerin geçtiği veya davranışın güvenli olduğu anlamına gelmez.

---

## 2. Depoda doğrulanan teknik sözleşme

Bu teknik değerler work order hazırlanırken gerçek repo dosyalarından okundu. Dal ilerlerken dosyalar değişirse güncel dosyaları tekrar kontrol et.

### Çalışma ortamı

- Node.js: 22. .nvmrc değeri 22, package.json engines değeri >=22.
- Paket yöneticisi: npm.
- Bağımlılık kurulumu: npm ci; lockfile ile birebir kurulum.
- Veritabanı: yerel geliştirmede PostgreSQL 15+; CI servisi PostgreSQL 16.
- API ve game worker ayrı süreçlerdir. Production'da API içine worker gömülmemelidir.
- Şema migration'larla ve sıralı biçimde ilerler.
- Repo Node.js native test runner kullanır. Yeni test framework'ü getirme.

### Temel doğrulama komutları

~~~bash
npm ci
npm run verify
npm run sim:gate
~~~

npm run verify, statik denetim ve tam unit test paketini çalıştırır. CI kurulumunda bağımlılıklar npm ci --ignore-scripts --no-audit --no-fund komutuyla yüklenir.

PostgreSQL testleri için yalnızca Gemini'ye ait disposable PostgreSQL 16 veritabanı kullan:

~~~bash
npm run db:migrate
ORVANTA_TEST_DATABASE_URL=postgres://... node --test tests/db-*.test.js
~~~

Veritabanı URL'sini veya parolasını kaynak koda, issue'ya, PR açıklamasına ya da test raporuna yazma. Shared staging/production veritabanına test bağlama.

### CI workflow'un gerçek aşamaları

Dosya: .github/workflows/ci.yml

Her pull_request olayı aşağıdaki ana adımları çalıştırır:

1. PostgreSQL 16 test servisini başlatır.
2. Node.js 22 kurar ve lockfile üzerinden bağımlılıkları yükler.
3. npm run verify ile static + unit paketini çalıştırır.
4. npm run sim:gate ile ekonomi/çatışma denge kapısını çalıştırır.
5. Tüm PostgreSQL migration'larını uygular.
6. tests/db-*.test.js PostgreSQL regression paketini çalıştırır.
7. API ve ayrı worker süreçlerini başlatır; DB, schema ve worker readiness bekler.
8. İki hesaplı staging smoke journey çalıştırır.
9. 5 sanal kullanıcılı, 15 saniyelik kısa read-load baseline çalıştırır. CI eşiği: hata oranı en fazla %2, p95 en fazla 5000 ms.
10. 5 sanal kullanıcılı, 3 hesaplı, 20 saniyelik mixed read/write yükü çalıştırır. Eşikler: read p95 en fazla 2000 ms, write p95 en fazla 3000 ms.
11. Chromium bulunabilirliğini doğrular ve desktop/mobile browser onboarding smoke çalıştırır.
12. 200 sanal kullanıcılı, 200 hesaplı, 60 saniyelik mixed yük çalıştırır. Eşikler: hata oranı en fazla %1, read p95 en fazla 750 ms, write p95 en fazla 1500 ms; DB invariants ve due-job kontrolü de yapılır.
13. Ayrı disposable restore veritabanı oluşturur; backup/restore ve veri paritesi testi çalıştırır.
14. Restore edilmiş veritabanında API ve worker başlatıp restore smoke uygular.
15. Docker application image build eder ve test evidence artifact'ini yükler.
16. İkinci job, 800 günlük ekonomi simülasyonunu tek seed ve 30/60/90/180/365/800 checkpoint'leriyle çalıştırır.

### CI timeout sınırları

- verify-postgres-staging job timeout: 25 dakika.
- Long-horizon economy job timeout: 45 dakika.
- Bunlar job timeout değerleridir; GitHub Actions hesap/organizasyon dakika kotasıyla karıştırılmamalıdır.
- Her pull_request olayı tam workflow'u tetikler. Küçük veya docs-only PR'lar bile tam workflow çalıştırabilir. Gereksiz commit/push üretme.
- Bir job'ın pending veya in_progress olması başarı değildir. Yalnızca completed + success sonucu geçmiştir.
- CI başarısızsa logtan gerçek hata nedenini belirle; başarısız testi skip ederek çözüm üretme.

### Branch protection / ruleset bulgusu

Depoda main için aktif ruleset adı main-pr-and-ci olarak doğrulandı. Yalnızca refs/heads/main hedefleniyor. Kurallar:
- Pull request zorunlu.
- Required status check: verify-postgres-staging.
- Stale review'lar yeni push ile geçersizleşir.
- Required review thread'leri çözülmelidir.
- Non-fast-forward ve branch silme engellenir.

Önemli: Bu ruleset Gemini dalını veya feature/ogame-planets-moons-balanced dalını kapsamıyor. Gemini PR'ı yine CI workflow'unu tetikler; ancak main'e özel required status kuralı Gemini'nin hedef dalına otomatik uygulanmaz. Bu nedenle Gemini PR CI'si yeşil olsa bile koordinatör manuel olarak bütün zorunlu testleri ve bağımlılık sırasını onaylamadan merge etme.

Depo connector'ından branch ruleset doğrulanmıştır; hesap/organizasyon seviyesindeki Actions dakika bütçesi veya kalan kullanım kotası bu repo verisinden okunamaz. Bu belgede GitHub Actions dakika kotası uydurulmamıştır.

### Bilinen baseline CI hatası — geçmiş kayıt ve güncel çözüm durumu

PR #73 başlangıç SHA'sı f792889 üzerinde CI #698 (run 50515272666) incelendi. Bu tarihsel koşuda:
- Static + unit: 411 passed, 40 skipped, 0 failed.
- Balance gate: success.
- PostgreSQL migrations: success.
- PostgreSQL regression: 160 passed, 0 skipped, 0 failed.
- API/worker readiness ve two-account staging smoke: success.
- Short read-load baseline: **failed**. Hata oranı 0.0801 (%8.01), CI sınırı %2. Failures listesinde GET /api/seasons/current çağrıları 404 dönüyordu.
- Server route inventory içindeki geçerli endpoint GET /api/universe/current idi.
- Read-load adımından sonraki mixed load, browser, 200-player, backup/restore ve Docker adımları fail-fast nedeniyle skipped kaldı.

**Güncel çözüm:** ChatGPT'nin açık PR #74'ü (head: d928e8c1d365139ee07d502651d22ec4f23db7af; base: feature/ogame-planets-moons-balanced) scripts/staging-load.mjs içindeki eski çağrıyı /api/universe/current olarak değiştirdi ve tests/staging-harness.test.js içine eski endpoint'in bulunmadığını doğrulayan regresyon kontrolleri ekledi. PR #74 CI run 50636693176 içinde verify-postgres-staging işi başarıyla tamamlandı; 800 günlük Long-horizon economy survival işi **cancelled** durumunda kaldı. Dolayısıyla kısa staging/read-load doğrulaması başarılıdır; 800 günlük simülasyon başarılı sayılmaz.

Bu değişiklik PR #74'te bulunur, henüz merge edilmemiştir ve Gemini'nin f792889 tabanlı dalına otomatik olarak dahil değildir. Bu bulgu Gemini'nin yaptığı bir regression değildir; Gemini'nin ilk kod düzeltme görevi de artık değildir. CI eşiklerini, mevcut testleri veya bu load harness dosyasını değiştirerek sonucu yapay biçimde yeşile çevirme.

---

## 3. Dosya sahipliği: Gemini'nin düzenleyebileceği alanlar

### Gemini'nin birincil sahip olduğu mevcut dosyalar

- src/security.js
- src/rate-limit.js
- src/validation.js
- src/client-ip.js
- src/invariants.js
- src/metrics-core.js
- src/metrics.js
- scripts/metrics-report.mjs

**Açık kapsam dışı:** scripts/staging-load.mjs. Bu dosyanın route düzeltmesi PR #74 tarafından yapıldı; Gemini bu dosyayı değiştirmeyecek, aynı düzeltmeyi yeniden commit etmeyecek ve PR #74'ten otomatik cherry-pick/rebase yapmayacak.

Yeni dokümantasyon yalnızca docs/gemini/ altında oluşturulmalıdır.

Yeni unit/static testleri ayrı dosyalar halinde eklenmelidir:
- tests/gemini-*.test.js

Yeni PostgreSQL testleri ayrı dosyalar halinde eklenmelidir:
- tests/db-gemini-*.test.js

DB test adı db-gemini- ile başlamalıdır ki CI'daki node --test tests/db-*.test.js komutuna dahil olsun.

### Gemini'nin dokunmaması gereken alanlar

Aşağıdaki yolları veya davranış alanlarını koordinatörün önceden yazılı onayı olmadan değiştirme:

- PR #73'ün 46 dosyalık değişiklik kümesindeki tüm dosyalar.
- src/server.js ve src/worker.js (entegrasyon noktaları; yalnızca rapor/patch önerisi hazırla).
- src/catalog.js, src/economy.js, src/economy-sim.js, src/combat.js, src/combat-engine.js, src/colonies.js, src/galaxy.js, src/moon-engine.js, src/moon-game.js, src/planet-fields.js, src/research-tree.js.
- migrations/ altındaki tüm dosyalar. Yeni migration üretme; şema değişikliği gerekirse önce ayrı öneri ve geriye uyumluluk planı yaz.
- public/ altındaki tüm dosyalar. UI/görsel tasarım başka workstream'de.
- .github/workflows/ci.yml ve diğer workflow dosyaları.
- package.json ve package-lock.json.
- Mevcut tests/ dosyaları. Mevcut testleri düzenleyerek sonucu değiştirmek yerine ayrı test dosyaları ekle.
- .env, secrets, staging/production config veya canlı player data.

Yasaklı dosyaya dokunma ihtiyacı doğarsa:
1. Sorunu, riski ve etkilenen dosyayı tespit et.
2. Minimal entegrasyon önerisini docs/gemini/proposed-integration/ altında hazırla.
3. Test stratejisini belirt.
4. Kod sahibinin onayını bekle. İzin verilmeden korumalı dosyayı değiştirme.

Bir dosyanın Gemini'ye tahsis edilmesi, güvenle değiştirilebileceği anlamına gelmez. Önce kullanım yerlerini, import yönünü, transaction sınırlarını ve mevcut testleri bul. Büyük refactor, toplu rename, yeni dependency veya davranış değişikliği gerekiyorsa ayrı risk onayı iste.

---

## 4. Gemini için 12 uzman ajanlı çalışma modeli

Ajanlar aynı dosyayı eş zamanlı düzenlemeyecektir. Her ajan kendi raporunu ve dosya bazlı bulgularını koordinatöre verir; tek bir integrator ajan kontrollü şekilde commit eder.

| Ajan | Sorumluluk | Sahiplik / çıktı |
|---|---|---|
| 0. Lead / Integrator | Görevleri ayırır, başlangıç SHA'yı sabitler, diff ve test kanıtlarını birleştirir. | Branch disiplini, PR, final scorecard. |
| 1. Threat Model Reviewer | Trust boundaries, attacker capabilities, abuse cases, residual risk. | docs/gemini/threat-review.md |
| 2. Authentication Reviewer | Scrypt parametreleri, password verification, session tokens, cookie semantics, lockout. | security.js bulguları ve izole testler. |
| 3. Rate Limit Reviewer | Global/per-account/per-address limitleri, atomicity, expiry, cleanup, distributed instances. | rate-limit.js testleri. |
| 4. Proxy / Client IP Reviewer | Trusted proxy parsing, X-Forwarded-For chain, spoofing, IPv4/IPv6 canonicalization. | client-ip.js testleri. |
| 5. Validation Reviewer | JSON body limits, malformed input, string/number/UUID constraints, parser robustness. | validation.js testleri. |
| 6. World Invariant Reviewer | Resource/storage/ship/ledger/claim/wreckage invariants, false positives, scan cost. | invariants.js ve DB tests. |
| 7. Observability Reviewer | Metrics cardinality, latency/error metrics, health readiness, operational dashboards. | metrics-core.js, metrics.js, report script. |
| 8. Reliability Reviewer | Worker/API failure modes, readiness, retries, idempotency and recovery; korumalı dosyalarda read-only. | docs/gemini/reliability-review.md |
| 9. Privacy Reviewer | Data minimization, retention, sensitive logs, account/player export/delete gaps. | docs/gemini/privacy-review.md |
| 10. Supply-chain / Runtime Reviewer | Dependency lock integrity, Docker/runtime assumptions, least privilege, config exposures. | docs/gemini/supply-chain-review.md |
| 11. Adversarial Test Reviewer | Independent test design, parallel request races, malformed inputs, exploit regression tests. | Yeni Gemini test dosyaları. |

Ajan kuralları:
- Her bulgu için dosya, fonksiyon, satır aralığı, yeniden üretilebilir kanıt, etki, olasılık ve önerilen fix yaz.
- Aynı bulguyu farklı isimlerle çoğaltma.
- Bir ajan kodu değiştirmeden önce dosyanın sahibi olan ajanla koordinasyon kur.
- En az bir ajan her fix'i yazan ajandan bağımsız olarak tekrar incelesin.
- Gerçek kullanıcı verisi üzerinde test yapılmaz.
- Kod üretimi, test ve final review aynı ajan tarafından onaylanmış sayılmaz.

---

## 5. Ayrıntılı 25 fazlı plan

Bu iş 2000 anlamsız mikro-faza bölünmeyecektir. 25 kontrol fazı ve her faz içinde somut alt görev kullanılacaktır. Amaç başlık sayısı değil; ölçülebilir davranış, test ve release kanıtı üretmektir.

### Faz 00 — Dal ve çalışma alanı doğrulaması
- Ayrı clone klasörü oluştur.
- Branch adı, remote ve başlangıç SHA'yı doğrula.
- Working tree'nin temiz olduğunu doğrula.
- ChatGPT çalışma kopyasıyla aynı path'i kullanmadığını doğrula.
**Çıkış:** doğru branch, doğru SHA, temiz working tree raporlandı.

### Faz 01 — Baseline test ve runtime kaydı
- Node/npm sürümünü kaydet.
- npm ci, npm run verify ve npm run sim:gate çalıştır.
- Disposable PostgreSQL 16 DB hazırla; migration ve DB testlerini çalıştır.
- Passed/failed/skipped sayılarını, süreyi ve gerçek ilk hatayı raporla.
- Başlangıçtaki CI failure'larını Gemini değişikliğine mal etme.
**Çıkış:** baseline raporu ve tekrar üretilebilir test ortamı.

### Faz 02 — Kod ve bağımlılık haritası
- API giriş noktaları, auth, authorization, rate limit, client IP ve validation call-site'larını çıkar.
- World invariant tetik noktalarını ve worker ilişkisini bul.
- Metrics toplama ve raporlama akışını çıkar.
- Dosya import haritası, sahiplik ve test bağını belgele.
- server/worker entegrasyon noktalarını read-only incele.
**Çıkış:** source-backed architecture map.

### Faz 03 — Threat model ve saldırı yüzeyi
- Browser, API, worker, PostgreSQL, reverse proxy ve operator trust boundary'lerini ayır.
- Unauthenticated, malicious player, alliance member, trusted proxy misconfiguration ve compromised dependency senaryolarını incele.
- IDOR, replay, double spend, race, exhaustion, timing leak, log/PII leak ve rate-limit bypass kapsansın.
- Dokümandaki kontrolü ancak source ve test kanıtı varsa implemented/pass say.
**Çıkış:** severity, evidence, mitigation ve residual risk içeren threat matrix.

### Faz 04 — Authentication ve password safety
- Password hash formatı ve scrypt parametre limitlerini incele.
- Corrupt/imported hash'in sınırsız scrypt maliyeti isteyemediğini test et.
- Unknown email/wrong password farkının hesap varlığını açığa çıkarmadığını değerlendir.
- Login lockout'un email+address çiftine bağlandığını ve reset/expiry davranışını doğrula.
- Paralel başarısız login sayacını test et.
- Timing eşitliğini ölçüm olmadan kesin garanti olarak ilan etme.
**Çıkış:** auth regression testleri, dar fix'ler ve açık residuals.

### Faz 05 — Session ve cookie resilience
- Token entropy, hash-at-rest, expiry, logout ve last_seen update akışını incele.
- Duplicate cookie, malformed percent-encoding, boş değer ve cookie parser edge case'lerini test et.
- Secure, HttpOnly, SameSite ve Path ayarlarını doğrula.
- Aynı session'a paralel logout/request yarışlarını değerlendir.
**Çıkış:** session/cookie edge tests.

### Faz 06 — Distributed rate limit
- İki API/DB client'ın aynı PostgreSQL limitini paylaştığını test et.
- Paralel limit aşımında atomiklik ve sınır davranışını doğrula.
- Fixed-window reset ve Retry-After değerini test et.
- Expired bucket cleanup'ın ağır DELETE üretmediğini ölç.
- Prune hatasının request'e etkisini değerlendir.
- Bucket key'lerinde ham email/IP tutulmadığını doğrula.
**Çıkış:** race/expiry regression testleri ve performans kanıtı.

### Faz 07 — Trusted proxy ve client IP
- IPv4, IPv6, mapped IPv6, bracketed IPv6 ve zone suffix varyantlarını test et.
- Forwarded header'ın sadece TCP peer trusted proxy ise kullanıldığını doğrula.
- X-Forwarded-For zincirini sağdan sola trust boundary ile test et.
- Malformed chain fallback'ini doğrula.
- Kullanıcının sahte header ile başka rate-limit bucket'ına geçemediğini kanıtla.
**Çıkış:** IP parser ve spoofing testleri.

### Faz 08 — Request parsing ve validation
- JSON byte limit: alt sınır, tam sınır, bir byte üstü.
- Empty, malformed, array, primitive ve null body davranışı.
- Unicode, control chars, trim, minimum/maksimum string boyu.
- Safe integer, fractional, NaN, Infinity ve min/max boundary.
- UUID malformed input'un DB'ye ulaşmadan reddedilmesi.
- Chunked request, stream early close ve çok sayıda chunk davranışı.
**Çıkış:** parser/validator regression paketi.

### Faz 09 — Authorization / IDOR read-only audit
- Player-owned row'lar için mutation path owner check'lerini takip et.
- Planet, moon, ship, research, mission, social, trade ve alliance sahipliğini çapraz incele.
- Client-supplied owner/user/empire id'nin server context'i ezemediğini doğrula.
- Seed, cargo, request hash, token, session id gibi secret alanların response'a sızmadığını test et.
- PR #73 alanlarını read-only denetle; o dosyalara kod yazma.
**Çıkış:** her bulguya evidence ve test/patch önerisi.

### Faz 10 — Idempotency, transaction ve race audit
- Client retry, network timeout, worker retry davranışını incele.
- Idempotency key scope, unique constraint ve replay response'u doğrula.
- Resource debit, ship reservation, escrow, claim ve job resolution atomicity testleri.
- Aynı işin iki worker/API instance ile çift çözümlenmediğini test et.
- Rollback sonrası partial mutation kalmadığını doğrula.
**Çıkış:** race matrix ve DB regression testleri.

### Faz 11 — World invariants
- WORLD_INVARIANTS öğelerini gerçek schema ve lifecycle ile karşılaştır.
- Nullable/status alanlarından false positive üretmediğini test et.
- Resource non-negative, storage cap, ship manifest, battle losses, wallet ledger, claim ve wreckage invariants doğrula.
- Eksik planet/moon invariant'ını yalnızca raporla; PR #73 dosyalarına/migration'lara dokunma.
- Her invariant query'nin büyüyen tabloda maliyetini ölç.
**Çıkış:** invariant coverage matrix.

### Faz 12 — PostgreSQL sorgu/lock performansı
- Rate-limit cleanup, invariant scan ve metric query planlarını incele.
- N+1 query, full scan, lock wait ve deadlock belirtilerini araştır.
- EXPLAIN ANALYZE yalnızca disposable DB'de ve temsili seed ile.
- Index/schema değişikliği migration gerektiriyorsa onaysız migration üretme; proposal yaz.
**Çıkış:** query plan, ölçüm, büyüme riski ve öneri.

### Faz 13 — Observability ve metrics
- Request count, response class, latency, 429/5xx, worker heartbeat, queue lag ve DB pool wait metriklerini değerlendir.
- User ID/email/IP/session/secret değerlerini metric label olarak kullanma.
- Cardinality explosion riskini test et.
- p50/p95/p99 hesaplamalarının doğru ve anlaşılır olduğunu doğrula.
- Empty sample, zero, null ve outlier durumlarını test et.
**Çıkış:** metrics regression tests ve operator report.

### Faz 14 — Logs ve alertability
- Password, cookie, Authorization, DB URL, API key veya ham PII loglanmadığını doğrula.
- Public API response'unda stack trace bulunmadığını test et.
- Public ve operator health endpoint bilgi ayrımını incele.
- Stale heartbeat, failed worker cycle ve due-job backlog için alert eşiği öner.
- server.js/worker.js değişikliği gerekiyorsa patch proposal yaz, dosyayı değiştirme.
**Çıkış:** redaction testleri ve alert/runbook önerisi.

### Faz 15 — Privacy ve retention
- Kullanıcı verisi kategorisi ve amacı envanterini çıkar.
- Session, login failure, message, profile, report ve audit log retention'ını source/migration üzerinden doğrula.
- Export/delete akışlarının foreign key/audit ihtiyacıyla tutarlılığını incele.
- Gereksiz PII/IP saklama riskini raporla.
- Hukuki uyumluluk hakkında kesin hüküm verme; onaylanmamış konuları Legal Review Required olarak işaretle.
**Çıkış:** data map, retention gaps, release blockers.

### Faz 16 — Dependency ve supply-chain
- package-lock/package.json tutarlılığı.
- Transitive dependency, lifecycle scripts ve install-time execution riskleri.
- Docker base image ve GitHub Actions action pinning.
- Lisans ve vulnerability scan çıktısı.
- Network'süz scan'i complete scan diye sunma.
- Dependency update gerekiyorsa ayrı proposal üret; lockfile'a onaysız dokunma.
**Çıkış:** inventory, scan yöntemi/tarihi, bulgu ve remediation.

### Faz 17 — Runtime / container / config
- Node 22, non-root container, API-worker separation.
- Production config invalid state testleri.
- Secret/env/port exposure riskleri.
- Local Compose DB'nin loopback-bound kullanımını doğrula.
- Readiness ve graceful shutdown beklentilerini incele.
**Çıkış:** runtime checklist ve kanıt.

### Faz 18 — Abuse / fairness / player impact
- Rate limit'in yeni/aktif oyuncu ve kötü niyetli oyuncuya etkisi.
- Yanlış pozitif lockout ve denial-of-service riski.
- Abuse prevention'ın normal gameplay'i engellemediğini test et.
- Premium/payment üzerinden güvenlik limitlerini aşan bypass bulunmamalı.
- OGame economy/combat/formula değerlerini değiştirme; denge önerisini raporla.
- NPC'ler scripted kalmalı; AI/LLM entegrasyonu ekleme.
**Çıkış:** abuse fairness matrix.

### Faz 19 — Static, unit ve property tests
- Her bug için önce fail eden regression test.
- Input boundary testleri alt/tam/üst sınırı kapsamalı.
- Rate limit ve idempotency concurrency testleri.
- Deterministic seed ve tekrar üretilebilir randomized test raporu.
- Yeni testler Gemini'ye ait dosyalarda olmalı.
- Testleri ikinci ajan bağımsız review etmeli.
**Çıkış:** Gemini unit tests npm run verify içinde otomatik keşfediliyor.

### Faz 20 — PostgreSQL regression tests
- Yeni DB tests: tests/db-gemini-*.test.js.
- Disposable DB helper kullan.
- Testler state paylaşmamalı; cleanup zorunlu.
- Race tests farklı DB client'larıyla yapılmalı.
- Resource conservation, wallet ledger, claim, lock ve retry davranışı DB'de doğrulanmalı.
**Çıkış:** DB testleri node --test tests/db-*.test.js ile geçiyor.

### Faz 21 — Isolated staging ve restore
- CI smoke akışını oku; prod URL/secret kullanma.
- İki disposable test hesabıyla auth/session ve temel API journey'lerini doğrula.
- Confirm env guard'larının zorunlu olduğunu test et.
- Backup/restore yalnızca ayrı disposable DB'ye.
- Restore sonrası row parity ve canary doğrulaması.
- Shared DB üzerinde destructive test yok.
**Çıkış:** izole staging/restore raporu ve veri güvenliği kanıtı.

### Faz 22 — Load ve 800 günlük simülasyon
- scripts/staging-load.mjs veya tests/staging-harness.test.js dosyalarını değiştirme. Eski /api/seasons/current → /api/universe/current düzeltmesi PR #74'te ve regresyon testiyle doğrulanmıştır. Gemini tabanında bu PR henüz bulunmadığı için CI aynı tarihsel read-load hatasını gösterirse bunu bilinen taban sorunu olarak raporla; kendi değişikliğin gibi gösterme ve tekrar düzeltme/cherry-pick yapma.
- Load ve 800 günlük simülasyon incelemesini yalnızca read-only analiz olarak sürdür; test kapsamı ve CI eşikleri değişmeden kalmalıdır.
- CI'daki 200-user/60-second testini 60-minute Beta veya 6-hour Soak ile karıştırma.
- 200-user script yalnızca localhost/127.0.0.1 hedefinde çalıştır.
- LOAD_SPREAD_CLIENT_IPS yalnızca local API testinde; staging/public host üzerinde yasak.
- LOAD_TEST_PLAN.md'deki 50-user/30-minute, 200-user/60-minute, 100-user/6-hour soak, 500-user/5-minute burst değerleri test hedefidir; CI bunların hepsini çalıştırmaz.
- Uzun load testi için izole ortam, test penceresi, stop condition ve DB cleanup önceden tanımlanmalı.
- 800-day ekonomi simülasyonunda threshold, seed sayısı veya horizon düşürme.
- Ekonomi formüllerini Gemini scope dışında değiştirme.
**Çıkış:** CI smoke ile uzun testlerin farkını açıkça gösteren performans raporu.

### Faz 23 — Bağımsız red-team ve regression review
- Kodu yazmayan bir ajan tüm diff'i yeniden okusun.
- Testleri failure mode açısından incele.
- Public response/log alanlarında secret/PII araması.
- SQL injection, parameter misuse, race, TOCTOU, privilege boundary, retry ve exhaustion testleri.
- git diff --check ve tüm test komutları yeniden çalıştırılsın.
**Çıkış:** bağımsız review ve çözülmemiş risk listesi.

### Faz 24 — Merge readiness
- Gemini commit listesi ve başlangıç SHA'dan final head'e diff.
- Değişen her dosya ownership allowlist içinde.
- Prohibited file değişiklikleri geri alınmış veya proposal'a ayrılmış.
- verify, sim gate, DB regression gerçek çıktıları hazır.
- PR CI completed + success olmadan pass iddiası yok.
- PR base feature/ogame-planets-moons-balanced, draft.
- PR body test evidence, known limitations ve rollback planı içeriyor.
**Çıkış:** review edilebilir dar kapsamlı Gemini PR; merge edilmesi zorunlu değil.

---

## 6. Definition of Done

Gemini işi aşağıdakilerin tamamı sağlanmadan bitmiş sayılmaz.

### Kod ve süreç
- [ ] Clone yalnızca Gemini dalında; ChatGPT branch'ine push yok.
- [ ] Başlangıç ve bitiş SHA raporlandı.
- [ ] Değişen bütün dosyalar Gemini ownership alanında.
- [ ] Her commit küçük ve geri alınabilir.
- [ ] Secrets, .env, production data, DB dump veya credentials yok.
- [ ] Yeni dependency/migration/workflow değişikliği yok; varsa önceden onaylandı.
- [ ] Her fix için fail eden test ve geçen regression test var.

### Doğrulama
- [ ] npm ci başarılı.
- [ ] npm run verify başarılı.
- [ ] npm run sim:gate başarılı; denge eşikleri değiştirilmedi.
- [ ] PostgreSQL 16 migration ve DB regression testleri başarılı.
- [ ] Test skip/fail sayıları ve gerekçeleri açık.
- [ ] Browser/staging/load/restore yalnızca güvenli disposable hedefte çalıştırıldı.
- [ ] 800 günlük simülasyon sonucu ayrı gösterildi.
- [ ] Latest head için CI completed + success.

### Güvenlik ve operasyon
- [ ] Auth, session, rate limit, client IP, validation edge cases test edildi.
- [ ] IDOR/owner check audit'i yapıldı.
- [ ] Invariants, idempotency, concurrency ve retry etkileri test edildi.
- [ ] Logs/metrics PII veya secret sızdırmıyor.
- [ ] Query/metric cardinality ve performans riskleri raporlandı.
- [ ] Privacy/retention, supply-chain ve runtime riskleri açıklandı.
- [ ] Release blocker'lar gizlenmedi veya pass olarak etiketlenmedi.

### Teslim
- [ ] Gemini final audit raporu.
- [ ] Ajan başına bulgu listesi ve owner.
- [ ] Dosya bazlı change summary.
- [ ] Test komutları, gerçek sonuçlar ve CI linkleri.
- [ ] Known risks / not tested / external dependencies bölümleri.
- [ ] Ayrı draft PR ve hedef branch doğrulandı.

**%100 hazır ifadesi sıfır bug garantisi değildir.** Bu iş emri tamamlandığında belirtilen risk alanları test edilmiş ve kalan belirsizlikler açıkça raporlanmış olacaktır. Release onayı ayrıca persistent staging, security, privacy/legal, moderation/support ve operasyonel sahiplik gerektirir.

---

## 7. Gemini'nin ChatGPT'ye teslim edeceği rapor formatı

Her milestone sonunda:
1. Milestone/faz numarası.
2. Branch ve başlangıç SHA.
3. İncelenen dosyalar.
4. Değişen dosyalar.
5. Bulgu ID, severity, etki ve yeniden üretim adımları.
6. Kod çözümü ve gerekçesi.
7. Eklenen testler.
8. Çalıştırılan komutların birebir listesi.
9. Passed/failed/skipped sayı ve sonuçları.
10. CI linki ve head SHA.
11. Açık riskler ve test edilmemiş alanlar.
12. Sonraki milestone.

Stack trace, log ve DB satırı paylaşırken token/secret/email/IP/player PII değerlerini maskele.

---

## 8. Gemini için kopyalanabilir ana prompt

Aşağıdaki talimatı Gemini oturumunun ilk prompt'u olarak kullan:

> ORVANTA deposunda bağımsız QA, security hardening ve release-readiness mühendisi olarak çalış. Önce root GEMINI_WORK_ORDER.md dosyasını oku ve hiçbir dosyaya yazmadan clone/branch/head doğrulamasını yap. Yalnızca gemini/orvanta-parallel-workstream dalında ve ayrı clone klasöründe çalış.
>
> ChatGPT aynı depoda PR #73 ve alt bağımlı OGame branch zincirini yürütüyor. ChatGPT dosyalarını veya branch'lerini değiştirme. Gemini file ownership listesi dışına çıkma. PR #73'ün changed file'larına, src/server.js, src/worker.js, migrations, public UI, CI workflow ve package files'a izinsiz dokunma.
>
> 12 uzman ajanı dosya sahipliğiyle ayır. Önce baseline npm ci, npm run verify, npm run sim:gate ve disposable PostgreSQL 16 DB regression çalıştır. Baseline başarısızlıklarını kendi değişikliklerine mal etme. Sonra 25 fazlı plana göre security/auth, distributed rate-limit, trusted proxy/IP, request validation, authorization/IDOR, idempotency/concurrency, world invariants, DB query performance, metrics/logging, privacy/retention, supply-chain ve runtime audit yap.
>
> Her bulguyu source evidence ve tekrarlanabilir testle kanıtla. Her fix için yeni regression testi ekle. Mevcut testleri silme, skip etme veya eşiklerini gevşetme. OGame ekonomi, combat, colony, planet, moon ve NPC davranışını değiştirme; bu workstream gameplay rebalance değildir. AI/LLM veya autonomous NPC ekleme. Yeni dependency veya migration ekleme.
>
> Her faz sonunda rapor gönder. Tek bir integrator commit atsın. PR açılacaksa draft olsun ve base branch feature/ogame-planets-moons-balanced olsun. main'e merge etme. CI job'ları completed + success olmadan pass deme. Son raporda gerçek test kanıtını, kalan riskleri ve not-tested alanları açıkça yaz.
>
> İlk teslimat kod değil; başlangıç SHA doğrulaması + baseline test raporu + mimari harita + risk/ownership matrisi olmalı. Sonra Faz 03'ten itibaren sırayla ilerle.

---

## 9. Koordinatörün son birleştirme protokolü

Gemini işi bitirdiğinde ChatGPT koordinatörü:

1. Gemini branch head ve PR diff'ini indirip inceler.
2. Gemini başlangıç SHA'sının doğru olduğunu doğrular.
3. Changed files listesini ownership allowlist ile karşılaştırır.
4. PR #73 güncel head'i ile Gemini branch ortak tabanını kontrol eder.
5. Aynı dosya veya davranış üzerinde farklı çözümler varsa test/invariant kanıtına göre tek çözüm seçer; körlemesine iki patch'i birleştirmez.
6. Gerekirse Gemini branch'i güncel PR #73 head'iyle kontrollü senkronize eder.
7. Gemini PR'ını yalnızca PR #73 branch tabanına entegre eder; main'e doğrudan merge etmez.
8. PR #73 ve alt bağımlılık zinciri doğrulanmadan nihai main merge yapmaz.
9. İki hattın birleşik tree'sinde tam CI, DB regression, balance gate, 800-day simulation, browser/load/restore/security evidence tekrar doğrulanır.
10. Tek bir ORVANTA final readiness raporunda testler, çözülen riskler ve kalan release blocker'lar toplanır.

**Son kural:** İki ajan hattının aynı anda kod yazması tek başına verimlilik sağlamaz. Verimlilik; sabit başlangıç SHA'sı, ayrı clone, ayrı branch, dosya sahipliği, küçük commit'ler, regression testleri ve kontrollü entegrasyon sayesinde oluşur.
