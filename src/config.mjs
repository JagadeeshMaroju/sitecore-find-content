/**
 * Settings from the environment and env files. Context ids are only ever read here,
 * never returned in output.
 */

import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

export const DEFAULT_ENV_FILES = ['.env', '.env.local'];
export const DEFAULT_CONTEXT_ID_ENV = 'SITECORE_EDGE_CONTEXT_ID';

/** Loads KEY=value lines without overriding variables that are already set. */
export function loadEnvFile(path) {
  if (!existsSync(path)) return false;
  for (const rawLine of readFileSync(path, 'utf8').split(/\r?\n/u)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const separator = line.indexOf('=');
    if (separator <= 0) continue;
    const name = line.slice(0, separator).trim();
    if (process.env[name] !== undefined) continue;
    process.env[name] = line.slice(separator + 1).trim().replace(/^(['"])(.*)\1$/u, '$2');
  }
  return true;
}

export function loadDefaultEnvFiles(cwd = process.cwd()) {
  DEFAULT_ENV_FILES.forEach((file) => loadEnvFile(resolve(cwd, file)));
}

export function defaultSite() {
  return process.env.SITECORE_SITE_NAME || process.env.NEXT_PUBLIC_DEFAULT_SITE_NAME || '';
}

export function defaultLanguage() {
  return process.env.NEXT_PUBLIC_DEFAULT_LANGUAGE || 'en';
}

/**
 * Named environments for the MCP server: `SITECORE_ENVIRONMENTS="qa=QA_CTX,uat=UAT_CTX"`
 * maps a name the AI can pass to the env var that holds that environment's context id.
 * `default` always maps to SITECORE_EDGE_CONTEXT_ID unless listed.
 */
export function parseEnvironments(value = process.env.SITECORE_ENVIRONMENTS ?? '') {
  const environments = new Map();
  for (const pair of value.split(',')) {
    const [name, envVar] = pair.split('=').map((part) => part?.trim());
    if (name && envVar) environments.set(name, envVar);
  }
  if (!environments.has('default')) environments.set('default', DEFAULT_CONTEXT_ID_ENV);
  return environments;
}
