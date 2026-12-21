// ORVANTA client · Galaxy map, NPC contact and the ORBIT store.
// Classic script: shares globals with the other client scripts, loaded in index.html order (plan item C5).

function galaxyMapMarkup(galaxy){
  const systems=Array.isArray(galaxy?.systems)?galaxy.systems:[];
  const center=galaxy?.center||{x:currentPlanet()?.system_x||0,y:currentPlanet()?.system_y||0};
  const radius=Math.max(1,Number(galaxy?.radius)||12);
  const width=760,height=420,cx=380,cy=210,rx=158,ry=158;
  const nodes=systems.map(system=>{
    const x=Number(system.x),y=Number(system.y);
    if(!Number.isFinite(x)||!Number.isFinite(y)){return '';}
    const px=cx+((x-Number(center.x))/radius)*rx;
    const py=cy-((y-Number(center.y))/radius)*ry;
    const planets=Array.isArray(system.planets)?system.planets:[];
    const hasPlayer=planets.some(planet=>planet.empire?.ownerType==='player');
    const hasNpc=planets.some(planet=>planet.empire?.isNpc||planet.empire?.ownerType==='npc');
    const hasUnclaimed=planets.some(planet=>!planet.empire);
    const isHome=x===Number(center.x)&&y===Number(center.y);
    const kind=isHome?'home':hasPlayer&&hasNpc?'shared':hasPlayer?'player':hasNpc?'npc':hasUnclaimed?'unclaimed':planets.length?'occupied':'empty';
    const aria=t('galaxy.mapNode','{name} · {x}:{y} · {planets} visible planets · {star} class · danger {danger}',{
      name:system.name||t('galaxy.unknownSystem','Unknown system'),x,y,planets:fmt(planets.length),star:system.starClass||'—',danger:fmt(system.dangerLevel??0)
    });
    const title=isHome?t('galaxy.mapHomeNode','Your home system · {x}:{y} · {planets} visible planets',{x,y,planets:fmt(planets.length)}):aria;
    const dot=planets.length?4.3:2.05;
    const halo=isHome?12:planets.length?8:0;
    return `<g class="galaxy-map-node galaxy-map-node--${kind}" transform="translate(${px.toFixed(2)} ${py.toFixed(2)})"><title>${esc(title)}</title>${halo?`<circle class="galaxy-map-halo" r="${halo}"></circle>`:''}<circle class="galaxy-map-dot" r="${dot}"></circle>${isHome?'<path class="galaxy-map-home-cross" d="M-17 0H17M0-17V17"></path>':''}</g>`;
  }).join('');
  const legend=[
    ['home','galaxy.mapLegendHome','Home system'],
    ['player','galaxy.mapLegendPlayers','Player empire'],
    ['npc','galaxy.mapLegendNpc','Scripted NPC'],
    ['shared','galaxy.mapLegendShared','Player + NPC system'],
    ['unclaimed','galaxy.mapLegendUnclaimed','Unclaimed colony'],
    ['empty','galaxy.mapLegendEmpty','Unoccupied system']
  ].map(([kind,key,fallback])=>`<span class="galaxy-map-legend-item"><i class="galaxy-map-legend-dot galaxy-map-legend-dot--${kind}"></i>${esc(t(key,fallback))}</span>`).join('');
  return `<div class="galaxy-map-shell"><div class="galaxy-map-header"><div><b>${esc(t('galaxy.mapTitle','Haven Reach · Star Atlas'))}</b><span>${esc(t('galaxy.mapSummary','{count} charted systems · centred on {x}:{y}',{count:fmt(systems.length),x:center.x,y:center.y}))}</span></div><span class="tag">${esc(t('galaxy.mapRadius','RADIUS {radius}',{radius:fmt(radius)}))}</span></div><svg class="galaxy-map-svg" viewBox="0 0 ${width} ${height}" role="img" aria-label="${esc(t('galaxy.mapLabel','Nearby star systems, positioned by their actual galaxy coordinates'))}" xmlns="http://www.w3.org/2000/svg" preserveAspectRatio="xMidYMid meet"><defs><radialGradient id="galaxy-map-core"><stop offset="0" stop-color="#70e7d4" stop-opacity=".14"/><stop offset="1" stop-color="#70e7d4" stop-opacity="0"/></radialGradient><linearGradient id="galaxy-map-sweep" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#70e7d4" stop-opacity=".2"/><stop offset="1" stop-color="#70e7d4" stop-opacity="0"/></linearGradient></defs><rect width="${width}" height="${height}" fill="url(#galaxy-map-core)"/><g class="galaxy-map-grid"><circle cx="${cx}" cy="${cy}" r="52"/><circle cx="${cx}" cy="${cy}" r="105"/><circle cx="${cx}" cy="${cy}" r="158"/><path d="M${cx} 22V398M48 ${cy}H712M${cx-158} 52  ${cx+158} 368M${cx+158} 52 ${cx-158} 368"/></g><path class="galaxy-map-crosshair" d="M${cx} 30V390M56 ${cy}H704"/><g class="galaxy-map-nebula"><ellipse cx="250" cy="154" rx="170" ry="62" transform="rotate(-24 250 154)"/><ellipse cx="524" cy="280" rx="138" ry="52" transform="rotate(-27 524 280)"/></g><g class="galaxy-map-nodes">${nodes}</g><g class="galaxy-map-axis-labels"><text x="380" y="17">Y+</text><text x="728" y="214">X+</text><text x="380" y="414">Y−</text><text x="24" y="214">X−</text></g></svg><div class="galaxy-map-legend">${legend}</div></div>`;
}

