import test from 'node:test';
import assert from 'node:assert/strict';
import { DICTIONARIES, flattenKeys, getDirection } from './index';

test('Arabic and English translation dictionaries have identical keys', () => {
  const arKeys = flattenKeys(DICTIONARIES.ar);
  const enKeys = flattenKeys(DICTIONARIES.en);
  assert.deepEqual(enKeys, arKeys);
});

test('All translation leaf values are non-empty strings', () => {
  for (const [locale, dict] of Object.entries(DICTIONARIES)) {
    const check = (node: object, path: string) => {
      for (const [key, value] of Object.entries(node)) {
        const nextPath = path ? `${path}.${key}` : key;
        if (value && typeof value === 'object') {
          check(value, nextPath);
        } else {
          assert.equal(typeof value, 'string', `${locale}.${nextPath} should be a string`);
          assert.ok(value.trim().length > 0, `${locale}.${nextPath} should not be empty`);
        }
      }
    };
    check(dict, '');
  }
});

test('getDirection maps Arabic to rtl and English to ltr', () => {
  assert.equal(getDirection('ar'), 'rtl');
  assert.equal(getDirection('en'), 'ltr');
});
