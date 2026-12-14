// C5: the client's language support. Every English key has a Turkish text, every key the page
// marks exists, and t() falls back to English and fills {name} slots.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';

const source = await readFile(new URL('../public/js/i18n.js', import.meta.url), 'utf8');
const html = await readFile(new URL('../public/index.html', import.meta.url), 'utf8');

function load({ language = 'en-US', saved = null } = {}) {
  const store = new Map(saved ? [['orvanta.lang', saved]] : []);
  const context = {
    navigator: { language },
    localStorage: { getItem: (key) => store.get(key) ?? null, setItem: (key, value) => store.set(key, value) },
    document: { documentElement: {}, querySelectorAll: () => [], getElementById: () => null }
  };
  vm.createContext(context);
  vm.runInContext(`${source}\nglobalThis.__i18n={I18N,t,setLanguage,current:()=>currentLanguage};`, context);
  return { ...context.__i18n, store };
}

test('English and Turkish carry the same keys, with text for each', () => {
  const { I18N } = load();
  assert.deepEqual(Object.keys(I18N.tr).sort((a, b) => a.localeCompare(b)), Object.keys(I18N.en).sort((a, b) => a.localeCompare(b)));
  for (const lang of ['en', 'tr']) {
    for (const [key, text] of Object.entries(I18N[lang])) assert.ok(String(text).trim(), `${lang}.${key} is empty`);
  }
});

test('every key the page marks exists', () => {
  const { I18N } = load();
  const keys = [...html.matchAll(/data-i18n(?:-placeholder)?="([^"]+)"/g)].map((match) => match[1]);
  assert.ok(keys.length >= 40, 'the navigation, sign-in and panel headings are marked');
  for (const key of keys) assert.ok(key in I18N.en, `missing key ${key}`);
  for (const tab of [...html.matchAll(/data-tab="([^"]+)"/g)].map((match) => match[1])) {
    // The glyph before the label is hidden from screen readers; the label itself is translatable.
    assert.match(html, new RegExp(`data-tab="${tab}"[^>]*>(?:<span aria-hidden="true">[^<]*</span>)?[^<]*<span data-i18n="nav\\.`), `nav button ${tab} is translatable`);
  }
});

test('the language comes from the saved choice, then the browser, then English', () => {
  assert.equal(load({ language: 'tr-TR' }).current(), 'tr');
  assert.equal(load({ language: 'de-DE' }).current(), 'en');
  assert.equal(load({ language: 'tr-TR', saved: 'en' }).current(), 'en');
  assert.equal(load({ language: 'en-US', saved: 'xx' }).current(), 'en');
});

test('t() falls back to English and fills slots; setLanguage saves the choice', () => {
  const i18n = load();
  assert.equal(i18n.t('nav.overview'), 'Overview');
  i18n.setLanguage('tr');
  assert.equal(i18n.t('nav.overview'), 'Genel bakış');
  assert.equal(i18n.store.get('orvanta.lang'), 'tr');
  i18n.I18N.en['test.slot'] = 'Hello {name}, {missing}';
  assert.equal(i18n.t('test.slot', { name: 'Kans' }), 'Hello Kans, {missing}');
  assert.equal(i18n.t('no.such.key'), 'no.such.key');
  assert.equal(i18n.t('no.such.key', 'English fallback {n}', { n: 2 }), 'English fallback 2');
  assert.equal(i18n.t('nav.overview', 'ignored fallback'), 'Genel bakış');
  i18n.setLanguage('xx');
  assert.equal(i18n.current(), 'tr');
});
