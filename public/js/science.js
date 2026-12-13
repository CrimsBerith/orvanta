// ORVANTA client · science (plan item Y3): the anomaly station, experiments, the galaxy atlas and side technologies.
// Classic script: shares globals with the other client scripts, loaded in index.html order (plan item C5).
const scienceClassNames={faint:'Faint signal',stable:'Stable anomaly',volatile:'Volatile anomaly'};
const scienceQualityNames={failed:'Failed',minor:'Minor finding',major:'Major finding',breakthrough:'Breakthrough'};
const scienceYieldNames={chain:'Opens a discovery chain',weakness:'Reveals a pirate nest weakness',plan:'Gives a side technology plan'};
function scienceOdds(odds){return Object.entries(odds).filter(([,v])=>v>0).map(([k,v])=>`${scienceQualityNames[k]} ${Math.round(v*100)}%`).join(' · ')}
function scienceAnomalyCard(a,board){
  const cls=board.classes.find(c=>c.key===a.anomaly_class)||{};
  const studying=a.status==='studying';
  return `<article class="card"><div class="row"><b>${esc(scienceClassNames[a.anomaly_class]||a.anomaly_class)}</b><span class="tag">${esc(a.source.replace('_',' ').toUpperCase())}</span></div><div class="small muted">Study costs ${fmt(cls.dataCost)} data · each stage about ${Math.ceil((cls.stageSeconds||0)/60)} min</div><button data-science-study="${esc(a.id)}" style="margin-top:8px" ${studying?'disabled':''}>${studying?'Under study':'Study'}</button></article>`;
}
function scienceResultText(r){
  if(!r)return '';
  if(r.quality==='failed')return 'The field collapsed. Nothing new was charted.';
  const first=r.firstFinder?' You are the first in the galaxy to chart it.':'';
  const reward=r.reward?.kind==='plan'?` Plan for ${esc(r.reward.techName)}.`:r.reward?.kind?` ${esc(scienceYieldNames[r.reward.kind])}.`:'';
  return `${esc(scienceQualityNames[r.quality])}: ${esc(r.phenomenonName||'')}.${r.newEntry?' New atlas entry.':''}${first}${reward} +${fmt(r.empirePoints)} Empire points.`;
}
function scienceExperimentCard(x){
  let body=`<p class="small">Next stage ${new Date(x.completesAt).toLocaleTimeString()}</p>`;
  if(x.phase==='deciding')body=`<p class="small">The field is calibrated. Choose how to run it.</p>${x.protocols.map(p=>`<div class="row"><span class="small">${esc(p.name)} · ${esc(scienceOdds(p.odds))}</span><button data-science-protocol="${esc(x.id)}" data-protocol="${esc(p.key)}">Run</button></div>`).join('')}`;
  else if(x.phase==='complete')body=`<p class="small">${scienceResultText(x.result)}</p>`;
  return `<article class="card"><div class="row"><b>${esc(scienceClassNames[x.anomalyClass]||x.anomalyClass)}</b><span class="tag">${esc(x.phase.toUpperCase())}</span></div>${body}</article>`;
}
function scienceAtlasRow(e){
  const who=e.firstFoundBy?` · first charted by ${esc(e.firstFoundBy.empireName)}`:'';
  const own=e.charted?` · yours: ${esc(scienceQualityNames[e.quality])}${e.yield?` · ${esc(scienceYieldNames[e.yield])}`:''}`:'';
  return `<div class="small"><b>${esc(e.name||'Uncharted')}</b> <span class="muted">(${esc(scienceClassNames[e.anomalyClass])})${who}${own}</span></div>`;
}
function scienceSideTechCard(t){
  const button=t.unlocked?`<button data-science-tech="${esc(t.key)}" data-active="${t.active?'0':'1'}">${t.active?'Switch off':'Switch on'}</button>`:'<span class="small muted">Plan not found yet</span>';
  return `<article class="card"><div class="row"><b>${esc(t.name)}</b><span class="tag">${t.active?'ON':'OFF'}</span></div><p class="small muted">${esc(t.effect)}</p>${button}</article>`;
}
async function renderScience(){
  try{
    const board=await api('/api/science');
    const t=board.title;
    $('scienceTitle').textContent=`${t.name} · ${t.entries} atlas entries${t.next?` · ${t.next.name} at ${t.next.minEntries}`:''} · nest weakness charges ${board.weaknessCharges}/${board.maxWeaknessCharges}`;
    $('scienceAnomalyCount').textContent=`${board.anomalies.length}/${board.maxStoredAnomalies} anomalies stored`;
    const scanning=board.scans.length>0;
    $('scienceScanBtn').textContent=scanning?`Scan returns ${new Date(board.scans[0].completes_at).toLocaleTimeString()}`:`Scan for anomalies (${fmt(board.scan.dataCost)} data, ${Math.ceil(board.scan.seconds/60)} min)`;
    $('scienceScanBtn').disabled=scanning;
    $('scienceScanBtn').onclick=startScienceScan;
    $('scienceAnomalies').innerHTML=board.anomalies.map(a=>scienceAnomalyCard(a,board)).join('')||'<p class="muted small">No anomalies stored. Scan, or bring some back from exploration.</p>';
    $('scienceExperiments').innerHTML=board.experiments.map(scienceExperimentCard).join('')||'<p class="muted small">No experiments yet.</p>';
    $('scienceAtlas').innerHTML=board.atlas.map(scienceAtlasRow).join('');
    $('scienceSideTechs').innerHTML=board.sideTechs.map(scienceSideTechCard).join('');
    document.querySelectorAll('[data-science-study]').forEach(b=>b.onclick=()=>startScienceExperiment(b.dataset.scienceStudy));
    document.querySelectorAll('[data-science-protocol]').forEach(b=>b.onclick=()=>chooseScienceProtocol(b.dataset.scienceProtocol,b.dataset.protocol));
    document.querySelectorAll('[data-science-tech]').forEach(b=>b.onclick=()=>toggleSideTech(b.dataset.scienceTech,b.dataset.active==='1'));
  }catch(error){toast(error.message,true)}
}
async function startScienceScan(){
  try{const r=await api('/api/science/scans',{method:'POST',headers:{'Idempotency-Key':idempotency()},body:JSON.stringify({originPlanetId:home()?.id})});toast(`Scan started · ${fmt(r.dataCost||0)} data`);await refresh();await renderScience()}catch(error){toast(error.message,true)}
}
async function startScienceExperiment(anomalyId){
  try{const r=await api('/api/science/experiments',{method:'POST',headers:{'Idempotency-Key':idempotency()},body:JSON.stringify({originPlanetId:home()?.id,anomalyId})});toast(`Experiment started · ${fmt(r.dataCost||0)} data`);log('Experiment started');await refresh();await renderScience()}catch(error){toast(error.message,true)}
}
async function chooseScienceProtocol(experimentId,protocol){
  try{await api(`/api/science/experiments/${encodeURIComponent(experimentId)}/protocol`,{method:'POST',body:JSON.stringify({protocol})});toast('Protocol set');await renderScience()}catch(error){toast(error.message,true)}
}
async function toggleSideTech(key,active){
  try{await api(`/api/science/side-techs/${encodeURIComponent(key)}`,{method:'POST',body:JSON.stringify({active})});toast(active?'Side technology on':'Side technology off');await renderScience()}catch(error){toast(error.message,true)}
}
