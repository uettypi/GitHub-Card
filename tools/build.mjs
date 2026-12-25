import { readFile, writeFile, mkdir, readdir } from 'node:fs/promises';
import { cardPage } from '../src/page.mjs';

const base = new URL('../', import.meta.url);
const file = path => new URL(path, base);
const read = path => readFile(file(path), 'utf8');
const script = async name => (await read('src/' + name)).replace(/^export /gm, '');
const text = value => JSON.stringify(value).replaceAll('<', '\\u003c');
const svg = {};
for (const name of await readdir(file('src/assets/'))) {
  if (!name.endsWith('.svg')) continue;
  svg[name.slice(0, -4)] = (await read('src/assets/' + name)).trim()
    .replace('<svg ', '<svg aria-hidden="true" fill="currentColor" ');
}
const fonts = {};
for (const [weight, name] of [[400, 'Regular'], [800, 'ExtraBold']]) {
  fonts[weight] = (await readFile(file('src/assets/MonaSans-' + name + '.woff2'))).toString('base64');
}
let notices = '';
for (const name of ['mona-sans', 'octicons', 'linguist']) {
  notices += '\n' + name + '\n' + await read('licenses/' + name + '.txt');
}
const iconNames = ['people', 'issue-opened', 'star', 'repo-forked', 'mark-github',
  'package-dependencies', 'comment-discussion'];
const icons = Object.fromEntries(iconNames.map(name => [name, svg[name]]));
const bundle = [
  '/*!' + notices + '\n*/',
  '(() => {',
  "'use strict';",
  'const fonts = ' + text(fonts) + ';',
  'const icons = ' + text(icons) + ';',
  'const colors = ' + text(JSON.parse(await read('src/colors.json'))) + ';',
  'const styles = ' + text(await read('src/card.css')) + ';',
  await script('data.mjs'), await script('card.js'), '})();'
].join('\n');
if (/<\/script/i.test(bundle)) throw new Error('Unsafe inline script delimiter');
await mkdir(file('dist/'), { recursive: true });
await writeFile(file('dist/github-card.js'), bundle);
await writeFile(file('dist/card.html'), cardPage('uettypi/Aero-Studio', bundle));
const generator = await read('src/index.html');
await writeFile(file('dist/index.html'), generator
  .replaceAll(/@@icon:([\w-]+)@@/g, (_, name) => svg[name])
  .replace('@@bundle@@', () => bundle)
  .replace('@@page@@', await script('page.mjs')));
console.log('Built card.html, github-card.js and index.html in dist/');
