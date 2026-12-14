// ORVANTA client · Profiles, friends, messages, alliances (with applications, roles and join policy) and player trade.
// Classic script: shares globals with the other client scripts, loaded in index.html order (plan item C5).
const communityState={alliance:null,applications:[]};
function allianceRoleName(role){return t('alliance.role.'+role,String(role||''))}
function alliancePolicyName(policy){return policy==='invite_only'?t('alliance.policy.inviteOnly','Invite only'):t('alliance.policy.open','Open')}
// The rejoin cooldown after leaving (24 h on the server) is remembered per account, so the alliance card can say when
// joining opens again; it comes from the leave answer or from a cooldown error's details.availableAt.
function rejoinKey(){return `orvanta.rejoinAt.${state.user?.id||''}`}
function rememberRejoin(at){if(!at){return;}try{localStorage.setItem(rejoinKey(),new Date(at).toISOString())}catch{}}
function rejoinAt(){let at=null;try{at=localStorage.getItem(rejoinKey())}catch{}return at&&new Date(at).getTime()>Date.now()?at:null}
function noteCooldown(error){if(error?.code==='ALLIANCE_REJOIN_COOLDOWN'){rememberRejoin(error.details?.availableAt);}}
function allianceMemberRow(a,m){
  const me=m.username===state.user?.username;
  const label=m.display_name||m.username;
  const actions=[];
  if(!me&&m.role!=='founder'){
    if(a.myRole==='founder'){
      actions.push(m.role==='officer'
        ?`<button data-alliance-role="${esc(m.username)}" data-role="member" aria-label="${esc(t('alliance.demoteNamed','Make @{name} a member',{name:m.username}))}">${esc(t('alliance.demote','Demote'))}</button>`
        :`<button data-alliance-role="${esc(m.username)}" data-role="officer" aria-label="${esc(t('alliance.promoteNamed','Make @{name} an officer',{name:m.username}))}">${esc(t('alliance.promote','Promote'))}</button>`);
    }
    if(a.myRole==='founder'||(a.myRole==='officer'&&m.role==='member')){
      actions.push(`<button data-alliance-kick="${esc(m.username)}" aria-label="${esc(t('alliance.kickNamed','Remove @{name} from the alliance',{name:m.username}))}">${esc(t('alliance.kick','Remove'))}</button>`);
    }
  }
  return `<div class="row"><span>${esc(label)} <span class="muted">@${esc(m.username)}</span>${me?` <span class="muted">(${esc(t('community.you','You'))})</span>`:''}</span><span><span class="tag">${esc(allianceRoleName(m.role).toLocaleUpperCase(locale()))}</span> ${actions.join(' ')}</span></div>`;
}
function allianceApplicationRow(ap){
  const who=ap.display_name||ap.username;
  return `<div class="card"><div class="row"><b>${esc(who)} <span class="muted">@${esc(ap.username)}</span></b><span class="muted small">${esc(ap.empire_name||'')}</span></div>${ap.message?`<p class="small">${esc(ap.message)}</p>`:''}<p class="muted small">${esc(t('alliance.applicationSent','Sent'))} ${whenHtml(ap.created_at)} · ${esc(t('alliance.applicationExpires','expires'))} ${whenHtml(ap.expires_at)}</p><div class="actions"><button data-application-accept="${esc(ap.id)}" aria-label="${esc(t('alliance.acceptNamed','Accept the application of @{name}',{name:ap.username}))}">${esc(t('community.accept','Accept'))}</button> <button data-application-decline="${esc(ap.id)}" aria-label="${esc(t('alliance.declineNamed','Decline the application of @{name}',{name:ap.username}))}">${esc(t('community.decline','Decline'))}</button></div></div>`;
}
function myAllianceHtml(a){
  if(!a){
    const at=rejoinAt();
    return `<span>${esc(t('community.noAlliance','You are not in an alliance.'))}</span>${at?`<p class="small muted" data-rejoin-cooldown>${esc(t('alliance.rejoinAt','You can join another alliance'))} ${whenHtml(at)}.</p>`:''}`;
  }
  const founder=a.myRole==='founder';
  const policy=`<p class="small">${esc(t('alliance.joinPolicy','Joining: {policy}',{policy:alliancePolicyName(a.join_policy)}))}${founder?` <button id="allianceJoinPolicyBtn" data-policy="${a.join_policy==='invite_only'?'open':'invite_only'}">${esc(a.join_policy==='invite_only'?t('alliance.makeOpen','Open to everyone'):t('alliance.makeInviteOnly','Make invite-only'))}</button>`:''}</p>`;
  const members=(a.members||[]).map(m=>allianceMemberRow(a,m)).join('');
  const apps=Array.isArray(a.pending_applications)
    ?`<div class="divider"></div><b class="small">${esc(t('alliance.applications','Applications ({count})',{count:fmt(a.pending_applications.length)}))}</b><div class="stack small" style="margin-top:7px">${a.pending_applications.map(allianceApplicationRow).join('')||`<span class="muted">${esc(t('alliance.noApplications','No pending applications.'))}</span>`}</div>`:'';
  return `<div class="row"><b>[${esc(a.tag)}] ${esc(a.name)}</b><span class="tag">${esc(allianceRoleName(a.myRole).toLocaleUpperCase(locale()))}</span></div><p>${esc(a.description||'')}</p><p class="muted">${esc(t('alliance.members','{count} / {limit} members',{count:fmt(a.member_count),limit:fmt(a.member_limit)}))}${a.joinedAt?` · ${esc(t('alliance.joined','joined'))} ${whenHtml(a.joinedAt)}`:''}</p>${policy}<div class="stack small">${members}</div>${apps}<button id="leaveAllianceBtn" style="margin-top:8px">${esc(t('community.leaveAlliance','Leave alliance'))}</button>`;
}
function publicAllianceRow(a,mine,pendingIds){
  const inviteOnly=a.join_policy==='invite_only';
  const applied=pendingIds.has(a.id);
  const name=`[${a.tag}] ${a.name}`;
  const button=inviteOnly
    ?`<button data-alliance-apply="${esc(a.id)}" aria-label="${esc(`${t('alliance.apply','Apply')}: ${name}`)}" ${mine||applied?'disabled':''}>${esc(applied?t('alliance.applied','Applied'):t('alliance.apply','Apply'))}</button>`
    :`<button data-alliance-join="${esc(a.id)}" aria-label="${esc(`${t('community.join','Join')}: ${name}`)}" ${mine?'disabled':''}>${esc(t('community.join','Join'))}</button>`;
  return `<div class="row"><span>${esc(name)} · ${esc(t('alliance.memberCount','{count} members',{count:fmt(a.member_count)}))} <span class="tag">${esc(alliancePolicyName(a.join_policy).toLocaleUpperCase(locale()))}</span></span>${button}</div>`;
}
function myApplicationRow(ap){
  return `<div class="row"><span>[${esc(ap.tag)}] ${esc(ap.name)} · <span class="muted">${esc(t('alliance.applicationExpires','expires'))} ${whenHtml(ap.expires_at)}</span>${ap.message?`<br><span class="muted">${esc(ap.message)}</span>`:''}</span><button data-application-withdraw="${esc(ap.id)}" aria-label="${esc(t('alliance.withdrawNamed','Withdraw the application to [{tag}] {name}',{tag:ap.tag,name:ap.name}))}">${esc(t('alliance.withdraw','Withdraw'))}</button></div>`;
}
async function renderCommunity(){
  try{
    const [profile,friends,inbox,alliance,invites,alliances,offers,myOffers,refunds,rankings,blocks,applications]=await Promise.all([
      api('/api/social/me'),api('/api/social/friends'),api('/api/social/inbox'),api('/api/alliances/me'),api('/api/alliances/invitations'),api('/api/alliances'),api('/api/market/player-offers'),api('/api/market/player-offers/mine'),api('/api/market/player-refunds'),api('/api/rankings?category='+encodeURIComponent($('rankingCategory')?.value||'empire')),api('/api/social/blocks'),api('/api/alliances/applications/mine')
    ]);
    communityState.alliance=alliance.alliance||null;communityState.applications=applications.applications||[];
    const p=profile.profile||{};
    // A refresh does not overwrite profile fields the player is editing.
    setFieldValue($('profileDisplayName'),p.display_name||p.username||'');setFieldValue($('profileBio'),p.bio||'');setFieldValue($('profileAvatar'),p.avatar_key||'wanderer');
    if($('profilePublic').dataset.touched!=='1'){$('profilePublic').checked=p.is_public!==false;}
    $('profileStatus').textContent=`${p.empire_name||t('community.noEmpire','Empire not found')} · ${p.username||''}`;
    const fr=friends.friends||[],incoming=friends.incomingRequests||[],outgoing=friends.outgoingRequests||[];
    const named=(label,user)=>`aria-label="${esc(`${label}: @${user}`)}"`;
    $('incomingFriendRequests').innerHTML=incoming.map(x=>`<div class="row"><span>${esc(x.display_name||x.username)} <span class="muted">@${esc(x.username)}</span></span><span><button data-friend-accept="${esc(x.username)}" ${named(t('community.accept','Accept'),x.username)}>${esc(t('community.accept','Accept'))}</button> <button data-friend-decline="${esc(x.username)}" ${named(t('community.decline','Decline'),x.username)}>${esc(t('community.decline','Decline'))}</button></span></div>`).join('')||`<span>${esc(t('community.noIncoming','No incoming requests.'))}</span>`;
    $('outgoingFriendRequests').innerHTML=outgoing.map(x=>`<div class="row"><span>${esc(x.display_name||x.username)} <span class="muted">@${esc(x.username)}</span></span><span class="tag">${esc(t('community.pending','PENDING'))}</span></div>`).join('')||`<span>${esc(t('community.noSent','No sent requests.'))}</span>`;
    $('friendList').innerHTML=fr.map(x=>`<div class="row"><span>${esc(x.display_name||x.username)} <span class="muted">@${esc(x.username)}</span></span><span><button data-open-chat="${esc(x.username)}" ${named(t('community.message','Message'),x.username)}>${esc(t('community.message','Message'))}</button> <button data-remove-friend="${esc(x.username)}" ${named(t('community.remove','Remove'),x.username)}>${esc(t('community.remove','Remove'))}</button></span></div>`).join('')||`<span>${esc(t('community.noFriends','No friends yet. Add a nearby player by username.'))}</span>`;
    $('blockedPlayersList').innerHTML=(blocks.blockedPlayers||[]).map(x=>`<div class="row"><span>${esc(x.display_name||x.username)} <span class="muted">@${esc(x.username)}</span></span><button data-unblock-player="${esc(x.username)}" ${named(t('community.unblock','Unblock'),x.username)}>${esc(t('community.unblock','Unblock'))}</button></div>`).join('')||`<span>${esc(t('community.noBlocked','No blocked players.'))}</span>`;
    $('conversationList').innerHTML=(inbox.conversations||[]).map(x=>`<button data-open-chat="${esc(x.username)}" style="text-align:left"><b>${esc(x.display_name||x.username)}</b> · ${esc(t('community.unread','{count} unread',{count:fmt(x.unread_count)}))}<br><span class="muted small">${esc(x.last_message||'')}</span></button>`).join('')||`<span class="muted">${esc(t('community.noConversations','No conversations yet.'))}</span>`;
    $('myAlliance').innerHTML=myAllianceHtml(alliance.alliance);
    $('allianceCreateForm').classList.toggle('hidden',!!alliance.alliance);
    $('allianceInvitations').innerHTML=(invites.invitations||[]).map(i=>`<div class="row"><span>[${esc(i.tag)}] ${esc(i.name)} · ${esc(i.inviter_username)}</span><span><button data-alliance-accept="${esc(i.id)}" aria-label="${esc(`${t('community.accept','Accept')}: [${i.tag}] ${i.name}`)}">${esc(t('community.accept','Accept'))}</button> <button data-alliance-decline="${esc(i.id)}" aria-label="${esc(`${t('community.decline','Decline')}: [${i.tag}] ${i.name}`)}">${esc(t('community.decline','Decline'))}</button></span></div>`).join('')||`<span>${esc(t('community.noInvitations','No pending invitations.'))}</span>`;
    const pendingIds=new Set(communityState.applications.map(ap=>ap.alliance_id));
    $('publicAllianceList').innerHTML=(alliances.alliances||[]).filter(a=>!alliance.alliance||a.id!==alliance.alliance.id).slice(0,8).map(a=>publicAllianceRow(a,!!alliance.alliance,pendingIds)).join('')||`<span>${esc(t('community.noPublicAlliances','No public alliances yet.'))}</span>`;
    $('myAllianceApplications').innerHTML=communityState.applications.map(myApplicationRow).join('')||`<span class="muted">${esc(t('alliance.noMyApplications','No pending applications. Invite-only alliances take applications.'))}</span>`;
    $('playerTradeOffers').innerHTML=(offers.offers||[]).map(o=>`<div class="card"><div class="row"><b>${esc(o.seller_display_name||o.seller_username)}</b><span class="tag">${esc(t('exchange.playerOffer','PLAYER OFFER'))}</span></div><div>${esc(t('exchange.offerLine','{give} for {want}',{give:`${fmt(o.give_amount)} ${unitName(o.give_resource)}`,want:`${fmt(o.want_amount)} ${unitName(o.want_resource)}`}))}</div><div class="muted small">${esc(o.seller_empire||t('community.empire','Empire'))} · ${esc(t('exchange.expires','expires'))} ${whenHtml(o.expires_at)}</div><button data-accept-player-trade="${esc(o.id)}" aria-label="${esc(t('exchange.acceptNamed','Accept the offer from {seller} at {planet}',{seller:o.seller_display_name||o.seller_username,planet:currentPlanet()?.name||''}))}">${esc(t('exchange.acceptAt','Accept at {planet}',{planet:currentPlanet()?.name||''}))}</button></div>`).join('')||`<span>${esc(t('exchange.none','No player offers available.'))}</span>`;
    $('myPlayerTradeOffers').innerHTML=(myOffers.offers||[]).slice(0,8).map(o=>`<div class="row"><span>${fmt(o.give_amount)} ${esc(unitName(o.give_resource))} → ${fmt(o.want_amount)} ${esc(unitName(o.want_resource))} <span class="tag">${esc(statusTag(o.status))}</span></span>${o.status==='open'?`<button data-cancel-player-trade="${esc(o.id)}" aria-label="${esc(t('exchange.cancelNamed','Cancel the offer of {amount} {resource}',{amount:fmt(o.give_amount),resource:unitName(o.give_resource)}))}">${esc(t('common.cancel','Cancel'))}</button>`:''}</div>`).join('')||`<span>${esc(t('exchange.noMine','No offers published yet.'))}</span>`;
    $('tradeRefunds').innerHTML=(refunds.refunds||[]).map(r=>`<div class="row"><span>${fmt(r.remaining_amount)} ${esc(unitName(r.resource))} · ${esc(r.preferred_planet||t('exchange.refund','Refund'))}</span><button data-claim-refund="${esc(r.id)}" aria-label="${esc(t('claim.namedTo','Claim {what} to {planet}',{what:`${fmt(r.remaining_amount)} ${unitName(r.resource)}`,planet:currentPlanet()?.name||''}))}">${esc(claimLabel())}</button></div>`).join('')||`<span>${esc(t('exchange.noRefunds','No pending refunds.'))}</span>`;
    $('rankingsList').innerHTML=(rankings.rankings||[]).slice(0,12).map(r=>`<div class="row"><span>#${fmt(r.rank)} ${esc(r.display_name)} <span class="muted">${esc(r.empire_name)}</span></span><b>${fmt(r.score)}</b></div>`).join('')||`<span>${esc(t('community.noRanked','No ranked empires yet.'))}</span>`;
    document.querySelectorAll('[data-friend-accept]').forEach(b=>{b.onclick=()=>respondFriend(b.dataset.friendAccept,'accept');});
    document.querySelectorAll('[data-friend-decline]').forEach(b=>{b.onclick=()=>respondFriend(b.dataset.friendDecline,'decline');});
    document.querySelectorAll('[data-open-chat]').forEach(b=>{b.onclick=()=>loadConversation(b.dataset.openChat);});
    document.querySelectorAll('[data-remove-friend]').forEach(b=>{b.onclick=()=>removeFriend(b.dataset.removeFriend);});
    document.querySelectorAll('[data-unblock-player]').forEach(b=>{b.onclick=()=>unblockPlayer(b.dataset.unblockPlayer);});
    document.querySelectorAll('[data-alliance-accept]').forEach(b=>{b.onclick=()=>respondAlliance(b.dataset.allianceAccept,'accept');});
    document.querySelectorAll('[data-alliance-decline]').forEach(b=>{b.onclick=()=>respondAlliance(b.dataset.allianceDecline,'decline');});
    document.querySelectorAll('[data-alliance-join]').forEach(b=>{b.onclick=()=>joinAlliance(b.dataset.allianceJoin);});
    document.querySelectorAll('[data-alliance-apply]').forEach(b=>{b.onclick=()=>applyToAlliance(b.dataset.allianceApply);});
    document.querySelectorAll('[data-application-withdraw]').forEach(b=>{b.onclick=()=>withdrawApplication(b.dataset.applicationWithdraw);});
    document.querySelectorAll('[data-application-accept]').forEach(b=>{b.onclick=()=>respondApplication(b.dataset.applicationAccept,'accept');});
    document.querySelectorAll('[data-application-decline]').forEach(b=>{b.onclick=()=>respondApplication(b.dataset.applicationDecline,'decline');});
    document.querySelectorAll('[data-alliance-kick]').forEach(b=>{b.onclick=()=>kickAllianceMember(b.dataset.allianceKick);});
    document.querySelectorAll('[data-alliance-role]').forEach(b=>{b.onclick=()=>setAllianceRole(b.dataset.allianceRole,b.dataset.role);});
    document.querySelectorAll('[data-cancel-player-trade]').forEach(b=>{b.onclick=()=>cancelPlayerTrade(b.dataset.cancelPlayerTrade);});
    document.querySelectorAll('[data-accept-player-trade]').forEach(b=>{b.onclick=()=>acceptPlayerTrade(b.dataset.acceptPlayerTrade);});
    document.querySelectorAll('[data-claim-refund]').forEach(b=>{b.onclick=()=>claimTradeRefund(b.dataset.claimRefund);});
    if($('leaveAllianceBtn')){$('leaveAllianceBtn').onclick=leaveCurrentAlliance;}
    if($('allianceJoinPolicyBtn')){$('allianceJoinPolicyBtn').onclick=()=>setJoinPolicy($('allianceJoinPolicyBtn').dataset.policy);}
  }catch(error){loadFailed('myAlliance',error,renderCommunity)}
}
async function viewPublicProfile(username){
  try{
    activateTab('community');
    const result=await api('/api/social/profile/'+encodeURIComponent(username));
    const p=result.profile||{};
    state.viewedProfile=p;
    $('publicProfileTitle').textContent=`${p.display_name||p.username} · @${p.username}`;
    $('publicProfileDetails').innerHTML=`<p>${esc(p.bio||t('profile.noBio','No biography provided.'))}</p><p>${esc(t('profile.empire','Empire:'))} <b>${esc(p.empire_name||t('common.unknown','Unknown'))}</b> · ${esc(t('profile.stats','Colonies: {colonies} · Research levels: {research}',{colonies:fmt(p.colony_count),research:fmt(p.research_levels)}))}</p><p class="muted">${esc(t('profile.stats2','Buildings: {buildings} · Prestige: {prestige}',{buildings:fmt(p.building_levels),prestige:fmt(p.prestige_points)}))}</p>`;
    $('publicProfileViewer').classList.remove('hidden');
    $('publicProfileAddFriendBtn').textContent=p.is_friend?t('profile.alreadyFriends','Already friends'):t('galaxy.addFriend','Add friend');
    $('publicProfileAddFriendBtn').disabled=!!p.is_friend;
    $('publicProfileAddFriendBtn').onclick=()=>quickFriendRequest(p.username);
    $('publicProfileBlockBtn').onclick=()=>blockCommunityPlayer(p.username);
    $('publicProfileViewer').scrollIntoView({behavior:'smooth',block:'nearest'});
  }catch(e){toast(e.message,true)}
}
async function blockCommunityPlayer(username){
  if(!confirm(t('community.confirmBlock','Block @{name}? This prevents friend requests and direct messages.',{name:username}))){return;}
  try{await api('/api/social/blocks',{method:'POST',body:JSON.stringify({username})});toast(t('community.blocked','@{name} blocked.',{name:username}));$('publicProfileViewer').classList.add('hidden');await renderCommunity()}catch(e){toast(e.message,true)}
}
async function unblockPlayer(username){
  try{await api('/api/social/blocks/'+encodeURIComponent(username),{method:'DELETE'});toast(t('community.unblocked','@{name} unblocked.',{name:username}));await renderCommunity()}catch(e){toast(e.message,true)}
}
$('closePublicProfileBtn').onclick=()=>$('publicProfileViewer').classList.add('hidden');
async function saveProfile(){try{await api('/api/social/me',{method:'PATCH',body:JSON.stringify({displayName:$('profileDisplayName').value,bio:$('profileBio').value,avatarKey:$('profileAvatar').value,isPublic:$('profilePublic').checked})});toast(t('community.profileSaved','Profile updated.'));for(const id of ['profileDisplayName','profileBio','profileAvatar','profilePublic']){delete $(id).dataset.touched;}await renderCommunity()}catch(e){toast(e.message,true)}}
async function addFriend(){try{const username=$('friendUsername').value.trim();const r=await api('/api/social/friends/requests',{method:'POST',body:JSON.stringify({username})});toast(r.status==='accepted'?t('community.nowFriends','You are now friends.'):t('community.requestSent','Friend request sent.'));$('friendUsername').value='';await renderCommunity()}catch(e){toast(e.message,true)}}
async function removeFriend(username){
  if(!confirm(t('community.confirmRemove','Remove @{name} from your friends?',{name:username}))){return;}
  try{await api('/api/social/friends/'+encodeURIComponent(username),{method:'DELETE'});toast(t('community.removed','@{name} removed from friends.',{name:username}));$('conversationMessages').innerHTML=`<p class="muted">${esc(t('community.friendshipRemoved','Friendship removed. Direct messages are no longer available.'))}</p>`;await renderCommunity()}catch(e){toast(e.message,true)}
}
async function respondFriend(username,action){try{await api('/api/social/friends/respond',{method:'POST',body:JSON.stringify({username,action})});toast(action==='accept'?t('community.requestAccepted','Friend request accepted.'):t('community.requestDeclined','Request declined.'));await renderCommunity()}catch(e){toast(e.message,true)}}
async function loadConversation(username){try{const r=await api('/api/social/messages/'+encodeURIComponent(username));$('messageUsername').value=username;$('conversationMessages').innerHTML=r.messages.map(m=>`<p><b>${m.sender_user_id===state.user.id?esc(t('community.you','You')):esc(username)}</b> · ${whenHtml(m.sent_at)}<br>${esc(m.body)}</p>`).join('')||emptyState(t('community.noMessages','No messages yet.'));await api('/api/social/messages/'+encodeURIComponent(username),{method:'POST',body:'{}'});await renderCommunity()}catch(e){toast(e.message,true)}}
async function sendPlayerMessage(){try{const toUsername=$('messageUsername').value.trim();const body=$('messageBody').value.trim();await api('/api/social/messages',{method:'POST',idempotent:true,body:JSON.stringify({toUsername,body})});$('messageBody').value='';toast(t('community.messageSent','Message sent.'));await loadConversation(toUsername)}catch(e){toast(e.message,true)}}
async function foundAlliance(){try{await api('/api/alliances',{method:'POST',body:JSON.stringify({name:$('allianceName').value,tag:$('allianceTag').value,description:$('allianceDescription').value})});toast(t('community.allianceFounded','Alliance founded.'));await renderCommunity()}catch(e){noteCooldown(e);toast(e.message,true)}}
async function inviteAllianceMember(){try{const alliance=await api('/api/alliances/me');if(!alliance.alliance){throw new Error(t('community.needAlliance','Found or join an alliance first.'));}await api(`/api/alliances/${alliance.alliance.id}/invites`,{method:'POST',body:JSON.stringify({username:$('allianceInviteUsername').value.trim()})});toast(t('community.inviteSent','Alliance invitation sent.'));$('allianceInviteUsername').value='';}catch(e){toast(e.message,true)}}
async function respondAlliance(id,action){try{await api(`/api/alliances/invitations/${id}/respond`,{method:'POST',body:JSON.stringify({action})});toast(action==='accept'?t('community.joinedAlliance','Joined alliance.'):t('community.invitationDeclined','Invitation declined.'));await renderCommunity()}catch(e){noteCooldown(e);toast(e.message,true);if(e.code==='ALLIANCE_REJOIN_COOLDOWN'){await renderCommunity();}}}
async function joinAlliance(id){
  try{await api(`/api/alliances/${id}/join`,{method:'POST',body:'{}'});toast(t('community.joinedPublic','Joined public alliance.'));await renderCommunity()}
  catch(e){
    noteCooldown(e);
    // An alliance that switched to invite-only since the list was drawn takes applications instead.
    toast(e.code==='ALLIANCE_INVITE_ONLY'?t('alliance.nowInviteOnly','This alliance is invite-only now. Apply to join instead.'):e.message,true);
    if(e.code==='ALLIANCE_INVITE_ONLY'||e.code==='ALLIANCE_REJOIN_COOLDOWN'){await renderCommunity();}
  }
}
async function applyToAlliance(id){
  try{
    const message=$('allianceApplyMessage').value.trim();
    await api(`/api/alliances/${id}/applications`,{method:'POST',body:JSON.stringify(message?{message}:{})});
    $('allianceApplyMessage').value='';delete $('allianceApplyMessage').dataset.touched;
    toast(t('alliance.applySent','Application sent. The founder or an officer decides.'));
    await renderCommunity();
  }catch(e){noteCooldown(e);toast(e.message,true);if(e.code==='ALLIANCE_IS_OPEN'||e.code==='ALLIANCE_REJOIN_COOLDOWN'){await renderCommunity();}}
}
async function withdrawApplication(id){
  const ap=communityState.applications.find(x=>x.id===id);
  if(!confirm(t('alliance.confirmWithdraw','Withdraw your application to [{tag}] {name}?',{tag:ap?.tag||'',name:ap?.name||''}))){return;}
  try{await api(`/api/alliances/applications/${encodeURIComponent(id)}`,{method:'DELETE'});toast(t('alliance.withdrawn','Application withdrawn.'));await renderCommunity()}catch(e){toast(e.message,true)}
}
async function respondApplication(id,action){
  const a=communityState.alliance;
  if(!a){return;}
  const ap=(a.pending_applications||[]).find(x=>x.id===id);
  if(action==='decline'&&!confirm(t('alliance.confirmDecline','Decline the application of @{name}?',{name:ap?.username||''}))){return;}
  try{
    const r=await api(`/api/alliances/${a.id}/applications/${encodeURIComponent(id)}/respond`,{method:'POST',body:JSON.stringify({action})});
    toast(r.status==='accepted'?t('alliance.applicationAccepted','@{name} joined the alliance.',{name:ap?.username||''}):r.status==='expired'?t('alliance.applicationExpired','That application had expired.'):t('alliance.applicationDeclined','Application declined.'));
    await renderCommunity();
  }catch(e){toast(e.message,true)}
}
async function kickAllianceMember(username){
  const a=communityState.alliance;
  if(!a||!confirm(t('alliance.confirmKick','Remove @{name} from the alliance? They wait 24 hours before joining another alliance.',{name:username}))){return;}
  try{await api(`/api/alliances/${a.id}/members/kick`,{method:'POST',body:JSON.stringify({username})});toast(t('alliance.kicked','@{name} was removed from the alliance.',{name:username}));await renderCommunity()}catch(e){toast(e.message,true)}
}
async function setAllianceRole(username,role){
  const a=communityState.alliance;
  if(!a){return;}
  const question=role==='officer'?t('alliance.confirmPromote','Make @{name} an officer? Officers can invite players, decide applications and remove members.',{name:username}):t('alliance.confirmDemote','Make @{name} a member again?',{name:username});
  if(!confirm(question)){return;}
  try{await api(`/api/alliances/${a.id}/members/role`,{method:'POST',body:JSON.stringify({username,role})});toast(t('alliance.roleSet','@{name} is now {role}.',{name:username,role:allianceRoleName(role)}));await renderCommunity()}catch(e){toast(e.message,true)}
}
async function setJoinPolicy(policy){
  const a=communityState.alliance;
  if(!a){return;}
  const question=policy==='open'?t('alliance.confirmOpen','Open the alliance to everyone? Players join directly, and pending applications expire.'):t('alliance.confirmInviteOnly','Make the alliance invite-only? Players then need an invitation or an accepted application.');
  if(!confirm(question)){return;}
  try{await api(`/api/alliances/${a.id}`,{method:'PATCH',body:JSON.stringify({joinPolicy:policy})});toast(t('alliance.policySet','Joining is now: {policy}.',{policy:alliancePolicyName(policy)}));await renderCommunity()}catch(e){toast(e.message,true)}
}
async function leaveCurrentAlliance(){
  if(!confirm(t('community.confirmLeave','Leave your alliance? Your support fleets at allies return home, and you need a new invitation or an open alliance to join again.'))){return;}
  try{const r=await api('/api/alliances/leave',{method:'POST',body:'{}'});rememberRejoin(r.rejoinAvailableAt);toast(t('community.left','You left the alliance.'));await renderCommunity()}catch(e){toast(e.message,true)}
}
async function publishPlayerTrade(){
  try{
    const p=currentPlanet();
    const expiresHours=Number($('tradeExpiresHours').value||24);
    if(!Number.isInteger(expiresHours)||expiresHours<1||expiresHours>72){throw new Error(t('exchange.expiryRange','Choose an offer time between 1 and 72 hours.'));}
    await api('/api/market/player-offers',{method:'POST',idempotent:true,body:JSON.stringify({planetId:p.id,giveResource:$('tradeGiveResource').value,giveAmount:Number($('tradeGiveAmount').value),wantResource:$('tradeWantResource').value,wantAmount:Number($('tradeWantAmount').value),expiresHours})});
    toast(t('exchange.published','Trade offer published. Offered resources are reserved at {planet}.',{planet:p.name}));
    await refresh();if(state.tab!=='community'){await renderCommunity();}
  }catch(e){toast(e.message,true)}
}
async function acceptPlayerTrade(id){try{const p=currentPlanet();await api(`/api/market/player-offers/${id}/accept`,{method:'POST',idempotent:true,body:JSON.stringify({planetId:p.id})});toast(t('exchange.completed','Player trade completed at {planet}.',{planet:p.name}));await refresh();if(state.tab!=='community'){await renderCommunity();}}catch(e){toast(e.message,true)}}
async function cancelPlayerTrade(id){try{await api(`/api/market/player-offers/${id}/cancel`,{method:'POST',body:'{}'});toast(t('exchange.cancelled','Offer cancelled. Escrow moved to refund claims.'));await renderCommunity()}catch(e){toast(e.message,true)}}
async function claimTradeRefund(id){try{const p=currentPlanet();const result=await api(`/api/market/player-refunds/${id}/claim`,{method:'POST',body:JSON.stringify({planetId:p.id})});toast(t('exchange.refundClaimed','Claimed {amount} {resource} to {planet}.',{amount:fmt(result.claimed),resource:unitName(result.resource),planet:p.name}));await refresh();if(state.tab!=='community'){await renderCommunity();}}catch(e){toast(e.message,true)}}
$('refreshCommunityBtn').onclick=renderCommunity;
$('saveProfileBtn').onclick=saveProfile;
$('friendRequestBtn').onclick=addFriend;
$('sendMessageBtn').onclick=sendPlayerMessage;
$('createAllianceBtn').onclick=foundAlliance;
$('allianceInviteBtn').onclick=inviteAllianceMember;
$('createTradeBtn').onclick=publishPlayerTrade;
$('rankingCategory').onchange=renderCommunity;
