/**
 * Pure helpers for reading Sitecore layout data. No network access here, so they
 * can be tested against saved layout JSON.
 */

export const GUID_PATTERN =
  /^\{?[0-9a-f]{8}-?[0-9a-f]{4}-?[0-9a-f]{4}-?[0-9a-f]{4}-?[0-9a-f]{12}\}?$/iu;

/** Lowercases and strips HTML tags, common entities and repeated whitespace. */
export function normalizeText(value) {
  return String(value)
    .replace(/<[^>]+>/gu, ' ')
    .replace(/&nbsp;/gu, ' ')
    .replace(/&amp;/gu, '&')
    .replace(/&quot;/gu, '"')
    .replace(/&#39;/gu, "'")
    .replace(/\s+/gu, ' ')
    .trim()
    .toLowerCase();
}

/** `{ABCD...}`, `abcd-...` and `abcd...` all normalize to 32 lowercase hex characters. */
export function normalizeGuid(id) {
  return id.replace(/[{}-]/gu, '').toLowerCase();
}

export function dashedGuid(id) {
  return normalizeGuid(id).replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/u, '$1-$2-$3-$4-$5');
}

/** `fields.Title.jsonValue.value` → `Title`; keeps sub-keys such as `Link.href`. */
export function prettyField(fieldPath) {
  return fieldPath
    .replace(/^fields\./u, '')
    .replace(/\.jsonValue(?=\.|$)/u, '')
    .replace(/\.value(?=\.|$)/u, '');
}

/** Flattens `route.placeholders` into renderings in page order, keeping the placeholder path. */
export function collectRenderings(placeholders, trail = [], out = []) {
  for (const [name, components] of Object.entries(placeholders ?? {})) {
    for (const component of components ?? []) {
      if (!component?.componentName) continue;
      const placeholderPath = [...trail, name];
      out.push({
        placeholder: placeholderPath.join(' > '),
        componentName: component.componentName,
        dataSource: component.dataSource || '',
        fields: component.fields ?? {},
      });
      collectRenderings(component.placeholders, placeholderPath, out);
    }
  }
  return out;
}

/** An object that stands for an item: layout references (`id` + `fields`) or GraphQL query results. */
export function isItemNode(node) {
  return (
    typeof node.id === 'string' &&
    GUID_PATTERN.test(node.id) &&
    Boolean(node.fields || node.path || node.children)
  );
}

/**
 * Walks a fields object and calls `visit(fieldPath, value, ownerId)` for every string leaf.
 * `ownerId` is the nearest item node, so a match inside a referenced item (multilist, droplink,
 * or a component GraphQL query result) is reported against that item, not the datasource.
 * The field path restarts at each item and uses field names from GraphQL `{ name, jsonValue }` lists.
 */
export function walkFields(node, visit, path = [], ownerId = null) {
  if (typeof node === 'string') {
    visit(path.join('.'), node, ownerId);
    return;
  }
  if (Array.isArray(node)) {
    node.forEach((child, index) => {
      const named =
        child && typeof child === 'object' && typeof child.name === 'string' && !isItemNode(child);
      walkFields(child, visit, [...path, named ? child.name : String(index)], ownerId);
    });
    return;
  }
  if (!node || typeof node !== 'object') return;
  const startsItem = isItemNode(node);
  const owner = startsItem ? node.id : ownerId;
  const basePath = startsItem ? [] : path;
  for (const [key, child] of Object.entries(node)) {
    if (startsItem && (key === 'id' || key === 'name' || key === 'path' || key === 'children')) {
      if (key === 'children') walkFields(child, visit, ['children'], owner);
      continue;
    }
    walkFields(child, visit, [...basePath, key], owner);
  }
}

/** Internal links to a missing item publish to Edge as `{ linktype: "internal", href: "" }`. */
export function findEmptyInternalLinks(fields) {
  const linkTypes = new Map();
  const hrefs = new Map();
  walkFields(fields, (fieldPath, value, ownerId) => {
    const field = fieldPath.replace(/\.[^.]+$/u, '');
    const leaf = fieldPath.split('.').pop();
    if (leaf === 'linktype') linkTypes.set(`${ownerId}|${field}`, value);
    if (leaf === 'href') hrefs.set(`${ownerId}|${field}`, value);
  });
  return [...linkTypes]
    .filter(([key, linktype]) => linktype === 'internal' && hrefs.get(key) === '')
    .map(([key]) => {
      const [ownerId, field] = key.split('|');
      return { ownerId: ownerId === 'null' ? null : ownerId, field };
    });
}

/** Every item id worth resolving to a path: datasources plus items referenced inside fields. */
export function collectItemIds(renderings) {
  const ids = renderings.map((r) => r.dataSource);
  for (const r of renderings) {
    walkFields(r.fields, (_path, _value, ownerId) => {
      if (ownerId) ids.push(ownerId);
    });
  }
  return [...new Set(ids.filter((id) => id && GUID_PATTERN.test(id)).map(normalizeGuid))];
}

/**
 * Finds `text` in page fields and rendering fields.
 * `describe(id)` turns an item id into a printable label.
 */
export function findTextInRoute(route, renderings, text, pageItemPath, describe) {
  const needle = normalizeText(text);
  const matches = [];
  const add = (component, fallbackItem) => (field, value, ownerId) => {
    if (!normalizeText(value).includes(needle)) return;
    matches.push({
      component,
      item: ownerId ? describe(ownerId) : fallbackItem,
      field: prettyField(field),
      value: value.length > 160 ? `${value.slice(0, 157)}...` : value,
    });
  };
  walkFields(route.fields ?? {}, add('(page fields)', pageItemPath));
  for (const r of renderings) {
    const fallbackItem = r.dataSource ? describe(r.dataSource) : '(no datasource)';
    walkFields(r.fields, add(`${r.placeholder} > ${r.componentName}`, fallbackItem));
  }
  return matches;
}

export function findTextInDictionary(entries, text) {
  const needle = normalizeText(text);
  return entries.filter((entry) => normalizeText(entry.value ?? '').includes(needle));
}
