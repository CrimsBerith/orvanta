# ORVANTA v1.0.0-rc.4 — Release Manifest

- Version: `1.0.0-rc.4`
- Package type: staging candidate / alpha preparation
- Game runtime: browser-based 2D strategy game; server-authoritative API and background worker
- Current game design: `ORVANTA_Master_Game_Design_Document_TR_v24.md`
- Test report: `TEST_REPORT_v1.0.0-rc.4.md`
- Patch notes: `PATCH_NOTES_v1.0.0-rc.4.md`
- Current readiness decision: `STAGING-ONLY / NO-GO` for invited alpha and public production

## RC4 scope

CI now provisions a separate disposable PostgreSQL restore database and executes the guarded backup/restore drill. Post-restore checks include runtime invariants and row-count parity for six core tables. No gameplay mechanics changed in RC4.

## Evidence boundary

Local verification: 129/129 tests passed; static verifier checked 54 JS files, 155 unique HTML IDs and 190 literal DOM lookups with zero unresolved references; shell syntax and workflow YAML parse passed.

Not evidenced yet: an actual GitHub Actions run, PostgreSQL migrations/restore, API/worker smoke, Docker build, browser E2E, 50-user load, six-hour soak, container security scan, moderation implementation and legal/privacy approval.

No claim is made that the application is production-ready, deployed, or pushed to a remote repository.
