import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

const locales = new URL('../frontend/src/i18n/locales/', import.meta.url);
const files = (lang) => readdirSync(new URL(lang + '/', locales)).sort();
const read = (lang, file) =>
  JSON.parse(
    readFileSync(
      file === 'backend'
        ? new URL('../internal/message/' + lang + '.json', import.meta.url)
        : new URL(lang + '/' + file, locales),
      'utf8',
    ),
  );
const parameters = (value) =>
  [...value.matchAll(/{{\s*(\w+)\s*}}/g)].map((match) => match[1]).sort();

test('两种语言的资源、翻译键和插值参数一致', () => {
  assert.deepEqual(files('en'), files('zh-CN'));
  for (const file of [...files('en'), 'backend']) {
    const en = read('en', file),
      zh = read('zh-CN', file);
    assert.deepEqual(Object.keys(en).sort(), Object.keys(zh).sort(), file);
    for (const [key, value] of Object.entries(en)) {
      const name = file + '/' + key;
      assert.ok(value.trim() && zh[key].trim(), name);
      assert.doesNotMatch(value, /\p{Script=Han}/u, name);
      assert.deepEqual(parameters(value), parameters(zh[key]), name);
    }
  }
});
