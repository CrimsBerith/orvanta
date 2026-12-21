// ORVANTA client · Galaxy map, NPC contact and the ORBIT store.
// Classic script: shares globals with the other client scripts, loaded in index.html order (plan item C5).

function galaxyMapMarkup(systems,counts){
  const points=(Array.isArray(systems)?systems:[]).filter(system=>system&&system.x!=null&&system.y!=null).map(system=>({...system,x:Number(system.x),y:Number(system.y)})).filter(system=>Number.isFinite(system.x)&&Number.isFinite(system.y));
  if(!points.length){return'';}
  const minX=Math.min(...points.map(system=>system.x)),maxX=Math.max(...points.map(system=>system.x));
  const minY=Math.min(...points.map(system=>system.y)),maxY=Math.max(...points.map(system=>system.y));
  const centerX=(minX+maxX)/2,centerY=(minY+maxY)/2;
  const span=Math.max(1,maxX-minX,maxY-minY),scale=420/span;
  const selected=currentPlanet();
  const occupiedForCards=points.filter(system=>Array.isArray(system.planets)&&system.planets.length>0).slice(0,30);
  const cardCoordinates=new Set(occupiedForCards.map(system=>`${system.x}:${system.y}`));
  const coarsePointer=window.matchMedia?.('(pointer: coarse)').matches===true;
  const galaxyHostWidth=Math.max(280,document.querySelector('#galaxyMap')?.getBoundingClientRect().width||360);
  const mapPixelsPerUnit=galaxyHostWidth/900;
  const touchTargetRadius=27/mapPixelsPerUnit;
  const touchTargetCoordinates=new Set();
  if(coarsePointer){
    const candidates=[...occupiedForCards].sort((a,b)=>{
      const priority=system=>{
        const isCurrent=Number(selected?.system_x)===system.x&&Number(selected?.system_y)===system.y;
        if(isCurrent){return 0;}
        return system.planets.some(planet=>planet.empire?.ownerType==='player')?1:system.planets.some(planet=>planet.empire?.isNpc)?2:3;
      };
      return priority(a)-priority(b);
    });
    for(const system of candidates){
      const x=450+(system.x-centerX)*scale,y=280-(system.y-centerY)*scale;
      const spaced=[...touchTargetCoordinates].every(coordinates=>{
        const [targetX,targetY]=coordinates.split(':').map(Number);
        const otherX=450+(targetX-centerX)*scale,otherY=280-(targetY-centerY)*scale;
        return Math.max(Math.abs(x-otherX),Math.abs(y-otherY))*mapPixelsPerUnit>=56;
      });
      if(!touchTargetCoordinates.size||spaced){touchTargetCoordinates.add(`${system.x}:${system.y}`);}
    }
  }
  const pointMarkup=points.map(system=>{
    const planets=Array.isArray(system.planets)?system.planets:[];
    const hasPlayer=planets.some(planet=>planet.empire?.ownerType==='player');
    const hasNpc=planets.some(planet=>planet.empire?.isNpc||planet.empire?.ownerType==='npc');
    const hasUnclaimed=planets.some(planet=>!planet.empire);
    const isCurrent=Number(selected?.system_x)===system.x&&Number(selected?.system_y)===system.y;
    const coordinates=`${system.x}:${system.y}`;
    const canOpen=cardCoordinates.has(coordinates);
    const isTouchTarget=coarsePointer&&touchTargetCoordinates.has(coordinates);
    const isInteractive=canOpen&&(!coarsePointer||isTouchTarget);
    const kind=isCurrent?'current':hasPlayer&&hasNpc?'shared':hasPlayer?'player':hasNpc?'npc':hasUnclaimed?'unclaimed':'quiet';
    const radius=isCurrent?8:planets.length?5.5:2.15;
    const x=450+(system.x-centerX)*scale,y=280-(system.y-centerY)*scale;
    const markerKey=kind==='quiet'?'empty':kind;
    const markerLabel=t('galaxy.map.legend.'+markerKey,kind==='shared'?'Player + NPC system':kind==='unclaimed'?'Unclaimed colony':kind);
    const title=t('galaxy.map.point','{name} · {x}:{y} · {planets} planets',{name:system.name||t('galaxy.unknownSystem','Unknown system'),x:String(system.x),y:String(system.y),planets:fmt(planets.length)})+' · '+markerLabel;
    const actionLabel=isInteractive?t('galaxy.map.openPoint','{name} · {coordinates} · {action}',{name:system.name||t('galaxy.unknownSystem','Unknown system'),coordinates,action:t('galaxy.map.openAction','Open system details')}):'';
    const markerClass=`galaxy-map-point galaxy-map-point--${kind}${isInteractive?' galaxy-map-point--interactive':''}`;
    const hitRadius=isTouchTarget?touchTargetRadius:radius;
    return `<circle class="${markerClass}" cx="${x.toFixed(2)}" cy="${y.toFixed(2)}" r="${radius}"${isInteractive&&!isTouchTarget?` role="button" tabindex="0" focusable="true" aria-label="${esc(actionLabel)}" data-galaxy-jump="${coordinates}"`:''}><title>${esc(title)}</title></circle>${isTouchTarget?`<circle class="galaxy-map-point galaxy-map-point--interactive galaxy-map-touch-target" cx="${x.toFixed(2)}" cy="${y.toFixed(2)}" r="${hitRadius.toFixed(2)}" fill="transparent" stroke="transparent" pointer-events="all" role="button" tabindex="0" focusable="true" aria-label="${esc(actionLabel)}" data-galaxy-jump="${coordinates}"><title>${esc(actionLabel)}</title></circle>`:''}`;
  }).join('');
  const selectedPoint=points.find(system=>Number(selected?.system_x)===system.x&&Number(selected?.system_y)===system.y);
  const selectedRing=selectedPoint?`<circle cx="${(450+(selectedPoint.x-centerX)*scale).toFixed(2)}" cy="${(280-(selectedPoint.y-centerY)*scale).toFixed(2)}" r="13" class="galaxy-map-center-ring"/>`:'';
  const stars=Array.from({length:48},(_,i)=>{
    const x=(i*173+61)%860+20,y=(i*97+19)%520+20,r=i%9===0?1.6:.85,opacity=i%5===0?.48:.22;
    return `<circle cx="${x}" cy="${y}" r="${r}" fill="#c3e7f4" opacity="${opacity}"/>`;
  }).join('');
  const title=t('galaxy.map.title','Nearby star map');
  const summary=t('galaxy.map.summary','{total} systems · {occupied} occupied planets',{total:fmt(counts?.systems??points.length),occupied:fmt(counts?.occupiedPlanets??0)});
  return `<article class="galaxy-map-card">
    <div class="galaxy-map-heading"><div><span class="galaxy-map-kicker">${esc(t('galaxy.map.kicker','SECTOR SCAN'))}</span><h3>${esc(title)}</h3></div><span class="galaxy-map-summary">${esc(summary)}</span></div>
    <svg class="galaxy-map-svg" viewBox="0 0 900 560" role="group" aria-label="${esc(t('galaxy.map.aria','Nearby galaxy star map'))}">
      <title>${esc(title)}</title>
      <desc>${esc(summary)}</desc>
      <defs>
        <radialGradient id="galaxy-map-nebula" cx="50%" cy="50%" r="70%"><stop offset="0" stop-color="#1b5368" stop-opacity=".45"/><stop offset=".55" stop-color="#102c49" stop-opacity=".18"/><stop offset="1" stop-color="#071321" stop-opacity="0"/></radialGradient>
        <pattern id="galaxy-map-grid" width="40" height="40" patternUnits="userSpaceOnUse"><path d="M40 0H0V40" fill="none" stroke="#83a9c0" stroke-opacity=".11" stroke-width="1"/></pattern>
        
      </defs>
      <rect width="900" height="560" rx="12" fill="#06111d"/>
      <rect width="900" height="560" rx="12" fill="url(#galaxy-map-nebula)"/>
      <rect width="900" height="560" rx="12" fill="url(#galaxy-map-grid)"/>
      <g class="galaxy-map-rings"><circle cx="450" cy="280" r="70"/><circle cx="450" cy="280" r="140"/><circle cx="450" cy="280" r="210"/><path d="M450 24V536M24 280H876"/></g>
      <g class="galaxy-map-starfield">${stars}</g>
      ${selectedRing}
      <g class="galaxy-map-points">${pointMarkup}</g>
      <g class="galaxy-map-axis"><text x="28" y="30">X · ${esc(String(minX))}–${esc(String(maxX))}</text><text x="872" y="30" text-anchor="end">Y · ${esc(String(minY))}–${esc(String(maxY))}</text></g>
    </svg>
    <div class="galaxy-map-legend">
      <span class="galaxy-map-legend-item"><i class="galaxy-map-legend-dot is-current"></i>${esc(t('galaxy.map.legend.current','Selected system'))}</span>
      <span class="galaxy-map-legend-item"><i class="galaxy-map-legend-dot is-player"></i>${esc(t('galaxy.map.legend.player','Player empire'))}</span>
      <span class="galaxy-map-legend-item"><i class="galaxy-map-legend-dot is-npc"></i>${esc(t('galaxy.map.legend.npc','Scripted NPC'))}</span>
      <span class="galaxy-map-legend-item"><i class="galaxy-map-legend-dot is-shared"></i>${esc(t('galaxy.map.legend.shared','Player + NPC system'))}</span>
      <span class="galaxy-map-legend-item"><i class="galaxy-map-legend-dot is-unclaimed"></i>${esc(t('galaxy.map.legend.unclaimed','Unclaimed colony'))}</span>
      <span class="galaxy-map-legend-item"><i class="galaxy-map-legend-dot is-quiet"></i>${esc(t('galaxy.map.legend.empty','Unoccupied system'))}</span>
    </div>
    ${coarsePointer?`<p class="galaxy-map-touch-hint">${esc(t('galaxy.map.touchHint','Tap spaced markers to open their system cards. Dense clusters remain listed below.'))}</p>`:''}
  </article>`;
}

