#!/usr/bin/env node

/**
 * sitecore-find-content: find which Sitecore item and field a page's content comes from.
 * Read-only. Uses Sitecore Experience Edge GraphQL (XM Cloud / SitecoreAI).
 *
 *   sitecore-find-content --route <path> [options]   run once from the command line
 *   sitecore-find-content mcp [--env-file <path>]    run as an MCP server for AI assistants
 */

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  DEFAULT_CONTEXT_ID_ENV,
  defaultLanguage,
  defaultSite,
  loadDefaultEnvFiles,
  loadEnvFile,
} from '../src/config.mjs';
import { createEdgeClient, DEFAULT_EDGE_URL } from '../src/edge.mjs';
import { inspectRoute, RouteNotFoundError } from '../src/inspect.mjs';

const EXIT_USAGE = 1;
const EXIT_ROUTE_NOT_FOUND = 2;

const HELP = `Usage: sitecore-find-content --route <path> [options]
       sitecore-find-content mcp [--env-file <path>]

Lists the renderings on a published route with their datasource items, and finds
the item + field (or dictionary key) that holds a piece of text.
"mcp" starts an MCP server so AI assistants can do the same (see the README).

Options:
  --route <path>            Route path without the language, e.g. /about-us (required)
  --text <text>             Text to locate (case-insensitive; HTML and whitespace ignored)
  --site <name>             Site name (default: $SITECORE_SITE_NAME, $NEXT_PUBLIC_DEFAULT_SITE_NAME)
  --lang <code>             Language (default: $NEXT_PUBLIC_DEFAULT_LANGUAGE or "en")
  --context-id-env <NAME>   Env var holding the Edge context id (default: ${DEFAULT_CONTEXT_ID_ENV})
  --env-file <path>         Env file to load (default: .env and .env.local if present)
  --edge-url <url>          Edge base URL (default: $SITECORE_EDGE_URL or ${DEFAULT_EDGE_URL})
  --json                    Print the result as JSON
  -h, --help                Show this help
  -v, --version             Show the version

The context id is read from the environment and is never printed.`;

function parseArgs(argv) {
  const args = { positional: [] };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '-h') args.help = true;
    else if (arg === '-v') args.version = true;
    else if (arg.startsWith('--')) {
      const name = arg.slice(2);
      const next = argv[i + 1];
      if (next === undefined || next.startsWith('-')) {
        args[name] = true;
      } else {
        args[name] = next;
        i += 1;
      }
    } else {
      args.positional.push(arg);
    }
  }
  return args;
}

function fail(message, code = EXIT_USAGE) {
  console.error(message);
  process.exit(code);
}

function readVersion() {
  const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
  return pkg.version;
}

function loadEnv(args) {
  if (typeof args['env-file'] === 'string') {
    const path = resolve(process.cwd(), args['env-file']);
    if (!loadEnvFile(path)) fail(`Env file not found: ${args['env-file']}`);
    return path;
  }
  loadDefaultEnvFiles();
  return undefined;
}

function printReport(result, text) {
  console.log(`Route ${result.route}  site=${result.site}  lang=${result.language}`);
  console.log(`Page item: ${result.pageItem}\n`);
  for (const r of result.renderings) {
    console.log(`${r.placeholder} > ${r.componentName}`);
    console.log(`    datasource: ${r.dataSource ?? '(none: page item or static rendering)'}`);
    for (const link of r.emptyInternalLinks) {
      console.log(`    WARNING empty internal link (target missing or unpublished?): ${link.field} on ${link.item}`);
    }
  }

  if (text === undefined) return;
  console.log(`\nSearching for "${text}"`);
  if (result.matches.length === 0 && result.dictionaryMatches.length === 0) {
    console.log('  Not found in page fields, rendering fields or the dictionary.');
    console.log('  It is probably hard-coded, a code fallback for an unauthored dictionary key,');
    console.log('  text from an API, or not published yet.');
    return;
  }
  for (const m of result.matches) {
    console.log(`\n  ${m.component}`);
    console.log(`    item:  ${m.item}`);
    console.log(`    field: ${m.field}`);
    console.log(`    value: ${JSON.stringify(m.value)}`);
  }
  for (const d of result.dictionaryMatches) {
    console.log(`\n  dictionary key: ${d.key}`);
    console.log(`    value: ${JSON.stringify(d.value)}`);
  }
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.help) return console.log(HELP);
  if (args.version) return console.log(readVersion());

  if (args.positional[0] === 'mcp') {
    const envFile = typeof args['env-file'] === 'string' ? resolve(process.cwd(), args['env-file']) : undefined;
    const { startMcpServer } = await import('../src/mcp.mjs');
    return startMcpServer({ envFile });
  }

  if (typeof args.route !== 'string') fail(HELP);

  // Git Bash on Windows rewrites "/about-us" into "C:/Program Files/Git/about-us".
  if (/^[A-Za-z]:[\\/]/u.test(args.route)) {
    fail(`--route looks like a file path (${args.route}). In Git Bash, run with MSYS_NO_PATHCONV=1.`);
  }

  loadEnv(args);
  const contextIdEnv = typeof args['context-id-env'] === 'string' ? args['context-id-env'] : DEFAULT_CONTEXT_ID_ENV;
  const contextId = process.env[contextIdEnv];
  if (!contextId) fail(`${contextIdEnv} is not set. Set it in the environment or an env file.`);

  const site = typeof args.site === 'string' ? args.site : defaultSite();
  if (!site) fail('No site name. Pass --site <name> or set SITECORE_SITE_NAME.');
  const language = typeof args.lang === 'string' ? args.lang : defaultLanguage();
  const edgeUrl = typeof args['edge-url'] === 'string' ? args['edge-url'] : process.env.SITECORE_EDGE_URL;
  const text = typeof args.text === 'string' ? args.text : undefined;

  try {
    const result = await inspectRoute({
      query: createEdgeClient(contextId, edgeUrl || DEFAULT_EDGE_URL),
      site,
      language,
      route: args.route,
      text,
    });
    if (args.json) console.log(JSON.stringify(result, null, 2));
    else printReport(result, text);
  } catch (error) {
    if (error instanceof RouteNotFoundError) fail(error.message, EXIT_ROUTE_NOT_FOUND);
    throw error;
  }
}

main().catch((error) => fail(error instanceof Error ? error.message : String(error)));
