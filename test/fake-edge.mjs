/**
 * A local stand-in for the Edge GraphQL endpoint, answering the three queries the tool sends
 * (layout, aliased item lookups, dictionary) from the fixture.
 */

import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';

const layout = JSON.parse(readFileSync(new URL('./fixtures/layout.json', import.meta.url), 'utf8'));

export const FIXTURE_ITEMS = {
  '11111111-1111-1111-1111-111111111111': { path: '/sitecore/content/contoso/Home/About/Data/Hero', template: 'Hero' },
  '22222222-2222-2222-2222-222222222222': { path: '/sitecore/content/contoso/Home/About/Data/Promo', template: 'Promo' },
  '33333333-3333-3333-3333-333333333333': { path: '/sitecore/content/contoso/Home/Careers', template: 'Page' },
  '44444444-4444-4444-4444-444444444444': {
    path: '/sitecore/content/contoso/Home/About/Page Components/AccountModal',
    template: 'AccountModal',
  },
};

export const FIXTURE_DICTIONARY = [
  { key: 'Account.Welcome', value: 'Welcome back' },
  { key: 'Form.Submit', value: 'Submit request' },
];

function answer(body) {
  const { query, variables } = body;
  if (query.includes('layout(')) {
    if (variables.routePath !== '/about') return { data: { layout: { item: null } } };
    return { data: { layout: { item: { path: '/sitecore/content/contoso/Home/About', rendered: layout } } } };
  }
  if (query.includes('siteInfo')) {
    return {
      data: {
        site: {
          siteInfo: {
            dictionary: { pageInfo: { endCursor: null, hasNext: false }, results: FIXTURE_DICTIONARY },
          },
        },
      },
    };
  }
  const data = {};
  for (const [, alias, id] of query.matchAll(/(i\d+): item\(path: "([^"]+)"/gu)) {
    const item = FIXTURE_ITEMS[id];
    data[alias] = item ? { path: item.path, template: { name: item.template } } : null;
  }
  return { data };
}

/** Starts the fake endpoint on a free port; resolves to `{ url, close }`. */
export function startFakeEdge() {
  const server = createServer((req, res) => {
    let raw = '';
    req.on('data', (chunk) => {
      raw += chunk;
    });
    req.on('end', () => {
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify(answer(JSON.parse(raw))));
    });
  });
  return new Promise((resolvePromise) => {
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      resolvePromise({ url: `http://127.0.0.1:${port}`, close: () => server.close() });
    });
  });
}
