# ORVANTA

Persistent 2D browser-based space strategy game.

## Current release candidate

**v1.0.0-rc.4 — Alpha candidate**

The complete source and documentation bundle is provided in:
- releases/v1.0.0-rc.4/ORVANTA_v1_0_RC4_Alpha_Pack.zip

Additional release records:
- docs/ORVANTA_Master_Game_Design_Document_TR_v24.md
- docs/TEST_REPORT_v1.0.0-rc.4.md
- docs/RELEASE_CHECKLIST_v1.0_RC4.md
- docs/RELEASE_MANIFEST_v1.0.0-rc.4.md

## Validation status

- Local automated suite: **129/129 passed**.
- Static verification: **54 JavaScript files**, 155 unique HTML IDs, 190 literal DOM lookups, 0 unresolved.
- Backup/restore drill: guarded script and CI job are configured; live PostgreSQL restore and remote GitHub Actions run have **not yet been executed**.
- This is a release candidate, not a production-ready release.

## Quick start

See the bundled README and deployment runbook for prerequisites, local setup, staging configuration, and operational safeguards.

## Security

Never commit real environment files, credentials, production dumps, access tokens, or player personal data. Use the supplied example environment files and keep production secrets in the deployment platform's secret store.