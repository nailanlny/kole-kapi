'use client';

const MAX = 2 * 1024 * 1024;

export function CollectionFileInput() {
  return <label>Postman collection or OpenAPI file
    <input type="file" name="file" accept=".json,.yaml,.yml,application/json,application/yaml" required aria-describedby="collection-file-help"
      onChange={event => {
        const input = event.currentTarget;
        input.setCustomValidity((input.files?.[0]?.size ?? 0) > MAX ? 'A file can be at most 2 MB.' : '');
        input.reportValidity();
      }} />
    <small id="collection-file-help">A Postman Collection v2.1 export, or an OpenAPI 3 specification in JSON or YAML. Up to 2 MB.</small>
  </label>;
}
