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
    // The SVG icon is decorative; the visible label remains a separate translatable element.
    assert.match(html, new RegExp(`data-tab="${tab}"[^>]*>(?:<svg class="nav-icon"[^>]*><use href="[^"]+#nav-[^"]+"></use></svg>\\s*)?<span data-i18n="nav\\.`), `nav button ${tab} is translatable`);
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

// O23: the whole page is translatable. Every text the page shows sits in an element that carries a
// translation key, every placeholder and aria-label has one, and every key the page or the scripts
// name exists in both languages.
const TRANSLATION_ATTRIBUTES = ['data-i18n', 'data-t', 'data-t-init'];
// Texts that are the same in every language: the brand, the language names, sample input values.
const LANGUAGE_NEUTRAL = new Set(['ORV', 'ANTA', 'Orvanta', 'ORVANTA', 'English', 'Türkçe']);
const SAMPLE_PLACEHOLDERS = new Set(['you@example.com', 'commander_01', '••••••••••••', 'playername']);
const VOID_ELEMENTS = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'source', 'track', 'wbr']);

function pageTexts(page) {
  // A small tokenizer: it walks the tags with a stack and reports each text node with the
  // attributes of the element that directly holds it. Scripts, styles and comments are skipped.
  const body = page.replace(/<!doctype[^>]*>/i, '').replace(/<!--[\s\S]*?-->/g, '').replace(/<(script|style)\b[\s\S]*?<\/\1>/gi, '');
  const stack = [];
  const texts = [];
  const tagPattern = /<\/?([a-zA-Z][\w-]*)([^>]*)>|([^<]+)/g;
  for (const match of body.matchAll(tagPattern)) {
    if (match[3] !== undefined) {
      // The build stamps its version over __ORVANTA_VERSION__; that placeholder is no text.
      const text = match[3].replace(/&[a-z#0-9]+;/gi, ' ').replace(/v?__[A-Z_]+__/g, ' ').replace(/[\s·|]+/g, ' ').trim();
      if (text) texts.push({ text, holder: stack.at(-1) || { name: '', attributes: '' } });
      continue;
    }
    const name = match[1].toLowerCase();
    if (match[0].startsWith('</')) {
      const index = stack.map((entry) => entry.name).lastIndexOf(name);
      if (index >= 0) stack.length = index;
    } else if (!VOID_ELEMENTS.has(name) && !match[0].endsWith('/>')) {
      stack.push({ name, attributes: match[2] });
    }
  }
  return texts;
}

test('no hard-coded English text is left in index.html', () => {
  const loose = [];
  for (const { text, holder } of pageTexts(html)) {
    if (!/[A-Za-z]{2,}/.test(text)) continue; // symbols, numbers and glyphs
    if (LANGUAGE_NEUTRAL.has(text)) continue;
    if (holder.name === 'title' || holder.name === 'option' && /value="(en|tr)"/.test(holder.attributes)) continue;
    if (TRANSLATION_ATTRIBUTES.some((attribute) => new RegExp(`\\s${attribute}="`).test(holder.attributes))) continue;
    loose.push(`<${holder.name}> ${text.slice(0, 60)}`);
  }
  assert.deepEqual(loose, [], 'every visible text is marked with data-t, data-t-init or data-i18n');
});

test('placeholders and aria-labels in index.html are translatable', () => {
  for (const [tag] of html.matchAll(/<[a-z][^>]*\splaceholder="[^"]*"[^>]*>/g)) {
    const value = tag.match(/\splaceholder="([^"]*)"/)[1];
    if (SAMPLE_PLACEHOLDERS.has(value)) continue;
    assert.match(tag, /data-i18n-placeholder="/, `placeholder needs a key: ${tag}`);
  }
  for (const [tag] of html.matchAll(/<[a-z][^>]*\saria-label="[^"]*"[^>]*>/g)) {
    assert.match(tag, /data-t-label="/, `aria-label needs a key: ${tag}`);
  }
});

test('every key the page or the scripts name exists in English and Turkish', async () => {
  const { I18N } = load();
  const pageKeys = [...html.matchAll(/data-(?:i18n|t|t-init|t-label|i18n-placeholder)="([^"]+)"/g)].map((match) => match[1]);
  assert.ok(pageKeys.length >= 200, 'the page marks its texts');
  for (const key of pageKeys) {
    assert.ok(key in I18N.en, `missing English key ${key}`);
    assert.ok(key in I18N.tr, `missing Turkish key ${key}`);
  }
  const scripts = ['core', 'empire', 'explore', 'chains', 'npc-contracts', 'pirates', 'trade', 'diplomacy', 'science', 'defense', 'combat', 'galaxy-store', 'sectors', 'community', 'app'];
  let named = 0;
  for (const name of scripts) {
    const code = await readFile(new URL(`../public/js/${name}.js`, import.meta.url), 'utf8');
    for (const match of code.matchAll(/\bt\(\s*'([a-zA-Z][\w.-]*\w)'\s*[,)]/g)) {
      named += 1;
      assert.ok(match[1] in I18N.tr, `${name}.js names ${match[1]}, which has no Turkish text`);
    }
  }
  assert.ok(named >= 500, 'the scripts draw their texts through t()');
});

test('every server error code has a Turkish and an English text', async () => {
  const { I18N } = load();
  const { readdir } = await import('node:fs/promises');
  const codes = new Set();
  async function walk(directory) {
    for (const entry of await readdir(directory, { withFileTypes: true })) {
      const path = new URL(entry.name + (entry.isDirectory() ? '/' : ''), directory);
      if (entry.isDirectory()) await walk(path);
      else if (entry.name.endsWith('.js')) {
        const code = await readFile(path, 'utf8');
        for (const match of code.matchAll(/new HttpError\(\s*\d+\s*,\s*'([A-Z0-9_]+)'/g)) codes.add(match[1]);
      }
    }
  }
  await walk(new URL('../src/', import.meta.url));
  assert.ok(codes.size >= 100, 'the server raises coded errors');
  for (const code of codes) {
    assert.ok(`err.${code}` in I18N.tr, `no Turkish text for ${code}`);
    assert.ok(`err.${code}` in I18N.en, `no English text for ${code}`);
  }
});

test('Turkish numbers and the server catalog come out in Turkish', () => {
  const i18n = load({ language: 'tr-TR' });
  assert.equal(i18n.current(), 'tr');
  assert.notEqual(i18n.t('err.PLANET_NOT_FOUND', 'Planet not found'), 'Planet not found');
  assert.equal(i18n.t('nav.fleet'), 'Filo');
  for (const key of Object.keys(i18n.I18N.tr).filter((name) => name.startsWith('srv.'))) {
    assert.ok(String(i18n.I18N.tr[key]).trim(), `${key} has Turkish text`);
  }
});
