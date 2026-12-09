/**
 * Stage 3 (MVP-16 to MVP-18): Postman environments.
 *
 * An environment is shared as a configuration template: base URLs and variable names.
 * Each upload is a full version (no partial merge). Secret values are never stored: a variable
 * marked "secret" in Postman, or one whose name looks like a credential, keeps its name with an empty value.
 */
import { SECRET_NAME, holdsSecret } from './secrets.ts';

export const MAX_ENVIRONMENT_BYTES = 512 * 1024;
export const MAX_VARIABLES = 2000;

export interface EnvironmentVariable {
  key: string;
  value: unknown;
  type?: string;
  enabled?: boolean;
  [other: string]: unknown;
}

export interface EnvironmentDocument {
  name: string;
  values: EnvironmentVariable[];
  [other: string]: unknown;
}

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** Validates a Postman environment export. Nothing is coerced, removed, or run. */
export function parseEnvironment(text: string): EnvironmentDocument {
  if (Buffer.byteLength(text, 'utf8') > MAX_ENVIRONMENT_BYTES) throw new Error('An environment can be at most 512 KB.');
  let value: unknown;
  try { value = JSON.parse(text.replace(/^﻿/, '')); }
  catch { throw new Error('The file is not valid JSON. Export it again from Postman.'); }
  if (!isObject(value) || !Array.isArray(value.values)) {
    throw new Error(isObject(value) && 'info' in value && 'item' in value
      ? 'This looks like a collection. Upload it as a collection instead.'
      : 'Not a valid Postman environment: it needs a "values" list.');
  }
  if (typeof value.name !== 'string' || !value.name.trim()) throw new Error('Not a valid Postman environment: it needs a name.');
  if (value.values.length > MAX_VARIABLES) throw new Error(`An environment can have at most ${MAX_VARIABLES} variables.`);
  const seen = new Set<string>();
  value.values.forEach((variable, index) => {
    if (!isObject(variable) || typeof variable.key !== 'string') {
      throw new Error(`Not a valid Postman environment: variable ${index + 1} needs a key.`);
    }
    if (isObject(variable.value) || Array.isArray(variable.value)) {
      throw new Error(`Variable "${variable.key}" must have a text, number or true/false value.`);
    }
    if (variable.enabled !== undefined && typeof variable.enabled !== 'boolean') {
      throw new Error(`Variable "${variable.key}" has an invalid enabled flag.`);
    }
    if (seen.has(variable.key)) throw new Error(`Variable "${variable.key}" appears more than once.`);
    seen.add(variable.key);
  });
  return value as EnvironmentDocument;
}

/** Removes secret values. Returns the names of the variables that were cleared, never their values. */
export function clearEnvironmentSecrets(input: EnvironmentDocument): { document: EnvironmentDocument; cleared: string[] } {
  const document = structuredClone(input);
  const cleared: string[] = [];
  for (const variable of document.values) {
    const secret = variable.type === 'secret' || SECRET_NAME.test(variable.key);
    const hasValue = variable.type === 'secret' ? variable.value !== '' && variable.value != null : holdsSecret(variable.value);
    if (secret && hasValue) {
      variable.value = '';
      cleared.push(variable.key);
    }
  }
  return { document, cleared };
}

export interface EnvironmentDiff {
  added: string[];
  changed: string[];
  removed: string[];
  unchanged: number;
  renamed: { from: string; to: string } | null;
}

const comparable = (variable: EnvironmentVariable) =>
  JSON.stringify([variable.value ?? '', variable.type ?? 'default', variable.enabled ?? true]);

/** MVP-17: what a full new version adds, changes, and removes compared with the latest. */
export function diffEnvironments(before: EnvironmentDocument, after: EnvironmentDocument): EnvironmentDiff {
  const old = new Map(before.values.map(variable => [variable.key, variable]));
  const next = new Map(after.values.map(variable => [variable.key, variable]));
  const diff: EnvironmentDiff = { added: [], changed: [], removed: [], unchanged: 0, renamed: null };
  for (const [key, variable] of next) {
    const previous = old.get(key);
    if (!previous) diff.added.push(key);
    else if (comparable(previous) !== comparable(variable)) diff.changed.push(key);
    else diff.unchanged++;
  }
  for (const key of old.keys()) if (!next.has(key)) diff.removed.push(key);
  if (before.name !== after.name) diff.renamed = { from: before.name, to: after.name };
  return diff;
}