async function renderGalaxy(){
  try{
    const [galaxy,npcResult,feedResult,marketResult,playerResult]=await Promise.all([
      api('/api/galaxy/nearby?radius=12'),api('/api/galaxy/npcs'),api('/api/galaxy/feed?limit=25'),api('/api/market/npc-offers'),api('/api/galaxy/players')
    ]);
    state.galaxy=galaxy;state.npcs=npcResult.npcs||[];
    $('galaxyMap').innerHTML=galaxyMapMarkup(galaxy);
    $('galaxyCounts').innerHTML=[[t('galaxy.count.systems','Systems'),galaxy.counts.systems],[t('galaxy.count.occupied','Occupied planets'),galaxy.counts.occupiedPlanets],[t('galaxy.count.npcEmpires','NPC empires'),galaxy.counts.npcEmpires],[t('galaxy.count.playerEmpires','Player empires'),galaxy.counts.playerEmpires]].map(([label,value])=>`<div class="resource"><span>${esc(label)}</span><b>${fmt(value)}</b></div>`).join('');
    const occupied=(galaxy.systems||[]).filter(system=>system.planets.length).slice(0,30);
    $('galaxySystems').innerHTML=occupied.map(system=>`<article class="system-card"><div class="row"><h3><span class="system-star"></span>${esc(system.name)}</h3><span class="tag">${system.x}:${system.y}</span></div><div class="muted small">${esc(system.sector)} · ${esc(t('galaxy.starLine','{star} class star · danger {danger}',{star:system.starClass,danger:system.dangerLevel}))}</div>${system.planets.map(planet=>`<div class="planet-chip"><div class="row"><b>${esc(planet.name)}</b><span class="tag">${esc(planetTypeName(planet.type))}</span></div><div class="small muted">${esc(t('galaxy.slot','Slot {slot}',{slot:planet.slot}))}${planet.empire?` · ${esc(planet.empire.name)}`:` · ${esc(t('galaxy.unclaimed','Unclaimed'))}`}</div>${planet.empire?.isNpc?`<span class="npc-badge">● ${esc(t('galaxy.npcScripted','NPC · SCRIPTED'))}</span>`:planet.empire?.ownerType==='player'?`<span class="tag">${esc(t('galaxy.playerEmpire','PLAYER EMPIRE'))}</span>`:''}</div>`).join('')}</article>`).join('')||`<p class="muted">${esc(t('galaxy.noSystems','No occupied systems in this radius yet.'))}</p>`;
    $('playerDirectory').innerHTML=(playerResult.players||[]).map(player=>`<article class="card"><div class="row"><h3>${esc(player.name)}</h3><span class="tag">${esc(t('galaxy.playerEmpire','PLAYER EMPIRE'))}</span></div><p class="muted small">${esc(player.display_name||player.username)} · @${esc(player.username)}</p><p class="muted small">${esc(player.home_planet)} · ${esc(planetTypeName(player.planet_type))}</p><div class="small">${esc(t('galaxy.playerLine','Coordinates {x}:{y} · {count} colonies',{x:player.system_x,y:player.system_y,count:fmt(player.colony_count)}))}</div><div class="actions" style="margin-top:8px"><button data-view-player="${esc(player.username)}" aria-label="${esc(t('galaxy.viewProfileNamed','View the profile of @{name}',{name:player.username}))}">${esc(t('galaxy.viewProfile','View profile'))}</button><button data-quick-friend="${esc(player.username)}" aria-label="${esc(t('galaxy.addFriendNamed','Add @{name} as a friend',{name:player.username}))}">${esc(t('galaxy.addFriend','Add friend'))}</button></div></article>`).join('')||`<p class="muted">${esc(t('galaxy.noPlayers','No other player empires in the nearby sector yet.'))}</p>`;
    $('npcDirectory').innerHTML=state.npcs.map(npc=>`<article class="card"><div class="row"><h3>${esc(npc.name)}</h3><span class="npc-badge">${esc(t('galaxy.npcScripted','NPC · SCRIPTED'))}</span></div><p class="muted small">${esc(srv('srv.npc.'+npc.handle+'.tagline',npc.tagline))}</p><div class="small">${esc(t('npc.archetype.'+npc.archetype,npc.archetype))} · ${esc(npc.planet_name||t('galaxy.unknownHomeworld','Unknown homeworld'))} · ${npc.system_x}:${npc.system_y}</div><div class="relation">${esc(t('galaxy.relation','Relation: {status} ({score})',{status:statusText(npc.relation_status),score:fmt(npc.relation_score)}))}</div><div class="npc-actions">${[['greeting','Greet'],['trade_inquiry','Trade'],['research_inquiry','Research'],['non_aggression','Non-aggression']].map(([kind,label])=>`<button data-npc="${esc(npc.id)}" data-kind="${kind}" aria-label="${esc(`${t('galaxy.npc.'+kind,label)}: ${npc.name}`)}">${esc(t('galaxy.npc.'+kind,label))}</button>`).join('')}</div></article>`).join('')||`<p class="muted">${esc(t('galaxy.noNpcs','No nearby NPC neighbors found.'))}</p>`;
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
