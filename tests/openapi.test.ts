import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readCollectionUpload } from '../src/domain/openapi.ts';
import { requestSummaries } from '../src/domain/collections.ts';
import { summarizeChange } from '../src/domain/change-summary.ts';
import { clearSecrets } from '../src/domain/secrets.ts';

const petstore = (summary = 'Create a pet') => `
openapi: 3.0.3
info: { title: Pet Store, version: 1.0.0 }
servers: [{ url: https://api.example.internal/v1/ }]
security: [{ bearerAuth: [] }]
paths:
  /pets:
    get:
      tags: [Pets]
      summary: List pets
      parameters:
        - { name: limit, in: query, required: true, schema: { type: integer, example: 20 } }
        - { name: cursor, in: query, schema: { type: string } }
        - { $ref: '#/components/parameters/Tenant' }
    post:
      tags: [Pets]
      summary: ${summary}
      requestBody:
        content:
          application/json:
            schema: { $ref: '#/components/schemas/NewPet' }
  /pets/{petId}:
    parameters: [{ name: petId, in: path, required: true, schema: { type: string } }]
    get:
      tags: [Pets]
      operationId: getPet
  /health:
    get:
      security: []
components:
  parameters:
    Tenant: { name: X-Tenant, in: header, schema: { type: string } }
  schemas:
    NewPet:
      type: object
      properties:
        name: { type: string, example: Rex }
        age: { type: integer }
        tags: { type: array, items: { type: string } }
  securitySchemes:
    bearerAuth: { type: http, scheme: bearer }
`;

test('an OpenAPI 3 YAML file becomes a Postman collection, grouped by tag', () => {
  const { document, format } = readCollectionUpload(petstore());
  assert.equal(format, 'openapi');
  assert.equal(document.info.name, 'Pet Store');
  assert.deepEqual(requestSummaries(document).map(entry => [entry.folder, entry.name, entry.method, entry.url]), [
    ['Pets', 'List pets', 'GET', '{{baseUrl}}/pets?limit=20'],
    ['Pets', 'Create a pet', 'POST', '{{baseUrl}}/pets'],
    ['Pets', 'getPet', 'GET', '{{baseUrl}}/pets/:petId'],
    ['Other', 'GET /health', 'GET', '{{baseUrl}}/health'],
  ]);
  assert.deepEqual(document.variable, [{ key: 'baseUrl', value: 'https://api.example.internal/v1' }]);
  assert.deepEqual(document.auth, { type: 'bearer', bearer: [{ key: 'token', value: '{{token}}', type: 'string' }] });

  const [list, create] = (document.item[0].item as { request: Record<string, any> }[]).map(item => item.request);
  assert.deepEqual(list.url.query.map((query: any) => [query.key, query.value, query.disabled ?? false]), [['limit', '20', false], ['cursor', 'string', true]]);
  assert.deepEqual(list.header, [{ key: 'X-Tenant', value: 'string' }]);
  assert.deepEqual(JSON.parse(create.body.raw), { name: 'Rex', age: 0, tags: ['string'] });
  const health = (document.item[1].item as { request: Record<string, any> }[])[0].request;
  assert.deepEqual(health.auth, { type: 'noauth' });
});

test('uploading the specification again updates the same requests, even after a summary changes', () => {
  const before = readCollectionUpload(petstore()).document;
  const after = readCollectionUpload(petstore('Add a pet')).document;
  const summary = summarizeChange(before, after);
  assert.deepEqual(summary.added, []);
  assert.deepEqual(summary.removed, []);
  assert.deepEqual(summary.changed, ['POST Pets / Add a pet: description']);
});

test('JSON specifications work, and secret examples are cleared like any upload', () => {
  const spec = JSON.stringify({
    openapi: '3.1.0', info: { title: 'Keys' },
    paths: { '/me': { get: { parameters: [{ name: 'Authorization', in: 'header', example: 'Bearer real-token-123' }] } } },
  });
  const { document, format } = readCollectionUpload(spec);
  assert.equal(format, 'openapi');
  const { document: cleaned, cleared } = clearSecrets(document);
  assert.ok(!JSON.stringify(cleaned).includes('real-token-123'));
  assert.equal(cleared.length, 1);
});

test('refuses what it cannot import, with plain messages', () => {
  assert.throws(() => readCollectionUpload('swagger: "2.0"\ninfo: { title: Old }\npaths: {}'), /Only OpenAPI 3/);
  assert.throws(() => readCollectionUpload('openapi: 3.0.0\ninfo: { title: Empty }\npaths: {}'), /no operations/);
  assert.throws(() => readCollectionUpload(JSON.stringify({ openapi: '3.0.0', info: {}, paths: { '/a': { get: {
    parameters: [{ $ref: 'https://example.com/param.yaml' }] } } } })), /Only local references/);
  assert.throws(() => readCollectionUpload('name: just yaml'), /not valid JSON, and not an OpenAPI 3/);
  assert.throws(() => readCollectionUpload('not: [valid'), /neither valid JSON nor valid YAML/);
  // A Postman collection still goes through the normal path.
  assert.equal(readCollectionUpload(JSON.stringify({ info: { name: 'P', schema: 'https://schema.getpostman.com/json/collection/v2.1.0/collection.json' }, item: [] })).format, 'postman');
});
