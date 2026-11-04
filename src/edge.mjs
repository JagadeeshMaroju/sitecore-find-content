/**
 * Minimal Sitecore Experience Edge GraphQL client (read-only).
 */

import { dashedGuid, GUID_PATTERN, normalizeGuid } from './lib.mjs';

export const DEFAULT_EDGE_URL = 'https://edge-platform.sitecorecloud.io';
const DICTIONARY_PAGE_SIZE = 1000;

export function createEdgeClient(contextId, edgeUrl = DEFAULT_EDGE_URL) {
  const endpoint = `${edgeUrl.replace(/\/$/u, '')}/v1/content/api/graphql/v1?sitecoreContextId=${encodeURIComponent(contextId)}`;
  return async function query(gql, variables = {}) {
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ query: gql, variables }),
    });
    if ([401, 403, 404].includes(res.status)) {
      throw new Error(`Edge GraphQL returned HTTP ${res.status}: check the context id (use the Live id).`);
    }
    if (!res.ok) throw new Error(`Edge GraphQL returned HTTP ${res.status}`);
    const json = await res.json();
    if (json.errors?.length) throw new Error(json.errors.map((e) => e.message).join('; '));
    return json.data;
  };
}

export async function fetchLayout(query, site, routePath, language) {
  const data = await query(
    `query ($site: String!, $routePath: String!, $language: String!) {
      layout(site: $site, routePath: $routePath, language: $language) { item { path rendered } }
    }`,
    { site, routePath, language },
  );
  return data.layout?.item ?? null;
}

/** Resolves item ids to `{ path, template }` in one aliased query. */
export async function resolveItems(query, ids, language) {
  const unique = [...new Set(ids.filter((id) => id && GUID_PATTERN.test(id)).map(normalizeGuid))];
  const result = new Map();
  if (unique.length === 0) return result;
  const aliases = unique.map(
    (id, i) =>
      `i${i}: item(path: ${JSON.stringify(dashedGuid(id))}, language: $language) { path template { name } }`,
  );
  const data = await query(`query ($language: String!) { ${aliases.join('\n')} }`, { language });
  unique.forEach((id, i) => {
    const item = data[`i${i}`];
    if (item) result.set(id, { path: item.path, template: item.template?.name ?? '' });
  });
  return result;
}

/** Loads the whole site dictionary, following pagination. */
export async function fetchDictionary(query, site, language) {
  const entries = [];
  let after = null;
  for (;;) {
    const data = await query(
      `query ($site: String!, $language: String!, $first: Int!, $after: String) {
        site { siteInfo(site: $site) { dictionary(language: $language, first: $first, after: $after) {
          pageInfo { endCursor hasNext } results { key value } } } }
      }`,
      { site, language, first: DICTIONARY_PAGE_SIZE, after },
    );
    const dictionary = data.site?.siteInfo?.dictionary;
    if (!dictionary) break;
    entries.push(...dictionary.results);
    if (!dictionary.pageInfo.hasNext) break;
    after = dictionary.pageInfo.endCursor;
  }
  return entries;
}
