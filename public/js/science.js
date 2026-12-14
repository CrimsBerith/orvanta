// ORVANTA client · science (plan item Y3): what the empire's research gives it: a science title, pirate nest weaknesses,
// the science discovery chain and side technologies.
// Classic script: shares globals with the other client scripts, loaded in index.html order (plan item C5).
function scienceResearchName(key){return researchInfo[key]||key}
function scienceSideTechCard(tech){
  const need=esc(t('science.needLevel','{tech} level {level}',{tech:scienceResearchName(tech.requires.technology),level:tech.requires.level}));
  const label=tech.active?t('science.switchOff','Switch off'):t('science.switchOn','Switch on');
  const button=tech.unlocked?`<button data-science-tech="${esc(tech.key)}" data-active="${tech.active?'0':'1'}" aria-label="${esc(`${label}: ${tech.name}`)}">${esc(label)}</button>`:`<span class="small muted">${esc(t('science.opensAt','Opens at'))} ${need}</span>`;
  return `<article class="card"><div class="row"><b>${esc(tech.name)}</b><span class="tag">${esc(tech.active?t('science.onTag','ON'):t('science.offTag','OFF'))}</span></div><p class="small muted">${esc(srv('srv.sideTech.'+tech.key+'.effect',tech.effect))}</p>${button}</article>`;
}
async function renderScience(){
  try{
    const board=await api('/api/science');
    const title=board.title;
    $('scienceTitle').textContent=`${srv(null,title.name)} · ${t('science.levels','{n} research levels',{n:fmt(title.researchLevels)})}${title.next?` · ${t('science.nextTitle','{title} at {levels}',{title:srv(null,title.next.name),levels:fmt(title.next.minLevels)})}`:''}`;
    $('scienceWeaknessCount').textContent=t('science.weaknesses','{count}/{max} nest weaknesses',{count:board.weaknessCharges,max:board.maxWeaknessCharges});
    const c=board.scienceChain;
    $('scienceChainStatus').textContent=c.open?t('science.chainOpen','The Hollow Star chain is open on the Explore screen.'):t('science.chainOpens','The Hollow Star chain opens at {tech} research level {level}.',{tech:scienceResearchName(c.requires.technology),level:c.requires.level});
    $('scienceSideTechs').innerHTML=(board.sideTechs||[]).map(scienceSideTechCard).join('')||emptyState(t('science.noSideTechs','No side technologies yet. Research milestones open them.'));
    document.querySelectorAll('[data-science-tech]').forEach(b=>b.onclick=()=>toggleSideTech(b.dataset.scienceTech,b.dataset.active==='1'));
  }catch(error){loadFailed('scienceSideTechs',error,renderScience)}
}
async function toggleSideTech(key,active){
  try{await api(`/api/science/side-techs/${encodeURIComponent(key)}`,{method:'POST',body:JSON.stringify({active})});toast(active?t('science.on','Side technology on'):t('science.off','Side technology off'));await renderScience()}catch(error){toast(error.message,true)}
}
