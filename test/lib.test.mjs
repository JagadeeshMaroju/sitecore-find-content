import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import {
  collectItemIds,
  collectRenderings,
  findEmptyInternalLinks,
  findTextInDictionary,
  findTextInRoute,
  normalizeGuid,
  normalizeText,
  prettyField,
} from '../src/lib.mjs';

const layout = JSON.parse(readFileSync(new URL('./fixtures/layout.json', import.meta.url), 'utf8'));
const route = layout.sitecore.route;
const renderings = collectRenderings(route.placeholders);
const describe = (id) => `item:${normalizeGuid(id).slice(0, 4)}`;

test('collectRenderings keeps page order and nested placeholder paths', () => {
  assert.deepEqual(
    renderings.map((r) => `${r.placeholder} > ${r.componentName}`),
    [
      'headless-main > Hero',
      'headless-main > hero-content > Promo',
      'headless-main > AccountModal',
    ],
  );
});

test('normalizeText strips HTML, entities and whitespace', () => {
  assert.equal(normalizeText('<p>Contact our&nbsp;team\n today</p>'), 'contact our team today');
});

test('normalizeGuid accepts braces, dashes and plain hex', () => {
  const plain = '11111111111111111111111111111111';
  assert.equal(normalizeGuid('{11111111-1111-1111-1111-111111111111}'), plain);
  assert.equal(normalizeGuid(plain), plain);
});

test('prettyField removes the jsonValue/value wrappers', () => {
  assert.equal(prettyField('fields.ModalTitle.jsonValue.value'), 'ModalTitle');
  assert.equal(prettyField('Heading.value'), 'Heading');
  assert.equal(prettyField('Cta.value.href'), 'Cta.href');
});

test('findTextInRoute reports the datasource field, ignoring markup', () => {
  const matches = findTextInRoute(route, renderings, 'welcome to contoso', '/page', describe);
  assert.deepEqual(matches.map((m) => [m.component, m.item, m.field]), [
    ['headless-main > Hero', 'item:1111', 'Heading'],
  ]);
});

test('findTextInRoute reports a referenced item, not the datasource', () => {
  const [match] = findTextInRoute(route, renderings, 'Join our team', '/page', describe);
  assert.equal(match.item, 'item:3333');
  assert.equal(match.field, 'Title');
});

test('findTextInRoute reports items from a component GraphQL query by field name', () => {
  const [match] = findTextInRoute(route, renderings, 'You Have A New Account', '/page', describe);
  assert.equal(match.item, 'item:4444');
  assert.equal(match.field, 'ModalTitle');
});

test('findTextInRoute searches page fields', () => {
  const [match] = findTextInRoute(route, renderings, 'About Us', '/page', describe);
  assert.deepEqual([match.component, match.item, match.field], ['(page fields)', '/page', 'Title']);
});

test('findEmptyInternalLinks flags internal links with an empty href only', () => {
  assert.deepEqual(findEmptyInternalLinks(renderings[0].fields), [{ ownerId: null, field: 'Cta.value' }]);
  assert.deepEqual(findEmptyInternalLinks(renderings[2].fields), [
    { ownerId: '44444444444444444444444444444444', field: 'fields.ManageUrl.jsonValue.value' },
  ]);
});

test('collectItemIds returns datasources and referenced items once', () => {
  assert.deepEqual(collectItemIds(renderings).sort(), [
    '11111111111111111111111111111111',
    '22222222222222222222222222222222',
    '33333333333333333333333333333333',
    '44444444444444444444444444444444',
  ]);
});

test('findTextInDictionary matches values, not keys', () => {
  const entries = [
    { key: 'cta.submit', value: 'Submit request' },
    { key: 'submit.label', value: 'Send' },
  ];
  assert.deepEqual(findTextInDictionary(entries, 'submit').map((e) => e.key), ['cta.submit']);
});
