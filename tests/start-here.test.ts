import { test } from 'node:test';
import assert from 'node:assert/strict';
import { usedVariables, variableChecklist } from '../src/domain/start-here.ts';
import { parseCollection } from '../src/domain/collections.ts';
import { parseEnvironment } from '../src/domain/environments.ts';

const schema = 'https://schema.getpostman.com/json/collection/v2.1.0/collection.json';
const collection = (name: string, item: unknown[], extra: object = {}) =>
  parseCollection(JSON.stringify({ info: { name, schema }, item, ...extra }));
const environment = (name: string, values: { key: string; value: string; type?: string }[]) =>
  parseEnvironment(JSON.stringify({ name, values }));

const payments = collection('Payments', [{
  name: 'Create',
  request: {
    method: 'POST', url: '{{baseUrl}}/payments?trace={{$guid}}',
    header: [{ key: 'Authorization', value: 'Bearer {{ token }}' }, { key: 'X-Tenant', value: '{{tenantId}}' }],
  },
}], { variable: [{ key: 'apiVersion', value: 'v2' }, { key: 'clientSecret', value: '' }] });

test('finds {{variables}} used in a collection and skips dynamic ones', () => {
  assert.deepEqual(usedVariables(payments), ['baseUrl', 'tenantId', 'token']);
});

test('lists what a new member must fill in, and what is defined nowhere', () => {
  const dev = environment('Development', [
    { key: 'baseUrl', value: 'https://dev.example.internal' },
    { key: 'token', value: '', type: 'secret' },
  ]);
  const staging = environment('Staging', [
    { key: 'baseUrl', value: 'https://staging.example.internal' },
    { key: 'token', value: '' },
  ]);
  const checklist = variableChecklist([{ name: 'Payments', document: payments }],
    [{ name: 'Development', document: dev }, { name: 'Staging', document: staging }]);
  assert.deepEqual(checklist.needs, [
    { name: 'clientSecret', usedBy: [], fillIn: ['Payments (collection variables)'], missing: false },
    { name: 'tenantId', usedBy: ['Payments'], fillIn: [], missing: true },
    { name: 'token', usedBy: ['Payments'], fillIn: ['Development', 'Staging'], missing: false },
  ]);
  // baseUrl (both environments) and apiVersion (collection) already have values.
  assert.equal(checklist.ready, 2);
});

test('an empty project needs nothing', () => {
  assert.deepEqual(variableChecklist([], []), { needs: [], ready: 0 });
});
