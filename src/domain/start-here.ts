/**
 * Start-here page for new members: which variables each person must fill in on their own computer
 * before the project's collections work. Reads published documents only; nothing is run.
 */
import type { CollectionDocument } from './collections.ts';
import type { EnvironmentDocument } from './environments.ts';

export interface VariableNeed {
  name: string;
  /** Collections that use the variable as {{name}}. */
  usedBy: string[];
  /** Where it is defined without a value, such as an environment or "Payments API (collection variables)". */
  fillIn: string[];
  /** Used by a collection but defined nowhere: ask the team. */
  missing: boolean;
}

export interface VariableChecklist {
  needs: VariableNeed[];
  /** Variables that already have a value everywhere they are defined. */
  ready: number;
}

const REFERENCE = /\{\{\s*([^{}\s][^{}]*?)\s*\}\}/g;

/** Names used as {{name}} anywhere in a collection. Postman's dynamic variables ({{$guid}}) are skipped. */
export function usedVariables(collection: CollectionDocument): string[] {
  const names = new Set<string>();
  for (const match of JSON.stringify(collection).matchAll(REFERENCE)) {
    if (!match[1].startsWith('$')) names.add(match[1]);
  }
  return [...names].sort();
}

const isEmpty = (value: unknown) => value === undefined || value === null || String(value).trim() === '';

export function variableChecklist(
  collections: { name: string; document: CollectionDocument }[],
  environments: { name: string; document: EnvironmentDocument }[],
): VariableChecklist {
  const byName = new Map<string, VariableNeed & { defined: boolean }>();
  const entry = (name: string) => {
    let need = byName.get(name);
    if (!need) byName.set(name, need = { name, usedBy: [], fillIn: [], missing: false, defined: false });
    return need;
  };
  const define = (name: string, value: unknown, where: string) => {
    const need = entry(name);
    need.defined = true;
    if (isEmpty(value) && !need.fillIn.includes(where)) need.fillIn.push(where);
  };

  for (const { name, document } of collections) {
    for (const variable of usedVariables(document)) entry(variable).usedBy.push(name);
    if (Array.isArray(document.variable)) {
      for (const variable of document.variable as { key?: unknown; value?: unknown }[]) {
        if (typeof variable?.key === 'string') define(variable.key, variable.value, `${name} (collection variables)`);
      }
    }
  }
  for (const { name, document } of environments) {
    for (const variable of document.values) define(variable.key, variable.value, name);
  }

  const needs: VariableNeed[] = [];
  let ready = 0;
  for (const { defined, ...need } of [...byName.values()].sort((a, b) => a.name.localeCompare(b.name))) {
    need.missing = !defined;
    if (need.missing || need.fillIn.length) needs.push(need);
    else ready += 1;
  }
  return { needs, ready };
}
