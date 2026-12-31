import { expect, test } from 'vitest';

import { containsName } from '../src/privacy.js';

test.each([
  ['Old Tom', 'Old Tom cannot save'],
  ['Old Tom', 'the page of old-tom is slow'],
  ['Old Tom', "OldTom's page"],
  ['OldTom', 'open Old Tom'],
  ['Old Tom', '**Old** _Tom_'],
  ['Old Tom', 'Old\nTom'],
  ['Old Tom', 'O\u200Bld Tom'],
  ['Zoë', 'ask ZOE'],
  ['Zoe', 'ask Zoë'],
  ['sam_99', '(Sam 99)'],
  ['Tom', 'T<b></b>om'],
  ['Old Tom', 'Old<br>Tom'],
  ['Old Tom', '[Old](https://example.com) Tom'],
  ['example', 'see [this](https://example.com)'], // the address itself still counts
  ['Мир', 'в мир'],
  ['🐉', 'the 🐉 page'],
  ['Home', 'the home page'], // an ordinary word is refused too: a known cost
])('%j is in %j', (name, text) => {
  expect(containsName(text, name)).toBe(true);
});

test.each([
  ['Old Tom', 'gold tomb'],
  ['Old Tom', 'Tom is old'],
  ['Old Tom', 'only Tom'], // part of a name is not caught: a known limit
  ['Tom', 'Toms and Tom2'], // nor is a name with something added
  ['Al', 'also normal'],
  ['', 'anything'],
  ['  ', 'any thing'],
  ['🐉', 'no dragon'],
])('%j is not in %j', (name, text) => {
  expect(containsName(text, name)).toBe(false);
});
