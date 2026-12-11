# ORVANTA Player Community — v0.5.1

## Product intent

The Community layer helps a new player find human neighbors without making the starter galaxy feel empty. The three fixed NPC neighbors remain a small onboarding aid; real players, alliances and the player market are the long-term social layer. There is no external AI/LLM integration.

## Scope

- Player profile: display name, short biography, avatar key and public/private visibility.
- Friends: requests, accept/decline, removal and blocks.
- Direct messages: only between accepted friends; 2,000-character limit; idempotency key required; per-IP rate limit in the API.
- Blocking: prevents new friend requests and direct messages; current user can list and undo their own blocks.
- Alliances: one alliance per player; 30 members by default; founders/officers can invite; public alliances can be joined while capacity remains.
- Player Exchange: four tradable resources; seller offer is reserved in escrow; accept/cancel/expiry are transactional; refunds remain claimable if storage is full.
- Rankings: public empires only; categories are empire, colonies, research and industry.

## Privacy and safety

- Login email, password hashes, session tokens and wallet internals are never included in public player profile responses.
- Private profiles are visible only to their owner and accepted friends.
- Public alliance rosters hide a member's display name when their profile is private.
- Direct messages require accepted friendship. A block changes the pair state and removes access to friend-gated messaging.
- Public profile content is user-generated: escape it before HTML rendering and enforce the server-side length limits.
- Before large-scale launch, add report/appeal workflow, moderation queues, retention policy, spam detection and admin audit logs.

## API additions in 0.5.1

- `GET /api/social/blocks` returns the current user's blocked players.
- Existing `GET /api/social/profile/:username` is surfaced through the nearby directory's **View profile** action.
- `POST /api/social/blocks` is surfaced as **Block player** on the public profile preview.
- `DELETE /api/social/blocks/:username` is surfaced through **Unblock** in the blocked-player list.

## Explicit exclusions

- No external AI, LLM, generated NPC dialogue or autonomous NPC empire simulation.
- No real PvP combat in v0.5.1.
- No real-money checkout; ORBITS checkout remains simulated/disabled.
- No public global chat in this release.

## Acceptance checklist

1. A public profile opens from a nearby player card.
2. Sent friend requests and incoming requests are shown separately.
3. An accepted friend can be removed from the friend list.
2. A private profile is not disclosed to a non-friend.
3. A friend request can be sent and accepted.
4. Direct message send is rejected until friendship is accepted.
5. Blocking prevents friend requests and messaging.
6. The blocking player sees the blocked account and can unblock it.
7. An alliance cannot exceed its member limit or accept one player into two alliances.
8. A player trade reserves seller assets and transfers both sides atomically.
9. Cancelled/expired trade escrow remains claimable until all resources are returned.
10. Public rankings exclude private profiles and NPC accounts.