function bindGalaxyMapNavigation(){
  document.querySelectorAll('#galaxyMap .galaxy-map-point[data-galaxy-jump]').forEach(point=>{
    const jumpToSystem=()=>{
      const coordinates=point.dataset.galaxyJump;
      const card=Array.from(document.querySelectorAll('#galaxySystems .system-card')).find(item=>item.dataset.systemCoordinates===coordinates);
      if(!card){return;}
      const reduceMotion=window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
      card.scrollIntoView({behavior:reduceMotion?'auto':'smooth',block:'center',inline:'nearest'});
      if(!reduceMotion){
        card.classList.remove('is-map-target');
        void card.offsetWidth;
        card.classList.add('is-map-target');
        card.addEventListener('animationend',()=>card.classList.remove('is-map-target'),{once:true});
      }
    };
    point.addEventListener('click',jumpToSystem);
    point.addEventListener('keydown',event=>{
      if(event.key==='Enter'||event.key===' '){event.preventDefault();jumpToSystem();}
    });
  });
}

let lastGalaxyMapLayoutKey = '';

function galaxyMapLayoutKey(){
  const coarsePointer=window.matchMedia?.('(pointer: coarse)').matches===true;
  const hostWidth=Math.max(280,document.querySelector('#galaxyMap')?.getBoundingClientRect().width||360);
  return (coarsePointer?'coarse':'fine')+':'+Math.round(hostWidth);
}

