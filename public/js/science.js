// ORVANTA client · science (plan item Y3): what the empire's research gives it: a science title, pirate nest weaknesses,
// the science discovery chain and side technologies.
// Classic script: shares globals with the other client scripts, loaded in index.html order (plan item C5).
function scienceResearchName(key){return researchInfo[key]||key}
function scienceSideTechCard(t){
  const need=`${esc(scienceResearchName(t.requires.technology))} level ${t.requires.level}`;
  const button=t.unlocked?`<button data-science-tech="${esc(t.key)}" data-active="${t.active?'0':'1'}">${t.active?'Switch off':'Switch on'}</button>`:`<span class="small muted">Opens at ${need}</span>`;
  return `<article class="card"><div class="row"><b>${esc(t.name)}</b><span class="tag">${t.active?'ON':'OFF'}</span></div><p class="small muted">${esc(t.effect)}</p>${button}</article>`;
}
async function renderScience(){
  try{
    const board=await api('/api/science');
    const t=board.title;
    $('scienceTitle').textContent=`${t.name} · ${t.researchLevels} research levels${t.next?` · ${t.next.name} at ${t.next.minLevels}`:''}`;
    $('scienceWeaknessCount').textContent=`${board.weaknessCharges}/${board.maxWeaknessCharges} nest weaknesses`;
    const c=board.scienceChain;
    $('scienceChainStatus').textContent=c.open?'The Hollow Star chain is open on the Explore screen.':`The Hollow Star chain opens at ${scienceResearchName(c.requires.technology)} research level ${c.requires.level}.`;
    $('scienceSideTechs').innerHTML=board.sideTechs.map(scienceSideTechCard).join('');
    document.querySelectorAll('[data-science-tech]').forEach(b=>b.onclick=()=>toggleSideTech(b.dataset.scienceTech,b.dataset.active==='1'));
  }catch(error){toast(error.message,true)}
}
async function toggleSideTech(key,active){
  try{await api(`/api/science/side-techs/${encodeURIComponent(key)}`,{method:'POST',body:JSON.stringify({active})});toast(active?'Side technology on':'Side technology off');await renderScience()}catch(error){toast(error.message,true)}
}
