import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { pages } from './src/catalog.ts';
const read = path => readFileSync(new URL(path, import.meta.url), 'utf8');
test('all routes are unique and public exports have a page', () => {
  assert.equal(new Set(pages.map(page => page.id)).size, pages.length);
  const barrel = read('../orbita-ui/src/public-api.ts');
  const names = [...barrel.matchAll(/export (?:type )?\{([^}]+)\}/g)].flatMap(match => match[1].split(',').map(name => name.trim()));
  const popover = [...read('../orbita-ui/src/lib/popover.ts').matchAll(/^export (?:type|class|interface|const) (\w+)/gm)].map(match => match[1]);
  for (const name of [...names, ...popover]) assert.ok(pages.some(page => page.title === name), name);
  for (const page of pages) {
    assert.ok(page.summary && page.detail, page.id);
    if (page.demo) assert.ok(read('./src/examples/' + page.demo + '.ts').includes('orbita-ui'));
  }
});
