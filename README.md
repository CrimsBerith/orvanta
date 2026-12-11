# ORVANTA

Persistent 2D browser-based space strategy game.

## Release candidate

**v1.0.0-rc.4 — staging candidate only**

## Repository contents

This public repository currently contains the release overview and RC4 design, test, release, moderation and security documentation. The complete source tree and its runnable ZIP bundle are not yet present in this branch; they must be added before this repository can be used as the project checkout.

## Validation status reported by the RC4 package

- Local automated suite: **129/129 passed**.
- Static verifier: 54 JavaScript files; 155 unique HTML IDs; 190 literal DOM lookups; zero unresolved.
- Live PostgreSQL backup/restore and remote GitHub Actions execution have not yet been confirmed.
- This candidate is not approved for production.

## Documents

- `docs/ORVANTA_Master_Game_Design_Document_TR_v24.md` — latest Turkish GDD.
- `docs/TEST_REPORT_v1.0.0-rc.4.md` — executed vs. pending checks.
- `docs/RELEASE_CHECKLIST_v1.0_RC4.md` — release gates.
- `docs/RELEASE_MANIFEST_v1.0.0-rc.4.md` — release contents and checksums.
- `docs/PATCH_NOTES_v1.0.0-rc.4.md` — RC4 changes.
- `docs/THREAT_MODEL.md` — security threat model.
- `docs/MODERATION_AND_PLAYER_SUPPORT.md` — player safety policy.

## Security

Never commit real `.env` files, credentials, production database dumps, access tokens, private keys or player personal data. Use example environment files and deployment secret storage.