// ORVANTA client · trade routes (plan item Y1): NPC market prices, convoys, trade contracts and proceeds claims.
// Classic script: shares globals with the other client scripts, loaded in index.html order (plan item C5).
const tradeRiskTags={low:'LOW RISK',medium:'MEDIUM RISK',high:'HIGH RISK',extreme:'EXTREME RISK'};
const tradeState={board:null,contractKey:null};
function tradeMarketName(key){return tradeState.board?.markets.find(m=>m.key===key)?.name||key}
function tradeGoodName(key){return tradeState.board?.markets[0]?.goods.find(g=>g.key===key)?.name||key}
function tradeAmounts(values){return Object.entries(values||{}).filter(([,v])=>Number(v)>0).map(([k,v])=>`${fmt(v)} ${k}`).join(' · ')}
function tradeMarketCard(m){
  const goods=m.goods.map(g=>{const tag=m.produces.includes(g.key)?' · makes':m.demands.includes(g.key)?' · wants':'';return `<div class="row small"><span>${esc(g.name)}<span class="muted">${tag}</span></span><b>${g.price.toFixed(2)} KE</b></div>`}).join('');
  const who=m.npcHandle?`Standing: ${esc(m.standing||'Stranger')}`:'Free port · no standing';
  return `<article class="card" data-trade-market="${esc(m.key)}"><div class="row"><h3>${esc(m.name)}</h3><span class="tag">${m.open?`${m.distance} SYSTEMS`:`LEVEL ${m.minEmpireLevel}`}</span></div><div class="small muted">${who}</div><div class="divider"></div>${goods}</article>`;
}
function tradeRouteMap(board){
  const size=180,scale=8,c=size/2;
  const dots=board.markets.map(m=>`<circle cx="${c+m.offset.x*scale}" cy="${c-m.offset.y*scale}" r="5" fill="currentColor" opacity="${m.open?1:0.35}"><title>${esc(m.name)}</title></circle><text x="${c+m.offset.x*scale+7}" y="${c-m.offset.y*scale+4}" font-size="9" fill="currentColor">${esc(m.name.split(' ')[0])}</text>`).join('');
  return `<svg viewBox="0 0 ${size} ${size}" width="${size}" height="${size}" role="img" aria-label="Route map: your home system and the four markets"><circle cx="${c}" cy="${c}" r="4" fill="currentColor"><title>Home</title></circle>${dots}</svg>`;
}
function tradeContractCard(k){
  const state=k.delivered?'DELIVERED':k.inTransit?'IN TRANSIT':'OPEN';
  const pick=!k.delivered&&!k.inTransit?`<button data-trade-contract="${esc(k.key)}">Use this contract</button>`:'';
  return `<article class="card"><div class="row"><b>${esc(k.marketName)} wants ${fmt(k.quantity)} ${esc(k.goodName)}</b><span class="tag">${state}</span></div><p class="small muted">Deliver by ${new Date(k.expiresAt).toLocaleString()} for 30% on top of the sale, standing and Empire points.</p>${pick}</article>`;
}
function tradeConvoyCard(v){
  const o=v.outcome||{};
  const route=`${esc(tradeMarketName(v.from_market))} → ${esc(tradeMarketName(v.to_market))}`;
  const body=v.status==='active'
    ?`<p class="small">${fmt(v.quantity)} ${esc(tradeGoodName(v.good_key))} · back by ${new Date(v.completes_at).toLocaleString()} · ${tradeRiskTags[v.riskLabel]||''}</p>`
    :`<p class="small">${o.raided?`Pirates took ${fmt(o.lost)} units. `:''}${fmt(o.delivered)} units sold for ${fmt(o.saleTotal)} KE${o.contractBonus?` + ${fmt(o.contractBonus)} KE contract bonus`:''}.</p><div class="muted small">Profit ${fmt(o.profit)} KE · ${esc(tradeAmounts(o.rewards))}</div>`;
  return `<article class="card"><div class="row"><b>${route}</b><span class="tag">${esc(v.status.toUpperCase())}</span></div>${body}</article>`;
}
function tradeFormInput(){
  const ships={};
  document.querySelectorAll('[data-trade-ship]').forEach(input=>{const n=Number(input.value||0);if(n>0)ships[input.dataset.tradeShip]=n});
  return {fromMarket:$('tradeFrom').value,toMarket:$('tradeTo').value,goodKey:$('tradeGood').value,quantity:Number($('tradeQuantity').value||0),ships,contractKey:tradeState.contractKey,originPlanetId:home()?.id};
}
function renderTradeForm(board){
  const open=board.markets.filter(m=>m.open);
  const options=open.map(m=>`<option value="${esc(m.key)}">${esc(m.name)}</option>`).join('');
  $('tradeFrom').innerHTML=options;$('tradeTo').innerHTML=options;
  if(open[1])$('tradeTo').value=open[1].key;
  $('tradeGood').innerHTML=board.markets[0].goods.map(g=>`<option value="${esc(g.key)}">${esc(g.name)}</option>`).join('');
  const available=Object.fromEntries((home()?.ships||[]).map(s=>[s.ship_key,Number(s.quantity)]));
  $('tradeShips').innerHTML=Object.entries(pveShipNames).map(([key,label])=>{const max=available[key]||0;return `<div><label for="trade-ship-${key}">${label} · available ${fmt(max)}</label><input id="trade-ship-${key}" type="number" min="0" max="${max}" value="${key==='wayfarer'?max:0}" data-trade-ship="${key}" ${max===0?'disabled':''}></div>`}).join('');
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
    $('tradeContracts').innerHTML=board.contracts.map(tradeContractCard).join('')||'<p class="muted small">No contracts right now.</p>';
    $('tradeConvoys').innerHTML=board.convoys.map(tradeConvoyCard).join('')||'<p class="muted small">No convoys yet.</p>';
    $('tradeRewardClaims').innerHTML=(claimResult.claims||[]).map(c=>`<article class="card"><div class="row"><b>Proceeds that did not fit</b><span class="tag">CLAIMABLE</span></div><p class="small muted">${esc(tradeAmounts({metal:c.metal,nanite:c.nanite,plasma:c.plasma,data:c.data}))}</p><button data-claim-trade-reward="${esc(c.id)}">Claim to selected planet</button></article>`).join('')||'<p class="muted small">No unclaimed proceeds.</p>';
    renderTradeForm(board);
    tradeState.contractKey=null;$('tradeQuote').textContent='Pick a route, a good and your ships, then get a quote.';
    document.querySelectorAll('[data-trade-contract]').forEach(button=>button.onclick=()=>useTradeContract(button.dataset.tradeContract));
    document.querySelectorAll('[data-claim-trade-reward]').forEach(button=>button.onclick=()=>claimTradeReward(button.dataset.claimTradeReward));
    $('tradeQuoteBtn').onclick=quoteTrade;
    $('tradeLaunchBtn').onclick=launchTradeConvoy;
  }catch(error){toast(error.message,true)}
}
function useTradeContract(key){
  const k=tradeState.board?.contracts.find(c=>c.key===key);if(!k)return;
  tradeState.contractKey=key;$('tradeTo').value=k.marketKey;$('tradeGood').value=k.goodKey;$('tradeQuantity').value=k.quantity;
  toast(`Contract set: ${k.quantity} ${k.goodName} to ${k.marketName}. Choose where to buy.`);
}
async function quoteTrade(){
  try{
    const q=await api('/api/trade/quote',{method:'POST',body:JSON.stringify(tradeFormInput())});
    $('tradeQuote').textContent=`Buy ${fmt(q.quantity)} at ${q.buyUnitPrice.toFixed(2)} KE = ${fmt(q.buyCost)} KE (${tradeAmounts(q.payment)}) · sell now for about ${fmt(q.sellEstimate)} KE${q.commission?` (market keeps ${fmt(q.commission)} KE)`:''} · profit about ${fmt(q.profitEstimate)} KE · ${tradeRiskTags[q.riskLabel]} (${Math.round(q.risk*100)}%) · ${Math.ceil(q.durationSeconds/60)} min · ${fmt(q.fuelCost)} plasma fuel`;
  }catch(error){toast(error.message,true)}
}
async function launchTradeConvoy(){
  try{
    const result=await api('/api/trade/convoys',{method:'POST',headers:{'Idempotency-Key':idempotency()},body:JSON.stringify(tradeFormInput())});
    toast(`Convoy sent · ${Math.ceil(result.durationSeconds/60)} min · ${tradeRiskTags[result.riskLabel]}`);
    log('Trade convoy sent');
    await refresh();
    await renderTrade();
  }catch(error){toast(error.message,true)}
}
async function claimTradeReward(claimId){
  try{const result=await api(`/api/trade/reward-claims/${encodeURIComponent(claimId)}/claim`,{method:'POST',body:JSON.stringify({planetId:home().id})});toast(result.completed?'Trade proceeds claimed.':'Some proceeds claimed; the rest stays available.');await refresh();await renderTrade()}catch(error){toast(error.message,true)}
}