// Pointer capability can change after the map has rendered (for example when a browser
// enters mobile touch emulation or a device is connected to a touch display). Rebuild only
// the map SVG so small desktop-only points do not remain keyboard buttons on touch screens.
function refreshGalaxyMapInputMode(){
  const host=document.querySelector('#galaxyMap');
  const current=host?.querySelector('.galaxy-map-card');
  if(!current||!state.galaxy){return;}
  const nextKey=galaxyMapLayoutKey();
  if(nextKey===lastGalaxyMapLayoutKey){return;}
  lastGalaxyMapLayoutKey=nextKey;
  current.outerHTML=galaxyMapMarkup(state.galaxy.systems||[],state.galaxy.counts);
  bindGalaxyMapNavigation();
}

const coarsePointerMedia=window.matchMedia?.('(pointer: coarse)');
coarsePointerMedia?.addEventListener?.('change',refreshGalaxyMapInputMode);
window.addEventListener('resize',refreshGalaxyMapInputMode);

const NPC_ART_TYPES=new Set(['asterion_compact','helion_exchange','veyra_survey_union']);
const NPC_ART_FALLBACK_SYMBOLS={asterion_compact:'building-deep_bore',helion_exchange:'nav-trade',veyra_survey_union:'nav-explore'};
function npcArtUrl(handle){const safeHandle=NPC_ART_TYPES.has(handle)?handle:'asterion_compact';return `/icons/npcs/npc-faction-artwork.svg#${safeHandle}`;}
function npcArtMarkup(npc){
  const safeHandle=NPC_ART_TYPES.has(npc?.handle)?npc.handle:'asterion_compact';
  const fallback=NPC_ART_FALLBACK_SYMBOLS[safeHandle]||'nav-overview';
  return `<span class="npc-art-frame npc-art-${safeHandle}" aria-hidden="true"><svg class="npc-art-fallback" viewBox="0 0 24 24" focusable="false"><use href="/icons/orvanta-sprite.svg#${fallback}"></use></svg><svg class="npc-art-image" viewBox="0 0 512 512" focusable="false" aria-hidden="true"><use href="${npcArtUrl(safeHandle)}" width="512" height="512"></use></svg></span>`;
}

