import { expect, test } from 'vitest';
import en from './locales/en.json';
import fr from './locales/fr.json';

function keys(value: object, prefix = ''): string[] {
  return Object.entries(value).flatMap(([key, child]) =>
    typeof child === 'object'
      ? keys(child, `${prefix}${key}.`)
      : [`${prefix}${key}`],
  );
}

test('French and English have the same keys', () => {
  expect(keys(en).sort()).toEqual(keys(fr).sort());
});
