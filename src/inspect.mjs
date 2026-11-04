/**
 * Inspects one published route: renderings, datasource items, empty internal links,
 * and (with `text`) the item + field or dictionary key that holds the text.
 * Shared by the CLI and the MCP server. Never logs: MCP uses stdout for the protocol.
 */

import {
  collectItemIds,
  collectRenderings,
  findEmptyInternalLinks,
  findTextInDictionary,
  findTextInRoute,
  GUID_PATTERN,
  normalizeGuid,
  prettyField,
} from './lib.mjs';
import { fetchDictionary, fetchLayout, resolveItems } from './edge.mjs';

export class RouteNotFoundError extends Error {
  constructor(routePath, site, language) {
    super(`No published route "${routePath}" for site "${site}" (${language}).`);
    this.name = 'RouteNotFoundError';
  }
}

export function normalizeRoute(route) {
  return route.startsWith('/') ? route : `/${route}`;
}

/**
 * @param {object} options
 * @param {(gql: string, variables?: object) => Promise<any>} options.query Edge GraphQL client
 * @param {string} options.site
 * @param {string} options.language
 * @param {string} options.route
 * @param {string} [options.text] text to locate; omit to only list renderings
 */
export async function inspectRoute({ query, site, language, route: routeInput, text }) {
  const routePath = normalizeRoute(routeInput);
  const layoutItem = await fetchLayout(query, site, routePath, language);
  if (!layoutItem) throw new RouteNotFoundError(routePath, site, language);

  const route = layoutItem.rendered?.sitecore?.route ?? {};
  const renderings = collectRenderings(route.placeholders);
  const items = await resolveItems(query, collectItemIds(renderings), language);
  const describe = (id) => {
    const item = id && GUID_PATTERN.test(id) ? items.get(normalizeGuid(id)) : null;
    return item ? `${item.path} [${item.template}]` : id;
  };

  return {
    site,
    language,
    route: routePath,
    pageItem: layoutItem.path,
    renderings: renderings.map((r) => ({
      placeholder: r.placeholder,
      componentName: r.componentName,
      dataSource: r.dataSource ? describe(r.dataSource) : null,
      emptyInternalLinks: findEmptyInternalLinks(r.fields).map((link) => ({
        item: describe(link.ownerId ?? r.dataSource) || '(page item)',
        field: prettyField(link.field),
      })),
    })),
    matches: text === undefined ? [] : findTextInRoute(route, renderings, text, layoutItem.path, describe),
    dictionaryMatches:
      text === undefined ? [] : findTextInDictionary(await fetchDictionary(query, site, language), text),
  };
}
