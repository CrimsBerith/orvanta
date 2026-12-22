// ORVANTA client · trade routes (plan item Y1): NPC market prices, convoys, trade contracts and proceeds claims.
// Classic script: shares globals with the other client scripts, loaded in index.html order (plan item C5).
const tradeRiskTags={low:'LOW RISK',medium:'MEDIUM RISK',high:'HIGH RISK',extreme:'EXTREME RISK'};
const tradeState={board:null,contractKey:null,formReady:false};
function tradeMarketName(key){return tradeState.board?.markets.find(m=>m.key===key)?.name||key}
function tradeGoodName(key){return srv('srv.good.'+key,tradeState.board?.markets[0]?.goods.find(g=>g.key===key)?.name||key)}
function tradeRiskTag(risk){return risk?t('pirates.risk.'+risk,tradeRiskTags[risk]||String(risk).toUpperCase()):''}
function tradeAmounts(values){return fmtAmounts(values,'')}
function tradeMarketTone(market){
  const tones={helion_exchange:'helion',asterion_compact:'asterion',veyra_survey_union:'veyra'};
  return tones[market.npcHandle]||'free-port';
}
function tradeMarketCard(m){
  const tone=tradeMarketTone(m);
  const goods=m.goods.map(g=>{
    const isSupply=m.produces.includes(g.key),isDemand=m.demands.includes(g.key);
    let flow='neutral';
    if(isSupply){flow='supply';}
    else if(isDemand){flow='demand';}
    let flowLabel=t('trade.marketNeutral','NEUTRAL');
    if(isSupply){flowLabel=t('trade.marketSupply','SUPPLY');}
    else if(isDemand){flowLabel=t('trade.marketDemand','DEMAND');}
    return `<div class="trade-market-good trade-market-good--${flow}" data-trade-good="${esc(g.key)}">
      <div class="trade-market-good-copy"><span class="trade-market-good-name">${esc(tradeGoodName(g.key))}</span><span class="trade-market-flow">${esc(flowLabel)}</span></div>
      <div class="trade-market-price"><b>${fmtDec(g.price)} KE</b><span>${esc(t('trade.perUnit','PER UNIT'))}</span></div>
    </div>`;
  }).join('');
  const supplies=m.goods.filter(g=>m.produces.includes(g.key)).map(g=>tradeGoodName(g.key)).join(' · ')||'—';
  const demands=m.goods.filter(g=>m.demands.includes(g.key)).map(g=>tradeGoodName(g.key)).join(' · ')||'—';
  let standingLabel=t('trade.freePort','Free port · no standing');
  if(m.npcHandle){
    const standing=m.standing?srv(null,m.standing):t('trade.stranger','Stranger');
    standingLabel=t('trade.standing','Standing: {standing}',{standing});
  }
  const who=esc(standingLabel);
  const distance=t('trade.distanceFromHome','{count} systems from home',{count:m.distance});
  const status=m.open?t('trade.marketOpen','MARKET OPEN'):t('trade.marketLocked','LOCKED · LEVEL {level}',{level:m.minEmpireLevel});
  return `<article class="card trade-market-card trade-market-card--${tone}${m.open?' trade-market-card--open':' trade-market-card--locked'}" data-trade-market="${esc(m.key)}">
    <div class="trade-market-heading"><div class="trade-market-title"><h3>${esc(m.name)}</h3><span class="trade-market-standing">${who}</span></div><span class="trade-market-status">${esc(status)}</span></div>
    <div class="trade-market-distance">${esc(distance)}</div>
    <div class="trade-market-focus">
      <div class="trade-market-focus-line trade-market-focus-line--supply"><span>${esc(t('trade.marketSupplies','SUPPLIES'))}</span><b>${esc(supplies)}</b></div>
      <div class="trade-market-focus-line trade-market-focus-line--demand"><span>${esc(t('trade.marketWants','WANTS'))}</span><b>${esc(demands)}</b></div>
    </div>
    <div class="trade-market-goods">${goods}</div>
  </article>`;
}
function tradeRouteMap(board){
  const size=180,scale=8,c=size/2;
  const points=board.markets.map(m=>{
    const x=c+m.offset.x*scale,y=c-m.offset.y*scale;
    const tone=tradeMarketTone(m);
    const name=esc(m.name);
    const label=esc(m.name.split(' ')[0]);
    return {x,y,tone,name,label,open:m.open};
  });
  const rings=[28,56,84].map(radius=>`<circle class="trade-route-orbit" cx="${c}" cy="${c}" r="${radius}"/>`).join('');
  const spokes=points.map(point=>`<line class="trade-route-spoke trade-route-spoke--${point.tone}${point.open?' is-open':' is-locked'}" x1="${c}" y1="${c}" x2="${point.x}" y2="${point.y}"/>`).join('');
  const dots=points.map(point=>`<g class="trade-route-market trade-route-market--${point.tone}${point.open?' is-open':' is-locked'}"><circle cx="${point.x}" cy="${point.y}" r="7"><title>${point.name}</title></circle><circle class="trade-route-market-core" cx="${point.x}" cy="${point.y}" r="2.3"/><text x="${point.x+9}" y="${point.y+3.5}" font-size="9">${point.label}</text></g>`).join('');
  return `<svg viewBox="0 0 ${size} ${size}" role="img" aria-label="${esc(t('trade.mapLabel','Route map: your home system and the four markets'))}">
    <title>${esc(t('trade.mapTitle','Home system and market network'))}</title>
    <desc>${esc(t('trade.mapDescription','Four markets are placed around your home system. Bright markers are available; dim markers are level-locked.'))}</desc>
    <g class="trade-route-orbits">${rings}</g>
    <g class="trade-route-spokes">${spokes}</g>
    <circle class="trade-route-home-halo" cx="${c}" cy="${c}" r="10"/>
    <circle class="trade-route-home" cx="${c}" cy="${c}" r="4.2"><title>${esc(t('trade.home','Home'))}</title></circle>
    <g class="trade-route-markets">${dots}</g>
  </svg>`;
}

