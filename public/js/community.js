// ORVANTA client · Profiles, friends, messages, alliances and player trade.
// Classic script: shares globals with the other client scripts, loaded in index.html order (plan item C5).
async function renderCommunity(){
  try{
    const [profile,friends,inbox,alliance,invites,alliances,offers,myOffers,refunds,rankings,blocks]=await Promise.all([
      api('/api/social/me'),api('/api/social/friends'),api('/api/social/inbox'),api('/api/alliances/me'),api('/api/alliances/invitations'),api('/api/alliances'),api('/api/market/player-offers'),api('/api/market/player-offers/mine'),api('/api/market/player-refunds'),api('/api/rankings?category='+encodeURIComponent($('rankingCategory')?.value||'empire')),api('/api/social/blocks')
    ]);
    const p=profile.profile||{};
    $('profileDisplayName').value=p.display_name||p.username||'';$('profileBio').value=p.bio||'';$('profileAvatar').value=p.avatar_key||'wanderer';$('profilePublic').checked=p.is_public!==false;
    $('profileStatus').textContent=`${p.empire_name||'Empire not found'} · ${p.username||''}`;
    const fr=friends.friends||[],incoming=friends.incomingRequests||[],outgoing=friends.outgoingRequests||[];
    $('incomingFriendRequests').innerHTML=incoming.map(x=>`<div class="row"><span>${esc(x.display_name||x.username)} <span class="muted">@${esc(x.username)}</span></span><span><button data-friend-accept="${esc(x.username)}">Accept</button> <button data-friend-decline="${esc(x.username)}">Decline</button></span></div>`).join('')||'<span>No incoming requests.</span>';
    $('outgoingFriendRequests').innerHTML=outgoing.map(x=>`<div class="row"><span>${esc(x.display_name||x.username)} <span class="muted">@${esc(x.username)}</span></span><span class="tag">PENDING</span></div>`).join('')||'<span>No sent requests.</span>';
    $('friendList').innerHTML=fr.map(x=>`<div class="row"><span>${esc(x.display_name||x.username)} <span class="muted">@${esc(x.username)}</span></span><span><button data-open-chat="${esc(x.username)}">Message</button> <button data-remove-friend="${esc(x.username)}">Remove</button></span></div>`).join('')||'<span>No friends yet. Add a nearby player by username.</span>';
    $('blockedPlayersList').innerHTML=(blocks.blockedPlayers||[]).map(x=>`<div class="row"><span>${esc(x.display_name||x.username)} <span class="muted">@${esc(x.username)}</span></span><button data-unblock-player="${esc(x.username)}">Unblock</button></div>`).join('')||'<span>No blocked players.</span>';
    $('conversationList').innerHTML=(inbox.conversations||[]).map(x=>`<button data-open-chat="${esc(x.username)}" style="text-align:left"><b>${esc(x.display_name||x.username)}</b> · ${fmt(x.unread_count)} unread<br><span class="muted small">${esc(x.last_message||'')}</span></button>`).join('')||'<span class="muted">No conversations yet.</span>';
    $('myAlliance').innerHTML=alliance.alliance?`<div class="row"><b>[${esc(alliance.alliance.tag)}] ${esc(alliance.alliance.name)}</b><span class="tag">${esc(alliance.alliance.myRole)}</span></div><p>${esc(alliance.alliance.description||'')}</p><p class="muted">${fmt(alliance.alliance.member_count)} / ${fmt(alliance.alliance.member_limit)} members</p><div class="small">${(alliance.alliance.members||[]).map(m=>`${esc(m.display_name||m.username)} (${esc(m.role)})`).join(' · ')}</div><button id="leaveAllianceBtn" style="margin-top:8px">Leave alliance</button>`:'<span>You are not in an alliance.</span>';
    $('allianceCreateForm').classList.toggle('hidden',!!alliance.alliance);
    $('allianceInvitations').innerHTML=(invites.invitations||[]).map(i=>`<div class="row"><span>[${esc(i.tag)}] ${esc(i.name)} · ${esc(i.inviter_username)}</span><span><button data-alliance-accept="${i.id}">Accept</button> <button data-alliance-decline="${i.id}">Decline</button></span></div>`).join('')||'<span>No pending invitations.</span>';
    $('publicAllianceList').innerHTML=(alliances.alliances||[]).filter(a=>!alliance.alliance||a.id!==alliance.alliance.id).slice(0,8).map(a=>`<div class="row"><span>[${esc(a.tag)}] ${esc(a.name)} · ${fmt(a.member_count)} members</span><button data-alliance-join="${a.id}" ${alliance.alliance?'disabled':''}>Join</button></div>`).join('')||'<span>No public alliances yet.</span>';
    $('playerTradeOffers').innerHTML=(offers.offers||[]).map(o=>`<div class="card"><div class="row"><b>${esc(o.seller_display_name||o.seller_username)}</b><span class="tag">PLAYER OFFER</span></div><div>${fmt(o.give_amount)} ${esc(o.give_resource)} <span class="muted">for</span> ${fmt(o.want_amount)} ${esc(o.want_resource)}</div><div class="muted small">${esc(o.seller_empire||'Empire')} · expires ${new Date(o.expires_at).toLocaleString()}</div><button data-accept-player-trade="${o.id}">Accept from homeworld</button></div>`).join('')||'<span>No player offers available.</span>';
    $('myPlayerTradeOffers').innerHTML=(myOffers.offers||[]).slice(0,8).map(o=>`<div class="row"><span>${fmt(o.give_amount)} ${esc(o.give_resource)} → ${fmt(o.want_amount)} ${esc(o.want_resource)} <span class="tag">${esc(o.status)}</span></span>${o.status==='open'?`<button data-cancel-player-trade="${o.id}">Cancel</button>`:''}</div>`).join('')||'<span>No offers published yet.</span>';
    $('tradeRefunds').innerHTML=(refunds.refunds||[]).map(r=>`<div class="row"><span>${fmt(r.remaining_amount)} ${esc(r.resource)} · ${esc(r.preferred_planet||'Refund')}</span><button data-claim-refund="${r.id}">Claim to homeworld</button></div>`).join('')||'<span>No pending refunds.</span>';
    $('rankingsList').innerHTML=(rankings.rankings||[]).slice(0,12).map(r=>`<div class="row"><span>#${r.rank} ${esc(r.display_name)} <span class="muted">${esc(r.empire_name)}</span></span><b>${fmt(r.score)}</b></div>`).join('')||'<span>No ranked empires yet.</span>';
    document.querySelectorAll('[data-friend-accept]').forEach(b=>b.onclick=()=>respondFriend(b.dataset.friendAccept,'accept'));
    document.querySelectorAll('[data-friend-decline]').forEach(b=>b.onclick=()=>respondFriend(b.dataset.friendDecline,'decline'));
    document.querySelectorAll('[data-open-chat]').forEach(b=>b.onclick=()=>loadConversation(b.dataset.openChat));
    document.querySelectorAll('[data-remove-friend]').forEach(b=>b.onclick=()=>removeFriend(b.dataset.removeFriend));
    document.querySelectorAll('[data-unblock-player]').forEach(b=>b.onclick=()=>unblockPlayer(b.dataset.unblockPlayer));
    document.querySelectorAll('[data-alliance-accept]').forEach(b=>b.onclick=()=>respondAlliance(b.dataset.allianceAccept,'accept'));
    document.querySelectorAll('[data-alliance-decline]').forEach(b=>b.onclick=()=>respondAlliance(b.dataset.allianceDecline,'decline'));
    document.querySelectorAll('[data-alliance-join]').forEach(b=>b.onclick=()=>joinAlliance(b.dataset.allianceJoin));
    document.querySelectorAll('[data-cancel-player-trade]').forEach(b=>b.onclick=()=>cancelPlayerTrade(b.dataset.cancelPlayerTrade));
    document.querySelectorAll('[data-accept-player-trade]').forEach(b=>b.onclick=()=>acceptPlayerTrade(b.dataset.acceptPlayerTrade));
    document.querySelectorAll('[data-claim-refund]').forEach(b=>b.onclick=()=>claimTradeRefund(b.dataset.claimRefund));
    if($('leaveAllianceBtn'))$('leaveAllianceBtn').onclick=leaveCurrentAlliance;
  }catch(error){toast(error.message,true)}
}
async function viewPublicProfile(username){
  try{
    activateTab('community');
    const result=await api('/api/social/profile/'+encodeURIComponent(username));
    const p=result.profile||{};
    state.viewedProfile=p;
    $('publicProfileTitle').textContent=`${p.display_name||p.username} · @${p.username}`;
    $('publicProfileDetails').innerHTML=`<p>${esc(p.bio||'No biography provided.')}</p><p>Empire: <b>${esc(p.empire_name||'Unknown')}</b> · Colonies: ${fmt(p.colony_count)} · Research levels: ${fmt(p.research_levels)}</p><p class="muted">Buildings: ${fmt(p.building_levels)} · Prestige: ${fmt(p.prestige_points)}</p>`;
    $('publicProfileViewer').classList.remove('hidden');
    $('publicProfileAddFriendBtn').textContent=p.is_friend?'Already friends':'Add friend';
    $('publicProfileAddFriendBtn').disabled=!!p.is_friend;
    $('publicProfileAddFriendBtn').onclick=()=>quickFriendRequest(p.username);
    $('publicProfileBlockBtn').onclick=()=>blockCommunityPlayer(p.username);
    $('publicProfileViewer').scrollIntoView({behavior:'smooth',block:'nearest'});
  }catch(e){toast(e.message,true)}
}
async function blockCommunityPlayer(username){
  if(!confirm(`Block @${username}? This prevents friend requests and direct messages.`))return;
  try{await api('/api/social/blocks',{method:'POST',body:JSON.stringify({username})});toast(`@${username} blocked.`);$('publicProfileViewer').classList.add('hidden');await renderCommunity()}catch(e){toast(e.message,true)}
}
async function unblockPlayer(username){
  try{await api('/api/social/blocks/'+encodeURIComponent(username),{method:'DELETE'});toast(`@${username} unblocked.`);await renderCommunity()}catch(e){toast(e.message,true)}
}
$('closePublicProfileBtn').onclick=()=>$('publicProfileViewer').classList.add('hidden');
async function saveProfile(){try{await api('/api/social/me',{method:'PATCH',body:JSON.stringify({displayName:$('profileDisplayName').value,bio:$('profileBio').value,avatarKey:$('profileAvatar').value,isPublic:$('profilePublic').checked})});toast('Profile updated.');await renderCommunity()}catch(e){toast(e.message,true)}}
async function addFriend(){try{const username=$('friendUsername').value.trim();const r=await api('/api/social/friends/requests',{method:'POST',body:JSON.stringify({username})});toast(r.status==='accepted'?'You are now friends.':'Friend request sent.');$('friendUsername').value='';await renderCommunity()}catch(e){toast(e.message,true)}}
async function removeFriend(username){
  if(!confirm(`Remove @${username} from your friends?`))return;
  try{await api('/api/social/friends/'+encodeURIComponent(username),{method:'DELETE'});toast(`@${username} removed from friends.`);$('conversationMessages').innerHTML='<p class="muted">Friendship removed. Direct messages are no longer available.</p>';await renderCommunity()}catch(e){toast(e.message,true)}
}
async function respondFriend(username,action){try{await api('/api/social/friends/respond',{method:'POST',body:JSON.stringify({username,action})});toast(action==='accept'?'Friend request accepted.':'Request declined.');await renderCommunity()}catch(e){toast(e.message,true)}}
async function loadConversation(username){try{const r=await api('/api/social/messages/'+encodeURIComponent(username));$('messageUsername').value=username;$('conversationMessages').innerHTML=r.messages.map(m=>`<p><b>${m.sender_user_id===state.user.id?'You':esc(username)}</b> · ${new Date(m.sent_at).toLocaleString()}<br>${esc(m.body)}</p>`).join('')||'<p class="muted">No messages yet.</p>';await api('/api/social/messages/'+encodeURIComponent(username),{method:'POST',body:'{}'});await renderCommunity()}catch(e){toast(e.message,true)}}
async function sendPlayerMessage(){try{const toUsername=$('messageUsername').value.trim();const body=$('messageBody').value.trim();await api('/api/social/messages',{method:'POST',headers:{'Idempotency-Key':idempotency()},body:JSON.stringify({toUsername,body})});$('messageBody').value='';toast('Message sent.');await loadConversation(toUsername)}catch(e){toast(e.message,true)}}
async function foundAlliance(){try{await api('/api/alliances',{method:'POST',body:JSON.stringify({name:$('allianceName').value,tag:$('allianceTag').value,description:$('allianceDescription').value})});toast('Alliance founded.');await renderCommunity()}catch(e){toast(e.message,true)}}
async function inviteAllianceMember(){try{const alliance=await api('/api/alliances/me');if(!alliance.alliance){throw new Error('Found or join an alliance first.');}await api(`/api/alliances/${alliance.alliance.id}/invites`,{method:'POST',body:JSON.stringify({username:$('allianceInviteUsername').value.trim()})});toast('Alliance invitation sent.');$('allianceInviteUsername').value='';}catch(e){toast(e.message,true)}}
async function respondAlliance(id,action){try{await api(`/api/alliances/invitations/${id}/respond`,{method:'POST',body:JSON.stringify({action})});toast(action==='accept'?'Joined alliance.':'Invitation declined.');await renderCommunity()}catch(e){toast(e.message,true)}}
async function joinAlliance(id){try{await api(`/api/alliances/${id}/join`,{method:'POST',body:'{}'});toast('Joined public alliance.');await renderCommunity()}catch(e){toast(e.message,true)}}
async function leaveCurrentAlliance(){try{await api('/api/alliances/leave',{method:'POST',body:'{}'});toast('You left the alliance.');await renderCommunity()}catch(e){toast(e.message,true)}}
async function publishPlayerTrade(){try{const p=home();await api('/api/market/player-offers',{method:'POST',headers:{'Idempotency-Key':idempotency()},body:JSON.stringify({planetId:p.id,giveResource:$('tradeGiveResource').value,giveAmount:Number($('tradeGiveAmount').value),wantResource:$('tradeWantResource').value,wantAmount:Number($('tradeWantAmount').value),expiresHours:24})});toast('Trade offer published. Offered resources are reserved.');await renderCommunity();await refresh()}catch(e){toast(e.message,true)}}
async function acceptPlayerTrade(id){try{const p=home();await api(`/api/market/player-offers/${id}/accept`,{method:'POST',headers:{'Idempotency-Key':idempotency()},body:JSON.stringify({planetId:p.id})});toast('Player trade completed.');await refresh();await renderCommunity()}catch(e){toast(e.message,true)}}
async function cancelPlayerTrade(id){try{await api(`/api/market/player-offers/${id}/cancel`,{method:'POST',body:'{}'});toast('Offer cancelled. Escrow moved to refund claims.');await renderCommunity()}catch(e){toast(e.message,true)}}
async function claimTradeRefund(id){try{const p=home();const result=await api(`/api/market/player-refunds/${id}/claim`,{method:'POST',body:JSON.stringify({planetId:p.id})});toast(`Claimed ${fmt(result.claimed)} ${result.resource}.`);await refresh();await renderCommunity()}catch(e){toast(e.message,true)}}
$('refreshCommunityBtn').onclick=renderCommunity;
$('saveProfileBtn').onclick=saveProfile;
$('friendRequestBtn').onclick=addFriend;
$('sendMessageBtn').onclick=sendPlayerMessage;
$('createAllianceBtn').onclick=foundAlliance;
$('allianceInviteBtn').onclick=inviteAllianceMember;
$('createTradeBtn').onclick=publishPlayerTrade;
$('rankingCategory').onchange=renderCommunity;
