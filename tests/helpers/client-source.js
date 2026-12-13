// The browser client is split across public/index.html, public/css/app.css and public/js/*.js.
// Static tests read it as one text so a moved function or element is still found.
import { readFile, readdir } from 'node:fs/promises';

const publicDir = new URL('../../public/', import.meta.url);

export async function clientFiles() {
  const scripts = (await readdir(new URL('js/', publicDir))).filter((name) => name.endsWith('.js')).sort().map((name) => `public/js/${name}`);
  return ['public/index.html', 'public/css/app.css', ...scripts];
}

export async function clientSource() {
  const root = new URL('../../', import.meta.url);
  const parts = [];
  for (const file of await clientFiles()) parts.push(await readFile(new URL(file, root), 'utf8'));
  return parts.join('\n');
}