function tradeContractCard(k){
  const status=esc(k.delivered?t('trade.delivered','DELIVERED'):k.inTransit?t('trade.inTransit','IN TRANSIT'):t('trade.openTag','OPEN'));
  const pick=!k.delivered&&!k.inTransit?`<button data-trade-contract="${esc(k.key)}" aria-label="${esc(t('trade.useContractNamed','Use the contract: {market} wants {quantity} {good}',{market:k.marketName,quantity:fmt(k.quantity),good:tradeGoodName(k.goodKey)}))}">${esc(t('trade.useContract','Use this contract'))}</button>`:'';
  return `<article class="card"><div class="row"><b>${esc(t('trade.contractTitle','{market} wants {quantity} {good}',{market:k.marketName,quantity:fmt(k.quantity),good:tradeGoodName(k.goodKey)}))}</b><span class="tag">${status}</span></div><p class="small muted">${esc(t('trade.deliverBy','Deliver by'))} ${whenHtml(k.expiresAt)} ${esc(t('trade.contractBonus','for 30% on top of the sale, standing and Empire points.'))}</p>${pick}</article>`;
}
function tradeConvoyCard(v){
  const o=v.outcome||{};
  const route=`${esc(tradeMarketName(v.from_market))} → ${esc(tradeMarketName(v.to_market))}`;
  const body=v.status==='active'
    ?`<p class="small">${fmt(v.quantity)} ${esc(tradeGoodName(v.good_key))} · ${esc(t('trade.backBy','back'))} ${whenHtml(v.completes_at)} · ${esc(tradeRiskTag(v.riskLabel))}</p>`
    :`<p class="small">${o.raided?esc(t('trade.raided','Pirates took {count} units.',{count:fmt(o.lost)}))+' ':''}${esc(t('trade.sold','{count} units sold for {total} KE',{count:fmt(o.delivered),total:fmt(o.saleTotal)}))}${o.contractBonus?' '+esc(t('trade.bonus','+ {bonus} KE contract bonus',{bonus:fmt(o.contractBonus)})):''}.</p><div class="muted small">${esc(t('trade.profit','Profit {profit} KE',{profit:fmt(o.profit)}))} · ${esc(tradeAmounts(o.rewards))}</div>`;
  return `<article class="card"><div class="row"><b>${route}</b><span class="tag">${esc(statusTag(v.status))}</span></div>${body}</article>`;
}
function tradeFormInput(){
  const ships={};
  document.querySelectorAll('[data-trade-ship]').forEach(input=>{const n=Number(input.value||0);if(n>0)ships[input.dataset.tradeShip]=n});
  return {fromMarket:$('tradeFrom').value,toMarket:$('tradeTo').value,goodKey:$('tradeGood').value,quantity:Number($('tradeQuantity').value||0),ships,contractKey:tradeState.contractKey,originPlanetId:currentPlanet()?.id};
}
function renderTradeForm(board){
  const open=board.markets.filter(m=>m.open);
  const options=open.map(m=>`<option value="${esc(m.key)}">${esc(m.name)}</option>`).join('');
  // A refresh keeps the route, good and ship counts the player chose; only the first draw sets defaults.
  const firstDraw=!tradeState.formReady;
  setOptions($('tradeFrom'),options);setOptions($('tradeTo'),options);
  if(firstDraw&&open[1]){$('tradeTo').value=open[1].key;}
  setOptions($('tradeGood'),(board.markets[0]?.goods||[]).map(g=>`<option value="${esc(g.key)}">${esc(tradeGoodName(g.key))}</option>`).join(''));
  const available=shipsAt(currentPlanet());
  // One Wayfarer by default, not the whole hauler fleet: the player adds more for bigger loads.
  setHtmlKeepingInputs($('tradeShips'),Object.entries(pveShipNames).map(([key,label])=>{const max=available[key]||0;return `<div><label for="trade-ship-${key}">${esc(t('ships.availableLabel','{ship} · available {count}',{ship:label,count:fmt(max)}))}</label><input id="trade-ship-${key}" type="number" min="0" max="${max}" value="${key==='wayfarer'?Math.min(1,max):0}" data-trade-ship="${key}" ${max===0?'disabled':''}></div>`}).join(''));
  tradeState.formReady=true;
  return firstDraw;
}
async function renderTrade(){
  try{
    const [board,claimResult]=await Promise.all([api('/api/trade'),api('/api/trade/reward-claims')]);
    tradeState.board=board;
    $('tradeConvoyCount').textContent=t('trade.count','{active}/{max} convoys under way',{active:board.activeConvoys,max:board.maxActiveConvoys});
    const m=board.merchant;
    $('tradeMerchant').textContent=`${srv(null,m.name)} · ${t('trade.points','{points} trade points',{points:fmt(m.points)})}${m.nextTitle?` · ${t('trade.nextTitle','{title} at {points}',{title:srv(null,m.nextTitle),points:fmt(m.nextPoints)})}`:''}${m.extraListings?` · ${m.extraListings>1?t('trade.extraListings','+{count} market listings',{count:m.extraListings}):t('trade.extraListing','+1 market listing')}`:''}`;
    $('tradeRouteMap').innerHTML=tradeRouteMap(board);
    $('tradeMarkets').innerHTML=board.markets.map(tradeMarketCard).join('');
    $('tradeContracts').innerHTML=board.contracts.map(tradeContractCard).join('')||emptyState(t('trade.noContracts','No contracts right now.'));
    $('tradeConvoys').innerHTML=board.convoys.map(tradeConvoyCard).join('')||emptyState(t('trade.noConvoys','No convoys yet.'));
    $('tradeRewardClaims').innerHTML=(claimResult.claims||[]).map(c=>{const what=tradeAmounts({metal:c.metal,nanite:c.nanite,plasma:c.plasma,data:c.data});return `<article class="card"><div class="row"><b>${esc(t('trade.overflow','Proceeds that did not fit'))}</b><span class="tag">${esc(t('common.claimable','CLAIMABLE'))}</span></div><p class="small muted">${esc(what)}</p><button data-claim-trade-reward="${esc(c.id)}" aria-label="${esc(t('claim.namedTo','Claim {what} to {planet}',{what,planet:currentPlanet()?.name||''}))}">${esc(claimLabel())}</button></article>`}).join('')||emptyState(t('trade.noProceeds','No unclaimed proceeds.'));
    const firstDraw=renderTradeForm(board);
    const contract=board.contracts.find(c=>c.key===tradeState.contractKey&&!c.delivered&&!c.inTransit);
    if(!contract){tradeState.contractKey=null;}
    if(firstDraw){$('tradeQuote').textContent=t('trade.quoteHint','Pick a route, a good and your ships, then get a quote.');}
    document.querySelectorAll('[data-trade-contract]').forEach(button=>{button.onclick=()=>useTradeContract(button.dataset.tradeContract);});
    document.querySelectorAll('[data-claim-trade-reward]').forEach(button=>{button.onclick=()=>claimTradeReward(button.dataset.claimTradeReward);});
    $('tradeQuoteBtn').onclick=quoteTrade;
    $('tradeLaunchBtn').onclick=launchTradeConvoy;
  }catch(error){loadFailed('tradeMarkets',error,renderTrade)}
}
function useTradeContract(key){
  const k=tradeState.board?.contracts.find(c=>c.key===key);
  if(!k){return;}
  tradeState.contractKey=key;$('tradeTo').value=k.marketKey;$('tradeGood').value=k.goodKey;$('tradeQuantity').value=k.quantity;
  for(const id of ['tradeTo','tradeGood','tradeQuantity']){$(id).dataset.touched='1';}
  toast(t('trade.contractSet','Contract set: {quantity} {good} to {market}. Choose where to buy.',{quantity:fmt(k.quantity),good:tradeGoodName(k.goodKey),market:k.marketName}));
}
async function quoteTrade(){
  try{
    const q=await api('/api/trade/quote',{method:'POST',body:JSON.stringify(tradeFormInput())});
    $('tradeQuote').textContent=`${t('trade.quoteBuy','Buy {quantity} at {price} KE = {cost} KE ({payment})',{quantity:fmt(q.quantity),price:fmtDec(q.buyUnitPrice),cost:fmt(q.buyCost),payment:tradeAmounts(q.payment)})} · ${t('trade.quoteSell','sell now for about {amount} KE',{amount:fmt(q.sellEstimate)})}${q.commission?` ${t('trade.quoteCommission','(market keeps {amount} KE)',{amount:fmt(q.commission)})}`:''} · ${t('trade.quoteProfit','profit about {amount} KE',{amount:fmt(q.profitEstimate)})} · ${tradeRiskTag(q.riskLabel)} (${fmtPercent(q.risk)}) · ${fmtDuration(q.durationSeconds)} · ${t('trade.quoteFuel','{amount} plasma fuel',{amount:fmt(q.fuelCost)})}`;
  }catch(error){toast(error.message,true)}
}
async function launchTradeConvoy(){
  try{
    const input=tradeFormInput();
    if(!confirmLargeLaunch(input.ships,shipsAt(currentPlanet()))){return;}
    const result=await api('/api/trade/convoys',{method:'POST',idempotent:true,body:JSON.stringify(input)});
    toast(t('trade.sent','Convoy sent · back in {duration} · {risk}',{duration:fmtDuration(result.durationSeconds),risk:tradeRiskTag(result.riskLabel)}));
    log(t('trade.log','Trade convoy sent from {planet}',{planet:currentPlanet()?.name||''}));
    tradeState.contractKey=null;clearTouched($('tradeShips'));
    await refresh();
  }catch(error){toast(error.message,true)}
}
async function claimTradeReward(claimId){
  try{const p=currentPlanet();const result=await api(`/api/trade/reward-claims/${encodeURIComponent(claimId)}/claim`,{method:'POST',body:JSON.stringify({planetId:p.id})});toast(result.completed?t('trade.claimed','Trade proceeds claimed to {planet}.',{planet:p.name}):t('trade.claimedPart','Some proceeds claimed; the rest stays available.'));await refresh()}catch(error){toast(error.message,true)}
}