async function renderGalaxy(){
  try{
    const [galaxy,npcResult,feedResult,marketResult,playerResult]=await Promise.all([
      api('/api/galaxy/nearby?radius=12'),api('/api/galaxy/npcs'),api('/api/galaxy/feed?limit=25'),api('/api/market/npc-offers'),api('/api/galaxy/players')
    ]);
    state.galaxy=galaxy;state.npcs=npcResult.npcs||[];
    $('galaxyCounts').innerHTML=[[t('galaxy.count.systems','Systems'),galaxy.counts.systems],[t('galaxy.count.occupied','Occupied planets'),galaxy.counts.occupiedPlanets],[t('galaxy.count.npcEmpires','NPC empires'),galaxy.counts.npcEmpires],[t('galaxy.count.playerEmpires','Player empires'),galaxy.counts.playerEmpires]].map(([label,value])=>`<div class="resource"><span>${esc(label)}</span><b>${fmt(value)}</b></div>`).join('');
    const occupied=(galaxy.systems||[]).filter(system=>system.planets.length).slice(0,30);
    $('galaxyMap').innerHTML=galaxyMapMarkup(galaxy.systems||[],galaxy.counts);
    $('galaxySystems').innerHTML=occupied.map(system=>`<article class="system-card" data-system-coordinates="${system.x}:${system.y}"><div class="row"><h3><span class="system-star"></span>${esc(system.name)}</h3><span class="tag">${system.x}:${system.y}</span></div><div class="muted small">${esc(system.sector)} · ${esc(t('galaxy.starLine','{star} class star · danger {danger}',{star:system.starClass,danger:system.dangerLevel}))}</div>${system.planets.map(planet=>`<div class="planet-chip"><div class="row"><b>${esc(planet.name)}</b><span class="tag">${esc(planetTypeName(planet.type))}</span></div><div class="small muted">${esc(t('galaxy.slot','Slot {slot}',{slot:planet.slot}))}${planet.empire?` · ${esc(planet.empire.name)}`:` · ${esc(t('galaxy.unclaimed','Unclaimed'))}`}</div>${planet.empire?.isNpc?`<span class="npc-badge">● ${esc(t('galaxy.npcScripted','NPC · SCRIPTED'))}</span>`:planet.empire?.ownerType==='player'?`<span class="tag">${esc(t('galaxy.playerEmpire','PLAYER EMPIRE'))}</span>`:''}</div>`).join('')}</article>`).join('')||`<p class="muted">${esc(t('galaxy.noSystems','No occupied systems in this radius yet.'))}</p>`;
    bindGalaxyMapNavigation();
    lastGalaxyMapLayoutKey=galaxyMapLayoutKey();
    $('playerDirectory').innerHTML=(playerResult.players||[]).map(player=>`<article class="card"><div class="row"><h3>${esc(player.name)}</h3><span class="tag">${esc(t('galaxy.playerEmpire','PLAYER EMPIRE'))}</span></div><p class="muted small">${esc(player.display_name||player.username)} · @${esc(player.username)}</p><p class="muted small">${esc(player.home_planet)} · ${esc(planetTypeName(player.planet_type))}</p><div class="small">${esc(t('galaxy.playerLine','Coordinates {x}:{y} · {count} colonies',{x:player.system_x,y:player.system_y,count:fmt(player.colony_count)}))}</div><div class="actions" style="margin-top:8px"><button data-view-player="${esc(player.username)}" aria-label="${esc(t('galaxy.viewProfileNamed','View the profile of @{name}',{name:player.username}))}">${esc(t('galaxy.viewProfile','View profile'))}</button><button data-quick-friend="${esc(player.username)}" aria-label="${esc(t('galaxy.addFriendNamed','Add @{name} as a friend',{name:player.username}))}">${esc(t('galaxy.addFriend','Add friend'))}</button></div></article>`).join('')||`<p class="muted">${esc(t('galaxy.noPlayers','No other player empires in the nearby sector yet.'))}</p>`;
    $('npcDirectory').innerHTML=state.npcs.map(npc=>`<article class="card npc-card"><div class="npc-card-heading">${npcArtMarkup(npc)}<div class="npc-card-heading-copy"><div class="row"><h3>${esc(npc.name)}</h3><span class="npc-badge">${esc(t('galaxy.npcScripted','NPC · SCRIPTED'))}</span></div><p class="muted small">${esc(srv('srv.npc.'+npc.handle+'.tagline',npc.tagline))}</p></div></div><div class="small">${esc(t('npc.archetype.'+npc.archetype,npc.archetype))} · ${esc(npc.planet_name||t('galaxy.unknownHomeworld','Unknown homeworld'))} · ${npc.system_x}:${npc.system_y}</div><div class="relation">${esc(t('galaxy.relation','Relation: {status} ({score})',{status:statusText(npc.relation_status),score:fmt(npc.relation_score)}))}</div><div class="npc-actions">${[['greeting','Greet'],['trade_inquiry','Trade'],['research_inquiry','Research'],['non_aggression','Non-aggression']].map(([kind,label])=>`<button data-npc="${esc(npc.id)}" data-kind="${kind}" aria-label="${esc(`${t('galaxy.npc.'+kind,label)}: ${npc.name}`)}">${esc(t('galaxy.npc.'+kind,label))}</button>`).join('')}</div></article>`).join('')||`<p class="muted">${esc(t('galaxy.noNpcs','No nearby NPC neighbors found.'))}</p>`;
    document.querySelectorAll('#npcDirectory .npc-art-image use').forEach(use=>{use.addEventListener('error',()=>use.closest('.npc-art-frame')?.classList.add('is-fallback'),{once:true});});
    // Up to five lots per trade (the server's limit), never more than the offer still has.
    setHtmlKeepingInputs($('npcMarketOffers'),(marketResult.offers||[]).map(offer=>{
      const lots=Math.max(0,Math.min(5,Number(offer.stock_remaining)||0));
      const options=Array.from({length:lots},(_,i)=>`<option value="${i+1}">${i+1}</option>`).join('');
      return `<article class="card" data-offer-card="${esc(offer.id)}"><div class="row"><h3>${esc(offer.npc_name)}</h3><span class="npc-badge">${esc(t('market.badge','NPC MARKET'))}</span></div><div class="market-line"><b class="green">+${fmt(offer.give_amount)} ${esc(unitName(offer.give_resource))}</b><span class="muted">${esc(t('market.for','for'))}</span><b class="gold">${offer.yourPrice!=null&&offer.yourPrice<offer.want_amount?`<s class="muted">${fmt(offer.want_amount)}</s> ${fmt(offer.yourPrice)}`:fmt(offer.want_amount)} ${esc(unitName(offer.want_resource))}</b></div><p class="muted small">${esc(t('market.lotsLeft','{count} lots available · valid until',{count:fmt(offer.stock_remaining)}))} ${whenHtml(offer.expires_at)} · ${esc(t('market.tradedAt','traded at {planet}',{planet:currentPlanet()?.name||''}))}</p>${lots?`<div class="row"><label for="offer-lots-${esc(offer.id)}" class="small">${esc(t('market.lots','Lots'))}</label><select id="offer-lots-${esc(offer.id)}" data-offer-lots style="max-width:80px">${options}</select><button data-offer="${esc(offer.id)}" aria-label="${esc(t('market.acceptNamed','Accept the offer from {npc}',{npc:offer.npc_name}))}">${esc(t('market.accept','Accept'))}</button></div>`:''}</article>`;
    }).join('')||emptyState(t('market.none','No NPC offers available right now.')));
    $('galaxyFeed').innerHTML=(feedResult.events||[]).map(event=>`<p><span class="npc-badge">${esc(t('galaxy.npcBadge','NPC'))}</span> <b>${esc(event.empire_name)}</b> · ${esc(event.headline)}<br><span class="muted">${esc(event.narrative)}</span> <span class="muted">${whenHtml(event.created_at)}</span></p>`).join('')||emptyState(t('galaxy.noSignals','No recent signals.'));
    document.querySelectorAll('[data-npc]').forEach(button=>{button.onclick=()=>contactNpc(button.dataset.npc,button.dataset.kind);});
    document.querySelectorAll('[data-quick-friend]').forEach(button=>{button.onclick=()=>quickFriendRequest(button.dataset.quickFriend);});
    document.querySelectorAll('[data-view-player]').forEach(button=>{button.onclick=()=>viewPublicProfile(button.dataset.viewPlayer);});
    document.querySelectorAll('[data-offer]').forEach(button=>{button.onclick=()=>acceptNpcOffer(button.dataset.offer);});
  }catch(error){loadFailed('galaxySystems',error,renderGalaxy)}
}
// Scripted NPC replies arrive as "<NPC>: <fixed line> (Scripted NPC message.)"; the fixed line is matched to its translation.
function npcReplyText(text,npc){
  let body=String(text||'');
  if(npc&&body.startsWith(npc+': ')){body=body.slice(npc.length+2);}
  const note=' (Scripted NPC message.)',scripted=body.endsWith(note);
  if(scripted){body=body.slice(0,-note.length);}
  body=body||'Signal received.';
  const out=srv(null,body);
  return scripted?`${out} ${t('npc.scriptedNote','(Scripted NPC message.)')}`:out;
}
async function quickFriendRequest(username){try{const r=await api('/api/social/friends/requests',{method:'POST',body:JSON.stringify({username})});toast(r.status==='accepted'?t('community.nowFriends','You are now friends.'):t('community.requestSent','Friend request sent.'));if(state.tab==='community'){await renderCommunity();}if(state.tab==='galaxy'){await renderGalaxy()}}catch(e){toast(e.message,true)}}
async function contactNpc(npcId,interactionType){
  try{const result=await api(`/api/npcs/${npcId}/interactions`,{method:'POST',idempotent:true,body:JSON.stringify({interactionType})});const npc=result.npc?.name||t('galaxy.npcBadge','NPC');const relation=result.relation||{};toast(`${npc}: ${npcReplyText(result.interaction?.response_text,npc)}`);log(t('galaxy.relationLog','{npc} relation {status} ({score})',{npc,status:relation.status?statusText(relation.status):'',score:relation.score??'—'}));await renderGalaxy();}
  catch(error){toast(error.message,true)}
}
async function acceptNpcOffer(offerId){
  try{
    const card=document.querySelector(`[data-offer-card="${CSS.escape(offerId)}"]`);
    const quantity=Number(card?.querySelector('[data-offer-lots]')?.value||1);
    const result=await api(`/api/market/npc-offers/${offerId}/accept`,{method:'POST',idempotent:true,body:JSON.stringify({quantity,planetId:currentPlanet()?.id})});
    toast(t('market.doneAt','NPC trade complete at {planet} · received {amount} {resource}',{planet:currentPlanet()?.name||'',amount:fmt(result.receipt.received_amount),resource:unitName(result.receipt.received_resource)}));
    clearTouched(card);
    await refresh();if(state.tab!=='galaxy'){await renderGalaxy();}
  }
  catch(error){toast(error.message,true)}
}
async function renderStore(){
  try{
    const [catalog,wallet]=await Promise.all([api('/api/store/catalog'),api('/api/wallet')]);
    state.catalog=catalog;state.wallet=wallet;
    const balance=Number(wallet.wallet.balance||0);
    $('storeBalance').textContent=fmt(balance);$('walletMode').textContent=t('store.mode.'+wallet.wallet.mode,wallet.wallet.mode);
    $('topupCards').innerHTML=(catalog.topups||[]).map(p=>`<article class="card"><h3>${esc(srv('srv.topup.'+p.id,p.name))}</h3><div class="gold"><b>${esc(t('store.orbitsAmount','{amount} Orbits',{amount:fmt(p.orbits)}))}</b></div><p class="muted small">${esc(String(p.priceLabel||'').replace('(illustrative)',t('store.illustrative','(illustrative)')))}</p><button data-topup="${esc(p.id)}" aria-label="${esc(t('store.topupNamed','Simulate the top-up: {name}',{name:srv('srv.topup.'+p.id,p.name)}))}" ${wallet.wallet.mode!=='DEMO'?'disabled':''}>${esc(t('store.topup','Simulate top-up'))}</button></article>`).join('')||emptyState(t('store.noTopups','No top-ups are offered right now.'));
    // A product the wallet cannot pay for is shown with its shortfall and cannot be bought.
    $('productCards').innerHTML=(catalog.products||[]).map(p=>{
      const price=Number(p.priceOrbits||0),short=price>balance;
      return `<article class="card"><div class="row"><h3>${esc(srv('srv.product.'+p.id,p.name))}</h3><span class="tag">${esc(t('store.category.'+p.category,p.category))}</span></div><div class="gold"><b>${fmt(price)} ◈</b></div><p class="muted small">${esc(t('store.effect.'+p.effect.type,p.effect.type.replaceAll('_',' ')))}</p>${short?`<p class="small danger">${esc(t('store.short','You need {missing} more Orbits.',{missing:fmt(price-balance)}))}</p>`:''}<button data-product="${esc(p.id)}" aria-label="${esc(t('store.buyNamed','Buy {name} for {price} Orbits',{name:srv('srv.product.'+p.id,p.name),price:fmt(price)}))}" ${short?'disabled':''}>${esc(t('store.purchase','Purchase'))}</button></article>`;
    }).join('')||emptyState(t('store.noProducts','No products are offered right now.'));
    $('walletLedger').innerHTML=(wallet.ledger||[]).map(l=>`<p>${esc(t('store.entry.'+l.entry_type,String(l.entry_type||'').replaceAll('_',' ')))} · <b class="${Number(l.delta)>=0?'green':'gold'}">${Number(l.delta)>0?'+':''}${fmt(l.delta)}</b> · ${esc(t('store.balance','balance'))} ${fmt(l.balance_after)} · ${esc(fmtDateTime(l.created_at))}</p>`).join('')||esc(t('store.noLedger','No transactions yet.'));
    document.querySelectorAll('[data-topup]').forEach(b=>{b.onclick=()=>doTopup(b.dataset.topup);});
    document.querySelectorAll('[data-product]').forEach(b=>{b.onclick=()=>doPurchase(b.dataset.product);});
  }catch(e){loadFailed('productCards',e,renderStore)}
}
async function doTopup(id){
  try{
    const offer=state.catalog?.topups?.find(x=>String(x.id)===String(id));
    if(!confirm(t('store.confirmTopup','Add {orbits} demo Orbits to your wallet? This top-up is simulated and charges no money.',{orbits:fmt(offer?.orbits)}))){return;}
    const result=await api(`/api/dev/topups/${id}`,{method:'POST',idempotent:true,body:'{}'});
    toast(t('store.credited','Demo credit +{orbits} Orbits. No payment taken.',{orbits:fmt(result.credited)}));
    await refresh();if(state.tab!=='store'){await renderStore();}
  }catch(e){toast(e.message,true)}
}
async function doPurchase(id){
  try{
    const p=currentPlanet();
    const product=state.catalog?.products?.find(x=>String(x.id)===String(id));
    const balance=Number(state.wallet?.wallet?.balance||0),price=Number(product?.priceOrbits||0);
    if(product&&price>balance){throw new Error(t('store.short','You need {missing} more Orbits.',{missing:fmt(price-balance)}));}
    if(!confirm(t('store.confirmPurchase','Buy {name} for {price} Orbits for {planet}? Your balance is {balance} Orbits; {after} will remain.',{name:product?srv('srv.product.'+product.id,product.name):id,price:fmt(price),planet:p.name,balance:fmt(balance),after:fmt(balance-price)}))){return;}
    const result=await api('/api/store/purchases',{method:'POST',idempotent:true,body:JSON.stringify({productId:id,planetId:p.id})});
    toast(result.walletBalance!=null?t('store.granted','Product granted · balance {balance} Orbits',{balance:fmt(result.walletBalance)}):t('store.grantedPlain','Product granted.'));
    log(t('store.log','Purchased {name}',{name:product?srv('srv.product.'+product.id,product.name):id}));
    await refresh();if(state.tab!=='store'){await renderStore();}
  }catch(e){toast(e.message,true)}
}
