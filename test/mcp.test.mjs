import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { startFakeEdge } from './fake-edge.mjs';

const BIN = fileURLToPath(new URL('../bin/find-content.mjs', import.meta.url));
let edge;
let client;

const call = async (name, args) => {
  const result = await client.callTool({ name, arguments: args });
  return { isError: Boolean(result.isError), body: result.content[0].text };
};
const json = async (name, args) => JSON.parse((await call(name, args)).body);

before(async () => {
  edge = await startFakeEdge();
  client = new Client({ name: 'test', version: '0.0.0' });
  await client.connect(
    new StdioClientTransport({
      command: process.execPath,
      args: [BIN, 'mcp'],
      // A clean environment: no env files from the developer's machine leak in.
      cwd: fileURLToPath(new URL('./fixtures', import.meta.url)),
      env: {
        PATH: process.env.PATH ?? '',
        SITECORE_EDGE_URL: edge.url,
        SITECORE_EDGE_CONTEXT_ID: 'test-default-id',
        QA_CTX: 'test-qa-id',
        SITECORE_ENVIRONMENTS: 'qa=QA_CTX,uat=UAT_CTX',
        SITECORE_SITE_NAME: 'contoso',
      },
    }),
  );
});

after(async () => {
  await client?.close();
  edge?.close();
});

test('lists the four read-only tools', async () => {
  const { tools } = await client.listTools();
  assert.deepEqual(tools.map((t) => t.name).sort(), [
    'check_links',
    'find_content',
    'list_environments',
    'list_renderings',
  ]);
  assert.ok(tools.every((t) => t.annotations?.readOnlyHint === true));
});

test('find_content names the item and field, with a content verdict', async () => {
  const result = await json('find_content', { route: '/about', text: 'You have a new account' });
  assert.equal(result.pageItem, '/sitecore/content/contoso/Home/About');
  assert.match(result.verdict, /^Content:/u);
  assert.deepEqual(result.matches.map((m) => [m.item, m.field]), [
    ['/sitecore/content/contoso/Home/About/Page Components/AccountModal [AccountModal]', 'ModalTitle'],
  ]);
});

test('find_content falls back to the dictionary', async () => {
  const result = await json('find_content', { route: 'about', text: 'submit request', environment: 'qa' });
  assert.equal(result.environment, 'qa');
  assert.match(result.verdict, /^Dictionary:/u);
  assert.deepEqual(result.dictionaryMatches.map((d) => d.key), ['Form.Submit']);
});

test('find_content explains a miss', async () => {
  const result = await json('find_content', { route: '/about', text: 'nowhere to be found' });
  assert.match(result.verdict, /^Not found/u);
});

test('list_renderings returns renderings with datasource paths', async () => {
  const result = await json('list_renderings', { route: '/about' });
  assert.deepEqual(result.renderings.map((r) => r.componentName), ['Hero', 'Promo', 'AccountModal']);
  assert.equal(result.renderings[0].dataSource, '/sitecore/content/contoso/Home/About/Data/Hero [Hero]');
});

test('check_links reports empty internal links with their component', async () => {
  const result = await json('check_links', { route: '/about' });
  assert.deepEqual(result.emptyInternalLinks.map((l) => [l.component, l.field]), [
    ['headless-main > Hero', 'Cta'],
    ['headless-main > AccountModal', 'ManageUrl'],
  ]);
});

test('list_environments shows names and whether each is configured, never ids', async () => {
  const { body } = await call('list_environments', {});
  const result = JSON.parse(body);
  assert.deepEqual(result.environments, [
    { name: 'qa', configured: true },
    { name: 'uat', configured: false },
    { name: 'default', configured: true },
  ]);
  assert.ok(!body.includes('test-qa-id') && !body.includes('test-default-id'));
});

test('errors come back as tool errors, not crashes', async () => {
  const missing = await call('find_content', { route: '/missing', text: 'x' });
  assert.equal(missing.isError, true);
  assert.match(missing.body, /No published route "\/missing"/u);

  const unconfigured = await call('list_renderings', { route: '/about', environment: 'uat' });
  assert.equal(unconfigured.isError, true);
  assert.match(unconfigured.body, /set UAT_CTX/u);
});
