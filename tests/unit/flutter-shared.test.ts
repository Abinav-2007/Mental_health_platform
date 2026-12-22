import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { files } from '../../scripts/flutter-shared.js';

it.each(Object.entries(files()))('%s is up to date (run `npm run flutter:shared`)', (path, text) => {
  expect(readFileSync(path, 'utf8')).toBe(text);
});
