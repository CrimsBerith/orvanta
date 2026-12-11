# Contributing to ORVANTA

## Requirements

- Git
- Node.js 22.x and npm
- PostgreSQL 15 or newer (CI runs PostgreSQL 16)
- Docker Compose is optional; Xcode and Android Studio are needed only for native builds

Use the Node version from `.nvmrc` (for example, `nvm use`) and install the exact
committed dependency graph:

```bash
npm ci
```

## macOS local setup

The same steps work on Apple Silicon and Intel Macs. Keep `.env`, database
credentials, signing keys, dumps, and staging data out of Git.

1. Copy the development template and review its local-only values:

   ```bash
   cp .env.example .env
   ```

2. Start a local PostgreSQL 15+ database. If Docker Desktop and the Compose
   plugin are installed, the repository provides a local-only PostgreSQL
   service:

   ```bash
   docker compose up -d postgres
   ```

   A Homebrew or other local PostgreSQL installation is also supported. Set
   `DATABASE_URL` in the untracked `.env` to a database you own; do not point
   local development at staging or production.

3. Apply migrations, then run the API and worker in separate terminals:

   ```bash
   npm run db:migrate
   npm run dev
   ```

   ```bash
   npm run worker
   ```

4. Open `http://localhost:3000`. Check process liveness at
   `http://localhost:3000/api/health/live`; readiness requires an applied
   runtime migration and a fresh worker heartbeat:

   ```bash
   npm run wait:ready
   ```

5. Before opening a PR, run:

   ```bash
   npm run verify
   ```

   PostgreSQL-backed CI and staging checks are separate from this local suite.
   `npm run test:staging` creates disposable accounts and must only target an
   isolated test/staging database. The backup/restore drill can replace objects
   in its restore database; use only the separately named disposable target and
   follow its explicit confirmation guards.

## iOS and Android tooling

The current application is a web UI with an online-only PWA manifest; it is not
an App Store or Google Play app. If store distribution is approved later, install
Xcode command-line tools and a supported Xcode version for iOS builds; install
Android Studio, Android SDK Platform Tools, and an emulator for Android builds.
Keep platform signing credentials in the OS credential store or CI secrets,
never in the repository or app bundle.

## Git and pull requests

- Create a short-lived branch from an up-to-date `main`: `feat/<scope>` or
  `fix/<scope>`.
- Keep each PR focused. Describe behavior and risk, link the issue when one
  exists, and list the exact checks run.
- Open a PR into `main`; wait for required CI and review before merging. Do not
  push directly to `main` or bypass failing checks.
- Configure GitHub branch protection for `main` to require PRs and the
  repository's verification workflow. Keep workflow permissions at the
  minimum required.
- Never add `.env`, credentials, production/staging data, database dumps, or
  generated secrets to a commit. Rotate any credential that is accidentally
  exposed; removing it from the latest commit is not sufficient.

## Release safety

The repository is a staging candidate, not an approval for public release.
Follow `RELEASE_CHECKLIST_v1.0_RC4.md` and `DEPLOYMENT_RUNBOOK.md`; a passing
unit suite or ephemeral CI run does not replace persistent staging, browser and
mobile end-to-end testing, load/soak testing, backup restoration, security
review, moderation, or privacy/legal approval.
