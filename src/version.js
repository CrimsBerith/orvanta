import { readFileSync } from 'node:fs';

// package.json is the single source of truth for the release version.
const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));

export const VERSION = pkg.version;
