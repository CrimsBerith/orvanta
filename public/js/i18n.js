// ORVANTA client · Language support. Loaded first, before the other client scripts.
// Static text in index.html carries data-i18n (text) or data-i18n-placeholder keys; t() serves script text.
// data-t (text) and data-t-label (aria-label) mark newer static text that has no translation yet: the English in the page is its fallback.
const I18N={
  en:{
    'lang.label':'Language',
    'top.signOut':'Sign out',
    'auth.title':'Enter the known universe',
    'auth.intro':'Create an account or continue to your empire. This development build uses a local PostgreSQL instance.',
    'auth.register':'Register',
    'auth.signIn':'Sign in',
    'auth.email':'Email',
    'auth.username':'Username',
    'auth.passwordNew':'Password (12+ characters)',
    'auth.password':'Password',
    'auth.createAccount':'Create account',
    'auth.devNotice':'Development environment only. Demo Orbits top-ups are simulated and never charge real money.',
    'create.title':'Choose your homeworld',
    'create.intro':'Your starting planet grants a strategic specialization, not an exclusive class.',
    'create.empireName':'Empire name',
    'create.planetType':'Planet type',
    'create.found':'Found my empire',
    'nav.overview':'Overview',
    'nav.buildings':'Buildings',
    'nav.research':'Research',
    'nav.fleet':'Fleet',
    'nav.combat':'Combat',
    'nav.explore':'Explore',
    'nav.npcContracts':'NPC Missions',
    'nav.pirates':'Pirate Nests',
    'nav.trade':'Trade Routes',
    'nav.diplomacy':'Diplomacy',
    'nav.science':'Science',
    'nav.defense':'Defenses',
    'nav.wreckage':'Wreckage',
    'nav.galaxy':'Galaxy',
    'nav.sectors':'Sector Control',
    'nav.community':'Community',
    'nav.store':'ORBIT Store',
    'overview.npcInbox':'Incoming NPC transmissions',
    'overview.construction':'Active construction',
    'overview.research':'Active research',
    'overview.expeditions':'Recent expeditions',
    'panel.buildings':'Building yard',
    'panel.research':'Research center',
    'panel.fleet':'Slipway & fleet inventory',
    'panel.combat':'PvP Command',
    'panel.explore':'Expedition command',
    'panel.npcContracts':'NPC Fleet Contracts',
    'panel.pirates':'Pirate Nests',
    'panel.trade':'Trade Routes',
    'panel.diplomacy':'Diplomacy',
    'panel.science':'Science',
    'science.intro':'Science is your research. Every research level you finish adds science points to your Empire Level and charts one pirate nest weakness. Research milestones open a discovery chain and side technologies: a trade-off, never a plain gain.',
    'diplomacy.intro':'Send envoys to the three neighbors. A goodwill envoy brings back standing; a treaty envoy brings back an offer you can sign, bargain over or let lapse. Treaties keep convoy lanes safe, lower market prices or share surveys. No alliance needed.',
    'trade.intro':'Buy a good where it is cheap, carry it to a market that wants it and sell it there. Every trade moves the price; prices drift back every few hours and never leave their floor and ceiling. Long, profitable routes draw pirates: an escort or good standing with the buyer lowers the risk.',
    'pirates.intro':'Five nests near your home system grow with your fleet. Clear one for loot; it comes back after a while. Raids are PvE and keep your newcomer protection.',
    'panel.defense':'Planetary Defense',
    'panel.wreckage':'Galactic Wreckage',
    'panel.galaxy':'Haven Reach · Nearby civilizations',
    'panel.sectors':'Sector Control & Megastructures',
    'panel.community':'Galactic Community',
    'panel.store':'ORBIT Commerce',
    'chains.title':'Discovery chains',
    'reputation.title':'Standing with your neighbors',
    'reputation.intro':'Contracts, discovery chains and contact raise your standing. Each tier opens a market discount, harder contracts or a ship-module plan.',
    'chains.intro':'Short stories from your three neighbors. Each step sends one scout; when it returns, choose a careful or a bold answer.',
    'artifacts.title':'Artifacts',
    'artifacts.intro':'Each finished chain finds an artifact with a small passive bonus. Up to three can be equipped at once.'
  },
  tr:{
    'lang.label':'Dil',
    'top.signOut':'Çıkış yap',
    'auth.title':'Bilinen evrene adım at',
    'auth.intro':'Hesap aç ya da imparatorluğuna devam et. Bu geliştirme sürümü yerel bir PostgreSQL kullanır.',
    'auth.register':'Kayıt ol',
    'auth.signIn':'Giriş yap',
    'auth.email':'E-posta',
    'auth.username':'Kullanıcı adı',
    'auth.passwordNew':'Şifre (en az 12 karakter)',
    'auth.password':'Şifre',
    'auth.createAccount':'Hesap oluştur',
    'auth.devNotice':'Yalnızca geliştirme ortamı. Deneme Orbit yüklemeleri sahtedir, gerçek para çekilmez.',
    'create.title':'Ana gezegenini seç',
    'create.intro':'Başlangıç gezegenin stratejik bir uzmanlık verir, seni bir sınıfa kilitlemez.',
    'create.empireName':'İmparatorluk adı',
    'create.planetType':'Gezegen türü',
    'create.found':'İmparatorluğumu kur',
    'nav.overview':'Genel bakış',
    'nav.buildings':'Yapılar',
    'nav.research':'Araştırma',
    'nav.fleet':'Filo',
    'nav.combat':'Savaş',
    'nav.explore':'Keşif',
    'nav.npcContracts':'NPC Görevleri',
    'nav.pirates':'Korsan Yuvaları',
    'nav.trade':'Ticaret Yolları',
    'nav.diplomacy':'Diplomasi',
    'nav.science':'Bilim',
    'nav.defense':'Savunma',
    'nav.wreckage':'Enkaz',
    'nav.galaxy':'Galaksi',
    'nav.sectors':'Sektör Kontrolü',
    'nav.community':'Topluluk',
    'nav.store':'ORBIT Mağazası',
    'overview.npcInbox':'Gelen NPC iletileri',
    'overview.construction':'Süren inşaat',
    'overview.research':'Süren araştırma',
    'overview.expeditions':'Son seferler',
    'panel.buildings':'İnşaat alanı',
    'panel.research':'Araştırma merkezi',
    'panel.fleet':'Kızak ve filo envanteri',
    'panel.combat':'PvP Komutası',
    'panel.explore':'Sefer komutası',
    'panel.npcContracts':'NPC Filo Sözleşmeleri',
    'panel.pirates':'Korsan Yuvaları',
    'panel.trade':'Ticaret Yolları',
    'panel.diplomacy':'Diplomasi',
    'panel.science':'Bilim',
    'science.intro':'Bilim senin araştırmandır. Bitirdiğin her araştırma seviyesi İmparatorluk Seviyene bilim puanı ekler ve bir korsan yuvasının zayıflığını gösterir. Araştırma eşikleri bir keşif zinciri ve yan teknolojiler açar: düz güç değil, her zaman bir takas.',
    'diplomacy.intro':'Üç komşuya elçi gönder. İyi niyet elçisi itibar getirir; anlaşma elçisi imzalayabileceğin, pazarlık edebileceğin ya da geçmeye bırakabileceğin bir teklifle döner. Anlaşmalar konvoy yollarını güvenli tutar, pazar fiyatını düşürür ya da keşif bilgisini paylaştırır. İttifak gerekmez.',
    'trade.intro':'Bir malı ucuz olduğu yerden al, onu isteyen pazara taşı ve orada sat. Her alım satım fiyatı oynatır; fiyatlar birkaç saatte bir olağan düzeyine döner ve tabanla tavanın dışına çıkmaz. Uzun ve kârlı yollar korsanları çeker: eskort ya da alıcıyla iyi ilişki riski düşürür.',
    'pirates.intro':'Ana sisteminin yakınındaki beş yuva filonla birlikte güçlenir. Birini temizle, ganimeti al; yuva bir süre sonra geri gelir. Baskınlar PvE’dir ve yeni oyuncu korumanı bozmaz.',
    'panel.defense':'Gezegen Savunması',
    'panel.wreckage':'Galaktik Enkaz',
    'panel.galaxy':'Haven Reach · Yakın uygarlıklar',
    'panel.sectors':'Sektör Kontrolü ve Megayapılar',
    'panel.community':'Galaktik Topluluk',
    'panel.store':'ORBIT Ticareti',
    'chains.title':'Keşif zincirleri',
    'reputation.title':'Komşularla itibarın',
    'reputation.intro':'Kontratlar, keşif zincirleri ve temaslar itibarını yükseltir. Her kademe pazar indirimi, daha zor kontratlar ya da bir gemi modülü planı açar.',
    'chains.intro':'Üç komşundan kısa hikâyeler. Her adımda bir keşif gemisi gider; döndüğünde temkinli ya da cesur bir yanıt seç.',
    'artifacts.title':'Eserler',
    'artifacts.intro':'Biten her zincir küçük pasif bonuslu bir eser bulur. Aynı anda en fazla üç eser takılabilir.'
  }
};
const LANGUAGES=Object.keys(I18N);
function detectLanguage(){
  let saved=null;try{saved=localStorage.getItem('orvanta.lang')}catch{}
  if(saved&&I18N[saved])return saved;
  const nav=(navigator.language||'').toLowerCase();
  return nav.startsWith('tr')?'tr':'en';
}
let currentLanguage=detectLanguage();
// t(key, englishFallback, vars) or t(key, vars): the current language's text, else English, else the fallback.
// {name} slots are filled from vars.
function t(key,fallback,vars){
  if(fallback&&typeof fallback==='object'){vars=fallback;fallback=undefined;}
  vars=vars||{};
  const text=(I18N[currentLanguage]&&I18N[currentLanguage][key])??I18N.en[key]??fallback??key;
  return String(text).replace(/\{(\w+)\}/g,(match,name)=>Object.hasOwn(vars,name)?String(vars[name]):match);
}
function applyI18n(root=document){
  root.querySelectorAll('[data-i18n]').forEach(el=>{el.textContent=t(el.dataset.i18n)});
  root.querySelectorAll('[data-i18n-placeholder]').forEach(el=>{el.setAttribute('placeholder',t(el.dataset.i18nPlaceholder))});
  root.querySelectorAll('[data-t]').forEach(el=>{if(el.dataset.tEn===undefined){el.dataset.tEn=el.textContent;}el.textContent=t(el.dataset.t,el.dataset.tEn)});
  root.querySelectorAll('[data-t-label]').forEach(el=>{if(el.dataset.tLabelEn===undefined){el.dataset.tLabelEn=el.getAttribute('aria-label')||'';}el.setAttribute('aria-label',t(el.dataset.tLabel,el.dataset.tLabelEn))});
  document.documentElement.lang=currentLanguage;
  const select=document.getElementById('languageSelect');if(select)select.value=currentLanguage;
}
function setLanguage(lang){
  if(!I18N[lang])return;
  currentLanguage=lang;
  try{localStorage.setItem('orvanta.lang',lang)}catch{}
  applyI18n();
  // Script-drawn screens (numbers, dates, button labels) are drawn again in the new language.
  if(typeof globalThis.onLanguageChanged==='function')globalThis.onLanguageChanged();
}
(function initI18n(){
  const select=document.getElementById('languageSelect');
  if(select)select.onchange=()=>setLanguage(select.value);
  applyI18n();
})();
