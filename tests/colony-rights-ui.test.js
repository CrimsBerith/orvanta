import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const empire = await readFile(new URL('../public/js/empire.js', import.meta.url), 'utf8');
const i18n = await readFile(new URL('../public/js/i18n.js', import.meta.url), 'utf8');

test('colony rights UI exposes technology and Empire Level bonus separately', () => {
  assert.match(empire, /r\.astrophysicsRights\|\|0/);
  assert.match(empire, /r\.empireBonusRights\|\|0/);
  assert.equal((i18n.match(/'colony\.rights':/g) || []).length, 2);
  assert.match(i18n, /Astrophysics \{astro\}/);
  assert.match(i18n, /Astrofizik \{astro\}/);
  assert.match(i18n, /Empire Level bonus \{empire\}/);
  assert.match(i18n, /İmparatorluk Seviyesi bonusu \{empire\}/);
});
