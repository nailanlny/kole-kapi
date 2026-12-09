import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseEnvironment, clearEnvironmentSecrets, diffEnvironments, MAX_ENVIRONMENT_BYTES } from '../src/domain/environments.ts';

const env = (values: object[], name = 'Staging') => JSON.stringify({ id: 'env-1', name, values, _postman_variable_scope: 'environment' });
const staging = env([
  { key: 'baseUrl', value: 'https://staging.example.test', type: 'default', enabled: true },
  { key: 'token', value: 'eyJ.real.token', type: 'secret', enabled: true },
  { key: 'apiKey', value: 'live_123', type: 'default', enabled: true },
  { key: 'clientId', value: 'web-app', type: 'default', enabled: true },
  { key: 'password', value: '{{vaultPassword}}', type: 'default', enabled: true },
  { key: 'emptySecret', value: '', type: 'secret', enabled: true },
]);

test('valid exports parse and keep every field', () => {
  const parsed = parseEnvironment('﻿' + staging);
  assert.equal(parsed.name, 'Staging');
  assert.equal(parsed.values.length, 6);
  assert.equal(parsed._postman_variable_scope, 'environment');
});

test('invalid files are rejected with a clear reason', () => {
  assert.throws(() => parseEnvironment('{'), /not valid JSON/);
  assert.throws(() => parseEnvironment('{"info":{},"item":[]}'), /looks like a collection/);
  assert.throws(() => parseEnvironment('{"name":"X"}'), /"values" list/);
  assert.throws(() => parseEnvironment('{"values":[]}'), /needs a name/);
  assert.throws(() => parseEnvironment(env([{ value: 'x' }])), /variable 1 needs a key/);
  assert.throws(() => parseEnvironment(env([{ key: 'a', value: { nested: true } }])), /text, number or true\/false/);
  assert.throws(() => parseEnvironment(env([{ key: 'a', value: '1' }, { key: 'a', value: '2' }])), /more than once/);
  assert.throws(() => parseEnvironment(' '.repeat(MAX_ENVIRONMENT_BYTES + 1)), /512 KB/);
});

test('secret values are removed; names, normal values and variable references stay', () => {
  const { document, cleared } = clearEnvironmentSecrets(parseEnvironment(staging));
  assert.deepEqual(cleared, ['token', 'apiKey']);
  assert.deepEqual(document.values.map(variable => [variable.key, variable.value]), [
    ['baseUrl', 'https://staging.example.test'], ['token', ''], ['apiKey', ''], ['clientId', 'web-app'],
    ['password', '{{vaultPassword}}'], ['emptySecret', ''],
  ]);
  assert.ok(!JSON.stringify(document).includes('eyJ.real.token'));
  assert.equal(parseEnvironment(staging).values[1].value, 'eyJ.real.token', 'the input is not changed');
});

test('a new full version shows added, changed and removed variables', () => {
  const before = parseEnvironment(staging);
  const after = parseEnvironment(env([
    { key: 'baseUrl', value: 'https://staging2.example.test', type: 'default', enabled: true },
    { key: 'token', value: 'eyJ.real.token', type: 'secret', enabled: true },
    { key: 'clientId', value: 'web-app', type: 'default', enabled: false },
    { key: 'timeout', value: '30', type: 'default', enabled: true },
  ], 'Staging 2'));
  assert.deepEqual(diffEnvironments(before, after), {
    added: ['timeout'], changed: ['baseUrl', 'clientId'], removed: ['apiKey', 'password', 'emptySecret'], unchanged: 1,
    renamed: { from: 'Staging', to: 'Staging 2' },
  });
});
