import { mkdir, readFile, writeFile } from 'node:fs/promises';

const source = 'https://raw.githubusercontent.com/github-linguist/linguist/main/lib/linguist/languages.yml';

async function download() {
  const response = await fetch(source, { signal: AbortSignal.timeout(30000) });
  if (!response.ok) throw new Error('Linguist returned HTTP ' + response.status);
  return response.text();
}

// Linguist uses plain top-level language names and quoted hex color fields.
// Reject unexpected formats instead of silently publishing a partial palette.
function extractColors(yaml) {
  const colors = Object.create(null);
  let language;
  for (const line of yaml.split(/\r?\n/)) {
    if (!line || line.startsWith('#') || line === '---') continue;
    if (!line.startsWith(' ')) {
      const entry = /^([^"'\s].*):$/.exec(line);
      if (!entry) throw new Error('Unexpected language entry: ' + line);
      language = entry[1];
    } else if (line.trimStart().startsWith('color:')) {
      const color = /^  color: "(#[0-9a-f]{6})"$/i.exec(line);
      if (!language || colors[language] || !color) throw new Error('Invalid color for ' + language);
      colors[language] = color[1];
    }
  }
  if (Object.keys(colors).length < 700 ||
      ['JavaScript', 'C#', 'C++', 'Objective-C++', "Ren'Py"].some(name => !colors[name])) {
    throw new Error('Incomplete Linguist color data');
  }
  return colors;
}

// Accept an optional local copy of languages.yml for offline builds.
const yaml = process.argv[2] ? await readFile(process.argv[2], 'utf8') : await download();
const colors = extractColors(yaml);
const directory = new URL('../src/', import.meta.url);
await mkdir(directory, { recursive: true });
await writeFile(new URL('colors.json', directory), JSON.stringify(colors) + '\n');
console.log('Updated ' + Object.keys(colors).length + ' language colors.');
