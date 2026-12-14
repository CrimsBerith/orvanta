// ORVANTA client · trade routes (plan item Y1): NPC market prices, convoys, trade contracts and proceeds claims.
// Classic script: shares globals with the other client scripts, loaded in index.html order (plan item C5).
const tradeRiskTags={low:'LOW RISK',medium:'MEDIUM RISK',high:'HIGH RISK',extreme:'EXTREME RISK'};
const tradeState={board:null,contractKey:null,formReady:false};
function tradeMarketName(key){return tradeState.board?.markets.find(m=>m.key===key)?.name||key}
function tradeGoodName(key){return tradeState.board?.markets[0]?.goods.find(g=>g.key===key)?.name||key}
function tradeAmounts(values){return fmtAmounts(values,'')}
function tradeMarketCard(m){
  const goods=m.goods.map(g=>{const tag=m.produces.includes(g.key)?' · makes':m.demands.includes(g.key)?' · wants':'';return `<div class="row small"><span>${esc(g.name)}<span class="muted">${tag}</span></span><b>${fmtDec(g.price)} KE</b></div>`}).join('');
  const who=m.npcHandle?`Standing: ${esc(m.standing||'Stranger')}`:'Free port · no standing';
  return `<article class="card" data-trade-market="${esc(m.key)}"><div class="row"><h3>${esc(m.name)}</h3><span class="tag">${m.open?`${m.distance} SYSTEMS`:`LEVEL ${m.minEmpireLevel}`}</span></div><div class="small muted">${who}</div><div class="divider"></div>${goods}</article>`;
}
function tradeRouteMap(board){
  const size=180,scale=8,c=size/2;
  const dots=board.markets.map(m=>`<circle cx="${c+m.offset.x*scale}" cy="${c-m.offset.y*scale}" r="5" fill="currentColor" opacity="${m.open?1:0.35}"><title>${esc(m.name)}</title></circle><text x="${c+m.offset.x*scale+7}" y="${c-m.offset.y*scale+4}" font-size="9" fill="currentColor">${esc(m.name.split(' ')[0])}</text>`).join('');
  return `<svg viewBox="0 0 ${size} ${size}" width="${size}" height="${size}" role="img" aria-label="Route map: your home system and the four markets"><circle cx="${c}" cy="${c}" r="4" fill="currentColor"><title>Home</title></circle>${dots}</svg>`;
}
function tradeContractCard(k){
  const status=k.delivered?'DELIVERED':k.inTransit?'IN TRANSIT':'OPEN';
  const pick=!k.delivered&&!k.inTransit?`<button data-trade-contract="${esc(k.key)}" aria-label="${esc(t('trade.useContractNamed','Use the contract: {market} wants {quantity} {good}',{market:k.marketName,quantity:fmt(k.quantity),good:k.goodName}))}">${esc(t('trade.useContract','Use this contract'))}</button>`:'';
  return `<article class="card"><div class="row"><b>${esc(k.marketName)} wants ${fmt(k.quantity)} ${esc(k.goodName)}</b><span class="tag">${status}</span></div><p class="small muted">${esc(t('trade.deliverBy','Deliver by'))} ${whenHtml(k.expiresAt)} ${esc(t('trade.contractBonus','for 30% on top of the sale, standing and Empire points.'))}</p>${pick}</article>`;
}
function tradeConvoyCard(v){
  const o=v.outcome||{};
  const route=`${esc(tradeMarketName(v.from_market))} → ${esc(tradeMarketName(v.to_market))}`;
  const body=v.status==='active'
    ?`<p class="small">${fmt(v.quantity)} ${esc(tradeGoodName(v.good_key))} · ${esc(t('trade.backBy','back'))} ${whenHtml(v.completes_at)} · ${tradeRiskTags[v.riskLabel]||''}</p>`
    :`<p class="small">${o.raided?`Pirates took ${fmt(o.lost)} units. `:''}${fmt(o.delivered)} units sold for ${fmt(o.saleTotal)} KE${o.contractBonus?` + ${fmt(o.contractBonus)} KE contract bonus`:''}.</p><div class="muted small">Profit ${fmt(o.profit)} KE · ${esc(tradeAmounts(o.rewards))}</div>`;
  return `<article class="card"><div class="row"><b>${route}</b><span class="tag">${esc(v.status.toUpperCase())}</span></div>${body}</article>`;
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
  setOptions($('tradeGood'),(board.markets[0]?.goods||[]).map(g=>`<option value="${esc(g.key)}">${esc(g.name)}</option>`).join(''));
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
    $('tradeConvoyCount').textContent=`${board.activeConvoys}/${board.maxActiveConvoys} convoys under way`;
    const m=board.merchant;
    $('tradeMerchant').textContent=`${m.name} · ${fmt(m.points)} trade points${m.nextTitle?` · ${m.nextTitle} at ${fmt(m.nextPoints)}`:''}${m.extraListings?` · +${m.extraListings} market listing${m.extraListings>1?'s':''}`:''}`;
    $('tradeRouteMap').innerHTML=tradeRouteMap(board);
    $('tradeMarkets').innerHTML=board.markets.map(tradeMarketCard).join('');
    $('tradeContracts').innerHTML=board.contracts.map(tradeContractCard).join('')||emptyState(t('trade.noContracts','No contracts right now.'));
    $('tradeConvoys').innerHTML=board.convoys.map(tradeConvoyCard).join('')||emptyState(t('trade.noConvoys','No convoys yet.'));
    $('tradeRewardClaims').innerHTML=(claimResult.claims||[]).map(c=>{const what=tradeAmounts({metal:c.metal,nanite:c.nanite,plasma:c.plasma,data:c.data});return `<article class="card"><div class="row"><b>Proceeds that did not fit</b><span class="tag">CLAIMABLE</span></div><p class="small muted">${esc(what)}</p><button data-claim-trade-reward="${esc(c.id)}" aria-label="${esc(t('claim.namedTo','Claim {what} to {planet}',{what,planet:currentPlanet()?.name||''}))}">${esc(claimLabel())}</button></article>`}).join('')||emptyState(t('trade.noProceeds','No unclaimed proceeds.'));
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
  toast(t('trade.contractSet','Contract set: {quantity} {good} to {market}. Choose where to buy.',{quantity:fmt(k.quantity),good:k.goodName,market:k.marketName}));
}
async function quoteTrade(){
  try{
    const q=await api('/api/trade/quote',{method:'POST',body:JSON.stringify(tradeFormInput())});
    $('tradeQuote').textContent=`Buy ${fmt(q.quantity)} at ${fmtDec(q.buyUnitPrice)} KE = ${fmt(q.buyCost)} KE (${tradeAmounts(q.payment)}) · sell now for about ${fmt(q.sellEstimate)} KE${q.commission?` (market keeps ${fmt(q.commission)} KE)`:''} · profit about ${fmt(q.profitEstimate)} KE · ${tradeRiskTags[q.riskLabel]} (${fmtPercent(q.risk)}) · ${fmtDuration(q.durationSeconds)} · ${fmt(q.fuelCost)} plasma fuel`;
  }catch(error){toast(error.message,true)}
}
async function launchTradeConvoy(){
  try{
    const input=tradeFormInput();
    if(!confirmLargeLaunch(input.ships,shipsAt(currentPlanet()))){return;}
    const result=await api('/api/trade/convoys',{method:'POST',idempotent:true,body:JSON.stringify(input)});
    toast(t('trade.sent','Convoy sent · back in {duration} · {risk}',{duration:fmtDuration(result.durationSeconds),risk:tradeRiskTags[result.riskLabel]||''}));
    log(t('trade.log','Trade convoy sent from {planet}',{planet:currentPlanet()?.name||''}));
    tradeState.contractKey=null;clearTouched($('tradeShips'));
    await refresh();
  }catch(error){toast(error.message,true)}
}
async function claimTradeReward(claimId){
  try{const p=currentPlanet();const result=await api(`/api/trade/reward-claims/${encodeURIComponent(claimId)}/claim`,{method:'POST',body:JSON.stringify({planetId:p.id})});toast(result.completed?t('trade.claimed','Trade proceeds claimed to {planet}.',{planet:p.name}):t('trade.claimedPart','Some proceeds claimed; the rest stays available.'));await refresh()}catch(error){toast(error.message,true)}
}
