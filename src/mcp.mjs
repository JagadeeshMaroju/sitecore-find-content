/**
 * MCP server (stdio): lets an AI assistant find where Sitecore content comes from.
 * Read-only. Context ids come from the environment and never appear in tool output.
 * Nothing may be written to stdout except the protocol, so errors go to stderr.
 */

import { readFileSync } from 'node:fs';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';
import { defaultLanguage, defaultSite, loadDefaultEnvFiles, loadEnvFile, parseEnvironments } from './config.mjs';
import { createEdgeClient, DEFAULT_EDGE_URL } from './edge.mjs';
import { inspectRoute } from './inspect.mjs';

const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));

const INSTRUCTIONS = `Read-only tools for Sitecore XM Cloud content published to Experience Edge.
Use find_content when someone asks where a piece of text on a page comes from, which item or field to edit,
or why an edit does not show. Pass the route path without the language (e.g. /about-us) and the text as it
appears on the page. Results name the item path + field, or a dictionary key. No match means the text is
hard-coded, a code fallback for an unauthored dictionary key, API data, or not published yet.
Edge only has published content: if a user just edited something, the old value means it is not published.`;

const READ_ONLY = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true };

function textResult(value) {
  return { content: [{ type: 'text', text: typeof value === 'string' ? value : JSON.stringify(value, null, 2) }] };
}

function errorResult(message) {
  return { isError: true, content: [{ type: 'text', text: message }] };
}

/** What the result means for the person who has to fix it. */
function verdictFor(result) {
  if (result.matches.length > 0) {
    return 'Content: edit the item and field listed in matches, then publish.';
  }
  if (result.dictionaryMatches.length > 0) {
    return 'Dictionary: edit the dictionary key listed in dictionaryMatches, then publish.';
  }
  return (
    'Not found in page fields, rendering fields or the dictionary. The text is most likely hard-coded, ' +
    'a code fallback for a dictionary key that is not authored, data from an API, or not published yet. ' +
    'Check the exact wording, the route, the site and the environment before treating it as a code change.'
  );
}

/**
 * @param {object} [options]
 * @param {string} [options.envFile] extra env file, read before the working folder's .env/.env.local
 *   so its values win (e.g. personal context ids for named environments)
 */
export async function startMcpServer({ envFile } = {}) {
  if (envFile && !loadEnvFile(envFile)) {
    console.error(`sitecore-find-content: env file not found: ${envFile}`);
  }
  loadDefaultEnvFiles();

  const environments = parseEnvironments();
  const environmentNames = [...environments.keys()];
  const edgeUrl = process.env.SITECORE_EDGE_URL || DEFAULT_EDGE_URL;
  const clients = new Map();

  const clientFor = (environment = 'default') => {
    const envVar = environments.get(environment);
    if (!envVar) throw new Error(`Unknown environment "${environment}". Known: ${environmentNames.join(', ')}.`);
    const contextId = process.env[envVar];
    if (!contextId) throw new Error(`Environment "${environment}" has no context id: set ${envVar}.`);
    if (!clients.has(environment)) clients.set(environment, createEdgeClient(contextId, edgeUrl));
    return clients.get(environment);
  };

  const target = {
    route: z.string().min(1).describe('Route path without the language, e.g. /about-us'),
    site: z.string().optional().describe(`Site name. Default: ${defaultSite() || '(none set: required)'}`),
    language: z.string().optional().describe(`Language code. Default: ${defaultLanguage()}`),
    environment: z
      .enum(environmentNames)
      .optional()
      .describe(`Which environment to query. Configured: ${environmentNames.join(', ')}. Default: default`),
  };

  const run = async ({ route, site, language, environment, text }) => {
    const siteName = site || defaultSite();
    if (!siteName) throw new Error('No site name: pass site, or set SITECORE_SITE_NAME for the server.');
    return inspectRoute({
      query: clientFor(environment),
      site: siteName,
      language: language || defaultLanguage(),
      route,
      text,
    });
  };

  const handle = (build) => async (args) => {
    try {
      return textResult(await build(args));
    } catch (error) {
      return errorResult(error instanceof Error ? error.message : String(error));
    }
  };

  const server = new McpServer({ name: 'sitecore-find-content', version: pkg.version }, { instructions: INSTRUCTIONS });

  server.registerTool(
    'find_content',
    {
      title: 'Find where page content comes from',
      description:
        'Finds the Sitecore item and field, or dictionary key, that holds a piece of text on a published page. ' +
        'Use it to answer "which item do I edit?" and "why does my edit not show?".',
      inputSchema: { ...target, text: z.string().min(1).describe('Text as it appears on the page') },
      annotations: READ_ONLY,
    },
    handle(async (args) => {
      const result = await run(args);
      return {
        environment: args.environment ?? 'default',
        site: result.site,
        language: result.language,
        route: result.route,
        pageItem: result.pageItem,
        verdict: verdictFor(result),
        matches: result.matches,
        dictionaryMatches: result.dictionaryMatches,
      };
    }),
  );

  server.registerTool(
    'list_renderings',
    {
      title: 'List renderings on a page',
      description:
        'Lists every rendering on a published page in order, with its placeholder, datasource item path and template.',
      inputSchema: target,
      annotations: READ_ONLY,
    },
    handle(async (args) => {
      const { matches, dictionaryMatches, ...result } = await run(args);
      return { environment: args.environment ?? 'default', ...result };
    }),
  );

  server.registerTool(
    'check_links',
    {
      title: 'Find dead internal links on a page',
      description:
        'Finds internal links with an empty href on a published page. Edge publishes a link to a missing or ' +
        'unpublished item this way, and it renders as a dead link.',
      inputSchema: target,
      annotations: READ_ONLY,
    },
    handle(async (args) => {
      const result = await run(args);
      const emptyInternalLinks = result.renderings.flatMap((r) =>
        r.emptyInternalLinks.map((link) => ({ component: `${r.placeholder} > ${r.componentName}`, ...link })),
      );
      return { environment: args.environment ?? 'default', route: result.route, emptyInternalLinks };
    }),
  );

  server.registerTool(
    'list_environments',
    {
      title: 'List configured environments',
      description: 'Lists the environment names this server can query, and the default site and language.',
      inputSchema: {},
      annotations: { ...READ_ONLY, openWorldHint: false },
    },
    handle(async () => ({
      environments: environmentNames.map((name) => ({
        name,
        configured: Boolean(process.env[environments.get(name)]),
      })),
      defaultSite: defaultSite() || null,
      defaultLanguage: defaultLanguage(),
    })),
  );

  await server.connect(new StdioServerTransport());
}
